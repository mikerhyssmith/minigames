// Crossfire. Wiring, input and drawing on top of the kit; the rules are in
// logic.ts. One seeded player is the gunner (taps the floor to call strikes),
// the rest are dodgers (relative drag, as Last Tile). Strikes, outs and the
// score all come from the ordered channel stream, so every phone agrees.

import { formatScore } from '../meta';
import type { MinigameContext, MinigameInstance } from '../types';
import {
  PALETTE, drawAvatar, drawHud, drawText, fillBackground, fillRoundRect, fitSize, mountGame, rgba,
  type Frame, type KitGhostPose,
} from '../kit';
import { BURST_MS, drawBurst, drawFloor, drawStrike } from './draw';
import {
  AVATAR_R, FLOOR, OUT_TAG, STRIKE_TAG,
  GRACE_MS, addDrag, allCountedOut, applyMessage, cooldownMs, strikeReadyAt, gunnerScore, isHit, isStale, judgeTime, nearFloor, newRound, outShare,
  startMover, startPositions, stepMover, survivedMs,
  type Mover, type Round, type Strike,
} from './logic';

declare global {
  interface Window {
    // Debug handles for scripted play, one per player id (several copies can share a page).
    __crossfire?: Record<string, {
      role: 'gunner' | 'dodger';
      round: Round;
      me: Mover | null;
      t(): number;
      outAt(): number | null;
      readyAt(): number;
      ghosts(): KitGhostPose[];
    }>;
  }
}

interface Pending {
  strike: Strike;
  arrivedT: number; // game time the message reached this phone
  done: boolean;
}

interface Burst {
  x: number;
  y: number;
  colour: string;
  startedAt: number; // performance.now()
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const instance = mountGame(container, ctx, (kit) => {
    const D = ctx.durationMs;
    const round = newRound(ctx.seed, ctx.players);
    const isGunner = round.gunnerId === ctx.me.id;
    const accent = isGunner ? PALETTE.bad : PALETTE.teal;
    const byId = new Map(ctx.players.map((p) => [p.id, p]));
    const start = startPositions(ctx.seed, round.dodgerIds)[ctx.me.id];
    const me: Mover | null = start ? startMover(start) : null; // the gunner has no avatar
    let outAt: number | null = null; // game time the dodger went out
    let lastT = 0;
    const pending: Pending[] = [];
    const bursts: Burst[] = [];
    let sentAt = -Infinity;          // gunner: game time of my last strike message
    let tapBlip: { x: number; y: number; at: number } | null = null;
    let denied = -Infinity;          // gunner: a tap that came too soon (wall-clock ms)
    let finishedEarly = false;

    // The gunner may strike again one cooldown after the last counted strike (from the
    // stream), or after my own last message, whichever is later. The cooldown depends on
    // the number of dodgers (logic.ts).
    const cooldown = cooldownMs(round.dodgerIds.length);
    const readyAt = (): number => strikeReadyAt(round.lastStrikeAt, sentAt, round.dodgerIds.length);

    if (isGunner) {
      kit.input({
        hold(down, at, _id, t) {
          if (!down || !nearFloor(at)) return;
          if (t < readyAt()) {
            denied = performance.now();
            return;
          }
          sentAt = t;
          tapBlip = { x: at.x, y: at.y, at: performance.now() };
          // Not drawn until it echoes back: the stream is the truth.
          kit.send([STRIKE_TAG, Math.round(at.x), Math.round(at.y)]);
        },
      });
    } else {
      kit.input({ drag: (dx, dy) => addDrag(me!, dx, dy) });
    }

    const goOut = (ms: number): void => {
      outAt = survivedMs(ms, D);
      bursts.push({ x: me!.x, y: me!.y, colour: ctx.me.colour, startedAt: performance.now() });
      kit.send([OUT_TAG, outAt]); // before finish: the last player's result ends the round at once
      try {
        navigator.vibrate?.(150);
      } catch {
        // not supported
      }
      kit.finish(outAt);
    };

    kit.onMessage((m) => {
      const applied = applyMessage(round, { from: m.from, at: m.at, data: m.data }, D);
      if (applied.kind === 'strike') {
        // The game time it reaches this phone on the shared clock (kit.t is 0 until the game starts, and
        // a phone that reloaded gets the round so far before that). A strike that went off long ago, as
        // the replay hands over, is not judged.
        const arrivedT = Math.max(kit.t, ctx.now());
        if (!isStale(applied.strike, arrivedT)) pending.push({ strike: applied.strike, arrivedT, done: false });
      } else if (applied.kind === 'out' && applied.id !== ctx.me.id) {
        // Another dodger is out: a burst where their ghost was, and the ghost goes at once.
        const g = kit.ghosts.poses().find((p) => p.player.id === applied.id);
        const who = byId.get(applied.id);
        if (g && who) bursts.push({ x: g.x, y: g.y, colour: who.colour, startedAt: performance.now() });
        kit.ghosts.drop(applied.id);
        if (isGunner && !finishedEarly && allCountedOut(round)) {
          finishedEarly = true;
          kit.finish(gunnerScore(round, D));
        }
      } else if (applied.kind === 'out') {
        // My own echo; nothing to do.
      }
    });

    window.__crossfire = {
      ...(window.__crossfire ?? {}),
      [ctx.me.id]: {
        role: isGunner ? 'gunner' : 'dodger', round, me, t: () => lastT, outAt: () => outAt, readyAt, ghosts: () => kit.ghosts.poses(),
      },
    };

    return {
      update(dt, t) {
        lastT = t;
        if (isGunner) {
          kit.progress(outShare(round));
          return;
        }
        if (outAt !== null) return;
        const px = me!.x;
        const py = me!.y;
        stepMover(me!, dt);
        kit.progress(t / D);
        kit.ghosts.publish(me!.x, me!.y);
        // Judge every strike whose time has come, from where I was at that moment.
        const prevT = t - dt;
        let hitAt: number | null = null;
        for (const p of pending) {
          if (p.done) continue;
          const jt = judgeTime(p.strike, p.arrivedT);
          if (t < jt) continue;
          p.done = true;
          const k = clamp01((jt - prevT) / dt);
          if (isHit(px + (me!.x - px) * k, py + (me!.y - py) * k, p.strike) && (hitAt === null || jt < hitAt)) hitAt = jt;
        }
        for (let i = pending.length - 1; i >= 0; i--) if (pending[i]!.done) pending.splice(i, 1);
        if (hitAt !== null) goOut(hitAt);
      },

      draw(c, f: Frame) {
        const gt = f.t + f.overMs; // strikes keep animating a moment after the game ends
        const now = performance.now();
        fillBackground(c);
        drawFloor(c, accent);

        // The role, in big letters on the floor while getting ready and for a moment after go.
        const intro = f.phase === 'ready' ? 1 : clamp01(1 - (f.t - 600) / 1400);
        if (intro > 0 && f.phase !== 'over') {
          drawText(c, isGunner ? 'GUNNER' : 'DODGE', 180, FLOOR.y + FLOOR.h / 2, {
            size: isGunner ? 62 : 62, colour: rgba(accent, 0.2 * intro),
          });
        }

        for (const s of round.strikes) {
          // Only strikes that have arrived are in the round: the gunner's own tap is not drawn until its echo.
          drawStrike(c, s, gt);
        }

        kit.ghosts.draw(c, { radius: AVATAR_R });
        for (const b of bursts) drawBurst(c, b.x, b.y, b.colour, (now - b.startedAt) / BURST_MS);

        if (me) drawMe(c, f);

        if (isGunner) drawGunnerHud(c, f, now);
        else drawDodgerHud(c, f);

        drawBanner(c, f);
        drawEnd(c, f);
      },

      score: () => (isGunner ? gunnerScore(round, D) : D),
    };

    function drawMe(c: CanvasRenderingContext2D, f: Frame): void {
      const m = me!;
      const sink = outAt === null ? 0 : Math.min(1, (f.t - outAt + f.overMs) / 450);
      c.save();
      c.globalAlpha = 1 - sink;
      c.fillStyle = rgba('#000000', 0.3);
      c.beginPath();
      c.ellipse(m.x + 2, m.y + AVATAR_R * 0.9, AVATAR_R * 0.95, AVATAR_R * 0.45, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
      // In a warning circle that has not gone off yet: a pulsing alarm ring and a "!".
      let danger = false;
      if (outAt === null && f.phase === 'playing') {
        for (const s of round.strikes) if (f.t < s.detonateAt && isHit(m.x, m.y, s)) danger = true;
      }
      if (danger) {
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 55);
        c.beginPath();
        c.arc(m.x, m.y, AVATAR_R + 5 + pulse * 3, 0, Math.PI * 2);
        c.lineWidth = 3;
        c.strokeStyle = rgba(PALETTE.yellow, 0.7 + 0.3 * pulse);
        c.stroke();
        drawText(c, '!', m.x, m.y - AVATAR_R - 16, { size: 22, colour: PALETTE.yellow });
      }
      drawAvatar(c, m.x, m.y - sink * 6, AVATAR_R, ctx.me.colour, { scale: 1 - sink * 0.7, alpha: 1 - sink });
      if (sink < 0.5) {
        // A white ring marks which avatar is mine among the ghosts.
        c.save();
        c.globalAlpha = 0.9 * (1 - sink * 2);
        c.beginPath();
        c.arc(m.x, m.y, AVATAR_R + 2.5, 0, Math.PI * 2);
        c.lineWidth = 2;
        c.strokeStyle = '#ffffff';
        c.stroke();
        c.restore();
      }
      if (f.phase === 'ready' || (f.phase === 'playing' && f.t < 2500)) {
        const bob = Math.sin(performance.now() / 160) * 3;
        drawText(c, 'YOU', m.x, m.y - AVATAR_R - 18 + bob, { size: 14, colour: '#ffffff', alpha: f.phase === 'ready' ? 1 : clamp01((2500 - f.t) / 600) });
      }
    }

    function drawBanner(c: CanvasRenderingContext2D, _f: Frame): void {
      const l1 = isGunner ? 'YOU ARE THE GUNNER' : 'DODGE: DRAG TO MOVE';
      const l2 = isGunner ? 'Tap the floor to strike' : 'Stay out of the circles';
      fillRoundRect(c, 16, 44, 328, 52, 16, accent);
      fillRoundRect(c, 16, 44, 328, 24, 16, rgba('#ffffff', 0.12));
      drawText(c, l1, 180, 61, { size: 21, colour: isGunner ? '#ffffff' : PALETTE.bg });
      drawText(c, l2, 180, 83, { size: 14, colour: isGunner ? rgba('#ffffff', 0.92) : rgba(PALETTE.bg, 0.8), weight: 700 });
    }

    function drawDodgerHud(c: CanvasRenderingContext2D, f: Frame): void {
      const t = outAt ?? Math.min(f.t, D);
      drawHud(c, 'CROSSFIRE', formatScore('crossfire', t));
      // Time bar under the floor.
      const frac = clamp01(t / D);
      fillRoundRect(c, 20, 556, 320, 12, 6, rgba('#000000', 0.3));
      if (frac > 0) fillRoundRect(c, 20, 556, Math.max(12, 320 * frac), 12, 6, accent);
      const outCount = round.out.size + (outAt !== null && !round.out.has(ctx.me.id) ? 1 : 0);
      const inCount = round.dodgerIds.length - outCount;
      const label = f.phase === 'ready' ? 'Drag anywhere. The finger never covers you.' : `${inCount} of ${round.dodgerIds.length} dodgers still in`;
      drawText(c, label, 180, 592, { size: 16, colour: PALETTE.textDim, weight: 700 });
    }

    function drawGunnerHud(c: CanvasRenderingContext2D, f: Frame, now: number): void {
      drawHud(c, 'CROSSFIRE', formatScore('crossfire', gunnerScore(round, D, f.t)));
      // Cooldown: fills while reloading, glows when a strike can be called.
      const ready = f.phase === 'playing' && f.t >= readyAt();
      // Before GRACE_MS the bar fills toward it and reads GET READY; after, it fills one cooldown at a time.
      const getReady = f.phase === 'ready' || (f.phase === 'playing' && f.t < GRACE_MS);
      const last = readyAt() - cooldown;
      const frac = f.phase === 'playing' ? clamp01(getReady ? f.t / GRACE_MS : (f.t - last) / cooldown) : f.phase === 'ready' ? 0 : 1;
      const shake = now - denied < 220 ? Math.sin(now / 24) * 3 : 0;
      if (f.phase !== 'over') {
        c.save();
        c.translate(shake, 0);
        fillRoundRect(c, 20, 552, 320, 26, 13, rgba('#000000', 0.3));
        const w = Math.max(26, 320 * frac);
        fillRoundRect(c, 20, 552, w, 26, 13, ready ? PALETTE.good : PALETTE.yellow);
        if (ready) fillRoundRect(c, 20, 552, 320, 26, 13, rgba('#ffffff', 0.08 + 0.08 * Math.sin(now / 150)));
        // The label is dark over the fill and light over the empty track.
        const label = getReady ? 'GET READY' : ready ? 'READY: TAP TO STRIKE' : 'RELOADING';
        c.save();
        c.beginPath();
        c.rect(20, 552, w, 26);
        c.clip();
        drawText(c, label, 180, 566, { size: 15, colour: PALETTE.bg });
        c.restore();
        c.save();
        c.beginPath();
        c.rect(20 + w, 552, 320 - w, 26);
        c.clip();
        drawText(c, label, 180, 566, { size: 15, colour: PALETTE.text });
        c.restore();
        c.restore();
      }
      const total = round.dodgerIds.length;
      drawText(c, `${round.out.size} of ${total} dodger${total === 1 ? '' : 's'} out`, 180, 600, { size: 16, colour: PALETTE.textDim, weight: 700 });
      // A little reticle where I just tapped; the real circle appears when the echo arrives.
      if (tapBlip) {
        const k = (now - tapBlip.at) / 280;
        if (k < 1) {
          c.beginPath();
          c.arc(tapBlip.x, tapBlip.y, 6 + 10 * k, 0, Math.PI * 2);
          c.lineWidth = 2;
          c.strokeStyle = rgba('#ffffff', 0.8 * (1 - k));
          c.stroke();
        }
      }
    }

    function drawEnd(c: CanvasRenderingContext2D, f: Frame): void {
      if (outAt !== null) {
        const a = Math.min(1, f.overMs / 200);
        c.fillStyle = rgba(PALETTE.bad, 0.22 * (1 - a * 0.5));
        c.fillRect(0, 0, 360, 640);
        const pop = 1 + Math.max(0, 1 - f.overMs / 220) * 0.35;
        const slide = Math.min(1, f.overMs / 160);
        c.save();
        c.globalAlpha = slide;
        fillRoundRect(c, 40, 250, 280, 170, 26, rgba(PALETTE.bg, 0.88));
        c.translate(180, 308);
        c.scale(pop, pop);
        drawText(c, 'OUT', 3, 4, { size: 88, colour: rgba('#000000', 0.4) });
        drawText(c, 'OUT', 0, 0, { size: 88, colour: PALETTE.bad });
        c.restore();
        drawText(c, `You lasted ${formatScore('crossfire', outAt)}`, 180, 380, { size: 24, colour: PALETTE.text, alpha: slide });
      } else if (f.phase === 'over') {
        const slide = Math.min(1, f.overMs / 200);
        c.save();
        c.globalAlpha = slide;
        fillRoundRect(c, 40, 250, 280, 170, 26, rgba(PALETTE.bg, 0.88));
        c.restore();
        if (isGunner) {
          const all = round.dodgerIds.length > 0 && round.out.size >= round.dodgerIds.length;
          drawText(c, all ? 'ALL OUT!' : 'TIME UP', 180, 310, { size: 50, colour: all ? PALETTE.good : PALETTE.yellow, alpha: slide });
          drawText(c, `Your score ${formatScore('crossfire', gunnerScore(round, D))}`, 180, 378, { size: 24, colour: PALETTE.text, alpha: slide });
        } else {
          drawText(c, 'SURVIVED!', 180, 310, { size: fitSize(c, 'SURVIVED!', 56, 256), colour: PALETTE.good, alpha: slide }); // the panel is 280 wide
          drawText(c, formatScore('crossfire', D), 180, 378, { size: 28, colour: PALETTE.text, alpha: slide });
        }
      }
    }
  });

  return {
    start: () => instance.start(),
    end: () => instance.end(),
    destroy() {
      if (window.__crossfire) {
        delete window.__crossfire[ctx.me.id];
        if (Object.keys(window.__crossfire).length === 0) delete window.__crossfire;
      }
      instance.destroy();
    },
  };
}
