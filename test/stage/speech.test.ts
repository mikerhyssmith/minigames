import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allLines } from '../../scripts/voice/lines';
import { MINIGAMES } from '../../src/minigames/meta';
import { introMs } from '../../src/minigames/setup';
import type { SpokenLine } from '../../src/minigames/types';
import manifest from '../../src/stage/voice-manifest.json';
import { championSpeech, clipsFor, introSpeech, knockoutSpeech, lastStandingSpeech, leadSpeech, lineText, nameKey, winsSpeech } from '../../src/stage/speech';

const clips = manifest as unknown as Record<string, [string, number]>;
const has = (k: string): boolean => Object.hasOwn(clips, k);

describe('announcer lines', () => {
  it('varies the wording by round but not between calls, and knows the final round', () => {
    expect(lineText(introSpeech(0, 5, 'beam'))).toMatch(/^Round one! Beam Jump! /);
    expect(lineText(introSpeech(4, 5, 'beam'))).toMatch(/^Final round!/);
    expect(lineText(introSpeech(0, 1, 'beam'))).toMatch(/^Round one!/);
    expect(winsSpeech(['Dad'], 0)).toEqual(winsSpeech(['Dad'], 0));
    expect(winsSpeech(['Dad'], 1)).not.toEqual(winsSpeech(['Dad'], 0));
  });

  it('ends on the name, and leaves names out of a tie', () => {
    for (let r = 0; r < 12; r++) {
      for (const line of [winsSpeech(['Ann'], r), leadSpeech('Ann', r), knockoutSpeech('Ann', r), lastStandingSpeech('Ann', r), championSpeech(['Ann'])]) {
        expect(lineText(line)).toMatch(/\.\.\. Ann!$/);
      }
      expect(lineText(winsSpeech(['Ann', 'Bo'], r))).not.toContain('Ann');
    }
  });

  it('finds a name however it is typed', () => {
    for (const n of ['zoe', ' ZOE ', 'Zoë']) expect(nameKey(n)).toBe('name:zoe');
    expect(nameKey('Auntie  Jo')).toBe('name:auntie jo');
  });

  it('falls back from a name nobody recorded to the plain line, and from a new line to nothing', () => {
    const got = new Set(['A...', 'Plain!', 'name:ann']);
    const line = (name: string): SpokenLine => ({ say: ['A...', { name }], plain: ['Plain!'] });
    expect(clipsFor(line('Ann'), (k) => got.has(k))).toEqual(['A...', 'name:ann']);
    expect(clipsFor(line('Xyzzy'), (k) => got.has(k))).toEqual(['Plain!']);
    expect(clipsFor({ say: ['New!'] }, (k) => got.has(k))).toBeNull();
  });
});

describe('the recordings', () => {
  it('cover everything the announcer can say (if not: npm run voice, see docs/sound.md)', () => {
    expect(allLines().filter((l) => !has(l))).toEqual([]);
    for (let r = 0; r < 12; r++) for (const n of ['Mum', 'Nobody By That Name']) {
      for (const line of [introSpeech(r, 13, 'sprint'), winsSpeech([n], r), winsSpeech([n, 'Dad'], r), leadSpeech(n, r), knockoutSpeech(n, r), lastStandingSpeech(n, r), championSpeech([n])]) {
        expect(clipsFor(line, has), lineText(line)).not.toBeNull();
      }
    }
  });

  it('are all there, with none left over', () => {
    const dir = join(__dirname, '../../public/voice');
    const files = new Set(Object.values(clips).map(([f]) => `${f}.mp3`));
    for (const f of files) expect(existsSync(join(dir, f)), f).toBe(true);
    expect(readdirSync(dir).filter((f) => f.endsWith('.mp3') && !files.has(f))).toEqual([]);
  });

  it('leave time in every intro for the round and the rules', () => {
    for (const id of Object.keys(MINIGAMES)) {
      const ms = clipsFor(introSpeech(10, 12, id), has)!.reduce((n, k) => n + clips[k]![1], 0);
      expect(introMs(id), id).toBeGreaterThanOrEqual(ms + 300);
    }
  });
});
