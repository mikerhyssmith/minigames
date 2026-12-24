// Bagsy on the big screen: the list with whoever has bagsied what, then the ranking turned over from the
// bottom up.
import type { StageContext, StageViewInstance } from '../types';
import { PAL, panel, rect, text } from '../pixel';
import { ordinal } from '../kit/sports';
import { boxed, head } from '../quiz/draw';
import { mountQuizStage } from '../quiz/stage-kit';
import { tookLine } from '../quiz/spoken';
import { Show, turnAt } from './logic';

const POP_MS = 1100;  // an item jumps out as it is bagsied
const WHO_MS = 1500;  // after the winner turns over, the taken items change from the figure to who and how much
const LINE = 13;      // characters beside a head on a cell

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const show = new Show(ctx.seed, ctx.players.map((p) => p.id));
  const byId = new Map(ctx.players.map((p) => [p.id, p]));
  return mountQuizStage(container, ctx, show, {
    theme: (q) => show.questions[q]!.theme,
    question: (q) => show.questions[q]!.prompt,
    draw(s, p, y, now) {
      const { c, W, H } = s;
      const question = show.questions[p.q]!;
      const owners = show.ownersOf(p.q);
      const n = question.options.length;
      const from = p.kind === 'reveal' ? show.outFrom(p.q, now - p.start) : Infinity;
      const cols = n <= 8 ? 2 : 3;
      const step = Math.min(32, Math.floor((H - y - (question.asOf ? 9 : 0)) / Math.ceil(n / cols)));
      const w = Math.floor((W - 4) / cols) - 2;
      const who = p.kind === 'reveal' && now - p.start >= turnAt(n, 1) + WHO_MS;
      const pops: (() => void)[] = []; // drawn last, over their neighbours
      question.options.forEach((option, i) => {
        const x = 2 + (i % cols) * (w + 2);
        const top = y + Math.floor(i / cols) * step;
        const h = step - 1;
        const owner = owners.get(i);
        const told = option.rank >= from;
        const best = told && option.rank === 1;
        if (best) {
          rect(c, x, top, w, h, PAL.ink);
          rect(c, x + 1, top + 1, w - 2, h - 3, PAL.grassD);
        } else panel(c, x, top, w, h, { raised: told || !owner });
        const room = w - 10 - (owner ? 13 : 0);
        const mid = top + Math.floor(h / 2);
        const colour = best ? PAL.yellow : told || !owner ? PAL.white : PAL.mist;
        const taker = owner ? byId.get(owner)! : null;
        if (told) {
          text(c, option.name, x + 3, mid - 9, { colour });
          if (taker && who) text(c, `+${option.points} ${taker.name}`.slice(0, LINE), x + 3, mid, { colour: PAL.white, shadow: true });
          else {
            const full = `${ordinal(option.rank)} ${option.label}`;
            text(c, taker && full.length > LINE ? option.label : full, x + 3, mid, { colour: best ? PAL.white : PAL.yellow });
          }
        } else boxed(c, option.name, { x: x + 4, y: top + 1, w: room, h: h - 4 }, { colour, max: cols === 2 ? 2 : 1 });
        // Told, the head sits on the lower line, so the name has the whole width.
        if (taker) head(c, taker, x + w - 13, told ? mid - 1 : mid - 6);
        const at = show.takenAt(p.q, i);
        if (taker && at !== undefined && now - at >= 0 && now - at < POP_MS && !told) {
          pops.push(() => {
            const px = Math.max(0, Math.min(W - w - 8, x - 4));
            const py = top - 4;
            rect(c, px, py, w + 8, h + 8, PAL.ink);
            rect(c, px + 1, py + 1, w + 6, h + 6, PAL.white);
            rect(c, px + 3, py + 3, w + 2, h + 2, PAL.gold);
            const pm = py + Math.floor((h + 8) / 2);
            head(c, taker, px + 5, pm - 6);
            text(c, `${taker.name.toUpperCase()}!`, px + 18, pm - 8, { colour: PAL.white, shadow: true });
            text(c, option.name, px + 18, pm + 1, { colour: PAL.white, shadow: true });
          });
        }
      });
      for (const pop of pops) pop();
      if (question.asOf) text(c, `Figures from ${question.asOf}`, W - 2, H - 8, { align: 'right', colour: PAL.lavender });
    },
    lines: (p) => {
      const options = show.questions[p.q]!.options;
      const best = options.findIndex((o) => o.rank === 1);
      const owner = show.ownersOf(p.q).get(best);
      const at = p.start + turnAt(options.length, 1);
      return [{ at, line: tookLine(options[best]!.name, owner ? byId.get(owner)!.name : null) }];
    },
  });
}
