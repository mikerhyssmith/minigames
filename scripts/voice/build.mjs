// Records the announcer: every line in lines.ts and every name in names.txt becomes a clip in public/voice,
// listed in src/stage/voice-manifest.json. Only what is new or changed is recorded, and what is no longer
// said is deleted. See docs/sound.md.
//
//   npm run voice                      needs python3 (3.10 or newer) and ffmpeg; downloads about 90 MB once
//   npm run voice -- --voice bm_george another voice: everything is recorded again (about 15 minutes)
//   npm run voice -- --voice en-GB-Chirp3-HD-Leda   one of Google's voices, which needs a key: see google.mjs
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { isGoogle, recordWithGoogle } from './google.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const HERE = join(ROOT, 'scripts/voice');
const CACHE = join(ROOT, '.voice');
const OUT = join(ROOT, 'public/voice');
const MANIFEST = join(ROOT, 'src/stage/voice-manifest.json');

const VOICE = 'bf_emma';
const SPEED = 1.05;
const NAME_SPEED = 0.95;
const RECIPE = 1; // bump when synth.py changes how clips sound, to record them all again

const MODEL_SHA256 = 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478';
const PACKAGES = ['kokoro-q8-shards@1.0.0', 'kokoro-js@1.2.1']; // the model in six parts, and the voices
const PYTHON = ['kokoro-onnx==0.6.1', 'numpy==2.5.5'];

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', ...opts });
  if (r.error || r.status !== 0) throw new Error(`${cmd} ${args[0]} failed${r.error ? `: ${r.error.message}` : ''}`);
  return r.stdout.trim();
}

function setUp() {
  mkdirSync(CACHE, { recursive: true });
  const model = join(CACHE, 'kokoro.onnx');
  const dir = (pkg) => join(CACHE, pkg.replace(/@.*/, ''));
  if (!existsSync(model) || !existsSync(dir(PACKAGES[1]))) {
    for (const pkg of PACKAGES) {
      console.log(`fetching ${pkg}`);
      const file = run('npm', ['pack', pkg, '--silent', '--ignore-scripts', '--pack-destination', CACHE]).split('\n').pop();
      mkdirSync(dir(pkg), { recursive: true });
      run('tar', ['xzf', join(CACHE, file), '-C', dir(pkg)]);
      rmSync(join(CACHE, file));
    }
    const shards = join(dir(PACKAGES[0]), 'package');
    const whole = Buffer.concat(readdirSync(shards).filter((f) => f.endsWith('.bin')).sort().map((f) => readFileSync(join(shards, f))));
    const sum = createHash('sha256').update(whole).digest('hex');
    if (sum !== MODEL_SHA256) throw new Error(`the voice model has the wrong checksum: ${sum}`);
    writeFileSync(model, whole);
    rmSync(dir(PACKAGES[0]), { recursive: true });
  }
  const python = join(CACHE, 'venv/bin/python');
  if (!existsSync(python)) {
    run('python3', ['-m', 'venv', join(CACHE, 'venv')]);
    run(python, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', ...PYTHON]);
  }
  return { model, python, voices: join(dir(PACKAGES[1]), 'package/voices') };
}

// How to say what is written another way: the voice reads "Henry VIII" as "Henry Roman eight".
const ORDINALS = { I: 'first', II: 'second', III: 'third', IV: 'fourth', V: 'fifth', VI: 'sixth', VII: 'seventh', VIII: 'eighth' };
const sayAs = (line) => line
  .replace(/\b(Edward|Elizabeth|George|Henry|Mary|Nicholas|Richard|William) ([IV]+)\b/g, (all, king, n) => (ORDINALS[n] ? `${king} the ${ORDINALS[n]}` : all))
  .replace(/^Return of King!$/, 'The Return of the King!'); // shortened to fit its card

// The game's own code says what it says; Vite loads it as the app does.
async function wanted() {
  const vite = await createServer({ root: ROOT, configFile: false, server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  try {
    const { allLines } = await vite.ssrLoadModule('/scripts/voice/lines.ts');
    const { nameKey } = await vite.ssrLoadModule('/src/stage/speech.ts');
    const jobs = new Map(allLines().map((l) => [l, { text: sayAs(l), short: l.split(' ').length <= 2, speed: SPEED }]));
    for (const row of readFileSync(join(HERE, 'names.txt'), 'utf8').split('\n')) {
      if (!row.trim() || row.startsWith('#')) continue;
      const [name, sound] = row.split('=').map((s) => s.trim());
      for (const n of sound ? [name] : name.split(/\s+/)) jobs.set(nameKey(n), { text: `${sound ?? n}!`, short: true, speed: NAME_SPEED });
    }
    return jobs;
  } finally {
    await vite.close();
  }
}

function record(tools, voice, jobs, done) {
  return new Promise((resolve, reject) => {
    const p = spawn(tools.python, [join(HERE, 'synth.py')], { stdio: ['pipe', 'pipe', 'inherit'] });
    p.stdin.end(JSON.stringify({ model: tools.model, voices: tools.voices, voice, out: OUT, jobs }));
    createInterface({ input: p.stdout }).on('line', (l) => done(JSON.parse(l)));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`synth.py exited with ${code}`))));
  });
}

const at = process.argv.indexOf('--voice');
const voice = at > 0 ? process.argv[at + 1] : VOICE;
mkdirSync(OUT, { recursive: true });
const old = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
const lengths = new Map(Object.values(old));
const jobs = await wanted();
for (const j of jobs.values()) j.file = createHash('sha256').update(JSON.stringify([RECIPE, voice, j.speed, j.text, j.short])).digest('hex').slice(0, 12);

const todo = [...new Map([...jobs.values()].filter((j) => !lengths.has(j.file) || !existsSync(join(OUT, `${j.file}.mp3`))).map((j) => [j.file, j])).values()];
console.log(`${jobs.size} lines and names, ${todo.length} to record with ${voice}`);
if (todo.length > 0) {
  let n = 0;
  const took = ({ file, ms }) => {
    lengths.set(file, ms);
    if (++n % 100 === 0) console.log(`${n} of ${todo.length}`);
  };
  const tools = isGoogle(voice) ? null : setUp();
  const workers = Math.min(availableParallelism(), Math.ceil(todo.length / 20));
  if (!tools) await recordWithGoogle(voice, todo, OUT, took);
  else await Promise.all(
    Array.from({ length: workers }, (_, w) =>
      record(tools, voice, todo.filter((_, i) => i % workers === w), took),
    ),
  );
}

const manifest = Object.fromEntries([...jobs].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, j]) => [key, [j.file, lengths.get(j.file)]]));
writeFileSync(MANIFEST, `{\n${Object.entries(manifest).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
const keep = new Set([...jobs.values()].map((j) => `${j.file}.mp3`));
for (const f of readdirSync(OUT)) if (f.endsWith('.mp3') && !keep.has(f)) rmSync(join(OUT, f));
console.log('done');
