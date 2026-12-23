// Bagsy on the phone: the list, and whoever has bagsied what. The rules are in logic.ts.
import type { MinigameContext, MinigameInstance } from '../types';
import { PAL, panel, rect, text } from '../pixel';
import { ordinal } from '../kit';
import { type Rect, askLabel, boxed, head, inside, phoneHeader } from '../quiz/draw';
import { OPENING_MS, mountQuiz } from '../quiz/phone';
import { Show } from './logic';

const RESEND_MS = 1500;
const BEATEN_MS = 1200;

// One column while a list is short, else two.
function layout(n: number): Rect[] {
  const cols = n <= 8 ? 1 : 2;
  const rows = Math.ceil(n / cols);
  const step = Math.min(42, Math.floor(252 / rows));
  const w = cols === 1 ? 176 : 87;
  return Array.from({ length: n }, (_, i) => ({ x: 2 + (i % cols) * 89, y: 67 + Math.floor(i / cols) * step, w, h: step - 2 }));
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const me = ctx.me.id;
  const show = new Show(ctx.seed, ctx.players.map((p) => p.id));
  const byId = new Map(ctx.players.map((p) => [p.id, p]));
  const cells = layout(show.questions[0]!.options.length);
  return mountQuiz('bagsy', container, ctx, show, (kit) => {
    let tapped: { q: number; option: number; at: number } | null = null;
    let beaten = -Infinity; // when someone got there first
    kit.onMessage(() => {
      if (!tapped) return;
      const owner = show.ownersOf(tapped.q).get(tapped.option);
      if (!owner) return;
      if (owner !== me) beaten = ctx.now();
      tapped = null;
    });
    return {
      spots: () => cells,
      press(at, p, now) {
        if (p.kind !== 'ask' || now - p.start < OPENING_MS || show.isIn(p.q, me)) return;
        if (tapped?.q === p.q && now - tapped.at < RESEND_MS) return;
        const option = cells.findIndex((r) => inside(r, at));
        if (option < 0 || show.ownersOf(p.q).has(option)) return;
        tapped = { q: p.q, option, at: now };
        kit.send(['b', p.q, option]);
      },
      draw(c, p, now) {
        const question = show.questions[p.q]!;
        const owners = show.ownersOf(p.q);
        const pick = show.pickOf(p.q, me);
        const out = p.kind === 'reveal';
        const from = out ? show.outFrom(p.q, now - p.start) : Infinity;
        const mine = pick === null ? null : question.options[pick]!;
        if (out) {
          const told = !mine || mine.rank >= from;
          phoneHeader(c, p, now, !told ? 'AND...' : mine ? `+${mine.points}` : 'TOO SLOW!', !told ? PAL.mist : mine ? PAL.good : PAL.bad);
        } else if (now - beaten < BEATEN_MS && pick === null) phoneHeader(c, p, now, 'TAKEN!', PAL.bad);
        else phoneHeader(c, p, now, askLabel(question.theme, p.q, show.count));
        boxed(c, question.prompt, { x: 3, y: 26, w: 174, h: 38 }, { colour: PAL.yellow });
        question.options.forEach((option, i) => {
          const { x, y, w, h } = cells[i]!;
          const owner = owners.get(i);
          const isMine = owner === me || (!owner && tapped?.q === p.q && tapped.option === i);
          const told = option.rank >= from;
          const top = told && option.rank === 1;
          if (isMine || top) {
            rect(c, x, y, w, h, PAL.ink);
            rect(c, x + 1, y + 1, w - 2, h - 3, top ? PAL.grassD : PAL.gold);
          } else panel(c, x, y, w, h, { raised: !owner && !out && pick === null });
          const colour = isMine || top || (out ? told : !owner && pick === null) ? PAL.white : PAL.lavender;
          const wide = w > 100;
          const right = owner ? 14 : 0;
          if (told && wide) {
            text(c, option.name, x + 6, y + Math.floor(h / 2) - 9, { colour, shadow: true });
            text(c, option.label, x + 6, y + Math.floor(h / 2) + 1, { colour: isMine || top ? PAL.white : PAL.mist });
            text(c, ordinal(option.rank), x + w - 6 - right, y + Math.floor(h / 2) - 8, { scale: 2, align: 'right', colour, shadow: true });
          } else if (told) {
            boxed(c, option.name, { x: x + 3, y: y + 2, w: w - 6, h: h - 15 }, { colour, max: 1 });
            text(c, ordinal(option.rank), x + 5, y + h - 12, { colour: PAL.yellow });
          } else if (wide) boxed(c, option.name, { x: x + 5, y: y + 1, w: w - 10 - right, h: h - 6 }, { colour });
          else boxed(c, option.name, { x: x + 3, y: y + 2, w: w - 6, h: owner ? h - 15 : h - 5 }, { colour, max: 1 });
          if (owner) head(c, byId.get(owner)!, x + w - 14, wide ? y + (h - 12) / 2 : y + h - 14);
        });
      },
      closing: () => ({ title: `${show.score(me)} PTS`, cheer: show.score(me) >= 150 }),
    };
  });
}
