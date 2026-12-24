// Records lines with Google Cloud Text-to-Speech. Run by build.mjs for a voice such as en-GB-Chirp3-HD-Leda.
//
// The key never comes near the repository: it is either in GOOGLE_TTS_KEY, or (in a Claude Code cloud session) saved in
// the environment's network secrets for texttospeech.googleapis.com, header X-Goog-Api-Key, and added on the way out.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const RATE = 24000;
const WIN = 240;            // 10 ms
const TARGET_RMS = 0.11;    // as synth.py, so voices are equally loud
const PEAK = 0.89;
const AT_ONCE = 6;
const TRIES = 6;
const URL_ = process.env.GOOGLE_TTS_URL ?? 'https://texttospeech.googleapis.com/v1/text:synthesize';

export const isGoogle = (voice) => /^[a-z]{2}-[A-Z]{2}-/.test(voice);

// The samples of a 16-bit mono WAV, -1 to 1.
export function samplesOf(wav) {
  let at = 12;
  while (at + 8 <= wav.length && wav.toString('latin1', at, at + 4) !== 'data') at += 8 + wav.readUInt32LE(at + 4);
  if (at + 8 > wav.length) throw new Error('not a WAV with sound in it');
  const from = at + 8;
  const n = Math.floor(Math.min(wav.readUInt32LE(at + 4), wav.length - from) / 2);
  return Float32Array.from({ length: n }, (_, i) => wav.readInt16LE(from + i * 2) / 32768);
}

// The silence at the ends off, a short fade, and every clip equally loud.
export function finish(a) {
  const level = Array.from({ length: Math.floor(a.length / WIN) }, (_, w) => {
    let sum = 0;
    for (let i = w * WIN; i < (w + 1) * WIN; i++) sum += a[i] * a[i];
    return Math.sqrt(sum / WIN);
  });
  const top = Math.max(...level);
  if (!(top > 0.001)) throw new Error('silence');
  const first = level.findIndex((l) => l > 0.015 * top);
  const last = level.findLastIndex((l) => l > 0.015 * top);
  const out = a.slice(Math.max(0, first - 2) * WIN, (last + 7) * WIN);
  const loud = level.filter((l) => l > 0.1 * top);
  const gain = TARGET_RMS / Math.sqrt(loud.reduce((s, l) => s + l * l, 0) / loud.length);
  const fade = Math.min(Math.floor(out.length / 4), 720);
  return out.map((v, i) => {
    const edge = Math.min(1, i / 96, (out.length - 1 - i) / fade);
    return Math.tanh((v * gain) / PEAK) * PEAK * edge; // a soft limit, so a loud syllable does not hold the clip down
  });
}

async function ask(text, voice, speed) {
  const headers = { 'content-type': 'application/json', 'x-goog-api-key': process.env.GOOGLE_TTS_KEY ?? 'added-by-the-proxy' };
  const body = JSON.stringify({
    input: { text }, voice: { languageCode: voice.slice(0, 5), name: voice },
    audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: RATE, speakingRate: speed },
  });
  for (let n = 1; ; n++) {
    const res = await fetch(URL_, { method: 'POST', headers, body }).catch((err) => ({ ok: false, status: 0, text: async () => String(err.cause ?? err) }));
    if (res.ok) return Buffer.from((await res.json()).audioContent, 'base64');
    const why = (await res.text()).slice(0, 300);
    const later = res.status === 0 || res.status === 429 || res.status >= 500;
    if (!later || n === TRIES) throw new Error(`"${text}": Google answered ${res.status}: ${why}`);
    await sleep(1000 * 2 ** n);
  }
}

function mp3(samples, file) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-codec:a', 'libmp3lame', '-q:a', '5', file], { stdio: ['pipe', 'inherit', 'inherit'] });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`))));
    p.stdin.end(Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
  });
}

export async function recordWithGoogle(voice, jobs, out, done) {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      const text = /[.!?]$/.test(j.text) ? j.text : `${j.text}.`;
      try {
        const a = finish(samplesOf(await ask(text, voice, j.speed)));
        await mp3(a, join(out, `${j.file}.mp3`));
        done({ file: j.file, ms: Math.round((a.length / RATE) * 1000) });
      } catch (err) {
        queue.length = 0; // one refusal is enough: the others would be the same
        throw err;
      }
    }
  }));
}
