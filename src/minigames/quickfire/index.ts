// Quick Fire on the phone: the question and four big buttons. The rules are in logic.ts.
import type { MinigameContext, MinigameInstance } from '../types';
import { ICON, PAL, panel, rect, text } from '../pixel';
import { HEAD, type Rect, askLabel, boxed, head, inside, phoneHeader } from '../quiz/draw';
import { OPENING_MS, mountQuiz } from '../quiz/phone';
import { Show } from './logic';

const ANSWERS: readonly Rect[] = [0, 1, 2, 3].map((i) => ({ x: 2, y: 132 + i * 47, w: 176, h: 45 }));
const RESEND_MS = 1500; // a tap whose echo never came can be made again

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const me = ctx.me.id;
  const show = new Show(ctx.seed, ctx.players.map((p) => p.id));
  return mountQuiz('quickfire', container, ctx, show, (kit) => {
    let tapped: { q: number; option: number; at: number } | null = null;
    const pickAt = (q: number, now: number): number | null => {
      const got = show.answersTo(q).get(me);
      if (got) return got.option;
      return tapped?.q === q && now - tapped.at < RESEND_MS ? tapped.option : null;
    };
    return {
      spots: () => [...ANSWERS],
      press(at, p, now) {
        if (p.kind !== 'ask' || now - p.start < OPENING_MS || pickAt(p.q, now) !== null) return;
        const option = ANSWERS.findIndex((r) => inside(r, at));
        if (option < 0) return;
        tapped = { q: p.q, option, at: now };
        kit.send(['a', p.q, option]);
      },
      draw(c, p, now) {
        const question = show.questions[p.q]!;
        const out = p.kind === 'reveal';
        const pick = pickAt(p.q, now);
        const got = show.answersTo(p.q);
        const mine = got.get(me);
        if (out) phoneHeader(c, p, now, mine?.right ? `+${mine.points}` : mine ? 'NOPE!' : 'TOO SLOW!', mine?.right ? PAL.good : PAL.bad);
        else phoneHeader(c, p, now, askLabel(question.theme, p.q, show.count));
        boxed(c, question.text, { x: 3, y: 26, w: 174, h: 91 });
        // Who has answered; at the reveal they stand on what they said.
        const heads = ctx.players.filter((pl) => got.has(pl.id));
        if (!out) heads.forEach((pl, i) => head(c, pl, 90 - (heads.length * HEAD) / 2 + i * HEAD, 119));
        question.options.forEach((option, i) => {
          const { x, y, w, h } = ANSWERS[i]!;
          const right = out && i === question.right;
          if (right || i === pick) {
            rect(c, x, y, w, h, PAL.ink);
            rect(c, x + 2, y + 2, w - 4, h - 4, right ? PAL.grassD : out ? PAL.bad : PAL.gold);
          } else panel(c, x, y, w, h, { raised: pick === null && !out });
          const on = out ? heads.filter((pl) => got.get(pl.id)!.option === i) : [];
          boxed(c, option, { x: x + 4, y: y + 3, w: w - 8, h: on.length ? h - 17 : h - 6 }, { colour: pick === null || i === pick || right ? PAL.white : PAL.lavender });
          on.forEach((pl, k) => head(c, pl, x + w / 2 - (on.length * HEAD) / 2 + k * HEAD, y + h - 14));
          if (right) text(c, ICON.tick, x + 6, y + 5);
        });
      },
      closing: () => ({ title: `${show.rightCount(me)} OUT OF ${show.count}`, cheer: show.rightCount(me) >= show.count / 2 }),
    };
  });
}
