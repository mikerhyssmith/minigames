// Bagsy on the phone: the list, and whoever has bagsied what. The rules are in logic.ts.
import type { MinigameContext, MinigameInstance } from '../types';
import { PAL, panel, rect, text } from '../pixel';
import { ordinal } from '../kit';
import { type Rect, askLabel, boxed, head, inside, phoneHeader } from '../quiz/draw';
import { OPENING_MS, mountQuiz } from '../quiz/phone';
import { Show } from './logic';

const RESEND_MS = 1500;
export const BEATEN_MS = 1200; // the flash and the band when someone got there first
const BUZZ = [250, 100, 250];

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
    let beaten: { q: number; option: number; owner: string; at: number } | null = null; // someone got there first
    kit.onMessage(() => {
      if (!tapped) return;
      const owner = show.ownersOf(tapped.q).get(tapped.option);
      if (!owner) return;
      if (owner !== me) {
        beaten = { q: tapped.q, option: tapped.option, owner, at: ctx.now() };
        try {
          navigator.vibrate?.(BUZZ);
        } catch {
          // no buzz here
        }
      }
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
        beaten = null;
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
        } else phoneHeader(c, p, now, askLabel(question.theme, p.q, show.count));
        boxed(c, question.prompt, { x: 3, y: 26, w: 174, h: 38 }, { colour: PAL.yellow });
        const lost = !out && beaten?.q === p.q && now - beaten.at < BEATEN_MS ? beaten : null;
        const taker = lost ? `${byId.get(lost.owner)!.name.toUpperCase()} GOT IT!` : '';
        question.options.forEach((option, i) => {
          const { x, y, w, h } = cells[i]!;
          const owner = owners.get(i);
          const isMine = owner === me || (!owner && tapped?.q === p.q && tapped.option === i);
          const told = option.rank >= from;
          const top = told && option.rank === 1;
          const wide = w > 100;
          if (lost?.option === i) {
            // The one you went for: flashing red, stamped with who got it.
            rect(c, x, y, w, h, PAL.white);
            rect(c, x + 1, y + 1, w - 2, h - 2, Math.floor((now - lost.at) / 150) % 2 ? PAL.trackD : PAL.bad);
            head(c, byId.get(lost.owner)!, x + 4, y + Math.floor(h / 2) - 5);
            const mx = x + Math.floor((w + 16) / 2);
            text(c, byId.get(lost.owner)!.name.toUpperCase(), mx, y + Math.floor(h / 2) - 9, { align: 'center', colour: PAL.white, shadow: true });
            text(c, 'GOT IT!', mx, y + Math.floor(h / 2) + 2, { align: 'center', colour: PAL.white, shadow: true });
            return;
          }
          if (owner && owner !== me && !out) {
            // Gone: pressed in, dark, the taker's face on it.
            rect(c, x, y, w, h, PAL.slate);
            rect(c, x + 1, y + 2, w - 2, h - 3, PAL.ink);
            const face = y + Math.floor(h / 2) - 5;
            boxed(c, option.name, { x: x + 3, y: y + 2, w: w - 20, h: h - 3 }, { colour: PAL.lavender, max: 1 });
            head(c, byId.get(owner)!, x + w - 14, face);
            return;
          }
          if (isMine || top) {
            rect(c, x, y, w, h, PAL.ink);
            rect(c, x + 1, y + 1, w - 2, h - 3, top ? PAL.grassD : PAL.gold);
          } else panel(c, x, y, w, h, { raised: !owner && !out && pick === null });
          const colour = isMine || top || (out ? told : !owner && pick === null) ? PAL.white : PAL.lavender;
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
        if (lost) {
          // Across the top, clear of the list: a tap on another item counts at once.
          rect(c, 0, 16, 180, 49, PAL.white);
          rect(c, 0, 17, 180, 47, PAL.bad);
          boxed(c, taker, { x: 2, y: 19, w: 176, h: 22 }, { colour: PAL.white });
          boxed(c, 'PICK AGAIN!', { x: 2, y: 42, w: 176, h: 20 }, { colour: PAL.yellow });
        }
      },
      closing: () => ({ title: `${show.score(me)} PTS`, cheer: show.score(me) >= 150 }),
    };
  });
}
