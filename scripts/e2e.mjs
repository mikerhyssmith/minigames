// Production-style end-to-end test: builds the clients, serves the BUILT assets
// from `wrangler dev`, then plays a whole party with one stage page and three
// phone pages (separate browser contexts, touch input).
//
//   npm run e2e                      loopback origin (http://127.0.0.1:PORT)
//   npm run e2e -- --lan             same, through the machine's LAN IP (not a secure context)
//   npm run e2e -- --shots DIR       also save screenshots (and side-by-side montages) per beat
//   npm run e2e -- --port 8799       choose the port instead of a free one
//
// Playwright is not a dependency of the project: it is taken from the global install.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import qrcode from 'qrcode-generator';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------- arguments

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const SHOTS = option('--shots') ? resolve(option('--shots')) : null;
const LAN = flag('--lan');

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

async function startServer(port, inspectorPort, host) {
  const persist = mkdtempSync(join(tmpdir(), 'minigames-e2e-'));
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
  const probe = { state: null, history: [], waiters: [], progressMessages: 0 };
  ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', role: 'stage' }));
  ws.onmessage = (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.type === 'progress') probe.progressMessages++;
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
  probe.waitBeat = (kind, round) =>
    probe.waitFor((s) => s.beat.kind === kind && (round === undefined || s.beat.round === round), `${kind}${round === undefined ? '' : ` of round ${round + 1}`}`);
  return probe;
}

// ---------------------------------------------------------------- page instrumentation

// Runs in every page before its own scripts.
const INSTRUMENT = () => {
  window.__e2e = { starts: [], sent: [], shown: [], goSeen: [] };
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (data) {
    try {
      const m = JSON.parse(data);
      if (m.type === 'result') window.__e2e.sent.push({ round: m.round, score: m.score, t: Date.now() });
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
          if (n.nodeType === 1 && (n.matches?.('.giant.go, .go-flash') || n.querySelector?.('.giant.go, .go-flash'))) window.__e2e.goSeen.push(Date.now());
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

async function playRound(phone, probe, round) {
  const live = stillLive(probe, round);
  await phone.page.waitForFunction(() => document.querySelector('.mg-masher-root, .mg-timing-root, .mg-memory-root'), null, { polling: 'raf', timeout: 20000 });
  const game = await whichGame(phone.page);
  const play = { masher: playMasher, timing: playTiming, memory: playMemory }[game];
  if (!play) fatal(`${phone.name}: no game on screen in round ${round + 1}`);
  const shown = await play(phone.page, SKILLS[phone.skill], live);
  return { game, shown };
}

// ---------------------------------------------------------------- expectations

// Mirrors formatScore in src/minigames/meta.ts. The test compares what the
// pages print against this, so a change there needs the same change here.
function expectedScoreText(game, score) {
  if (game === 'masher') return `${score} taps`;
  if (game === 'timing') return `${score} off target`;
  if (game === 'memory') return `Level ${Math.floor(score / 100)}`;
  return String(score);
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
async function shoot(label, stagePage, phones, montagePage) {
  if (!SHOTS) return;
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
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      await page.addInitScript(INSTRUMENT);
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
    await sleep(600);
    await shoot('lobby', stage, phones, montage);

    // The host starts from their phone.
    await phones[0].page.tap('text=Start the game');

    const results = []; // per round: server results by player name
    const startSpreads = [];

    for (let round = 0; round < 3; round++) {
      const label = `r${round + 1}`;
      await probe.waitBeat('intro', round);
      const game = probe.state.beat.game;
      log(`round ${round + 1}: ${game}`);
      await sleep(1200);
      await shoot(`${label}-intro`, stage, phones, montage);

      const countdown = await probe.waitBeat('countdown', round);
      const goAt = countdown.beat.goAt;
      await sleep(1300);
      await shoot(`${label}-countdown`, stage, phones, montage);

      const players = phones.map((ph) => playRound(ph, probe, round).then((r) => (ph.rounds[round] = r)));
      await probe.waitBeat('live', round);
      await sleep(Math.max(0, goAt - Date.now()) + 3000);
      await shoot(`${label}-live`, stage, phones, montage);

      const revealState = await probe.waitBeat('reveal', round);
      await Promise.all(players);
      const reveal = revealState.beat;
      const nameOf = (id) => revealState.players.find((p) => p.id === id).name;
      const serverRows = Object.fromEntries(reveal.results.map((r) => [nameOf(r.playerId), r]));
      results[round] = serverRows;

      // -- start times
      const starts = await Promise.all(phones.map((ph) => ph.page.evaluate((i) => window.__e2e.starts[i] ?? null, round)));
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
        check(starts.every((s) => s.game === game), `round ${round + 1}: a phone ran the wrong game`);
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
      }
      check(reveal.results.length === 3, `round ${round + 1}: ${reveal.results.length} results on the server`);
      check(probe.progressMessages > 0, 'stage socket never received live progress');

      // -- reveal: phones, then stage
      // The phone that submitted last ends the round at once (when everyone
      // is in before the clock runs out): its reveal screen must show its score
      // straight away, so no pause before looking.
      const lastIn = await Promise.all(phones.map(async (ph) => ({ ph, t: await ph.page.evaluate((r) => window.__e2e.sent.find((m) => m.round === r)?.t ?? 0, round) })));
      lastIn.sort((a, b) => b.t - a.t);
      log(`  last to submit: ${lastIn[0].ph.name}; round ended ${Math.round(goAt + countdown.beat.durationMs - reveal.startedAt)} ms before its deadline`);
      for (const ph of [lastIn[0].ph, ...phones.filter((p) => p !== lastIn[0].ph)]) {
        const row = serverRows[ph.name];
        await ph.page.waitForFunction(() => window.__play.beat === 'reveal', null, { timeout: 5000 });
        const text = await ph.page.innerText('main');
        check(text.includes(expectedScoreText(game, row.score)), `${ph.name} reveal screen lacks "${expectedScoreText(game, row.score)}": ${JSON.stringify(text)}`);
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
      await shoot(`${label}-reveal`, stage, phones, montage);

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
      await shoot(`${label}-standings`, stage, phones, montage);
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
    await shoot('finale', stage, phones, montage);

    // ---- play again
    await phones[0].page.tap('text=Play again');
    await probe.waitBeat('lobby');
    check(probe.state.players.every((p) => p.score === 0) && probe.state.players.length === 3, 'play again should return to a lobby with all three players on 0 points');
    await stage.waitForFunction(() => document.querySelector('.lobby'), null, { timeout: 5000 });
    for (const ph of phones) await ph.page.waitForFunction(() => window.__play.beat === 'lobby', null, { timeout: 5000 });
    await sleep(600);
    await shoot('lobby-again', stage, phones, montage);

    // ---- no errors anywhere
    check(errors.length === 0, `browser errors:\n  ${errors.join('\n  ')}`);

    if (startSpreads.length) log(`start spread per round (ms): ${startSpreads.join(', ')}; worst ${Math.max(...startSpreads)}`);
  } finally {
    probe?.close();
    await browser.close().catch(() => {});
  }
}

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
