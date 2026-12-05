// Network benchmark: one room, a stage and N phones over a SIMULATED network, one live round,
// and the numbers that decide how the game feels and what it costs. Each phone is a worker
// thread running the real client code (scripts/netbench-client.mjs) against the real Worker
// and Durable Object in `wrangler dev` on this machine.
//
//   node scripts/netbench.mjs                       12 phones + stage, profile "mixed", one round
//   node scripts/netbench.mjs --profile wifi        every link the same profile (see PROFILES)
//   node scripts/netbench.mjs --players 6 --runs 3  fewer phones, three rounds pooled
//   node scripts/netbench.mjs --lobby 45                 sit 45 s in the lobby first (clock sync has longer)
//   node scripts/netbench.mjs --drop                one phone loses its socket mid-round (the close is seen)
//   node scripts/netbench.mjs --blackhole           one phone's path dies silently mid-round (nothing is seen)
//   node scripts/netbench.mjs --url http://127.0.0.1:8787   use a running server (no CPU figure)
//   node scripts/netbench.mjs --json out.json       also write the raw summary
//
// What it does NOT show: real radio behaviour (wifi power save, cellular wake-up, bufferbloat),
// real phone CPUs and browsers, Cloudflare's edge or a tunnel, or a server far from the players.
// The latency, jitter and loss are injected per message by the client wrapper, so they are a
// model of a network, not a network. Server CPU is workerd's own process time on this machine,
// which includes the local runtime's overhead; use it to compare changes, not as a bill.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const flag = (n) => args.includes(n);

// Invented but plausible numbers, not measurements. up/down: one-way base delay in ms. jitter: mean
// of the exponential queueing delay, which changes every 30 ms or so. stallsPerS: how often the
// stream stalls for about two round trips (a lost packet that TCP retransmits).
export const PROFILES = {
  lan: { up: 0, down: 0, jitter: 0, stallsPerS: 0 },            // the floor: this machine only
  wifi: { up: 25, down: 25, jitter: 8, stallsPerS: 0.2 },       // home wifi to a nearby edge or tunnel
  mobile: { up: 45, down: 40, jitter: 25, stallsPerS: 0.4 },    // 4G with some cross traffic
  asym: { up: 70, down: 20, jitter: 5, stallsPerS: 0 },         // slow uplink: worst case for clock sync
  bad: { up: 60, down: 60, jitter: 60, stallsPerS: 0.5 },         // congested wifi far from the router
};

const PROFILE = opt('--profile', 'mixed');
const PLAYERS = Number(opt('--players', '12'));
const RUNS = Number(opt('--runs', '1'));
const GAME = opt('--game', 'tiles');
const DROP = flag('--drop') ? 'drop' : flag('--blackhole') ? 'blackhole' : null;
const JSON_OUT = opt('--json');
const QUIET = flag('--quiet');
const LOBBY_MS = Number(opt('--lobby', '1.5')) * 1000; // how long everyone sits in the lobby before the host starts

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => !QUIET && console.log('[netbench]', ...a);

// "mixed": what a family room looks like: most phones on wifi, a few on mobile data, one poor link.
function linkFor(i) {
  if (PROFILE !== 'mixed') return PROFILES[PROFILE] ?? fail(`unknown profile ${PROFILE}`);
  if (i === 0) return PROFILES.wifi; // the stage laptop
  const k = i % 4;
  return k === 1 || k === 2 ? PROFILES.wifi : k === 3 ? PROFILES.mobile : PROFILES.bad;
}

function fail(msg) {
  console.error(`[netbench] ${msg}`);
  process.exit(1);
}

function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.once('error', rej);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
  });
}

let server = null;
async function startServer() {
  if (!existsSync(join(root, 'dist/index.html'))) {
    log('building client (dist is missing)');
    const b = spawnSync('npm', ['run', 'build'], { cwd: root, encoding: 'utf8' });
    if (b.status !== 0) fail(b.stdout + b.stderr);
  }
  const port = await freePort();
  const inspector = await freePort();
  const persist = mkdtempSync(join(tmpdir(), 'netbench-'));
  const child = spawn(
    join(root, 'node_modules/.bin/wrangler'),
    ['dev', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(inspector), '--persist-to', persist, '--show-interactive-dev-session=false'],
    { cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1' } },
  );
  const output = [];
  child.stdout.on('data', (d) => output.push(String(d)));
  child.stderr.on('data', (d) => output.push(String(d)));
  server = { child, persist, output };
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/stage`);
      if (r.ok) return `http://127.0.0.1:${port}`;
    } catch {}
    await sleep(500);
  }
  fail(`wrangler dev did not start:\n${output.join('')}`);
}

function stopServer() {
  if (!server) return;
  try {
    process.kill(-server.child.pid, 'SIGTERM');
  } catch {}
  rmSync(server.persist, { recursive: true, force: true });
  server = null;
}

// workerd's CPU time (user + system), in ms, from /proc. Linux only.
function workerdCpuMs() {
  if (!server) return null;
  const r = spawnSync('ps', ['-o', 'pid=,comm=', '-g', String(server.child.pid)], { encoding: 'utf8' });
  let ticks = 0;
  let found = false;
  for (const line of r.stdout.split('\n')) {
    const [pid, comm] = line.trim().split(/\s+/);
    if (comm !== 'workerd') continue;
    try {
      const f = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
      ticks += Number(f[11]) + Number(f[12]);
      found = true;
    } catch {}
  }
  return found ? ticks * 10 : null; // USER_HZ = 100
}

function spawnClient(data) {
  const w = new Worker(new URL('./netbench-client.mjs', import.meta.url), { workerData: data });
  const listeners = new Set();
  w.on('message', (msg) => listeners.forEach((l) => l(msg)));
  w.on('error', (e) => console.error('[netbench] worker error', e));
  return {
    w,
    send: (msg) => w.postMessage(msg),
    wait: (type, ms = 60000) =>
      new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error(`timeout waiting for ${type}`)), ms);
        const l = (msg) => {
          if (msg.type === type) {
            clearTimeout(t);
            listeners.delete(l);
            res(msg);
          }
        };
        listeners.add(l);
      }),
  };
}

async function oneRound(base, run) {
  const res = await fetch(`${base}/api/rooms`, { method: 'POST' });
  if (!res.ok) fail(`room create: ${res.status}`);
  const { code } = await res.json();
  const url = `${base.replace(/^http/, 'ws')}/api/rooms/${code}/ws`;
  const common = (i, role) => ({
    url,
    role,
    link: linkFor(i),
    skewMs: Math.round((Math.random() - 0.5) * 4000),
    seed: (run * 1000 + i * 7919) >>> 0,
  });
  const stage = spawnClient(common(0, 'stage'));
  await stage.wait('joined');
  const phones = [];
  for (let i = 1; i <= PLAYERS; i++) {
    const c = spawnClient({ ...common(i, 'player'), name: `P${i}`, token: `netbench-${run}-${i}-${Math.random().toString(36).slice(2)}` });
    phones.push(c);
    if (i === 1) await c.wait('joined'); // the first player is the host
  }
  await Promise.all(phones.slice(1).map((c) => c.wait('joined')));
  await sleep(LOBBY_MS); // a real lobby lasts a minute or two; --lobby to model that
  const metrics = [stage, ...phones].map((c) => c.wait('metrics', 90000));
  phones[0].send({ type: 'start', playlist: [GAME] });
  const round = await phones[0].wait('round');
  const goAt = round.goAt;
  await sleep(Math.max(0, goAt + 2000 - Date.now()));
  const cpu0 = workerdCpuMs();
  const t0 = Date.now();
  if (DROP) {
    await sleep(10000);
    phones[phones.length - 1].send({ type: DROP });
  }
  await sleep(Math.max(0, goAt + round.durationMs - 1000 - Date.now()));
  const cpu1 = workerdCpuMs();
  const cpuWindow = Date.now() - t0;
  const all = (await Promise.all(metrics)).map((x) => x.m);
  for (const c of [stage, ...phones]) c.send({ type: 'stop' });
  await sleep(200);
  return { all, cpuMs: cpu0 !== null && cpu1 !== null ? cpu1 - cpu0 : null, cpuWindow };
}

const pct = (xs, p) => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const f0 = (x) => (Number.isFinite(x) ? Math.round(x).toString() : '-');
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '-');

function summarise(runs) {
  const phones = runs.flatMap((r) => r.all.filter((m) => m.role === 'player'));
  const stages = runs.flatMap((r) => r.all.filter((m) => m.role === 'stage'));
  const lag = phones.flatMap((m) => m.lag);
  const stageLag = stages.flatMap((m) => m.lag);
  const frames = phones.reduce((a, m) => a + m.frames, 0);
  const frozen = phones.reduce((a, m) => a + m.frozen, 0);
  const peer = phones.flatMap((m) => m.peer);
  const echo = phones.flatMap((m) => m.echo);
  const clock = phones.flatMap((m) => m.clockErr.map(Math.abs));
  const starts = runs.map((r) => r.all.filter((m) => m.role === 'player' && m.startErr !== null).map((m) => m.startErr));
  const spread = starts.map((s) => Math.max(...s) - Math.min(...s));
  const rate = (ms, key) => ms.map((m) => (m.counters[key] * 1000) / Math.max(1, m.windowMs));
  const joins = phones.map((m) => m.joinMs);
  const drops = phones.filter((m) => m.drop).map((m) => m.drop);
  const doMsgs = runs.map((r) => r.all.reduce((a, m) => a + (m.counters.rxMsgs * 1000) / Math.max(1, m.windowMs), 0));
  const cpu = runs.filter((r) => r.cpuMs !== null).map((r) => (r.cpuMs * 1000) / r.cpuWindow);
  return {
    profile: PROFILE,
    players: PLAYERS,
    runs: runs.length,
    ghostLagMs: { p50: pct(lag, 50), p95: pct(lag, 95), p99: pct(lag, 99) },
    ghostFrozenPct: (100 * frozen) / Math.max(1, frames),
    stageLagMs: { p50: pct(stageLag, 50), p95: pct(stageLag, 95), p99: pct(stageLag, 99) },
    peerMs: { p50: pct(peer, 50), p95: pct(peer, 95), p99: pct(peer, 99), n: peer.length },
    echoMs: { p50: pct(echo, 50), p95: pct(echo, 95), p99: pct(echo, 99) },
    clockErrMs: { p50: pct(clock, 50), p95: pct(clock, 95), max: Math.max(...clock) },
    startSpreadMs: { mean: spread.reduce((a, b) => a + b, 0) / spread.length, max: Math.max(...spread) },
    startErrMs: { p50: pct(starts.flat().map(Math.abs), 50), p95: pct(starts.flat().map(Math.abs), 95), max: Math.max(...starts.flat().map(Math.abs)) },
    joinMs: { p50: pct(joins, 50), max: Math.max(...joins) },
    drop: drops.length ? { welcomeMs: Math.max(...drops.map((d) => d.welcomeMs ?? Infinity)), ghostsMs: Math.max(...drops.map((d) => d.ghostsMs ?? Infinity)) } : null,
    phoneRxBps: { mean: avg(rate(phones, 'rxBytes')), max: Math.max(...rate(phones, 'rxBytes')) },
    phoneRxMsgsPerS: avg(rate(phones, 'rxMsgs')),
    phoneTxBps: avg(rate(phones, 'txBytes')),
    stageRxBps: avg(rate(stages, 'rxBytes')),
    stageRxMsgsPerS: avg(rate(stages, 'rxMsgs')),
    serverMsgsOutPerS: avg(doMsgs),
    serverCpuMsPerS: cpu.length ? avg(cpu) : null,
  };
}
function avg(xs) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
}

function print(s) {
  const L = (k, v) => console.log(`  ${k.padEnd(34)} ${v}`);
  console.log(`\nnetbench: profile=${s.profile} (simulated), ${s.players} phones + 1 stage, ${s.runs} round(s) of ${GAME}`);
  L('ghost lag on phones p50/p95/p99 ms', `${f0(s.ghostLagMs.p50)} / ${f0(s.ghostLagMs.p95)} / ${f0(s.ghostLagMs.p99)}`);
  L('ghost frozen frames %', f1(s.ghostFrozenPct));
  L('ghost lag on stage p50/p95/p99 ms', `${f0(s.stageLagMs.p50)} / ${f0(s.stageLagMs.p95)} / ${f0(s.stageLagMs.p99)}`);
  L('relay phone->phone p50/p95/p99 ms', `${f0(s.peerMs.p50)} / ${f0(s.peerMs.p95)} / ${f0(s.peerMs.p99)}  (n=${s.peerMs.n})`);
  L('echo to sender p50/p95/p99 ms', `${f0(s.echoMs.p50)} / ${f0(s.echoMs.p95)} / ${f0(s.echoMs.p99)}`);
  L('clock error |ms| p50/p95/max', `${f1(s.clockErrMs.p50)} / ${f1(s.clockErrMs.p95)} / ${f1(s.clockErrMs.max)}`);
  L('start spread ms mean/max', `${f1(s.startSpreadMs.mean)} / ${f1(s.startSpreadMs.max)}`);
  L('start error |ms| p50/p95/max', `${f1(s.startErrMs.p50)} / ${f1(s.startErrMs.p95)} / ${f1(s.startErrMs.max)}`);
  L('join (socket to welcome) ms p50/max', `${f0(s.joinMs.p50)} / ${f0(s.joinMs.max)}`);
  if (s.drop) L(`${DROP}: welcome / ghosts again ms`, `${Number.isFinite(s.drop.welcomeMs) ? f0(s.drop.welcomeMs) : 'never'} / ${Number.isFinite(s.drop.ghostsMs) ? f0(s.drop.ghostsMs) : 'never'}`);
  L('phone rx B/s mean/max', `${f0(s.phoneRxBps.mean)} / ${f0(s.phoneRxBps.max)}  (${f1(s.phoneRxMsgsPerS)} msg/s)`);
  L('phone tx B/s', f0(s.phoneTxBps));
  L('stage rx B/s', `${f0(s.stageRxBps)}  (${f1(s.stageRxMsgsPerS)} msg/s)`);
  L('server messages out /s', f0(s.serverMsgsOutPerS));
  L('server (workerd) CPU ms per s', s.serverCpuMsPerS === null ? '-' : f1(s.serverCpuMsPerS));
}

let base = opt('--url');
try {
  if (!base) base = await startServer();
  log(`server ${base}`);
  const runs = [];
  for (let r = 0; r < RUNS; r++) {
    log(`round ${r + 1} of ${RUNS}`);
    runs.push(await oneRound(base, r));
  }
  const s = summarise(runs);
  print(s);
  if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(s, null, 2));
} finally {
  stopServer();
}
process.exit(0);
