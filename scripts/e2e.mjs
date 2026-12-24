// Production-style end-to-end test: builds the clients, serves the BUILT assets
// from `wrangler dev`, then plays whole parties with one stage page and three
// phone pages (separate browser contexts, touch input).
//
//   npm run e2e                      loopback origin (http://127.0.0.1:PORT); one party:
//                                    masher, timing, memory, tiles, rail (explicit playlist)
//   npm run e2e -- --all             then a second party in the same room: beam, slide, stack, maze, vault, charge,
//                                    and a third: fuse, crossfire, power (the games that talk to each other)
//   npm run e2e -- --games a,b      play just these games (one party) instead of the default
//   npm run e2e -- --lan             same, through the machine's LAN IP (not a secure context)
//   npm run e2e -- --cast cat,rabbit   the two guests pick these characters (either tab)
//   npm run e2e -- --shots DIR       also save screenshots (and side-by-side montages) per beat
//   npm run e2e -- --phone 320x568   phone viewport (default 390x844)
//   npm run e2e -- --port 8799       choose the port instead of a free one
//
// Every party ends with the host's "Lobby" button; the last one is followed by a bare start, which must pick
// five distinct known games (checked from server state, not played).
//
// In the new games' rounds the three phones play differently: Mum plays well, Dad plays badly,
// Gran does nothing (scripts/e2e-bots.mjs). The test checks the ranking, "Did not finish", and
// OUT on the phone and on the stage. In the tiles and rail rounds it also checks the game channel:
// ghosts on the phones, in tiles the stage's own view (all three avatars, the fallen player OUT,
// and the view back after a reload of the stage in the middle of the round).
//
// The third party's games (scripts/e2e-wave2.mjs) are checked against their own rules, loaded from
// src/minigames/<id>/logic.ts (scripts/game-logic.mjs) and run over the stream the server relayed.
//
// Playwright is not a dependency of the project: it is taken from the global install.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import qrcode from 'qrcode-generator';
import { botMain, installTouch } from './e2e-bots.mjs';
import { loadLogic } from './game-logic.mjs';
import { createWave2 } from './e2e-wave2.mjs';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------- arguments

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const SHOTS = option('--shots') ? resolve(option('--shots')) : null;
const LAN = flag('--lan');
const ALL = flag('--all');
const TRACE = flag('--trace'); // print how long the waits at the end of each round take
const PHONE = (option('--phone') ?? '390x844').split('x').map(Number);

const START_SPREAD_TOLERANCE_MS = 100; // phones starting a game, max minus min
const STAGE_GO_TOLERANCE_MS = 200;     // stage "GO!" against the phones' start

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[e2e]', ...a);
const failures = [];
function check(ok, message) {
  if (!ok) {
    failures.push(message);
    console.error(`[e2e] FAIL ${message}`);
  }
  return ok;
}
function fatal(message) {
  throw new Error(message);
}

function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.once('error', rej);
    s.listen(0, '0.0.0.0', () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
  });
}

function lanAddress() {
  for (const list of Object.values(networkInterfaces())) {
    for (const i of list ?? []) if (i.family === 'IPv4' && !i.internal) return i.address;
  }
  return null;
}

// ---------------------------------------------------------------- server

let server = null; // { child, output }
let wave2 = null;  // the checks of the games that talk to each other, once the rules are loaded

async function startServer(port, inspectorPort, host) {
  const persist = mkdtempSync(join(tmpdir(), 'pixel-party-e2e-'));
  const child = spawn(
    join(root, 'node_modules/.bin/wrangler'),
    ['dev', '--ip', host, '--port', String(port), '--inspector-port', String(inspectorPort), '--persist-to', persist, '--show-interactive-dev-session=false'],
    { cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1' } },
  );
  const output = [];
  child.stdout.on('data', (d) => output.push(String(d)));
  child.stderr.on('data', (d) => output.push(String(d)));
  server = { child, output, persist };
  let exited = false;
  child.on('exit', () => (exited = true));
  const probe = host === '0.0.0.0' ? '127.0.0.1' : host;
  for (let i = 0; i < 120; i++) {
    if (exited) fatal(`wrangler dev exited early:\n${output.join('')}`);
    try {
      const res = await fetch(`http://${probe}:${port}/stage`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  fatal(`wrangler dev did not become ready:\n${output.join('')}`);
}

function stopServer() {
  if (!server) return;
  const { child, persist } = server;
  server = null;
  try {
    process.kill(-child.pid, 'SIGTERM'); // wrangler and the workerd it spawned share this process group
  } catch {
    // already gone
  }
  setTimeout(() => {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // gone
    }
  }, 3000).unref();
  try {
    rmSync(persist, { recursive: true, force: true });
  } catch {
    // best effort
  }
}

// ---------------------------------------------------------------- server-side truth

// A raw stage-role socket. It sees exactly what the Director broadcasts, so
// the pages can be compared against the server's own state.
function openProbe(origin, code) {
  const ws = new WebSocket(`${origin.replace(/^http/, 'ws')}/api/rooms/${code}/ws`);
  // `stream`: the game channel's items by round, as the server relayed them (`at` is the server's clock).
  const probe = { state: null, history: [], waiters: [], progressMessages: 0, stream: {} };
  ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', role: 'stage' }));
  ws.onmessage = (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.type === 'progress') probe.progressMessages++;
    if (msg.type === 'game') (probe.stream[msg.round] ??= []).push(...msg.items);
    if (msg.type !== 'welcome' && msg.type !== 'state') return;
    probe.state = msg.state;
    const b = msg.state.beat;
    const key = `${b.kind}:${b.round ?? ''}`;
    if (probe.history[probe.history.length - 1]?.key !== key) probe.history.push({ key, beat: b, state: msg.state });
    for (const w of [...probe.waiters]) w.check();
  };
  ws.onerror = () => fatal('probe socket error');
  probe.close = () => ws.close();
  probe.waitFor = (predicate, what, timeoutMs = 60000) =>
    new Promise((res, rej) => {
      const w = {
        check() {
          if (probe.state && predicate(probe.state)) {
            clearTimeout(timer);
            probe.waiters = probe.waiters.filter((x) => x !== w);
            res(probe.state);
          }
        },
      };
      const timer = setTimeout(() => {
        probe.waiters = probe.waiters.filter((x) => x !== w);
        rej(new Error(`timed out waiting for ${what}; server beat is ${probe.state?.beat.kind}`));
      }, timeoutMs);
      probe.waiters.push(w);
      w.check();
    });
  probe.waitBeat = (kind, round, timeoutMs) =>
    probe.waitFor((s) => s.beat.kind === kind && (round === undefined || s.beat.round === round), `${kind}${round === undefined ? '' : ` of round ${round + 1}`}`, timeoutMs);
  return probe;
}

// ---------------------------------------------------------------- page instrumentation

// Runs in every page before its own scripts.
const INSTRUMENT = () => {
  window.__e2e = { starts: [], go: [], sent: [], shown: [], goSeen: [], doneSeen: [] };
  // A new party starts counting rounds from 0 again.
  window.__e2e.reset = () => {
    for (const k of ['starts', 'go', 'sent', 'shown', 'goSeen', 'doneSeen']) window.__e2e[k] = [];
    delete window.__e2e.lastCount;
  };
  // The shell calls navigator.vibrate(60) right after it starts a game: the start time of canvas games.
  const vibrate = navigator.vibrate?.bind(navigator);
  Object.defineProperty(navigator, 'vibrate', {
    configurable: true,
    value: (pattern) => {
      if (pattern === 60) window.__e2e.go.push({ t: Date.now() });
      try {
        return vibrate ? vibrate(pattern) : false;
      } catch {
        return false;
      }
    },
  });
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (data) {
    try {
      const m = JSON.parse(data);
      // `facts`: what a scripted player's game says at the very moment its result goes out (see e2e-bots.mjs).
      if (m.type === 'result') window.__e2e.sent.push({ round: m.round, score: m.score, t: Date.now(), facts: window.__e2e.snapshot?.() ?? null });
    } catch {
      // not JSON
    }
    return send.call(this, data);
  };
  new MutationObserver((muts) => {
    for (const m of muts) {
      const el = m.target;
      if (m.type === 'childList') {
        if (el.matches?.('[data-count]')) window.__e2e.lastCount = Number(el.textContent); // masher's tap counter
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.matches?.('.giant.go, .go-flash') || n.querySelector?.('.giant.go, .go-flash')) window.__e2e.goSeen.push(Date.now());
          const done = n.matches?.('.overlay.done') ? n : n.querySelector?.('.overlay.done');
          if (done) window.__e2e.doneSeen.push({ t: Date.now(), score: done.querySelector('.score')?.textContent ?? null });
        }
        continue;
      }
      if (!el.classList) continue;
      const cls = el.classList;
      // A minigame leaving its "ready" state is the moment its start() ran.
      if (m.attributeName === 'class' && cls.contains('mg-masher-root') && !cls.contains('mg-masher-ready') && String(m.oldValue).includes('mg-masher-ready')) {
        window.__e2e.starts.push({ game: 'masher', t: Date.now() });
      }
      if (m.attributeName === 'data-phase' && m.oldValue === null && el.matches('.mg-timing-root, .mg-memory-root')) {
        window.__e2e.starts.push({ game: cls.contains('mg-timing-root') ? 'timing' : 'memory', t: Date.now() });
      }
      // Memory: remember the pads as they light up during "show".
      if (m.attributeName === 'data-phase' && el.matches('.mg-memory-root') && el.dataset.phase === 'show') window.__e2e.shown = [];
      if (m.attributeName === 'class' && cls.contains('mg-memory-pad') && cls.contains('mg-memory-lit') && !String(m.oldValue).includes('mg-memory-lit')) {
        window.__e2e.shown.push(Number(el.dataset.pad));
      }
    }
  }).observe(document, { attributes: true, attributeOldValue: true, attributeFilter: ['class', 'data-phase'], subtree: true, childList: true });
};

function watchErrors(page, label, sink) {
  page.on('console', (m) => {
    if (m.type() === 'error') sink.push(`${label} console.error: ${m.text()}`);
  });
  page.on('pageerror', (e) => sink.push(`${label} page error: ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400 && new URL(r.url()).origin === new URL(page.url() === 'about:blank' ? r.url() : page.url()).origin) {
      sink.push(`${label} HTTP ${r.status()} for ${r.url()}`);
    }
  });
  page.on('requestfailed', (r) => sink.push(`${label} request failed: ${r.url()} ${r.failure()?.errorText}`));
}

// ---------------------------------------------------------------- playing the games

const SKILLS = {
  strong: { masherGapMs: 85, timingTol: 0.015, timingDelay: 0, memoryLevels: 5, memoryTapMs: 150, memoryMistake: false },
  middling: { masherGapMs: 150, timingTol: 0.07, timingDelay: 40, memoryLevels: 3, memoryTapMs: 300, memoryMistake: false },
  clumsy: { masherGapMs: 260, timingTol: 0.2, timingDelay: 200, memoryLevels: 2, memoryTapMs: 550, memoryMistake: true },
};

const stillLive = (probe, round) => () => probe.state?.beat.round === round && ['countdown', 'live'].includes(probe.state.beat.kind);

async function whichGame(page) {
  return page.evaluate(() =>
    document.querySelector('.mg-masher-root') ? 'masher' : document.querySelector('.mg-timing-root') ? 'timing' : document.querySelector('.mg-memory-root') ? 'memory' : null,
  );
}

async function playMasher(page, skill, live) {
  await page.waitForFunction(() => document.querySelector('.mg-masher-root') && !document.querySelector('.mg-masher-ready'), null, { polling: 'raf', timeout: 15000 });
  const boxes = await Promise.all(['left', 'right'].map((s) => page.locator(`[data-side=${s}]`).boundingBox()));
  const pts = boxes.map((b) => [b.x + b.width / 2, b.y + b.height / 2]);
  let i = 0;
  while (live()) {
    const [x, y] = pts[i++ % 2];
    await page.touchscreen.tap(x, y);
    await sleep(skill.masherGapMs);
    if (await page.evaluate(() => !document.querySelector('.mg-masher-root') || document.querySelector('.mg-masher-over') !== null)) break;
  }
  // The counter's last value as the game showed it, recorded before the game left the screen.
  return page.evaluate(() => window.__e2e.lastCount ?? NaN);
}

async function playTiming(page, skill, live) {
  await page.waitForFunction(() => document.querySelector('.mg-timing-root')?.dataset.phase, null, { polling: 'raf', timeout: 15000 });
  for (let tryNo = 0; tryNo < 5 && live(); tryNo++) {
    // Wait (inside the page, frame by frame) until the marker is on the target.
    const hit = await page
      .evaluate(
        ([tol, tryIdx]) =>
          new Promise((res) => {
            const root = document.querySelector('.mg-timing-root');
            const t0 = performance.now();
            const frame = () => {
              if (!root.isConnected || root.dataset.phase === 'over' || performance.now() - t0 > 5000) return res(false);
              if (root.dataset.phase === 'sweep' && Number(root.dataset.try) === tryIdx) {
                const m = parseFloat(root.querySelector('[data-marker]').style.left) / 100;
                if (Math.abs(m - Number(root.dataset.target)) <= tol) return res(true);
              }
              requestAnimationFrame(frame);
            };
            frame();
          }),
        [skill.timingTol, tryNo],
      )
      .catch(() => false);
    if (!hit) break;
    await sleep(skill.timingDelay);
    await page.touchscreen.tap(195, 500);
    await page.waitForFunction((n) => document.querySelector('.mg-timing-root')?.dataset.phase !== 'sweep' || Number(document.querySelector('.mg-timing-root').dataset.try) > n, tryNo, { polling: 'raf', timeout: 5000 }).catch(() => {});
    await sleep(700); // the game shows the verdict for 600 ms
  }
  return page.evaluate(() => {
    const total = document.querySelector('[data-total]')?.textContent;
    return document.querySelector('.mg-timing-root')?.dataset.phase === 'over' ? Number(total) : null;
  });
}

async function playMemory(page, skill, live) {
  await page.waitForFunction(() => document.querySelector('.mg-memory-root')?.dataset.phase, null, { polling: 'raf', timeout: 15000 });
  const boxes = await Promise.all([0, 1, 2, 3].map((p) => page.locator(`[data-pad="${p}"]`).boundingBox()));
  const pts = boxes.map((b) => [b.x + b.width / 2, b.y + b.height / 2]);
  let mistakeDone = !skill.memoryMistake;
  while (live()) {
    const phase = await page
      .waitForFunction(() => {
        const r = document.querySelector('.mg-memory-root');
        return !r ? 'gone' : ['input', 'over'].includes(r.dataset.phase) ? r.dataset.phase : false;
      }, null, { polling: 'raf', timeout: 30000 })
      .then((h) => h.jsonValue())
      .catch(() => 'gone');
    if (phase !== 'input') break;
    const { level, shown } = await page.evaluate(() => ({ level: Number(document.querySelector('.mg-memory-root').dataset.level), shown: [...window.__e2e.shown] }));
    if (level > skill.memoryLevels) {
      await sleep(300); // done as far as this player goes: let the clock run out
      continue;
    }
    check(shown.length === level + 2, `memory level ${level}: saw ${shown.length} lit pads, expected ${level + 2}`);
    if (!mistakeDone && level === 2) {
      mistakeDone = true;
      const wrong = (shown[0] + 1) % 4;
      await page.touchscreen.tap(...pts[wrong]);
      await sleep(900);
      continue; // the game replays the level
    }
    for (const pad of shown) {
      await sleep(skill.memoryTapMs);
      if (!live()) break;
      await page.touchscreen.tap(...pts[pad]);
    }
    await sleep(100);
  }
  return page.evaluate(() => {
    const r = document.querySelector('.mg-memory-root');
    return r?.dataset.phase === 'over' ? Number(r.dataset.level) - 1 : null; // levels cleared
  });
}

// What the test knows about each game. Durations are checked against the server's countdown
// beat; the direction against the server's places (a wrong entry fails the ranking checks).
// `order` lists the roles best first (a group of roles would not be compared with each other).
const GAMES = {
  masher: { ms: 10000, dir: 'higher', original: true },
  timing: { ms: 20000, dir: 'lower', original: true },
  memory: { ms: 25000, dir: 'higher', original: true },
  tiles: { ms: 30000, dir: 'higher', survival: true, outFromGame: true, channel: true, stageView: true, mid: 8000, order: [['good'], ['poor'], ['idle']], marker: ['__tiles', null] },
  beam: { ms: 30000, dir: 'higher', survival: true, outFromGame: true, mid: 6000, order: [['good'], ['poor'], ['idle']], marker: ['__beam', null] },
  rail: { ms: 35000, dir: 'lower', dnf: true, channel: true, mid: 8000, order: [['good'], ['poor'], ['idle']], marker: ['__rail', null] },
  slide: { ms: 32000, dir: 'higher', mid: 8000, order: [['good'], ['poor'], ['idle']], marker: ['__dbg', 'targets'] },
  stack: { ms: 30000, dir: 'higher', survival: true, mid: 8000, order: [['good'], ['poor'], ['idle']], marker: ['__dbg', 'tower'] },
  maze: { ms: 30000, dir: 'lower', dnf: true, mid: 9000, order: [['good'], ['poor'], ['idle']], marker: ['__mazeDebug', null] },
  vault: { ms: 25000, dir: 'lower', dnf: true, mid: 5000, order: [['good'], ['poor'], ['idle']], marker: ['__vaultDebug', null] },
  charge: { ms: 26000, dir: 'higher', mid: 8000, order: [['good'], ['poor'], ['idle']], marker: ['__dbg', 'limits'] },
  // The games that talk to each other have checks of their own (e2e-wave2.mjs). Fuse: lower wins, and
  // hits dominate the score, so the idle player ranks last; the good and the poor one are not compared
  // (who holds the bomb for longer depends on who it happens to reach). Crossfire is shown as survival:
  // a dodger who is out shows OUT on the stage.
  fuse: { ms: 40000, dir: 'lower', own: true, order: [['good', 'poor'], ['idle']], marker: ['__fuse', null] },
  crossfire: { ms: 25000, dir: 'higher', own: true, survival: true, marker: ['__crossfire', null] },
  power: { ms: 20000, dir: 'higher', own: true, marker: ['__power', null] },
};
// The newer games plug in from a file each (scripts/e2e-players/<id>.mjs: `game` (a GAMES entry plus
// `sports: { debug, stage }`, optionally `stub: true`), `scoreText(score)`, and the in-page `play`).
// Nothing here changes when a game is added.
const E2E_PLAYERS = {};
for (const file of readdirSync(join(root, 'scripts/e2e-players')).filter((f) => f.endsWith('.mjs')).sort()) {
  const id = file.replace(/\.mjs$/, '');
  const mod = await import(pathToFileURL(join(root, 'scripts/e2e-players', file)).href);
  E2E_PLAYERS[id] = mod;
  GAMES[id] = { marker: [mod.game.sports?.debug, null], ...mod.game };
}
// Games a party with no playlist never draws (parked, or in another pack): left out of the bare-start expectations.
const PARKED = new Set(
  Object.values((await import(pathToFileURL(join(root, 'src/minigames/meta.ts')).href)).MINIGAMES)
    .filter((g) => g.parked || g.pack !== 'sports')
    .map((g) => g.id),
);
const ROLE = { strong: 'good', middling: 'poor', clumsy: 'idle' };
// Lower-wins games where a player who runs out of time scores more than the limit.
const dnfScore = (game, score) => !!GAMES[game].dnf && score > GAMES[game].ms;

async function playRound(phone, probe, round, game) {
  if (!GAMES[game].original) {
    await phone.page.waitForSelector('.game-box canvas', { timeout: 20000 });
    // A page that hangs (a game stuck in a loop) must fail the test, not hang it.
    let timer;
    const hung = new Promise((res) => (timer = setTimeout(() => res({ error: `the page did not finish the round within ${GAMES[game].ms + 25000} ms (hung?)` }), GAMES[game].ms + 25000)));
    const out = await Promise.race([phone.page.evaluate(E2E_PLAYERS[game]?.play ?? botMain, { game, role: ROLE[phone.skill] }), hung]);
    clearTimeout(timer);
    check(!out?.error, `${phone.name} (${ROLE[phone.skill]}) ${game} bot failed: ${out?.error}`);
    return { game, shown: null };
  }
  const live = stillLive(probe, round);
  await phone.page.waitForFunction(() => document.querySelector('.mg-masher-root, .mg-timing-root, .mg-memory-root'), null, { polling: 'raf', timeout: 20000 });
  const seen = await whichGame(phone.page);
  if (seen !== game) fatal(`${phone.name}: expected ${game} on screen in round ${round + 1}, found ${seen}`);
  const shown = await { masher: playMasher, timing: playTiming, memory: playMemory }[game](phone.page, SKILLS[phone.skill], live);
  return { game, shown };
}

// ---------------------------------------------------------------- expectations

// Mirrors formatScore in src/minigames/meta.ts. The test compares what the
// pages print against this, so a change there needs the same change here.
function expectedScoreText(game, score) {
  if (E2E_PLAYERS[game]) return E2E_PLAYERS[game].scoreText(score);
  switch (game) {
    case 'masher': return `${score} taps`;
    case 'timing': return `${score} off target`;
    case 'memory': return `Level ${Math.floor(score / 100)}`;
    case 'tiles':
    case 'beam': return `${(score / 1000).toFixed(1)}s`;
    case 'rail':
    case 'maze':
    case 'vault': return score > GAMES[game].ms ? 'Did not finish' : `${(score / 1000).toFixed(2)}s`;
    case 'slide': return `${score} pts`;
    case 'stack': return Math.floor(score / 100) === 1 ? '1 block' : `${Math.floor(score / 100)} blocks`;
    case 'charge': return `${score} charge`;
    case 'crossfire': return `${(score / 1000).toFixed(1)}s`;
    case 'fuse': {
      const hits = Math.floor(score / 10000);
      return `${hits === 0 ? 'No hits' : hits === 1 ? '1 hit' : `${hits} hits`}, held ${((score % 10000) / 100).toFixed(1)}s`;
    }
    case 'power': return `${score >= 1000 ? 'Won' : score >= 500 ? 'Draw' : 'Lost'}, ${(() => { const t = score >= 1000 ? score - 1000 : score >= 500 ? score - 500 : score; return t === 1 ? '1 tap' : `${t} taps`; })()}`;
    default: return String(score);
  }
}
const ordinal = (n) => {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
};

// The same SVG path the stage draws, from the same library, for the join URL.
function expectedQrPath(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!qr.isDark(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && qr.isDark(r, c)) c++;
      path += `M${start + 4} ${r + 4}h${c - start}v1h-${c - start}z`;
    }
  }
  return path;
}

// ---------------------------------------------------------------- screenshots

let shotCounter = 0;
let shotQueue = Promise.resolve();
// Screenshots run one at a time, so the picture numbers and the montage page do not get mixed up.
function shoot(label, stagePage, phones, montagePage) {
  if (!SHOTS) return Promise.resolve();
  const job = shotQueue.then(() => takeShots(label, stagePage, phones, montagePage));
  shotQueue = job.catch(() => {});
  return job;
}

async function takeShots(label, stagePage, phones, montagePage) {
  const n = String(++shotCounter).padStart(2, '0');
  const dir = SHOTS;
  const files = [];
  await Promise.all(
    [['stage', stagePage], ...phones.map((p, i) => [`phone${i + 1}`, p.page])].map(async ([who, page]) => {
      const file = join(dir, `${n}-${label}-${who}.png`);
      await page.screenshot({ path: file });
      files.push([who, file]);
    }),
  );
  // One picture per beat: stage on the left, the phones beside it.
  files.sort((a, b) => (a[0] > b[0] ? 1 : -1));
  const byWho = Object.fromEntries(files);
  const { readFileSync } = await import('node:fs');
  const uri = (f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`;
  await montagePage.setContent(
    `<body style="margin:0;background:#222;display:flex;gap:8px;align-items:flex-start;padding:8px">
       <img src="${uri(byWho.stage)}" style="width:800px">
       ${phones.map((_, i) => `<img src="${uri(byWho[`phone${i + 1}`])}" style="width:270px">`).join('')}
     </body>`,
  );
  await montagePage.screenshot({ path: join(dir, `${n}-${label}.png`) });
}

// ---------------------------------------------------------------- live checks on the stage

// Samples a newer game's stage object (window[name]) every 400 ms: the last non-empty standings()
// (an array of { id, score }) and whether status() ever returned text. The standings that are
// compared with the server are the ones the kit's board held when the view was taken down
// (window.__sportsStageLast, cleared here); the samples only stand in for a view with no board.
function pollSportsStage(stage, name) {
  const seen = { standings: null, status: false };
  stage.evaluate(() => delete window.__sportsStageLast).catch(() => {});
  const timer = setInterval(async () => {
    const got = await stage
      .evaluate((n) => {
        const o = window[n];
        return o ? { standings: o.standings?.() ?? null, status: o.status?.() ?? '' } : null;
      }, name)
      .catch(() => null);
    if (!got) return;
    if (Array.isArray(got.standings) && got.standings.length > 0) seen.standings = got.standings;
    if (typeof got.status === 'string' && got.status.length > 0) seen.status = true;
  }, 400);
  return { stop: () => (clearInterval(timer), seen) };
}

// At the game's mid time every phone's rivals() (ids, or objects with an id) lists every other player.
async function checkSportsRivals(game, spec, phones, ids) {
  for (const ph of phones) {
    const got = await ph.page.evaluate((n) => window[n]?.rivals?.() ?? null, spec.sports.debug).catch(() => null);
    const listed = Array.isArray(got) ? got.map((x) => (typeof x === 'string' ? x : x?.id)) : null;
    check(!!listed, `${ph.name}: ${spec.sports.debug}.rivals() is not an array`);
    for (const id of ids) if (id !== ph.id && listed) check(listed.includes(id), `${ph.name}: ${spec.sports.debug}.rivals() lacks player ${id} (has ${listed})`);
  }
}

// Samples the stage's live view for the whole round. In a survival game a player whose result
// arrived well before time-up must show OUT there (and the others IN); in any other game
// nobody may show OUT.
async function watchStageLive(stage, probe, round, game, goAt, ms) {
  const survival = !!GAMES[game].survival;
  const sawOut = new Map();     // player name -> first time the stage showed OUT
  const submittedAt = new Map(); // player name -> first time the server listed their result
  const nameOf = (id) => probe.state.players.find((p) => p.id === id)?.name ?? id;
  let countText = '';
  const running = () => probe.state?.beat.round === round && ['countdown', 'live'].includes(probe.state.beat.kind);
  let endedAt = Date.now();
  while (running() && Date.now() < goAt + ms + 400) {
    endedAt = Date.now();
    if (probe.state.beat.kind === 'live') {
      for (const id of probe.state.submitted) if (!submittedAt.has(nameOf(id))) submittedAt.set(nameOf(id), Date.now());
    }
    // The bars (.lane) or, for a game with its own stage view, the view's roster (.as-row).
    const lanes = await stage.$$eval('.live .lane, .live .as-row', (els) =>
      els.map((e) => ({
        name: e.querySelector('.lane-name, .as-name')?.textContent ?? '',
        out: e.classList.contains('out'),
        tag: e.querySelector('.lane-tag, .as-tag')?.textContent ?? null,
      })),
    ).catch(() => []);
    for (const l of lanes) {
      if (l.out && !sawOut.has(l.name)) {
        sawOut.set(l.name, Date.now());
        check(survival, `round ${round + 1} (${game}): stage shows ${l.name} as OUT in a game that is not a survival game`);
        check(l.tag === 'OUT', `round ${round + 1}: ${l.name} is out but the stage tag says ${JSON.stringify(l.tag)}`);
      }
    }
    // (evaluate, not textContent: that would wait up to 30 s for an element that has just left the screen)
    countText = (await stage.evaluate(() => document.querySelector('.live-count')?.textContent ?? '').catch(() => '')) || countText;
    await sleep(150);
  }
  if (!survival) return;
  for (const [name, at] of submittedAt) {
    if (at < goAt + ms - 1000 && endedAt - at > 900) {
      const seen = sawOut.get(name);
      check(seen !== undefined, `round ${round + 1} (${game}): ${name}'s result arrived ${Math.round(goAt + ms - at)} ms before time-up but the stage never showed OUT`);
      if (seen !== undefined) check(seen - at < 1500, `round ${round + 1}: the stage took ${seen - at} ms to show ${name} as OUT`);
    } else if (at >= goAt + ms - 100) {
      check(!sawOut.has(name), `round ${round + 1} (${game}): the stage shows ${name} as OUT although they played to the end`);
    }
  }
  log(`  stage live view: OUT shown for ${[...sawOut.keys()].join(', ') || 'nobody'}; last count "${countText}"`);
}

// ---------------------------------------------------------------- per-round checks for the new games

// Scores by role against the game's scoring direction, and the server's places against the scores.
function checkRanking(game, rows, byRole) {
  const { dir, order } = GAMES[game];
  const better = (a, b) => (dir === 'higher' ? a > b : a < b);
  if (order) {
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        for (const a of order[i]) {
          for (const b of order[j]) {
            check(better(byRole[a].score, byRole[b].score), `${game}: the ${a} player (${byRole[a].score}) should beat the ${b} player (${byRole[b].score}), ${dir}-wins`);
          }
        }
      }
    }
  }
  const all = Object.values(rows);
  for (const x of all) {
    for (const y of all) {
      if (x === y) continue;
      if (better(x.score, y.score)) check(x.place < y.place, `${game}: score ${x.score} should place above ${y.score} (places ${x.place} and ${y.place})`);
      if (x.score === y.score) check(x.place === y.place, `${game}: equal scores ${x.score} should share a place`);
    }
  }
}

// ---------------------------------------------------------------- the game channel

const debugHandle = { tiles: '__tiles', rail: '__rail' };

// What a phone's game currently shows as ghosts (ids and positions), from its debug handle.
const ghostsOf = (ph, game) =>
  ph.page.evaluate((h) => (window[h]?.ghosts?.() ?? []).map((g) => ({ id: g.player.id, x: g.x, y: g.y, alpha: g.alpha })), debugHandle[game]);

// Reads what the stage's view reports through window.__stageView (set by the kit's stage helper).
const stageViewState = (stage) =>
  stage
    .evaluate(() => ({
      avatars: window.__stageView?.avatars() ?? null,
      roster: [...document.querySelectorAll('.live .as-row')].map((r) => ({ id: r.dataset.player, name: r.querySelector('.as-name').textContent, out: r.classList.contains('out') })),
      canvasInk: (() => {
        const c = document.querySelector('.live .as-canvas');
        if (!c || !c.width) return 0;
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4 * 17) if (d[i] > 90 || d[i + 2] > 120) n++; // anything brighter than the dark background
        return n;
      })(),
    }))
    .catch(() => ({ avatars: null, roster: [], canvasInk: 0 }));

// Shortly after go everybody is alive: every phone shows the other two as ghosts, in the
// grid, and the stage view shows all three avatars and nobody out.
async function checkChannelEarly(game, stage, phones, probe) {
  const ids = phones.map((p) => p.id);
  for (const ph of phones) {
    const ghosts = await ghostsOf(ph, game);
    const want = ids.filter((id) => id !== ph.id).sort();
    check(JSON.stringify(ghosts.map((g) => g.id).sort()) === JSON.stringify(want), `${game}: ${ph.name} should see ghosts of ${want}, sees ${JSON.stringify(ghosts.map((g) => g.id))}`);
    for (const g of ghosts) {
      check(g.alpha === 1 && Number.isFinite(g.x) && Number.isFinite(g.y), `${game}: ${ph.name}'s ghost of ${g.id} is not solid and finite: ${JSON.stringify(g)}`);
      if (game === 'tiles') check(g.x >= 10 && g.x <= 350 && g.y >= 98 && g.y <= 578, `${game}: ${ph.name}'s ghost of ${g.id} is outside the grid at ${g.x}, ${g.y}`);
    }
  }
  if (!GAMES[game].stageView) return;
  await stage.waitForFunction(() => window.__stageView?.avatars().every((a) => a.shown), null, { timeout: 3000 }).catch(() => {});
  const v = await stageViewState(stage);
  if (!check(!!v.avatars, `${game}: the stage did not show the game's stage view (no window.__stageView)`)) return;
  check(v.avatars.length === 3 && v.avatars.every((a) => a.shown && !a.out && Number.isFinite(a.x)), `${game}: the stage view should show all three avatars, none out: ${JSON.stringify(v.avatars)}`);
  check(v.roster.length === 3 && v.roster.every((r) => !r.out), `${game}: the stage roster should list three players, none out: ${JSON.stringify(v.roster)}`);
  check(v.canvasInk > 50, `${game}: the stage view's board looks empty (${v.canvasInk} bright samples)`);
}

// At the middle of the round: in Last Tile the idle player has fallen, so their ghost is gone from the
// phones and the stage marks them OUT; the stage is then reloaded, which must bring the view back with
// the fallen player still out. In Rail Rush the ghosts are carts: where they are must match where the
// other phones' carts are.
async function checkChannelMid(game, stage, phones, probe, goAt) {
  if (game === 'rail') {
    const state = await Promise.all(phones.map((ph) => ph.page.evaluate(() => ({ d: window.__rail.race.d, lane: window.__rail.race.lane }))));
    for (let i = 0; i < phones.length; i++) {
      const ghosts = await ghostsOf(phones[i], game);
      check(ghosts.length === 2, `rail: ${phones[i].name} should see two ghost carts, sees ${ghosts.length}`);
      for (const g of ghosts) {
        const j = phones.findIndex((p) => p.id === g.id);
        if (j < 0) continue;
        const rows = g.y / 10;
        // The ghost is drawn 150 ms in the past and the carts move up to 3.3 rows a second.
        check(Math.abs(rows - state[j].d) <= 1.5, `rail: ${phones[i].name}'s ghost of ${phones[j].name} is at row ${rows.toFixed(2)} but that cart is at ${state[j].d.toFixed(2)}`);
        check(Math.abs((g.x - 180) / 108 + 1 - state[j].lane) <= 1.01, `rail: ${phones[i].name}'s ghost of ${phones[j].name} is in track ${((g.x - 180) / 108 + 1).toFixed(2)} but that cart is in ${state[j].lane}`);
      }
    }
    return;
  }
  // Last Tile. Who is out is read from the games themselves, before and after each look at what
  // the phone or the stage shows: a player is judged only if the two readings agree and, for a
  // fall, only once it is a second old (the stage is about 0.3 s behind the phones).
  const read = () => Promise.all(phones.map((ph) => ph.page.evaluate(() => ({ out: window.__tiles.outAt(), t: window.__tiles.t() }))));
  const verdicts = (before, after) =>
    phones.map((_, j) => {
      if (before[j].out === null && after[j].out === null) return 'in';
      if (before[j].out !== null && before[0].t - before[j].out > 1000) return 'out';
      return 'unknown';
    });
  // The idle player falls by about 7.2 s at the latest; wait until that is a second old.
  let first = await read();
  for (let i = 0; i < 12 && !verdicts(first, first).includes('out'); i++) {
    await sleep(300);
    first = await read();
  }
  check(verdicts(first, first).includes('out'), `tiles: nobody had fallen by ${Math.round(first[0].t)} ms, but the idle player stands on a tile that drops within 7.2 s`);
  for (let i = 0; i < phones.length; i++) {
    const before = await read();
    const ghosts = await ghostsOf(phones[i], game);
    const after = await read();
    const v = verdicts(before, after);
    for (let j = 0; j < phones.length; j++) {
      if (i === j) continue;
      const has = ghosts.some((g) => g.id === phones[j].id);
      if (v[j] === 'out') check(!has, `tiles: ${phones[i].name} still sees a ghost of ${phones[j].name}, who has fallen`);
      else if (v[j] === 'in') check(has, `tiles: ${phones[i].name} sees no ghost of ${phones[j].name}, who is still playing`);
    }
  }
  const stageShows = async (when) => {
    await stage.waitForFunction((n) => (window.__stageView?.roster().length ?? 0) === n, phones.length, { timeout: 8000 }).catch(() => {});
    await sleep(1200); // the replay and the first positions after a reload
    const before = await read();
    const view = await stageViewState(stage);
    const after = await read();
    if (!check(!!view.avatars, `tiles: ${when}: the stage shows no Last Tile view`)) return;
    const v = verdicts(before, after);
    for (let j = 0; j < phones.length; j++) {
      const row = view.roster.find((r) => r.id === phones[j].id);
      const av = view.avatars.find((a) => a.id === phones[j].id);
      if (!check(!!row && !!av, `tiles: ${when}: the stage has no entry for ${phones[j].name}`)) continue;
      if (v[j] === 'out') check(row.out && av.out, `tiles: ${when}: the stage should show ${phones[j].name} as out (roster ${row.out}, avatar ${av.out})`);
      else if (v[j] === 'in') check(!row.out && !av.out && av.shown, `tiles: ${when}: the stage should show ${phones[j].name} still in, on the board (roster out ${row.out}, avatar ${JSON.stringify(av)})`);
    }
    check(view.roster.length === phones.length, `tiles: ${when}: the stage roster has ${view.roster.length} rows`);
    check(view.canvasInk > 50, `tiles: ${when}: the stage view's board looks empty`);
    log(`  stage view ${when}: ${view.roster.map((r) => `${r.name} ${r.out ? 'OUT' : 'IN'}`).join(', ')}`);
  };
  await stageShows('before the reload');
  // Reload the stage in the middle of the round. It must come back by itself with the view, the
  // replay of the round so far and the fallen player still out.
  const saved = await stage.evaluate(() => window.__e2e.goSeen.slice());
  await stage.reload();
  await stage.click('.start-btn');
  await stage.waitForSelector('.live .as-wrap', { timeout: 10000 }).catch(() => {});
  await stage.evaluate((g) => window.__e2e.goSeen.push(...g), saved);
  await stageShows('after the reload');
}

// ---------------------------------------------------------------- one party

async function playParty(env, playlist, party) {
  const { stage, phones, probe, montage, origin } = env;
  const results = []; // per round: server results by player name
  const startSpreads = [];
  for (const page of [stage, ...phones.map((p) => p.page)]) await page.evaluate(() => window.__e2e.reset());

  for (let round = 0; round < playlist.length; round++) {
    const label = `${party}r${round + 1}`;
    await probe.waitBeat('intro', round);
    const game = probe.state.beat.game;
    const spec = GAMES[game];
    log(`${party} round ${round + 1}: ${game}`);
    if (round === 0) check(probe.state.playlist.join() === playlist.join(), `server playlist ${probe.state.playlist} is not the requested ${playlist}`);
    check(game === playlist[round], `round ${round + 1} should be ${playlist[round]} but the server is running ${game}`);
    check(probe.state.beat.totalRounds === playlist.length, `intro says ${probe.state.beat.totalRounds} rounds, expected ${playlist.length}`);
    await sleep(1200);
    await shoot(`${label}-${game}-intro`, stage, phones, montage);

    const countdown = await probe.waitBeat('countdown', round);
    const goAt = countdown.beat.goAt;
    // What the checks of the games that talk to each other need to know about the round.
    const rc = { game, round, seed: countdown.beat.seed, goAt, ms: spec.ms, phones, stage, probe, ids: [], stagePre: null };
    if (spec.own) await wave2.installStageRecorder(stage, game);
    check(countdown.beat.durationMs === spec.ms, `${game}: the server gives ${countdown.beat.durationMs} ms, the test expects ${spec.ms}`);
    await sleep(1300);
    await shoot(`${label}-${game}-countdown`, stage, phones, montage);

    // Per phone: play, and note when its result was sent (for the end-of-game shots and the Done card).
    const players = phones.map((ph) => playRound(ph, probe, round, game).then((r) => (ph.rounds[round] = r)));
    let firstEnd = null;
    const endWatchers = phones.map((ph) =>
      ph.page
        .waitForFunction((r) => window.__play.lastResult?.round === r, round, { timeout: spec.ms + 8000, polling: 100 })
        .then(async () => {
          // Survival: the game itself says whether the player went out (read before the game leaves the screen).
          ph.outAt = await ph.page.evaluate(() => window.__tiles?.outAt?.() ?? window.__beam?.outAt?.() ?? null).catch(() => null);
          if (spec.own) ph.facts = await wave2.facts(ph.page, round);
          if (!firstEnd) {
            firstEnd = Date.now();
            if (SHOTS && Date.now() < goAt + spec.ms - 3000) {
              await sleep(600);
              await shoot(`${label}-${game}-end`, stage, phones, montage);
              await sleep(1100);
              await shoot(`${label}-${game}-done`, stage, phones, montage);
            }
          }
        })
        .catch(() => {}),
    );
    const stageWatch = watchStageLive(stage, probe, round, game, goAt, spec.ms);
    // The newer games' generic checks (not for stubs): the stage's standings and header, sampled all round.
    const sportsOn = !!spec.sports && !spec.stub;
    const sportsPoll = sportsOn ? pollSportsStage(stage, spec.sports.stage) : null;

    await probe.waitBeat('live', round);
    rc.ids = probe.state.roundPlayers.slice();
    if (spec.own) {
      await wave2.live(rc);
    } else if (spec.channel) {
      await sleep(Math.max(0, goAt - Date.now()) + 1800);
      await checkChannelEarly(game, stage, phones, probe);
      await sleep(Math.max(0, goAt + (spec.mid ?? 3000) - Date.now()));
      await checkChannelMid(game, stage, phones, probe, goAt);
    } else {
      await sleep(Math.max(0, goAt - Date.now()) + (spec.mid ?? 3000));
    }
    const facts = [];
    if (!spec.original) {
      for (const ph of phones) {
        facts.push(
          await ph.page.evaluate(([g, marker, key]) => {
            const dbg = window[g];
            const canvas = document.querySelector('.game-box canvas');
            const r = canvas?.getBoundingClientRect();
            return {
              present: !!dbg && (!key || key in dbg.state),
              canvas: r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: innerWidth, h: innerHeight } : null,
            };
          }, [spec.marker[0], null, spec.marker[1]]),
        );
      }
      facts.forEach((f, i) => {
        check(f.present, `${phones[i].name}: round ${round + 1} should be ${game} but its debug object is missing`);
        if (f.canvas) check(f.canvas.top >= 0 && f.canvas.bottom <= f.canvas.h + 0.5 && f.canvas.left >= 0 && f.canvas.right <= f.canvas.w + 0.5, `${phones[i].name}: the ${game} canvas sticks out of the screen ${JSON.stringify(f.canvas)}`);
      });
    }
    if (sportsOn) await checkSportsRivals(game, spec, phones, rc.ids);
    await shoot(`${label}-${game}-live`, stage, phones, montage);

    const revealState = await probe.waitBeat('reveal', round, Math.max(60000, spec.ms + 10000)); // Foldover's round is over two minutes
    const revealSeen = Date.now();
    const waiting = new Set();
    const timed = (name, p) => {
      waiting.add(name);
      return p.then((v) => {
        waiting.delete(name);
        if (TRACE) log(`  trace: ${name} done ${Date.now() - revealSeen} ms after the reveal began (server says it began ${revealSeen - revealState.beat.startedAt} ms before)`);
        return v;
      });
    };
    const slow = setInterval(() => log(`  still waiting for ${[...waiting].join(', ')} ${Date.now() - revealSeen} ms after the reveal began`), 3000);
    await Promise.all([...players.map((p, i) => timed(`${phones[i].name} bot`, p)), ...endWatchers.map((p, i) => timed(`${phones[i].name} end watcher`, p)), timed('stage watcher', stageWatch)]);
    clearInterval(slow);
    const reveal = revealState.beat;
    const nameOf = (id) => revealState.players.find((p) => p.id === id).name;
    const serverRows = Object.fromEntries(reveal.results.map((r) => [nameOf(r.playerId), r]));
    results[round] = serverRows;

    // -- start times
    // (A game may call vibrate(60) itself, like Blind Maze on a bump, so take the call nearest goAt.)
    const starts = await Promise.all(
      phones.map((ph) =>
        ph.page.evaluate(([i, orig, at]) => (orig ? window.__e2e.starts[i] : window.__e2e.go.find((g) => Math.abs(g.t - at) < 1500)) ?? null, [round, !!spec.original, goAt]),
      ),
    );
    // The stage can show GO! twice (countdown, then the live flash): take the first one near goAt.
    const goSeen = (await stage.evaluate(() => window.__e2e.goSeen)).find((t) => Math.abs(t - goAt) < 1500) ?? null;
    if (check(starts.every(Boolean), `round ${round + 1}: not every phone started its game (${JSON.stringify(starts)})`)) {
      const ts = starts.map((s) => s.t);
      const spread = Math.max(...ts) - Math.min(...ts);
      startSpreads.push(spread);
      const late = ts.map((t) => t - goAt);
      log(`  start spread across phones ${spread} ms; each phone vs server goAt: ${late.join(', ')} ms; stage GO! vs goAt: ${goSeen === null ? 'n/a' : goSeen - goAt} ms`);
      check(spread <= START_SPREAD_TOLERANCE_MS, `round ${round + 1}: phones started ${spread} ms apart (limit ${START_SPREAD_TOLERANCE_MS})`);
      if (goSeen !== null) {
        const stageSpread = Math.max(Math.abs(goSeen - Math.min(...ts)), Math.abs(goSeen - Math.max(...ts)));
        check(stageSpread <= STAGE_GO_TOLERANCE_MS, `round ${round + 1}: stage GO! and phone starts differ by ${stageSpread} ms`);
      }
      if (spec.original) check(starts.every((s) => s.game === game), `round ${round + 1}: a phone ran the wrong game`);
    }

    // -- one result per phone, matching the game's own display and the server
    for (const ph of phones) {
      const sent = await ph.page.evaluate((r) => window.__e2e.sent.filter((m) => m.round === r), round);
      if (!check(sent.length === 1, `${ph.name} sent ${sent.length} results in round ${round + 1}`)) continue;
      const row = serverRows[ph.name];
      check(row.score === sent[0].score, `${ph.name} round ${round + 1}: server has ${row.score}, phone sent ${sent[0].score}`);
      const lastResult = await ph.page.evaluate(() => window.__play.lastResult);
      check(lastResult?.round === round && lastResult.score === sent[0].score, `${ph.name} round ${round + 1}: __play.lastResult ${JSON.stringify(lastResult)} differs from what was sent`);
      const shown = ph.rounds[round].shown;
      if (game === 'masher') check(shown === sent[0].score, `${ph.name}: masher display ${shown} vs sent ${sent[0].score}`);
      if (game === 'timing' && shown !== null) check(shown === sent[0].score, `${ph.name}: timing display ${shown} vs sent ${sent[0].score}`);
      if (game === 'memory' && shown !== null) check(shown === Math.floor(sent[0].score / 100), `${ph.name}: memory display ${shown} levels vs sent ${sent[0].score}`);
      ph.sentAt = sent[0].t;

      // -- the Done card comes about 1.2 s after the game ended (so its own ending is seen), not before,
      // and only if the round is still running by then.
      const doneSeen = await ph.page.evaluate(() => window.__e2e.doneSeen.slice());
      const stillRunningFor = reveal.startedAt - sent[0].t;
      if (stillRunningFor > 2200) {
        if (check(doneSeen.length === 1, `${ph.name} round ${round + 1}: the Done card should have appeared once (it ran for ${stillRunningFor} ms after the result), saw ${doneSeen.length}`)) {
          const delay = doneSeen[0].t - sent[0].t;
          check(delay >= 1050 && delay <= 1900, `${ph.name} round ${round + 1}: the Done card appeared ${delay} ms after the result was sent (expected about 1200)`);
          check(doneSeen[0].score === expectedScoreText(game, sent[0].score), `${ph.name} round ${round + 1}: the Done card says ${JSON.stringify(doneSeen[0].score)}, expected ${expectedScoreText(game, sent[0].score)}`);
        }
      } else if (stillRunningFor < 900) {
        check(doneSeen.length === 0, `${ph.name} round ${round + 1}: the Done card appeared although the round was over ${stillRunningFor} ms after the result`);
      }
      if (doneSeen.length > 0) await ph.page.evaluate(() => window.__e2e.doneSeen.splice(0));
    }
    check(reveal.results.length === 3, `round ${round + 1}: ${reveal.results.length} results on the server`);
    check(probe.progressMessages > 0, 'stage socket never received live progress');

    // -- the new games: ranking by role, Did not finish, OUT
    if (!spec.original) {
      const byRole = Object.fromEntries(phones.map((ph) => [ROLE[ph.skill], serverRows[ph.name]]));
      const outOf = Object.fromEntries(phones.map((ph) => [ROLE[ph.skill], ph.outAt]));
      checkRanking(game, serverRows, byRole);
      log(`  scores: good ${byRole.good.score}, poor ${byRole.poor.score}, idle ${byRole.idle.score}`);
      if (spec.dnf) {
        check(dnfScore(game, byRole.idle.score), `${game}: the idle player should not finish (${byRole.idle.score})`);
        check(!dnfScore(game, byRole.good.score), `${game}: the good player should finish (${byRole.good.score})`);
        if (game === 'vault') check(dnfScore(game, byRole.poor.score) && byRole.poor.score < byRole.idle.score, `vault: the player who gave up after two tumblers should rank above the idle one with a Did not finish (${byRole.poor.score} vs ${byRole.idle.score})`);
      }
      if (spec.survival && !spec.outFromGame && !spec.own) {
        // Stack: a miss ends the round for that player; a result before time-up is OUT on the stage
        // (checked by watchStageLive). The good player never misses, so it plays to time-up.
        const early = (role) => phones.find((ph) => ROLE[ph.skill] === role).sentAt < goAt + spec.ms - 2000;
        check(!early('good') && !early('idle'), `${game}: the good and the idle player should play to time-up`);
        check(early('poor'), `${game}: the poor player should miss before time-up`);
      }
      if (game === 'tiles') check(byRole.idle.score >= 3000 && byRole.idle.score <= 7500, `tiles: standing on the start tile should end in 3 to 7 s (${byRole.idle.score})`);
      if (spec.survival && spec.outFromGame) {
        check(byRole.good.score === spec.ms, `${game}: the good player should survive the whole round (${byRole.good.score})`);
        for (const role of ['good', 'poor', 'idle']) {
          const score = byRole[role].score;
          const out = outOf[role];
          check((out !== null) === (score < spec.ms), `${game}: the ${role} player scored ${score} but the game says it went out at ${out}`);
          if (out !== null) check(Math.round(out) === score, `${game}: the ${role} player went out at ${out} but sent ${score}`);
        }
      }
      if (game === 'stack') check(byRole.good.score >= 1000, `stack: a perfect-timing player should stack at least 10 blocks (${byRole.good.score})`);
      if (game === 'slide') check(byRole.good.score >= 200, `slide: the best-aimed shots should score at least 200 (${byRole.good.score})`);
      if (game === 'maze') check(byRole.good.score < 8000, `maze: walking the route from memory should take under 8 s (${byRole.good.score})`);
    }

    // -- the newer games: the stage's standings are the server's results, and its header said something
    if (sportsPoll) {
      const seen = sportsPoll.stop();
      check(seen.status, `${game}: the stage view's status() was empty all round`);
      check(Array.isArray(seen.standings) && seen.standings.length > 0, `${game}: the stage's standings() was never non-empty`);
      await stage.waitForFunction(() => Array.isArray(window.__sportsStageLast), null, { timeout: 3000 }).catch(() => {});
      const last = await stage.evaluate(() => window.__sportsStageLast ?? null).catch(() => null);
      const standings = Array.isArray(last) && last.length > 0 ? last : seen.standings;
      for (const r of reveal.results) {
        const row = (standings ?? []).find((x) => x.id === r.playerId);
        check(!!row && row.score === r.score, `${game}: stage standings say ${row ? row.score : 'nothing'} for ${nameOf(r.playerId)}, the server has ${r.score}`);
      }
    }

    // -- the games that talk to each other: what every phone and the stage saw, against the rules over the stream
    if (spec.own) await wave2.after(rc, serverRows, reveal);

    // -- reveal: phones, then stage
    // The phone that submitted last ends the round at once (when everyone
    // is in before the clock runs out): its reveal screen must show its score
    // straight away, so no pause before looking.
    const lastIn = phones.map((ph) => ({ ph, t: ph.sentAt ?? 0 }));
    lastIn.sort((a, b) => b.t - a.t);
    log(`  last to submit: ${lastIn[0].ph.name}; round ended ${Math.round(goAt + countdown.beat.durationMs - reveal.startedAt)} ms before its deadline`);
    for (const ph of [lastIn[0].ph, ...phones.filter((p) => p !== lastIn[0].ph)]) {
      const row = serverRows[ph.name];
      const shown = await ph.page.waitForFunction(() => window.__play.beat === 'reveal', null, { timeout: 5000, polling: 100 }).then(() => true, () => false);
      if (!check(shown, `${ph.name}: the phone never showed the reveal screen in round ${round + 1} (phone beat ${await ph.page.evaluate(() => window.__play.beat).catch(() => 'unresponsive')}, server beat ${probe.state.beat.kind})`)) continue;
      const text = await ph.page.innerText('main');
      check(text.includes(expectedScoreText(game, row.score)), `${ph.name} reveal screen lacks "${expectedScoreText(game, row.score)}": ${JSON.stringify(text)}`);
      if (spec.dnf) check(text.includes('Did not finish') === dnfScore(game, row.score), `${ph.name} reveal screen: "Did not finish" ${text.includes('Did not finish') ? 'shown' : 'missing'} for score ${row.score}`);
    }
    // wait for every row to have been revealed on the stage
    await stage.waitForFunction((n) => document.querySelectorAll('.reveal .row').length === n, 3, { timeout: 15000 }).catch(() => {});
    await sleep(700);
    const stageRows = await stage.$$eval('.reveal .row', (rows) =>
      rows.map((r) => ({
        name: r.querySelector('.row-name').textContent.replace('👑', '').trim(),
        place: Number(r.querySelector('.place').textContent),
        score: r.querySelector('.row-score').textContent,
        points: r.querySelector('.row-points').textContent,
      })),
    );
    check(stageRows.length === 3, `round ${round + 1}: stage reveal shows ${stageRows.length} rows`);
    for (const s of stageRows) {
      const row = serverRows[s.name];
      if (!check(!!row, `stage reveal shows unknown player ${s.name}`)) continue;
      check(s.score === expectedScoreText(game, row.score), `round ${round + 1} stage reveal ${s.name}: "${s.score}" vs server ${row.score}`);
      check(s.place === row.place, `round ${round + 1} stage reveal ${s.name}: place ${s.place} vs server ${row.place}`);
      check(s.points === `+${row.points}`, `round ${round + 1} stage reveal ${s.name}: ${s.points} vs server +${row.points}`);
    }
    await shoot(`${label}-${game}-reveal`, stage, phones, montage);

    // -- standings
    const standState = await probe.waitBeat('standings', round);
    const standings = standState.beat.standings;
    const total = Object.fromEntries(standings.map((s) => [nameOf(s.playerId), s]));
    await sleep(4300); // the stage moves rows and counts points up over ~3 s
    const stageBoard = await stage.$$eval('.standings .board .row', (rows) =>
      rows.map((r) => ({ name: r.querySelector('.row-name').textContent.trim(), place: Number(r.querySelector('.place').textContent), total: Number(r.querySelector('.row-total').textContent) })),
    );
    check(stageBoard.length === 3, `round ${round + 1}: stage standings has ${stageBoard.length} rows`);
    for (const s of stageBoard) {
      const t = total[s.name];
      check(t && s.total === t.score && s.place === t.rank, `round ${round + 1} stage standings ${s.name}: rank ${s.place} total ${s.total} vs server ${t?.rank}/${t?.score}`);
    }
    for (const ph of phones) {
      const t = total[ph.name];
      const text = await ph.page.innerText('main');
      check(text.includes(`You're ${ordinal(t.rank)}`) && text.includes(`${t.score} point`), `${ph.name} standings: expected "${ordinal(t.rank)}" and ${t.score} points, got ${JSON.stringify(text)}`);
      // totals add up: previous total + this round's points
      const previous = round === 0 ? 0 : results.slice(0, round).reduce((a, r) => a + r[ph.name].points, 0);
      check(t.score === previous + serverRows[ph.name].points, `${ph.name}: total ${t.score} != ${previous} + ${serverRows[ph.name].points}`);
      const serverTotal = standState.players.find((p) => p.name === ph.name).score;
      check(serverTotal === t.score, `${ph.name}: player score ${serverTotal} vs standings ${t.score}`);
    }
    await shoot(`${label}-${game}-standings`, stage, phones, montage);
  }

  // ---- finale
  const finaleState = await probe.waitBeat('finale');
  await sleep(6500);
  const finalRows = Object.fromEntries(finaleState.beat.standings.map((s) => [finaleState.players.find((p) => p.id === s.playerId).name, s]));
  const stageFinale = await stage.$$eval('.finale .full-list .mini', (rows) =>
    rows.map((r) => ({ name: r.querySelector('.row-name').textContent.trim(), place: Number(r.querySelector('.place').textContent), total: Number(r.querySelector('.row-total').textContent) })),
  );
  check(stageFinale.length === 3, `stage finale list has ${stageFinale.length} rows`);
  for (const s of stageFinale) {
    const t = finalRows[s.name];
    check(t && s.total === t.score && s.place === t.rank, `stage finale ${s.name}: rank ${s.place} total ${s.total} vs server ${t?.rank}/${t?.score}`);
  }
  const champion = Object.entries(finalRows).filter(([, s]) => s.rank === 1).map(([n]) => n);
  const title = await stage.innerText('.finale-title');
  check(champion.every((n) => title.includes(n)), `stage finale title "${title}" does not name the champion ${champion}`);
  for (const ph of phones) {
    const t = finalRows[ph.name];
    const text = await ph.page.innerText('main');
    check(text.includes(t.rank === 1 ? 'Champion!' : `You finished ${ordinal(t.rank)}`) && text.includes(`${t.score} point`), `${ph.name} finale: expected rank ${t.rank} and ${t.score} points, got ${JSON.stringify(text)}`);
  }
  await shoot(`${party}-finale`, stage, phones, montage);

  // ---- back to the lobby
  await phones[0].page.tap('text=Lobby');
  await probe.waitBeat('lobby');
  check(probe.state.players.every((p) => p.score === 0) && probe.state.players.length === 3, 'the Lobby button should return to a lobby with all three players on 0 points');
  await stage.waitForFunction(() => document.querySelector('.lobby'), null, { timeout: 5000 });
  for (const ph of phones) await ph.page.waitForFunction(() => window.__play.beat === 'lobby', null, { timeout: 5000 });
  await sleep(600);
  await shoot(`${party}-lobby-again`, stage, phones, montage);
  return startSpreads;
}

// The host's Start button asks for whatever ?playlist= the address has (or nothing, if it has none).
async function setPlaylistParam(page, playlist) {
  await page.evaluate((list) => {
    const url = new URL(location.href);
    if (list) url.searchParams.set('playlist', list);
    else url.searchParams.delete('playlist');
    history.replaceState(null, '', url);
  }, playlist ? playlist.join(',') : null);
}

// ---------------------------------------------------------------- main

async function main() {
  const { chromium } = require('playwright');

  log('building');
  const build = spawnSync('npm', ['run', 'build'], { cwd: root, encoding: 'utf8' });
  if (build.status !== 0) fatal(`build failed:\n${build.stdout}\n${build.stderr}`);

  const port = Number(option('--port') ?? (await freePort()));
  const inspectorPort = await freePort();
  const lan = LAN ? lanAddress() : null;
  if (LAN && !lan) fatal('--lan needs a non-loopback IPv4 address and this machine has none');
  const hostName = lan ?? '127.0.0.1';
  const origin = `http://${hostName}:${port}`;
  log(`starting wrangler dev on ${lan ? '0.0.0.0' : '127.0.0.1'}:${port}, pages use ${origin}`);
  await startServer(port, inspectorPort, lan ? '0.0.0.0' : '127.0.0.1');

  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  wave2 = createWave2({ check, log, sleep, logic: await loadLogic() });
  // Go direct: some environments set an HTTPS_PROXY that Chromium applies to ws:// too,
  // and the proxy refuses WebSocket upgrades to the machine's own LAN address.
  const browser = await chromium.launch({ args: ['--proxy-server=direct://', '--proxy-bypass-list=*'] });
  const errors = [];
  let probe = null;
  try {
    // ---- stage
    const stageCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const stage = await stageCtx.newPage();
    await stage.addInitScript(INSTRUMENT);
    watchErrors(stage, 'stage', errors);
    // The announcer: recorded clips that reach the speakers, and never the browser's own voice.
    const voice = { clips: 0, robot: [] };
    await stage.exposeFunction('__heard', (robot) => void (robot ? voice.robot.push(robot) : voice.clips++));
    await stage.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...a) {
        if (this.context.state === 'running' && this.buffer?.numberOfChannels === 1 && this.buffer.duration !== 0.5) window.__heard('');
        return start.apply(this, a);
      };
      if (window.speechSynthesis) speechSynthesis.speak = (u) => window.__heard(u.text);
    });
    await stage.goto(`${origin}/stage`);
    check(await stage.evaluate(() => window.isSecureContext) === !LAN, `stage isSecureContext should be ${!LAN}`);
    await stage.click('.start-btn');
    await stage.waitForSelector('.qr-card', { timeout: 15000 });
    const code = await stage.evaluate(() => window.__room);
    check(/^[A-Z]{4}$/.test(code ?? ''), `stage room code looks wrong: ${code}`);
    const joinUrl = await stage.getAttribute('.qr-card', 'data-join-url');
    check(joinUrl === `${origin}/?room=${code}`, `QR join URL is ${joinUrl}, expected ${origin}/?room=${code}`);
    const qrD = await stage.getAttribute('.qr-card path', 'd');
    check(qrD === expectedQrPath(joinUrl), 'the QR drawn on the stage does not encode its join URL');
    log(`room ${code}, join URL ${joinUrl}`);
    probe = openProbe(origin, code);

    // ---- phones
    const montage = SHOTS ? await (await browser.newContext({ viewport: { width: 1700, height: 620 } })).newPage() : null;
    const phones = [];
    for (const [name, skill] of [['Mum', 'strong'], ['Dad', 'middling'], ['Gran', 'clumsy']]) {
      const ctx = await browser.newContext({ viewport: { width: PHONE[0], height: PHONE[1] }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      await page.addInitScript(INSTRUMENT);
      await page.addInitScript(installTouch);
      watchErrors(page, name, errors);
      await page.goto(joinUrl);
      check(await page.evaluate(() => window.isSecureContext) === !LAN, `${name} isSecureContext should be ${!LAN}`);
      await page.fill('input[name=name]', name);
      await page.tap('button[type=submit]');
      await page.waitForFunction(() => window.__play?.playerId && window.__play.beat === 'lobby', null, { timeout: 15000 });
      phones.push({ name, skill, page, id: await page.evaluate(() => window.__play.playerId), rounds: [] });
    }
    await probe.waitFor((s) => s.players.length === 3 && s.players.every((p) => p.connected), 'three players in the lobby');
    const byName = Object.fromEntries(probe.state.players.map((p) => [p.name, p]));
    for (const ph of phones) check(byName[ph.name]?.id === ph.id, `${ph.name}: phone thinks it is ${ph.id}, server says ${byName[ph.name]?.id}`);
    check(probe.state.players[0].isHost && probe.state.players[0].name === 'Mum', 'first joiner should be the host');
    await stage.waitForFunction(() => document.querySelectorAll('.chip').length === 3, null, { timeout: 5000 });
    check((await stage.locator('.lobby .chip-name').allTextContents()).join() === 'Mum,Dad,Gran', 'stage lobby does not list the three players in join order');
    // Gran picks a free character other than her default (the first free one, curler): the stage must show it.
    await phones[2].page.tap('.character[aria-label^="Hoops,"]');
    await stage.waitForSelector('.lobby .chip[data-character=hoops] .chip-name', { timeout: 5000 }).catch(() => {});
    check((await stage.locator('.lobby .chip[data-character=hoops] .chip-name').allTextContents()).join() === 'Gran', 'stage lobby does not show Gran as the hoops character after she picked it');
    // The second tab of the picker: Dad picks an animal and, unless --cast says otherwise, that is what he plays as.
    const cast = option('--cast')?.split(',') ?? [];
    for (const [i, ph] of phones.slice(1).entries()) { // the host is still choosing the games
      const id = cast[i] ?? (i === 0 ? 'panda' : null);
      if (!id) continue;
      for (const tab of await ph.page.locator('.pages .page').all()) {
        await tab.tap();
        const cell = ph.page.locator(`.character[aria-label^="${id[0].toUpperCase()}${id.slice(1)},"]`);
        if (await cell.count()) {
          await cell.tap();
          break;
        }
      }
      const ok = await stage.waitForSelector(`.lobby .chip[data-character=${id}] .chip-name`, { timeout: 5000 }).then((el) => el.textContent()).catch(() => null);
      check(ok === ph.name, `stage lobby does not show ${ph.name} as ${id} after picking it on the phone`);
    }
    await sleep(600);
    const env = { stage, phones, probe, montage, origin };
    await shoot('lobby', stage, phones, montage);

    // ---- the host's menu: the choice reaches the server and the TV, and only the host has it
    const host = phones[0].page;
    check((await phones[1].page.locator('.choose').count()) === 0, 'a guest should not have the button that chooses the games');
    check(probe.state.setup.games.length === 0, 'a new room should have no games chosen');
    check((await stage.textContent('.waiting')).replace(/\s/g, '') === 'Mumischoosingthegames', 'the stage should say the host is choosing the games');
    check(await host.locator('.characters').count() === 0 && await host.locator('.party-packs').count() === 1, 'the host should choose the games before a character');
    check(await phones[1].page.locator('.characters').count() === 1, 'a guest should go straight to the characters');
    check(await host.locator('.btn.main:disabled').count() === 1, 'the menu should not start a party before a game is chosen');
    await host.tap('.pack-main[aria-label="Sports"]');
    await host.tap('[aria-label="8 rounds"]');
    for (const pack of ['Sports', 'Drawing', 'Imposter', 'Quiz', 'Animals', 'Cooking']) check((await host.locator(`.pack-main[aria-label="${pack}"]`).count()) === 1, `the ${pack} pack is not on the host's menu`);
    await host.tap('[aria-label="Sports games"]');
    await host.tap('.game-row[aria-label="Curling"]');
    await probe.waitFor((s) => s.setup.rounds === 8 && s.setup.games.length === 7 && !s.setup.games.includes('curling'), 'the host to choose 8 rounds without Curling');
    await stage.waitForFunction(() => document.querySelector('.lobby-setup')?.textContent === '8 rounds, 7 games', null, { timeout: 5000 });
    await shoot('menu', stage, phones, montage);
    await host.tap('.pack-main[aria-label="Sports"]'); // some of the pack: all of it
    await host.tap('.pack-main[aria-label="Sports"]'); // all: none
    await probe.waitFor((s) => s.setup.games.length === 0, 'the host to switch the whole pack off');
    check(await host.locator('.btn.main:disabled').count() === 1, 'the start button should be off with no games chosen');
    await host.tap('.pack-main[aria-label="Sports"]');
    await host.tap('[aria-label="5 rounds"]');
    await probe.waitFor((s) => s.setup.rounds === 5 && s.setup.games.length === 8, 'the host to go back to 5 rounds of Sports');
    await host.tap('text=Next');
    await host.waitForSelector('.characters', { timeout: 5000 });
    await host.tap('.choose');
    await host.tap('text=Done');
    await host.waitForSelector('.characters', { timeout: 5000 });

    // ---- party 1 (and with --all, party 2): explicit playlists, the host starts from their phone
    const parties = [['p1', ['masher', 'timing', 'memory', 'tiles', 'rail']]];
    if (ALL) {
      parties.push(['p2', ['beam', 'slide', 'stack', 'maze', 'vault', 'charge']]);
      parties.push(['p3', ['fuse', 'crossfire', 'power']]);
    }
    if (option('--games')) {
      // A quick run of chosen games only, for looking at one game: --games beam,stack
      parties.length = 0;
      parties.push(['p1', option('--games').split(',')]);
    }
    const startSpreads = [];
    for (const [party, playlist] of parties) {
      await setPlaylistParam(phones[0].page, playlist);
      await phones[0].page.tap('text=Start the game');
      startSpreads.push(...(await playParty(env, playlist, party)));
    }

    // ---- random playlist: a bare start picks five distinct known games, preferring ones not just played
    await setPlaylistParam(phones[0].page, null);
    await phones[0].page.tap('text=Start the game');
    await probe.waitBeat('intro', 0);
    const picked = probe.state.playlist;
    log(`random playlist: ${picked.join(', ')}`);
    check(picked.length === 5, `a bare start should pick 5 games, got ${picked.length}`);
    check(new Set(picked).size === picked.length, `a bare start picked a game twice: ${picked}`);
    check(picked.every((g) => Object.hasOwn(GAMES, g)), `a bare start picked an unknown game: ${picked}`);
    const lastParty = parties[parties.length - 1][1];
    const fresh = Object.keys(GAMES).filter((g) => !lastParty.includes(g) && !PARKED.has(g));
    if (fresh.length >= 5) check(picked.every((g) => fresh.includes(g)), `a bare start repeated a game from the party just played (${lastParty}): ${picked}`);
    else check(fresh.every((g) => picked.includes(g)), `a bare start should use every game the last party skipped (${fresh}): ${picked}`);
    await phones[0].page.waitForFunction(() => document.querySelector('.eyebrow')?.textContent?.startsWith('Round 1 of 5'), null, { timeout: 5000 });
    await stage.waitForFunction(() => document.querySelector('.intro .pill')?.textContent?.startsWith('Round 1 of 5'), null, { timeout: 5000 });

    // ---- the host's controls: skip from the intro, skip from a game in play, end with nothing scored
    check((await phones[1].page.locator('.host-tab').count()) === 0, 'a guest should not have the host controls');
    const hostTap = async (label) => { await phones[0].page.tap('.host-tab button'); await phones[0].page.tap(`text=${label}`); };
    await hostTap('Skip this game');
    await probe.waitBeat('intro', 1);
    await probe.waitBeat('live', 1);
    await phones[0].page.waitForFunction(() => document.querySelector('.game-box')?.childElementCount > 0, null, { timeout: 5000 });
    await sleep(500);
    await shoot('host-tab', stage, phones, montage);
    await hostTap('Skip this game');
    await probe.waitBeat('intro', 2);
    for (const ph of phones) await ph.page.waitForFunction(() => document.querySelector('.eyebrow')?.textContent?.startsWith('Round 3 of 5') && !document.querySelector('.host-sheet'), null, { timeout: 5000 });
    await hostTap('End the party');
    await shoot('host-sheet', stage, phones, montage);
    await phones[0].page.tap('text=Tap again to end');
    await probe.waitBeat('lobby');

    const rounds = parties.reduce((n, [, games]) => n + games.length, 0);
    check(voice.clips >= rounds * 3, `the announcer played only ${voice.clips} clips in ${rounds} rounds`);
    check(voice.robot.length === 0, `these lines have no recording (npm run voice): ${voice.robot.join(' | ')}`);
    log(`the announcer played ${voice.clips} recorded clips`);

    // ---- no errors anywhere
    check(errors.length === 0, `browser errors:\n  ${errors.join('\n  ')}`);

    if (startSpreads.length) log(`start spread per round (ms): ${startSpreads.join(', ')}; worst ${Math.max(...startSpreads)}`);
  } finally {
    probe?.close();
    await browser.close().catch(() => {});
  }
}

// A hung page or server must end the run with a failure, not leave it waiting forever.
const WATCHDOG_MIN = ALL ? 35 : 20;
const watchdog = setTimeout(() => {
  console.error(`\n[e2e] FAILED: still running after ${WATCHDOG_MIN} minutes, giving up`);
  for (const f of failures) console.error(`  - ${f}`);
  stopServer();
  setTimeout(() => process.exit(1), 500);
}, WATCHDOG_MIN * 60 * 1000);
watchdog.unref();

let exitCode = 0;
try {
  await main();
  if (failures.length) {
    console.error(`\n[e2e] FAILED with ${failures.length} problem(s):`);
    for (const f of failures) console.error(`  - ${f}`);
    exitCode = 1;
  } else {
    log('PASS');
  }
} catch (err) {
  console.error(`\n[e2e] FAILED: ${err?.stack ?? err}`);
  if (failures.length) for (const f of failures) console.error(`  - ${f}`);
  if (server) console.error(`\n--- wrangler output ---\n${server.output.join('').slice(-3000)}`);
  exitCode = 1;
} finally {
  stopServer();
}
setTimeout(() => process.exit(exitCode), 500);
