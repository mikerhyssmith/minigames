// Fuse on the phone. Wiring, input and drawing on top of the kit; the rules are
// in logic.ts, which every phone runs on the same stream. A tap sends
// ['t', targetId] and nothing moves until the echo comes back.

import { formatScore } from '../meta';
import type { MinigameContext, MinigameInstance } from '../types';
import {
  PALETTE, drawHud, drawText, fillBackground, fillRoundRect, mountGame, rgba,
  type Frame,
} from '../kit';
import {
  BLAST_MS, bombPose, clamp01, drawBlast, drawBomb, drawPips, drawPlayer, ellipsePerimeter, phonePoints,
  pipLanding, pulseOf, shortName, type Pt, type Ring,
} from './draw';
import {
  BOMB_COUNT, FIRST_BOMB_MS, MIN_HOLD_MS, THROW_TAG,
  advance, applyMessage, bombsLeft, createFuse, glowOf, holdReady, scoreOf, type FuseState,
} from './logic';

// The ring: an ellipse that uses the portrait arena. The local player is at the bottom.
export const RING: Ring = { cx: 180, cy: 352, rx: 122, ry: 200 };
export const TAP_RADIUS = 46;       // a tap goes to the nearest rival within this many units
export const EARLY_TAP_MS = 220;    // a tap this long before the bomb is ready is held and sent when it is
const SEND_GUARD_MS = 200;          // after sending, wait this long for the echo before sending again

export function avatarRadius(n: number): number {
  const spacing = ellipsePerimeter(RING.rx, RING.ry) / n;
  return Math.min(31, Math.max(19, spacing * 0.29));
}

declare global {
  interface Window {
    // Debug handle for scripted play (the last copy mounted; each container also carries its own as __fuse).
    __fuse?: FuseDebug;
  }
}

export interface FuseDebug {
  me: number;
  points: Pt[];                    // logical position of every player's avatar, by player index
  state(t?: number): FuseState;    // the rules' state at game time t (default: now)
  t(): number;
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const instance = mountGame(container, ctx, (kit) => {
    const players = ctx.players;
    const n = players.length;
    const ids = players.map((p) => p.id);
    const me = Math.max(0, ids.indexOf(ctx.me.id));
    const points = phonePoints(n, me, RING);
    const R = avatarRadius(n);
    const bombR = R * 0.74;
    const nameSize = n <= 6 ? 15 : 12;
    const nameMax = n <= 6 ? 9 : 7;

    let committed = createFuse(ctx.seed, ids); // what the stream says so far; only messages move it
    let lastT = 0;
    let sentAt = -1e9;
    let queued: { target: number; until: number } | null = null; // an early tap, sent when the bomb is ready
    const ripples: { x: number; y: number; t: number }[] = [];
    let seenHolderMe = false;
    let seenExplosions = 0;

    kit.onMessage((m) => {
      committed = applyMessage(committed, m);
    });

    const anchor = (i: number): Pt => {
      const p = points[i]!;
      const dx = RING.cx - p.x;
      const dy = RING.cy - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const off = R + bombR * 0.55;
      return { x: p.x + (dx / d) * off, y: p.y + (dy / d) * off };
    };

    const send = (target: number, t: number): void => {
      sentAt = t;
      queued = null;
      kit.send([THROW_TAG, ids[target]!]);
    };

    kit.input({
      hold(down, at, _id, t) {
        if (!down) return;
        const s = advance(committed, t);
        if (!s.live || s.holder !== me) return;
        // The nearest rival to the touch, if it is close enough.
        let target = -1;
        let best = TAP_RADIUS;
        for (let i = 0; i < n; i++) {
          if (i === me) continue;
          const d = Math.hypot(points[i]!.x - at.x, points[i]!.y - at.y);
          if (d <= best) {
            best = d;
            target = i;
          }
        }
        if (target < 0) return;
        ripples.push({ x: points[target]!.x, y: points[target]!.y, t });
        if (t - sentAt < SEND_GUARD_MS) return;
        const held = t - s.heldSince;
        if (held >= MIN_HOLD_MS) send(target, t);
        else if (held >= MIN_HOLD_MS - EARLY_TAP_MS) queued = { target, until: s.heldSince + MIN_HOLD_MS + 400 };
      },
    });

    (container as HTMLElement & { __fuse?: FuseDebug }).__fuse = window.__fuse = {
      me,
      points,
      state: (t = lastT) => advance(committed, t),
      t: () => lastT,
    };

    function vibrate(pattern: number | number[]): void {
      try {
        navigator.vibrate?.(pattern);
      } catch {
        // not supported
      }
    }

    return {
      update(_dt, t) {
        lastT = t;
        kit.progress(t / ctx.durationMs);
        const s = advance(committed, t);
        const mine = s.live && s.holder === me;
        if (mine && !seenHolderMe) vibrate([80, 50, 80]);
        seenHolderMe = mine;
        if (s.explosions.length > seenExplosions) {
          if (s.explosions[s.explosions.length - 1]!.victim === me) vibrate(260);
          seenExplosions = s.explosions.length;
        }
        if (queued) {
          if (!mine || t > queued.until) queued = null;
          else if (t - s.heldSince >= MIN_HOLD_MS) send(queued.target, t);
        }
      },

      draw(c, f: Frame) {
        const t = f.t;
        const s = advance(committed, t);
        const mine = s.live && s.holder === me;
        const glow = glowOf(s, t);
        const pulse = pulseOf(glow);
        const lastBlast = s.explosions[s.explosions.length - 1];
        const blastK = lastBlast ? (t - lastBlast.at) / BLAST_MS : 2;
        const hitMe = lastBlast?.victim === me && blastK < 1;

        fillBackground(c);
        c.save();
        if (hitMe && blastK < 0.3) c.translate(Math.sin(t / 22) * 5 * (1 - blastK / 0.3), Math.cos(t / 17) * 4 * (1 - blastK / 0.3));

        // The track the ring sits on.
        c.beginPath();
        c.ellipse(RING.cx, RING.cy, RING.rx, RING.ry, 0, 0, Math.PI * 2);
        c.strokeStyle = rgba(PALETTE.surfaceRaised, 0.7);
        c.lineWidth = 4;
        c.stroke();

        // Holding the bomb: the whole screen goes warm.
        if (mine) {
          const a = 0.2 + 0.1 * Math.sin(t / 140) + (glow > 0 ? 0.12 * pulse : 0);
          const g = c.createRadialGradient(RING.cx, RING.cy, 60, RING.cx, RING.cy, 420);
          g.addColorStop(0, rgba(PALETTE.bad, 0.05));
          g.addColorStop(1, rgba(PALETTE.bad, a + 0.25));
          c.fillStyle = g;
          c.fillRect(0, 0, 360, 640);
          c.lineWidth = 8;
          c.strokeStyle = rgba(PALETTE.bad, 0.55 + 0.35 * Math.sin(t / 140));
          c.strokeRect(4, 4, 352, 632);
        }

        // Players.
        for (let i = 0; i < n; i++) {
          const p = players[i]!;
          const pt = points[i]!;
          const hurtK = lastBlast && lastBlast.victim === i ? clamp01((t - lastBlast.at) / 600) : 1;
          const isHolder = s.live && s.holder === i;
          if (isHolder) {
            c.beginPath();
            c.arc(pt.x, pt.y, R + 7 + (glow > 0 ? pulse * 3 : 0), 0, Math.PI * 2);
            c.strokeStyle = glow > 0 ? PALETTE.bad : PALETTE.yellow;
            c.lineWidth = i === me ? 5 : 4;
            c.stroke();
          }
          if (i === me) {
            c.beginPath();
            c.arc(pt.x, pt.y, R + 3, 0, Math.PI * 2);
            c.strokeStyle = rgba('#ffffff', 0.9);
            c.lineWidth = 2;
            c.stroke();
          }
          drawPlayer(c, p, pt.x, pt.y, R, { hurt: 1 - hurtK });
          drawText(c, shortName(p.name, nameMax), pt.x, pt.y + R + nameSize * 0.95 + 3, {
            size: nameSize, colour: i === me ? PALETTE.yellow : PALETTE.text,
          });
          if (i === me) {
            fillRoundRect(c, pt.x - 17, pt.y + R + nameSize * 1.95 + 1, 34, 15, 7, PALETTE.yellow);
            drawText(c, 'YOU', pt.x, pt.y + R + nameSize * 1.95 + 8.5, { size: 11, colour: PALETTE.bg });
          }
          const side = pt.x < RING.cx - 30 ? -1 : 1;
          drawPips(c, pt.x + side * (R + 9), pt.y, s.hits[i]!, 3.2, {
            vertical: true,
            landing: (k) => pipLanding(s, i, k, t),
          });
        }

        // The bomb, and the blast on whoever it caught.
        const pose = bombPose(s, t, anchor);
        if (pose) drawBomb(c, pose.x, pose.y, bombR * pose.scale * (mine && !pose.flying ? 1.15 : 1), { glow, t });
        for (const e of s.explosions.slice(-2)) {
          const k = (t - e.at) / BLAST_MS;
          const v = points[e.victim]!;
          if (k > 0 && k < 1) drawBlast(c, v.x, v.y, R, k, ctx.seed * 31 + e.bomb);
        }

        // Taps: a ring where the touch went.
        for (let i = ripples.length - 1; i >= 0; i--) {
          const k = (t - ripples[i]!.t) / 320;
          if (k >= 1 || k < 0) {
            if (k >= 1) ripples.splice(i, 1);
            continue;
          }
          c.beginPath();
          c.arc(ripples[i]!.x, ripples[i]!.y, R * (0.9 + 0.7 * k), 0, Math.PI * 2);
          c.strokeStyle = rgba('#ffffff', 0.8 * (1 - k));
          c.lineWidth = 4 * (1 - k) + 1;
          c.stroke();
        }
        c.restore();

        // The middle of the ring: what to do.
        const midY = RING.cy;
        const left = bombsLeft(s);
        if (f.phase === 'ready') {
          drawText(c, 'GET READY', RING.cx, midY - 20, { size: 30, colour: PALETTE.yellow });
          drawText(c, 'Pass the bomb on', RING.cx, midY + 14, { size: 17, colour: PALETTE.textDim });
        } else if (mine) {
          const ready = holdReady(s, t);
          const wob = ready >= 1 ? 1 + 0.05 * Math.sin(t / 110) : 1;
          c.save();
          c.translate(RING.cx, midY - 12);
          c.scale(wob, wob);
          drawText(c, 'THROW IT', 3, 4, { size: 40, colour: rgba('#000000', 0.45), alpha: ready >= 1 ? 1 : 0.5 });
          drawText(c, 'THROW IT', 0, 0, { size: 40, colour: PALETTE.yellow, alpha: ready >= 1 ? 1 : 0.55 });
          c.restore();
          drawText(c, 'Tap a rival', RING.cx, midY + 24, { size: 19, colour: PALETTE.text, alpha: ready >= 1 ? 1 : 0.6 });
          fillRoundRect(c, RING.cx - 62, midY + 46, 124, 9, 4.5, rgba('#000000', 0.35));
          if (ready > 0) fillRoundRect(c, RING.cx - 62, midY + 46, 124 * ready, 9, 4.5, ready >= 1 ? PALETTE.good : PALETTE.yellow);
        } else if (blastK >= 0 && blastK < 1 && lastBlast) {
          const who = lastBlast.victim === me ? 'You' : shortName(players[lastBlast.victim]!.name, 10);
          const pop = 1 + Math.max(0, 1 - blastK * 5) * 0.4;
          c.save();
          c.translate(RING.cx, midY - 10);
          c.scale(pop, pop);
          drawText(c, 'BOOM', 3, 4, { size: 54, colour: rgba('#000000', 0.45) });
          drawText(c, 'BOOM', 0, 0, { size: 54, colour: lastBlast.victim === me ? PALETTE.bad : PALETTE.yellow });
          c.restore();
          drawText(c, lastBlast.victim === me ? 'You are hit' : `${who} is hit`, RING.cx, midY + 30, { size: 20, colour: PALETTE.text });
        } else if (s.live) {
          const holder = players[s.holder]!;
          drawText(c, shortName(holder.name, 10), RING.cx, midY - 14, { size: 26, colour: holder.colour });
          drawText(c, 'has the bomb', RING.cx, midY + 16, { size: 19, colour: PALETTE.textDim });
        } else if (left > 0) {
          drawText(c, t < FIRST_BOMB_MS ? 'BOMB INCOMING' : 'NEXT BOMB', RING.cx, midY - 6, { size: 24, colour: PALETTE.yellow });
        } else {
          drawText(c, 'ALL BLOWN', RING.cx, midY - 6, { size: 28, colour: PALETTE.yellow });
        }

        // Header: the game, my score so far, and the bombs still to go off.
        drawHud(c, 'FUSE', formatScore('fuse', scoreOf(s, me, t)));
        for (let b = 0; b < BOMB_COUNT; b++) {
          const x = RING.cx + (b - (BOMB_COUNT - 1) / 2) * 24;
          const gone = b < s.explosions.length;
          c.beginPath();
          c.arc(x, 52, 7, 0, Math.PI * 2);
          if (gone) {
            c.strokeStyle = rgba('#ffffff', 0.25);
            c.lineWidth = 2;
            c.stroke();
          } else {
            c.fillStyle = s.live && b === s.bomb ? PALETTE.yellow : PALETTE.textDim;
            c.fill();
          }
        }
        if (hitMe) {
          c.fillStyle = rgba(blastK < 0.12 ? '#ffffff' : PALETTE.bad, 0.5 * (1 - blastK) * (blastK < 0.12 ? 1.4 : 0.8));
          c.fillRect(0, 0, 360, 640);
        }
      },

      score: () => scoreOf(advance(committed, ctx.durationMs), me, ctx.durationMs),
    };
  });

  return {
    start: () => instance.start(),
    end: () => instance.end(),
    destroy() {
      delete window.__fuse;
      instance.destroy();
    },
  };
}
