import { describe, expect, it } from 'vitest';
import { hasGlyph } from '../../src/minigames/pixel/font';
import { QUICK } from '../../src/minigames/quiz/bank-quick';
import { LISTS, itemLabel } from '../../src/minigames/quiz/bank-lists';
import { PINS } from '../../src/minigames/quiz/bank-pins';
import { MAP_IDS, groundRuns, kmBetween, kmPerPx, mapInfo, project, unproject } from '../../src/minigames/quiz/maps';
import { THEMES, THEME_TITLE } from '../../src/minigames/quiz/themes';
import { fit } from '../../src/minigames/quiz/wrap';

const drawable = (s: string): void => {
  for (const ch of s) expect(hasGlyph(ch), `"${ch}" in "${s}"`).toBe(true);
};
const fitsAt = (s: string, w: number, h: number, scale: number): void => expect(fit(s, w, h).scale, s).toBeGreaterThanOrEqual(scale);

describe('the quiz bank', () => {
  it('has at least 90 questions, 20 lists and 32 places in each theme', () => {
    for (const t of THEMES) {
      drawable(THEME_TITLE[t]);
      expect(QUICK[t].length, t).toBeGreaterThanOrEqual(90);
      expect(LISTS[t].length, t).toBeGreaterThanOrEqual(20);
      expect(PINS[t].length, t).toBeGreaterThanOrEqual(32);
    }
    const prompts = THEMES.flatMap((t) => LISTS[t].map((l) => l.prompt));
    expect(new Set(prompts).size).toBe(prompts.length);
  });

  it('Quick Fire: large type that fits, four different answers, no question twice', () => {
    const all = THEMES.flatMap((t) => [...QUICK[t]]);
    expect(new Set(all.map((r) => r[1])).size).toBe(all.length);
    for (const [level, q, ...options] of all) {
      expect([1, 2, 3]).toContain(level);
      drawable(q);
      fitsAt(q, 174, 91, 2);
      expect(new Set(options.map((o) => o.toLowerCase())).size, q).toBe(4);
      for (const o of options) {
        drawable(o);
        expect(o.length, o).toBeLessThanOrEqual(26);
      }
    }
  });

  it('Bagsy: fourteen items a list, best first, no ties even as shown', () => {
    for (const list of THEMES.flatMap((t) => [...LISTS[t]])) {
      drawable(list.prompt);
      fitsAt(list.prompt, 174, 38, 2);
      expect(list.items, list.prompt).toHaveLength(14);
      expect(new Set(list.items.map((i) => i[0])).size, list.prompt).toBe(14);
      expect(new Set(list.items.map((i) => itemLabel(list, i))).size, list.prompt).toBe(14);
      list.items.forEach((item, i) => {
        drawable(item[0] + itemLabel(list, item));
        expect(item[0].length, item[0]).toBeLessThanOrEqual(16);
        for (const word of item[0].split(' ')) expect(word.length, item[0]).toBeLessThanOrEqual(13);
        expect(itemLabel(list, item).length, itemLabel(list, item)).toBeLessThanOrEqual(13);
        if (i > 0) {
          const [a, b] = [list.items[i - 1]![1], item[1]];
          expect(list.order === 'high' ? a > b : a < b, `${list.prompt}: ${list.items[i - 1]![0]} before ${item[0]}`).toBe(true);
        }
      });
    }
  });

  it('labels read well', () => {
    const label = (prompt: string, name: string): string => {
      const list = THEMES.flatMap((t) => [...LISTS[t]]).find((l) => l.prompt === prompt)!;
      return itemLabel(list, list.items.find((i) => i[0] === name)!);
    };
    expect(label('The largest country', 'Russia')).toBe('17.1m sq km');
    expect(label('The largest island', 'Java')).toBe('129k sq km');
    expect(label('Furthest north capital', 'Nairobi')).toBe('1.3 S');
    expect(label('Which lived first?', 'T. rex')).toBe('67m yrs ago');
    expect(label('Most people in a country', 'India')).toBe('1.45bn');
    expect(label('Most people in a country', 'UK')).toBe('69m');
    expect(label('The highest mountain', 'Everest')).toBe('8,849 m');
    expect(label('Which was built first?', 'Tower of London')).toBe('1078');
    expect(label('Which was built first?', 'Parthenon')).toBe('432 BC');
  });

  it('Pin Drop: no question twice, no place twice in a theme', () => {
    const all = THEMES.flatMap((t) => [...PINS[t]]);
    expect(new Set(all.map((p) => p.question)).size).toBe(all.length);
    for (const t of THEMES) expect(new Set(PINS[t].map((p) => p.answer)).size, t).toBe(PINS[t].length);
  });

  it('Pin Drop: every place is on its map, clear of the edge, on or by land', () => {
    for (const pin of THEMES.flatMap((t) => [...PINS[t]])) {
      drawable(pin.question + pin.answer);
      expect(fit(pin.question, 174, 54).lines.length * 9 * fit(pin.question, 174, 54).scale, pin.question).toBeLessThanOrEqual(54);
      const { w, h } = mapInfo(pin.map);
      const { x, y } = project(pin.map, pin.lat, pin.lon);
      expect(x > 4 && x < w - 4 && y > 4 && y < h - 4, `${pin.answer} at ${x}, ${y}`).toBe(true);
      const near = groundRuns(pin.map).some((r) => r.kind !== 's' && Math.abs(r.y + 0.5 - y) <= 3 && r.x <= x + 3 && r.x + r.len >= x - 3);
      expect(near, `${pin.answer} is in the sea`).toBe(true);
    }
  });
});

describe('the maps', () => {
  it('have a pixel for every place on them, and fit the phone', () => {
    for (const id of MAP_IDS) {
      const { w, h } = mapInfo(id);
      expect(groundRuns(id).reduce((n, r) => n + r.len, 0), id).toBe(w * h);
      expect(w <= 176 && h <= 214, id).toBe(true);
    }
  });

  it('project both ways, and measure', () => {
    const p = project('europe', 48.86, 2.35);
    const back = unproject('europe', p);
    expect(back.lat).toBeCloseTo(48.86);
    expect(back.lon).toBeCloseTo(2.35);
    expect(kmBetween({ lat: 51.51, lon: -0.13 }, { lat: 48.86, lon: 2.35 })).toBeCloseTo(343, -1);
    expect(kmPerPx('britain')).toBeLessThan(7);
  });
});
