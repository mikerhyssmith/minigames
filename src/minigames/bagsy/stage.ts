// Bagsy on the big screen: the list with whoever has bagsied what, then the ranking turned over from the
// bottom up.
import type { StageContext, StageViewInstance } from '../types';
import { PAL, panel, rect, text } from '../pixel';
import { ordinal } from '../kit/sports';
import { boxed, head } from '../quiz/draw';
import { mountQuizStage } from '../quiz/stage-kit';
import { tookLine } from '../quiz/spoken';
import { FIRST_STEP_MS, STEP_MS, Show } from './logic';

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
        if (told) {
          text(c, option.name, x + 4, mid - 9, { colour });
          text(c, `${ordinal(option.rank)} ${option.label}`, x + 4, mid, { colour: best ? PAL.white : PAL.yellow });
        } else boxed(c, option.name, { x: x + 4, y: top + 1, w: room, h: h - 4 }, { colour, max: cols === 2 ? 2 : 1 });
        if (owner) head(c, byId.get(owner)!, x + w - 13, mid - 6);
      });
      if (question.asOf) text(c, `Figures from ${question.asOf}`, W - 2, H - 8, { align: 'right', colour: PAL.lavender });
    },
    lines: (p) => {
      const options = show.questions[p.q]!.options;
      const best = options.findIndex((o) => o.rank === 1);
      const owner = show.ownersOf(p.q).get(best);
      const at = p.start + FIRST_STEP_MS + (options.length - 1) * STEP_MS;
      return [{ at, line: tookLine(options[best]!.name, owner ? byId.get(owner)!.name : null) }];
    },
  });
}
