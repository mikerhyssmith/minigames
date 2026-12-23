// sneak (Sneak Peek): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot runs the game's own logic.ts over the relayed stream. It draws one of a few sketches (the right one
// for its word if it knows it, otherwise any), and guesses the others' drawings, right about two times in three.
import { loadLogic } from '../game-logic.mjs';

const { sneak: N } = await loadLogic();

const arc = (cx, cy, rx, ry, from = 0, to = Math.PI * 2) =>
  Array.from({ length: 25 }, (_, i) => {
    const a = from + ((to - from) * i) / 24;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const fill = (colour, x, y) => [colour, [[x, y]], 'fill'];

// [pen colour, points] or [pen colour, point, 'fill'], on the 176 x 160 paper.
const SKETCHES = {
  cat: [[0, arc(88, 90, 48, 42)], [0, [[50, 64], [46, 20], [74, 50]]], [0, [[102, 50], [130, 20], [126, 64]]], fill(2, 88, 110), [0, arc(70, 82, 4, 6)], [0, arc(106, 82, 4, 6)], [0, [[82, 98], [94, 98], [88, 104]]], [0, [[60, 104], [20, 98]]], [0, [[60, 110], [22, 118]]], [0, [[116, 104], [156, 98]]], [0, [[116, 110], [154, 118]]]],
  rabbit: [[0, arc(88, 104, 40, 38)], [0, arc(70, 40, 11, 32)], [0, arc(106, 40, 11, 32)], fill(6, 70, 40), fill(6, 106, 40), [0, arc(74, 98, 3, 5)], [0, arc(102, 98, 3, 5)], [0, box(82, 118, 94, 132)]],
  fish: [[0, arc(76, 80, 54, 34)], [0, [[126, 80], [162, 48], [162, 112], [126, 80]]], fill(5, 90, 80), fill(2, 150, 80), [0, arc(46, 72, 4, 4)]],
  snail: [[0, arc(100, 78, 40, 38)], [0, arc(100, 78, 20, 18, 0, 5)], [0, [[30, 130], [30, 76], [44, 76], [52, 116], [150, 118], [160, 132], [30, 132]]], fill(7, 72, 62), [0, [[32, 76], [24, 52]]], [0, [[42, 76], [48, 52]]]],
  car: [[0, [[14, 112], [14, 78], [46, 74], [62, 44], [116, 44], [132, 74], [162, 80], [162, 112], [14, 112]]], fill(1, 90, 90), [0, arc(48, 114, 16, 16)], [0, arc(128, 114, 16, 16)], fill(0, 48, 114), fill(0, 128, 114), [8, box(70, 54, 108, 70)]],
  sun: [[3, arc(88, 80, 32, 32)], fill(3, 88, 80), ...Array.from({ length: 8 }, (_, i) => [2, [[88 + 42 * Math.cos(i * 0.785), 80 + 42 * Math.sin(i * 0.785)], [88 + 66 * Math.cos(i * 0.785), 80 + 66 * Math.sin(i * 0.785)]]])],
  flower: [[4, [[88, 154], [88, 84]]], [4, arc(108, 124, 18, 8)], ...Array.from({ length: 6 }, (_, i) => [6, arc(88 + 26 * Math.cos(i * 1.047), 50 + 26 * Math.sin(i * 1.047), 12, 12)]), [3, arc(88, 50, 10, 10)], fill(3, 88, 50)],
  tree: [[7, box(76, 96, 98, 154)], fill(7, 87, 130), [4, arc(88, 58, 52, 42)], fill(4, 88, 58), [1, arc(66, 50, 3, 3)], [1, arc(104, 66, 3, 3)]],
  house: [[0, box(40, 74, 136, 148)], [1, [[28, 74], [88, 20], [148, 74], [28, 74]]], fill(1, 88, 54), fill(3, 50, 90), [7, box(78, 108, 98, 146)], fill(7, 88, 130), [5, box(108, 90, 126, 108)]],
  snowman: [[0, arc(88, 116, 40, 34)], [0, arc(88, 52, 26, 26)], [2, [[88, 54], [116, 60], [88, 62]]], [0, arc(78, 44, 2, 3)], [0, arc(98, 44, 2, 3)], [0, arc(88, 100, 2, 2)], [0, arc(88, 118, 2, 2)], [1, [[64, 78], [112, 78]]]],
  umbrella: [[0, arc(88, 76, 64, 54, Math.PI, Math.PI * 2)], [0, [[24, 76], [152, 76]]], fill(5, 88, 50), [0, [[88, 76], [88, 134], [80, 146], [68, 136]]]],
  pizza: [[7, arc(88, 80, 66, 62)], fill(3, 88, 80), ...[[60, 60], [110, 56], [84, 96], [122, 98], [54, 104]].map(([x, y]) => [1, arc(x, y, 6, 6)])],
};
const LIKE = { dog: 'cat', fox: 'cat', bus: 'car', tractor: 'car', shark: 'fish', whale: 'fish', dolphin: 'fish', castle: 'house', tent: 'house', igloo: 'house', cactus: 'tree', mushroom: 'umbrella', parachute: 'umbrella', clock: 'pizza', wheel: 'pizza', doughnut: 'pizza', star: 'sun', ghost: 'snowman' };

export function plan(durationMs) {
  return { at: durationMs - 200, score: 0, progress: 1 }; // only if the show never ends: see sender's end()
}

export function sender({ seed, ids, me, goAt, now, end }) {
  const show = new N.Show(seed, ids);
  const pace = 0.35 + Math.random() * 0.4; // the part of a turn this bot draws for
  const turns = Array.from({ length: show.turns }, (_, turn) => {
    const { word } = show.slotOf(turn, me);
    const names = Object.keys(SKETCHES);
    const sketch = SKETCHES[word] ?? SKETCHES[LIKE[word]] ?? SKETCHES[names[Math.floor(Math.random() * names.length)]];
    const w = () => Math.random() * 3 - 1.5;
    const raw = sketch.map(([c, pts, f]) => (f ? N.fillToken(c) : N.penToken(c)) + pts.map(([x, y]) => N.pointToken(x + w(), y + w())).join('')).join('');
    return { raw, sent: 0, done: false };
  });
  const guesses = new Map(); // drawing -> { at, option }
  let lastInk = -Infinity;
  let guessedAt = -Infinity;
  return {
    receive(items) {
      for (const it of items) show.handle({ from: it.from, at: it.at - goAt, data: it.data });
    },
    tick(_elapsed, say) {
      const t = now();
      const p = show.phaseAt(t);
      if (p.kind === 'draw' && t >= p.open) {
        const mine = turns[p.turn];
        const upTo = Math.min(mine.raw.length, 3 * Math.ceil((mine.raw.length / 3) * ((t - p.open) / (N.DRAW_MS * pace))));
        if (upTo > mine.sent && t - lastInk >= 160) {
          const chunk = mine.raw.slice(mine.sent, Math.min(upTo, mine.sent + 150));
          say(['i', p.turn, mine.sent, chunk]);
          mine.sent += chunk.length;
          lastInk = t;
        } else if (mine.sent === mine.raw.length && !mine.done) {
          mine.done = true;
          say(['d', p.turn, 1]);
        }
      } else if (p.kind === 'guess' && show.slots[p.slot].player !== me && !show.guessesAt(p.slot).has(me)) {
        const { word, options } = show.slots[p.slot];
        if (!guesses.has(p.slot)) {
          const option = Math.random() < 0.55 ? options.indexOf(word) : Math.floor(Math.random() * 4);
          guesses.set(p.slot, { at: (0.3 + Math.random() * 0.6) * show.revealMs, option });
        }
        const g = guesses.get(p.slot);
        if (t - p.start >= g.at && t - guessedAt > 700) {
          guessedAt = t;
          say(['g', p.slot, g.option]);
        }
      } else if (p.kind === 'over') end(show.score(me), 1);
    },
    finish() {},
    result: () => ({ score: show.score(me), progress: 1 }),
  };
}
