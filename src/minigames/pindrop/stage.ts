// Pin Drop on the big screen: the map and who has locked in; then every pin, the true place and how far off
// everyone was.
import type { StageContext, StageViewInstance } from '../types';
import { ICON, PAL, rect, text } from '../pixel';
import { boxed, dashed, drawTarget, head, mapPicture } from '../quiz/draw';
import { mapInfo } from '../quiz/maps';
import { mountQuizStage } from '../quiz/stage-kit';
import { closestLine } from '../quiz/spoken';
import { LINE_AT, Show } from './logic';

const LIST_W = 138;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const show = new Show(ctx.seed, ctx.players.map((p) => p.id));
  // Nearest first; no pin last.
  const ranked = (q: number) =>
    ctx.players
      .map((player) => ({ player, result: show.resultOf(q, player.id) }))
      .sort((a, b) => (b.result?.points ?? -1) - (a.result?.points ?? -1));
  return mountQuizStage(container, ctx, show, {
    theme: (q) => show.questions[q]!.theme,
    question: (q) => show.questions[q]!.pin.question,
    draw(s, p, y, now) {
      const { c, W, H, unit } = s;
      const { pin, at } = show.questions[p.q]!;
      const { w, h, title } = mapInfo(pin.map);
      // The map at a whole number of device px per map px, whatever fits.
      const k = Math.max(1, Math.floor(Math.min(((W - LIST_W - 6) * unit) / w, ((H - y - 2) * unit) / h))) / unit;
      const mw = w * k;
      const mh = h * k;
      const mx = Math.round((W - LIST_W - mw) / 2);
      const my = Math.round(y + (H - y - mh) / 2);
      rect(c, mx - 1, my - 1, mw + 2, mh + 2, PAL.ink);
      c.drawImage(mapPicture(pin.map), mx, my, mw, mh);
      const out = p.kind === 'reveal';
      const shown = out && now - p.start >= LINE_AT;
      const pins = show.pinsAt(p.q);
      if (out) {
        const tx = mx + at.x * k;
        const ty = my + at.y * k;
        if (shown) for (const spot of pins.values()) dashed(c, mx + spot.x * k, my + spot.y * k, tx, ty, PAL.white);
        for (const pl of ctx.players) {
          const spot = pins.get(pl.id);
          if (spot) head(c, pl, mx + spot.x * k - 5, my + spot.y * k - 5);
        }
        if (shown) drawTarget(c, tx, ty, now);
      }
      const x = W - LIST_W + 2;
      boxed(c, shown ? pin.answer : title, { x, y: y + 1, w: LIST_W - 4, h: 18 }, { colour: shown ? PAL.yellow : PAL.mist, left: true });
      const rowH = Math.min(15, Math.floor((H - y - 22) / ctx.players.length));
      const rows = shown ? ranked(p.q) : ctx.players.map((player) => ({ player, result: null }));
      const tight = rowH < 11;
      rows.forEach(({ player, result }, i) => {
        // A crowd that would overlap goes in two columns, name cut short.
        const col = tight ? i % 2 : 0;
        const lx = x + col * 68;
        const ly = y + 22 + (tight ? Math.floor(i / 2) * 14 : i * rowH);
        head(c, player, lx, ly);
        const mark = shown ? (result ? (result.km === 0 ? ICON.star : `${result.km}${tight ? '' : 'km'}`) : ICON.cross) : show.isIn(p.q, player.id) ? ICON.tick : '';
        const wide = tight ? 66 : LIST_W - 4;
        const room = Math.max(0, Math.floor((wide - 16 - mark.length * 6) / 6));
        text(c, player.name.slice(0, room), lx + 13, ly + 2, { colour: shown || !mark ? PAL.white : PAL.mist });
        text(c, mark, lx + wide, ly + 2, { align: 'right', colour: shown ? (i === 0 && result ? PAL.good : PAL.mist) : PAL.good });
      });
    },
    lines: (p) => {
      const { pin } = show.questions[p.q]!;
      const best = ranked(p.q)[0];
      const spotOn = best?.result?.km === 0;
      const told = best?.result && (spotOn || ctx.players.length > 1) ? { name: best.player.name, spotOn } : null;
      return [{ at: p.start + LINE_AT, line: closestLine(pin.answer, told) }];
    },
  });
}
