"""Speaks lines with Kokoro-82M (Apache-2.0) into mp3 files. Run by build.mjs, not by hand.

stdin: {"model", "voices", "voice", "out", "jobs": [{"file", "text", "short", "speed"}]}
stdout: one JSON line per clip, {"file", "ms"}.
"""
import json
import subprocess
import sys
import tempfile

import numpy as np
import onnxruntime as ort
from kokoro_onnx import Kokoro

RATE = 24000
# eSpeak's British English in the symbols Kokoro was trained on.
SYMBOLS = [('eɪ', 'A'), ('aɪ', 'I'), ('aʊ', 'W'), ('ɔɪ', 'Y'), ('əʊ', 'Q'), ('oʊ', 'O'), ('dʒ', 'ʤ'), ('tʃ', 'ʧ'),
           ('eə', 'ɛː'), ('ɐ', 'ə'), ('ʲ', 'j'), ('r', 'ɹ')]
CARRIER = 'Ladies and gentlemen, the winner! '
TARGET_RMS = 0.11
PEAK = 0.89


def load(job):
    raw = np.fromfile(f"{job['voices']}/{job['voice']}.bin", dtype=np.float32).reshape(-1, 1, 256)
    with tempfile.NamedTemporaryFile(suffix='.npz') as f:
        np.savez(f, **{job['voice']: raw})
        f.flush()
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1  # build.mjs runs one of these per core
        session = ort.InferenceSession(job['model'], opts, providers=['CPUExecutionProvider'])
        return Kokoro.from_session(session, f.name)


def loudness(a, win=240):
    n = len(a) // win
    return np.sqrt(np.mean(a[:n * win].reshape(n, win) ** 2, axis=1))  # one value every 10 ms


def spoken(a):
    """First and last loud 10 ms of a clip."""
    level = loudness(a)
    loud = np.flatnonzero(level > 0.1 * level.max())
    return loud[0], loud[-1]


def cut_out(a, around):
    """What follows the pause nearest to where the carrier sentence ends (`around`, in 10 ms), or None."""
    level = loudness(a)
    quiet = level < 0.1 * level.max()
    best, start = (0, 0), None
    for i in range(around - 20, min(around + 25, len(level))):
        if quiet[i]:
            start = i if start is None else start
        else:
            if start is not None and i - start > best[0]:
                best = (i - start, i)
            start = None
    return a[(best[1] - 4) * 240:] if best[0] >= 5 else None


def finish(a):
    level = loudness(a)
    loud = np.flatnonzero(level > 0.015 * level.max())
    a = a[max(0, loud[0] - 2) * 240:(loud[-1] + 7) * 240].copy()
    fade = min(len(a) // 4, 720)
    a[-fade:] *= np.linspace(1, 0, fade)
    a[:96] *= np.linspace(0, 1, 96)
    level = loudness(a)
    a *= TARGET_RMS / np.sqrt(np.mean(level[level > 0.1 * level.max()] ** 2))
    # Soft limit, so a loud syllable does not hold the whole clip down.
    return np.tanh(a / PEAK) * PEAK


def main():
    job = json.load(sys.stdin)
    k = load(job)

    def say(text, speed):
        p = k.tokenizer.phonemize(text, 'en-gb' if job['voice'][0] == 'b' else 'en-us')
        for a, b in SYMBOLS:
            p = p.replace(a, b)
        return k.create(p, voice=job['voice'], speed=speed, is_phonemes=True)[0]

    # Where the carrier ends, at each speed: the whole sentence less the word on the end of it.
    ends = {}
    for speed in {j['speed'] for j in job['jobs'] if j['short']}:
        alone = spoken(say('Sam!', speed))
        ends[speed] = spoken(say(CARRIER + 'Sam!', speed))[1] - (alone[1] - alone[0])
    for j in job['jobs']:
        text, speed = j['text'], j['speed']
        if text[-1] not in '.!?':
            text += '.'
        # The voice has nothing to go on in a word or two on its own, and sounds it: such a clip is said at
        # the end of a sentence and cut out.
        a = cut_out(say(CARRIER + text, speed), ends[speed]) if j['short'] else None
        a = finish(say(text, speed) if a is None else a)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-',
                        '-codec:a', 'libmp3lame', '-q:a', '5', f"{job['out']}/{j['file']}.mp3"], input=a.astype(np.float32).tobytes(), check=True)
        print(json.dumps({'file': j['file'], 'ms': round(len(a) / RATE * 1000)}), flush=True)


if __name__ == '__main__':
    main()
