// Quick Fire on the big screen: the question, the four answers, and at the reveal everyone on what they said.
import type { StageContext, StageViewInstance } from '../types';
import { PAL, panel, rect } from '../pixel';
import { HEAD, boxed, head } from '../quiz/draw';
import { mountQuizStage, whoIsIn } from '../quiz/stage-kit';
import { answerLine } from '../quiz/spoken';
import { Show } from './logic';

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const show = new Show(ctx.seed, ctx.players.map((p) => p.id));
  return mountQuizStage(container, ctx, show, {
    theme: (q) => show.questions[q]!.theme,
    question: (q) => show.questions[q]!.text,
    draw(s, p, y) {
      const { c, W, H } = s;
      const question = show.questions[p.q]!;
      const got = show.answersTo(p.q);
      const out = p.kind === 'reveal';
      const h = Math.floor((H - y - 16) / 2);
      const w = Math.floor((W - 8) / 2);
      question.options.forEach((option, i) => {
        const x = 2 + (i % 2) * (w + 4);
        const top = y + Math.floor(i / 2) * (h + 1);
        const right = out && i === question.right;
        if (right) {
          rect(c, x, top, w, h - 2, PAL.ink);
          rect(c, x + 2, top + 2, w - 4, h - 6, PAL.grassD);
        } else panel(c, x, top, w, h - 2, { raised: !out });
        const on = out ? ctx.players.filter((pl) => got.get(pl.id)?.option === i) : [];
        boxed(c, option, { x: x + 4, y: top + 2, w: w - 8, h: on.length ? h - 18 : h - 6 }, { colour: !out || right ? PAL.white : PAL.lavender });
        on.forEach((pl, k) => head(c, pl, x + w / 2 - (on.length * HEAD) / 2 + k * HEAD, top + h - 16));
      });
      if (!out) whoIsIn(s, ctx.players, (id) => got.has(id), H - 12);
    },
    lines: (p) => {
      const question = show.questions[p.q]!;
      return [{ at: p.start, line: { say: [answerLine(question.options[question.right]!)] } }];
    },
  });
}
