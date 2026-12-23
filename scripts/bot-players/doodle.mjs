// doodle (Foldover): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot runs the game's own logic.ts over the relayed stream, scribbles a simple figure for whichever
// section it has, says Done, and votes. It draws over the faint body and fills it in, as a person should.
import { loadLogic } from '../game-logic.mjs';

const { doodle: D } = await loadLogic();

const arc = (cx, cy, rx, ry, from = 0, to = Math.PI * 2) =>
  Array.from({ length: 25 }, (_, i) => {
    const a = from + ((to - from) * i) / 24;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });

// Strokes per section: [pen colour, points], or [pen colour, point, 'fill'].
export function figure(section, pens, wobble) {
  const w = () => wobble * (Math.random() * 2 - 1);
  const mirror = (pts) => pts.map(([x, y]) => [175 - x, y]);
  const arm = [[48, 20], [20, 84], [10, 104], [22, 112], [34, 90], [52, 54]];
  const leg = [[57, 0], [56, 50], [46, 134], [18, 144], [16, 156], [70, 156], [82, 64], [88, 58]];
  const strokes = [
    [
      [0, [[72, 159], [72, 132], ...arc(88, 84, 42, 48, 1.95, 1.95 + Math.PI * 1.76), [103, 132], [103, 159]]],
      [0, arc(74, 78, 4, 5)], [0, arc(102, 78, 4, 5)],
      [pens[2], arc(88, 98, 18, 12, 0.2, Math.PI - 0.2)],
      [pens[1], [[34, 46], [142, 46], [112, 46], [106, 12], [70, 12], [64, 46]]], [pens[1], [[88, 30]], 'fill'],
    ],
    [
      [0, [[72, 0], [70, 16], ...arm, [56, 159]]], [0, mirror([[72, 0], [70, 16], ...arm, [56, 159]])],
      [pens[0], [[88, 80]], 'fill'],
      [pens[1], arc(88, 50, 3, 3)], [pens[1], arc(88, 82, 3, 3)], [pens[1], arc(88, 114, 3, 3)],
    ],
    [
      [0, leg], [0, mirror(leg)],
      [pens[2], [[88, 30]], 'fill'],
    ],
    [
      [0, [[0, 60], [58, 52], [118, 52], [175, 60]]], [4, [[88, 120]], 'fill'],
      [pens[2], arc(126, 104, 24, 14)],
    ],
  ][section];
  return strokes.map(([c, pts, fill]) => [c, pts.map(([x, y]) => [x + w(), y + w()]), fill]);
}

export function plan(durationMs) {
  return { at: durationMs - 200, score: 0, progress: 1 }; // only if the show never ends: see sender's end()
}

export function sender({ seed, ids, me, goAt, now, end }) {
  const show = new D.Show(seed, ids);
  const pace = 0.35 + Math.random() * 0.5; // the part of a turn this bot draws for
  const pens = [1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - 0.5);
  const turns = Array.from({ length: show.plan.turns }, (_, turn) => {
    const slot = D.slotOf(show.plan, turn, me);
    const raw = figure(slot.section, pens, 1.5)
      .map(([c, pts, fill]) => (fill ? D.fillToken(c) : D.penToken(c)) + pts.map(([x, y]) => D.pointToken(x, y)).join(''))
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
