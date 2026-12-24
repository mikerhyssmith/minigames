// Full Tray on the big screen: every waiter side by side with their pile swaying, and the crockery going.

import type { StageContext, StageViewInstance } from '../types';
import { PAL, text } from '../pixel';
import { SHOW_W, TIMED_H, label, leader, mountShow } from '../animals/show';
import { MID, PITCH, START, TRAY_Y, WARN, type Fall, makeDrops, pileAt, spill } from './logic';
import { restaurant, smash, stack, tray, waiter } from './draw';

const DELAY_MS = 150;      // drawn this far behind, so there is always a next position to move towards
const FLOOR = 120;
const TRAY = 87;           // the tray's top, just over a waiter's head
const H = 2;               // a plate on the TV

interface Sample { at: number; x: number; lean: number }
interface Seat { samples: Sample[]; smashes: { t: number; left: number }[]; falls: Fall[]; plates: number; lost: number }

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const drops = makeDrops(ctx.seed);
  const seats = new Map<string, Seat>(ctx.players.map((p) => [p.id, { samples: [], smashes: [], falls: [], plates: START, lost: 0 }]));
  ctx.onMessage((m) => {
    const seat = seats.get(m.from);
    const d = m.data;
    if (!seat || !Array.isArray(d)) return;
    const [tag, a, b, c] = d as [unknown, number, number, number];
    if (tag === 't') {
      seat.samples.push({ at: m.at, x: a, lean: b / 100 });
      if (seat.samples.length > 8) seat.samples.shift();
      seat.plates = c;
    } else if (tag === 'n') {
      seat.plates = a;
      if (b <= seat.lost) return;
      // A smash: what was on top, from where this waiter was last seen.
      const last = seat.samples[seat.samples.length - 1];
      const before = pileAt(drops, seat.smashes, m.at).slice(0, a + b - seat.lost);
      seat.falls.push(...spill(before, last?.x ?? MID, (last?.lean ?? 1) < 0 ? -1 : 1, m.at));
      seat.smashes.push({ t: m.at, left: a });
      seat.lost = b;
    }
  });
  const score = (id: string): number => seats.get(id)!.plates;

  // Where a waiter is at time t, between the two positions around it.
  const poseAt = (seat: Seat, t: number): { x: number; lean: number } => {
    const s = seat.samples;
    const i = s.findIndex((p) => p.at > t);
    if (i < 0) return s[s.length - 1] ?? { x: MID, lean: 0 };
    const b = s[i]!;
    const a = s[i - 1] ?? b;
    const k = b.at > a.at ? (t - a.at) / (b.at - a.at) : 1;
    return { x: a.x + (b.x - a.x) * k, lean: a.lean + (b.lean - a.lean) * k };
  };

  return mountShow(container, ctx, {
    h: TIMED_H,
    debug: '__trayStage',
    score,
    status: () => leader(ctx.players, score) || 'Balance!',
    draw(c, now) {
      const n = ctx.players.length;
      const width = Math.min(100, (SHOW_W - 4) / n);
      const plateW = Math.min(24, Math.round(width - 7));
      const k = Math.max(0.45, Math.min(0.8, width / 70)); // how far the phone's sideways movement shows
      const running = now < ctx.durationMs;
      restaurant(c, SHOW_W, TIMED_H, FLOOR - 2, Math.max(0, Math.min(now, ctx.durationMs)) * 0.012);
      ctx.players.forEach((p, i) => {
        const seat = seats.get(p.id)!;
        const home = Math.round(SHOW_W / 2 + (i - (n - 1) / 2) * width);
        const pose = poseAt(seat, now - DELAY_MS);
        const x = Math.round(home + (pose.x - MID) * Math.min(0.3, width / 300));
        waiter(c, p, x, FLOOR, 1, running ? Math.max(0, now) + i * 130 : 0);
        tray(c, x, TRAY, plateW + 4);
        const pile = pileAt(drops, seat.smashes, now).slice(0, seat.plates);
        const warn = running && Math.abs(pose.lean) > WARN;
        stack(c, { x, y: TRAY, lean: pose.lean, w: plateW, h: H, k, warn, jitter: warn ? now : undefined }, pile);
        // The phone's picture, shrunk onto this waiter's: across by k, height by a plate for a plate.
        const map = (px: number, py: number): { x: number; y: number } => ({
          x: x + (px - pose.x) * k,
          y: Math.min(FLOOR, TRAY - ((TRAY_Y - py) * H) / PITCH),
        });
        for (const fall of seat.falls) smash(c, fall, now, plateW, H, FLOOR, map, 0.5);
        const top = TRAY - pile.length * H;
        text(c, String(seat.plates), home, Math.max(1, top - 10), { align: 'center', colour: PAL.yellow, shadow: true });
        label(c, p, home, FLOOR + 2, width);
      });
    },
  });
}
