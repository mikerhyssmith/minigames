// poodle (Poodle Parlour): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// Clips in rows, keeping off the white fur by a margin of its own: a careless bot cuts into it.
import { loadLogic } from '../game-logic.mjs';

const { poodle: N } = await loadLogic();

export function plan(durationMs) {
  return { at: durationMs - 200, score: 0, progress: 1 }; // only if the show never ends: see sender's end()
}

export function sender({ seed, ids, me, goAt, now, end }) {
  const parlour = new N.Parlour(seed, ids);
  const { keep } = parlour.coat;
  const margin = 2 + Math.random() * 4;
  const hits = (cx, cy) => {
    for (let y = Math.ceil(cy - margin); y <= cy + margin; y++) for (let x = Math.ceil(cx - margin); x <= cx + margin; x++) if (keep[y * N.GW + x] && x >= 0 && x < N.GW && (x - cx) ** 2 + (y - cy) ** 2 <= margin * margin) return true;
    return false;
  };
  let raw = '';
  for (let y = 2, row = 0; y < N.GH; y += 7, row++) {
    for (let i = 0; i < N.GW; i += 3) {
      const x = row % 2 ? N.GW - 1 - i : i;
      raw += hits(x, y) ? N.LIFT : N.point(x, y + (Math.random() - 0.5) * 2);
    }
  }
  const pace = N.TRIM_MS * (0.75 + Math.random() * 0.45); // the slow ones do not finish
  let sent = 0;
  let last = -Infinity;
  return {
    receive(items) {
      for (const it of items) parlour.handle({ from: it.from, at: it.at - goAt, data: it.data });
    },
    tick(_elapsed, say) {
      const t = now();
      const p = N.phaseAt(t, ids.length);
      if (p.kind === 'trim' && t >= 0 && t - last > 180) {
        const upTo = Math.min(raw.length, 2 * Math.floor((raw.length / 2) * (t / pace)));
        if (upTo <= sent) return;
        const part = raw.slice(sent, Math.min(upTo, sent + 120));
        say(['c', sent, part]);
        sent += part.length;
        last = t;
      } else if (p.kind === 'over') end(parlour.score(me), 1);
    },
    finish() {},
    result: () => ({ score: parlour.score(me), progress: 1 }),
  };
}
