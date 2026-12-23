// Pin Drop on the phone: touch the map and the pin is there, slide to put it right (a glass shows what is
// under the finger), lock it. The rules are in logic.ts.
import type { MinigameContext, MinigameInstance } from '../types';
import { PAL, button, rect, teamRamp, text } from '../pixel';
import { type Rect, askLabel, boxed, dashed, drawPin, drawTarget, inside, mapPicture, phoneHeader } from '../quiz/draw';
import { mapInfo, type MapId, type XY } from '../quiz/maps';
import { mountQuiz } from '../quiz/phone';
import { LINE_AT, Show, clampTo } from './logic';

const LOCK: Rect = { x: 30, y: 296, w: 120, h: 23 };
const SEND_MS = 350;
const RESEND_MS = 1500;
const GLASS = 57; // px across
const ZOOM = 3;

function frameOf(map: MapId): Rect {
  const { w, h } = mapInfo(map);
  return { x: Math.floor((180 - w) / 2), y: 80 + Math.floor((214 - h) / 2), w, h };
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const me = ctx.me.id;
  const show = new Show(ctx.seed, ctx.players.map((p) => p.id));
  return mountQuiz('pindrop', container, ctx, show, (kit) => {
    let mine: { q: number; spot: XY; sent: string; at: number } | null = null; // the pin under my finger
    let holding = false;
    let lockedAt: { q: number; at: number } | null = null;
    const isLocked = (q: number, now: number): boolean => show.isIn(q, me) || (lockedAt?.q === q && now - lockedAt.at < RESEND_MS);
    const mapOf = (q: number): MapId => show.questions[q]!.pin.map;

    function push(now: number): void {
      if (!mine) return;
      const data = ['p', mine.q, Math.round(mine.spot.x * 10), Math.round(mine.spot.y * 10)];
      const key = data.join();
      if (mine.sent === key) return;
      mine.sent = key;
      mine.at = now;
      kit.send(data);
    }
    function move(q: number, at: XY): void {
      const f = frameOf(mapOf(q));
      const spot = clampTo(mapOf(q), { x: at.x - f.x, y: at.y - f.y });
      if (mine?.q === q) mine.spot = spot;
      else mine = { q, spot, sent: '', at: -Infinity };
    }

    return {
      spots: (p) => [frameOf(mapOf(p.q)), LOCK],
      press(at, p, now) {
        if (p.kind !== 'ask' || isLocked(p.q, now)) return;
        if (mine?.q === p.q && inside({ x: LOCK.x - 6, y: LOCK.y - 1, w: LOCK.w + 12, h: 26 }, at)) {
          push(now);
          lockedAt = { q: p.q, at: now };
          kit.send(['l', p.q]);
          return;
        }
        const f = frameOf(mapOf(p.q));
        if (!inside({ x: f.x - 4, y: f.y - 4, w: f.w + 8, h: f.h + 8 }, at)) return;
        holding = true;
        move(p.q, at);
        push(now);
      },
      drag(at, p) {
        if (holding && p.kind === 'ask' && mine?.q === p.q && !isLocked(p.q, ctx.now())) move(p.q, at);
      },
      release(p, now) {
        if (holding && p.kind === 'ask' && mine?.q === p.q) push(now);
        holding = false;
      },
      // A pin still on the move is sent now and then, so the clock running out finds it where it is.
      tick(p, now) {
        if (p.kind !== 'ask') holding = false;
        else if (holding && mine?.q === p.q && now - mine.at >= SEND_MS) push(now);
      },
      draw(c, p, now) {
        const question = show.questions[p.q]!;
        const { pin } = question;
        const f = frameOf(pin.map);
        const out = p.kind === 'reveal';
        const shown = out && now - p.start >= LINE_AT;
        const result = show.resultOf(p.q, me);
        if (!out) phoneHeader(c, p, now, askLabel(question.theme, p.q, show.count));
        else if (!shown) phoneHeader(c, p, now, 'AND...');
        else phoneHeader(c, p, now, result ? `+${result.points}` : 'NO PIN!', result && result.points > 0 ? PAL.good : PAL.bad);
        boxed(c, shown ? pin.answer : pin.question, { x: 3, y: 25, w: 174, h: 54 }, { colour: shown ? PAL.yellow : PAL.white });
        rect(c, f.x - 1, f.y - 1, f.w + 2, f.h + 2, PAL.ink);
        c.drawImage(mapPicture(pin.map), f.x, f.y);

        const spot = out ? show.pinsAt(p.q).get(me) : mine?.q === p.q ? mine.spot : show.pinsAt(p.q).get(me);
        if (shown) {
          // Everyone else as a small marker in their colour, then the way from my pin to the place.
          for (const pl of ctx.players) {
            const at = pl.id === me ? undefined : show.pinsAt(p.q).get(pl.id);
            if (!at) continue;
            rect(c, f.x + at.x - 2, f.y + at.y - 2, 5, 5, PAL.ink);
            rect(c, f.x + at.x - 1, f.y + at.y - 1, 3, 3, teamRamp(pl.colour).mid);
          }
          if (spot) dashed(c, f.x + spot.x, f.y + spot.y, f.x + question.at.x, f.y + question.at.y, PAL.white);
          drawTarget(c, f.x + question.at.x, f.y + question.at.y, now);
        }
        if (spot) drawPin(c, f.x + spot.x, f.y + spot.y, ctx.me.colour);
        if (shown) {
          text(c, !result ? '' : result.km === 0 ? 'SPOT ON!' : `${result.km} KM`, 90, 299, { scale: 2, align: 'center', shadow: true });
          return;
        }
        if (out) return;
        if (isLocked(p.q, now)) text(c, 'LOCKED IN', 90, 303, { align: 'center', colour: PAL.good });
        else if (spot) button(c, LOCK.x, LOCK.y, LOCK.w, LOCK.h, 'LOCK IT IN', { main: true });
        if (holding && spot) glass(c, pin.map, spot, f);
      },
      closing: () => ({ title: `${show.score(me)} PTS`, cheer: show.score(me) >= 1600 }),
    };

    // What the finger hides, three times as big, in the corner it is not in.
    function glass(c: CanvasRenderingContext2D, map: MapId, spot: XY, f: Rect): void {
      const gx = spot.x > f.w / 2 ? 2 : 178 - GLASS;
      const gy = f.y + spot.y > 80 + GLASS + 24 ? 80 : 294 - GLASS;
      const part = (GLASS - 2) / ZOOM;
      rect(c, gx, gy, GLASS, GLASS, PAL.white);
      rect(c, gx + 1, gy + 1, GLASS - 2, GLASS - 2, PAL.waterD);
      c.save();
      c.beginPath();
      c.rect(gx + 1, gy + 1, GLASS - 2, GLASS - 2);
      c.clip();
      const { w, h } = mapInfo(map);
      c.drawImage(mapPicture(map), Math.round(gx + 1 - (spot.x - part / 2) * ZOOM), Math.round(gy + 1 - (spot.y - part / 2) * ZOOM), w * ZOOM, h * ZOOM);
      c.restore();
      const mx = gx + (GLASS - 1) / 2;
      const my = gy + (GLASS - 1) / 2;
      rect(c, mx - 6, my, 13, 1, PAL.ink);
      rect(c, mx, my - 6, 1, 13, PAL.ink);
      rect(c, mx - 1, my - 1, 3, 3, teamRamp(ctx.me.colour).mid);
    }
  });
}
