// doodle (Foldover): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot runs the game's own logic.ts over the relayed stream, scribbles a simple figure for whichever
// section it has, says Done, and votes. Its lines meet the marks at the folds, as a person's should.
import { loadLogic } from '../game-logic.mjs';

const { doodle: D } = await loadLogic();

const arc = (cx, cy, rx, ry, from = 0, to = Math.PI * 2) =>
  Array.from({ length: 25 }, (_, i) => {
    const a = from + ((to - from) * i) / 24;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });

// Strokes per section: [pen colour, points].
export function figure(section, pens, wobble) {
  const w = () => wobble * (Math.random() * 2 - 1);
  const strokes = [
    [
      [pens[0], [[76, 87], [76, 72], ...arc(88, 42, 34, 32, 1.9, 1.9 + Math.PI * 1.85), [100, 74], [100, 87]]],
      [pens[1], arc(76, 38, 4, 5)], [pens[1], arc(100, 38, 4, 5)],
      [pens[2], arc(88, 50, 14, 10, 0.2, Math.PI - 0.2)],
      [pens[2], [[52, 16], [122, 16], [104, 14], [100, 2], [74, 2], [70, 14]]],
    ],
    [
      [pens[0], [[76, 0], [56, 14], [58, 60], [64, 87]]], [pens[0], [[100, 0], [120, 14], [118, 60], [112, 87]]],
      [pens[1], [[56, 16], [24, 44], [12, 26]]], [pens[1], [[120, 16], [150, 40], [166, 18]]],
      [pens[2], arc(88, 26, 3, 3)], [pens[2], arc(88, 46, 3, 3)], [pens[2], arc(88, 66, 3, 3)],
    ],
    [
      [pens[0], [[64, 0], [58, 44], [58, 76], [40, 84], [66, 84]]], [pens[0], [[112, 0], [118, 44], [118, 76], [138, 84], [110, 84]]],
      [pens[0], [[88, 20], [76, 50], [72, 78]]], [pens[0], [[88, 20], [100, 50], [104, 78]]],
      [pens[2], [[62, 30], [82, 32]]], [pens[2], [[96, 32], [114, 30]]],
    ],
    [
      [pens[1], [[2, 14], [58, 10], [118, 10], [174, 14]]],
      [pens[2], [[20, 50], [30, 36], [40, 50], [50, 36], [60, 50]]], [pens[0], arc(126, 48, 24, 14)],
    ],
  ][section];
  return strokes.map(([c, pts]) => [c, pts.map(([x, y]) => [x + w(), y + w()])]);
}

export function plan(durationMs) {
  return { at: durationMs - 200, score: 0, progress: 1 }; // only if the show never ends: see sender's end()
}

export function sender({ seed, ids, me, goAt, now, end }) {
  const show = new D.Show(seed, ids);
  const pace = 0.35 + Math.random() * 0.5; // the part of a turn this bot draws for
  const pens = [0, 1, 2, 4, 5, 6, 7].sort(() => Math.random() - 0.5);
  const turns = Array.from({ length: show.plan.turns }, (_, turn) => {
    const slot = D.slotOf(show.plan, turn, me);
    const raw = figure(slot.section, pens, 1.5)
      .map(([c, pts]) => D.penToken(c) + pts.map(([x, y]) => D.pointToken(x, y)).join(''))
      .join('');
    return { raw, sent: 0, done: false };
  });
  const voteAfter = 2000 + Math.random() * 6000;
  let lastInk = -Infinity;
  let votedAt = -Infinity;
  return {
    receive(items) {
      for (const it of items) show.handle({ from: it.from, at: it.at - goAt, data: it.data });
    },
    tick(_elapsed, say) {
      const t = now();
      const p = show.phaseAt(t);
      if (p.kind === 'draw' && t >= p.open) {
        const mine = turns[p.turn];
        const upTo = Math.min(mine.raw.length, 3 * Math.ceil((mine.raw.length / 3) * ((t - p.open) / (D.DRAW_MS * pace))));
        if (upTo > mine.sent && t - lastInk >= 160) {
          const chunk = mine.raw.slice(mine.sent, Math.min(upTo, mine.sent + 150));
          say(['i', p.turn, mine.sent, chunk]);
          mine.sent += chunk.length;
          lastInk = t;
        } else if (mine.sent === mine.raw.length && !mine.done) {
          mine.done = true;
          say(['d', p.turn, 1]);
        }
      } else if (p.kind === 'vote' && t > p.start + voteAfter && t - votedAt > 700 && !show.hasVoted(me)) {
        votedAt = t;
        if (show.plan.vote === 'part') {
          const others = show.plan.slots.filter((s) => s.player !== me);
          say(['p', others[Math.floor(Math.random() * others.length)].index]);
        } else {
          const have = show.ballots.get(me) ?? [];
          const left = D.rankable(show.plan, me).filter((x) => !have.includes(x));
          say(['v', ...have, left[Math.floor(Math.random() * left.length)]]);
        }
      } else if (p.kind === 'over') end(show.score(me), 1);
    },
    finish() {},
    result: () => ({ score: show.score(me), progress: 1 }),
  };
}
