// Full Tray on the phone: slide your finger to keep the tray under the pile while plates keep landing on it.
// The rules are in logic.ts.

import type { MinigameContext, MinigameInstance } from '../types';
import { type Game, type Kit, type RivalRow, drawRivalStrip, mountGame } from '../kit';
import { PAL, rect, text } from '../pixel';
import {
  DROP_MS, DURATION_MS, FLOOR_Y, MID, PITCH, PLATE_W, START, TRAY_Y, WARN, type Fall, type Plate, Tray, pileAt,
} from './logic';
import { type Stack, food, plate, restaurant, smash, stack, standAt, tray as drawTray, waiter } from './draw';

const FEET = 300;
const SEND_MS = 125;
const SCROLL = 0.014;       // px of room passing per ms
const TABLE_Y = 272;        // where the tray is set down at the end

declare global {
  interface Window {
    __tray?: { rivals(): string[]; plates(): number; angle(): number; x(): number; limit: number };
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true });
  return { ...game, destroy() { delete window.__tray; game.destroy(); } };
}

// The finger under the waiter, with an arrow each way.
function finger(c: CanvasRenderingContext2D, x: number): void {
  const y = 303;
  rect(c, x - 3, y - 1, 6, 9, PAL.ink);
  rect(c, x - 6, y + 6, 14, 11, PAL.ink);
  rect(c, x - 2, y, 4, 9, PAL.white);
  rect(c, x - 5, y + 7, 12, 9, PAL.white);
  for (const d of [1, 4]) rect(c, x + d, y + 7, 1, 4, PAL.snowShade);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      rect(c, x + side * (22 - i), y + 9 - i, 2, i * 2 + 2, PAL.ink);
      if (i > 0) rect(c, x + side * (22 - i), y + 10 - i, 1, i * 2, PAL.yellow);
    }
  }
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const game = new Tray(ctx.seed);
  const falls: Fall[] = [];
  const counts = new Map<string, number>();
  const mine: { t: number; left: number }[] = []; // our own smashes, as replayed to a reloaded phone
  let lost = 0;
  let started = false;
  let slid = false;
  let sentAt = -Infinity;
  let smashedAt = -Infinity;
  let toldAt = START;
  let warned = false;
  const tell = (): void => kit.send(['n', game.plates, game.lost]);

  kit.input({
    maxPointers: 3,
    drag(dx) {
      slid = true;
      game.drag(dx / 2);
    },
  });
  kit.onMessage((m) => {
    const d = m.data;
    if (!Array.isArray(d) || (d[0] !== 'n' && d[0] !== 't')) return;
    const plates = d[0] === 'n' ? d[1] : d[3];
    if (typeof plates !== 'number') return;
    counts.set(m.from, plates);
    if (m.from === me && d[0] === 'n' && Number(d[2]) > lost) {
      lost = Number(d[2]);
      mine.push({ t: m.at, left: plates });
    }
  });
  window.__tray = {
    rivals: () => ctx.players.filter((p) => p.id !== me).map((p) => p.id),
    plates: () => game.plates,
    angle: () => game.lean,
    x: () => game.x,
    limit: 1,
  };

  // The waiter, the tray and the pile.
  const scene = (c: CanvasRenderingContext2D, x: number, lean: number, pile: readonly Plate[], walkT: number, warn: boolean, jitter?: number): Stack => {
    const s: Stack = { x, y: TRAY_Y, lean, w: PLATE_W, h: PITCH, k: 1, warn, jitter };
    waiter(c, ctx.me, x, FEET, 2, walkT);
    drawTray(c, x, TRAY_Y, 42);
    stack(c, s, pile);
    return s;
  };

  return {
    update(_dt, t) {
      // A phone that reloaded starts late, with what it had when it went.
      if (!started && t > 1000) game.resume(t - 1000 / 60, pileAt(game.drops, mine, t), lost);
      started = true;
      const s = game.step();
      if (s) {
        falls.push(...s.falls);
        smashedAt = t;
        toldAt = game.plates;
        tell();
        try { navigator.vibrate?.([80, 40, 80]); } catch { /* unsupported */ }
      } else if (game.plates >= toldAt + 5) {
        toldAt = game.plates;
        tell();
      }
      if (game.warning && !warned) try { navigator.vibrate?.(25); } catch { /* unsupported */ }
      warned = game.warning;
      if (t - sentAt >= SEND_MS) {
        sentAt = t;
        kit.send(['t', Math.round(game.x), Math.round(game.lean * 100), game.plates], { volatile: true });
      }
      kit.progress(t / DURATION_MS);
    },
    draw(c, f) {
      if (f.phase === 'ready') {
        // The demonstration: a pile tipping each way and the finger bringing the tray under it.
        const a = f.readyMs / 520;
        const x = Math.round(MID + 30 * Math.sin(a - 0.6));
        restaurant(c, 180, 320, 268, f.readyMs * SCROLL);
        scene(c, x, 0.8 * Math.sin(a) * (1 - 0.25 * Math.cos(a - 0.6)), game.drops.slice(0, 12), f.readyMs, false);
        finger(c, x);
        return;
      }
      const t = f.t + f.overMs;
      const over = f.phase === 'over';
      restaurant(c, 180, 320, 268, (over ? f.t : t) * SCROLL);
      if (over) {
        // Set down on a table with a flourish.
        const k = Math.min(1, f.overMs / 500);
        const to = Math.max(62, Math.min(118, game.x));
        const x = game.x + (to - game.x) * k;
        const y = Math.round(TRAY_Y + (TABLE_Y - TRAY_Y) * k);
        rect(c, to - 28, TABLE_Y + 4, 56, 9, PAL.ink);
        rect(c, to - 27, TABLE_Y + 5, 54, 3, PAL.bad);
        rect(c, to - 27, TABLE_Y + 8, 54, 4, PAL.trackD);
        rect(c, to - 4, TABLE_Y + 13, 8, 26, PAL.ink);
        rect(c, to - 14, TABLE_Y + 36, 28, 4, PAL.ink);
        waiter(c, ctx.me, x - 44 * k, FEET, 2, k < 1 ? t : 0);
        drawTray(c, x, y, 42);
        stack(c, { x, y, lean: game.lean * (1 - k), w: PLATE_W, h: PITCH, k: 1 }, game.pile);
        if (k >= 1) {
          for (const [dx, dy] of [[-34, -6], [33, -18], [-30, -40], [30, -52]] as const) {
            if ((Math.floor(f.overMs / 110) + dx) % 2) continue;
            rect(c, x + dx - 3, y + dy, 7, 1, PAL.yellow);
            rect(c, x + dx, y + dy - 3, 1, 7, PAL.yellow);
          }
        }
        for (const fall of falls) smash(c, fall, t, PLATE_W, PITCH, FLOOR_Y, (px, py) => ({ x: px, y: py }), 1);
        text(c, String(game.plates), 176, 3, { scale: 3, align: 'right', colour: PAL.yellow, shadow: true });
        return;
      }

      const warn = game.warning;
      const s = scene(c, Math.round(game.x), game.lean, game.pile, t, warn && Math.floor(t / 120) % 2 === 0, warn ? t : undefined);
      // The next plate, coming straight down onto wherever the top of the pile is now.
      const next = game.falling();
      if (next) {
        const n = game.plates;
        const at = standAt(s, n, n + 1);
        const k = Math.max(0, next.k);
        const y = Math.round(-6 + (at.y + 6) * k * k);
        plate(c, at.x, y, PLATE_W, PITCH, next.drop.colour);
        food(c, at.x, y - 4, next.drop.food);
      }
      for (let i = falls.length - 1; i >= 0; i--) {
        if (t - falls[i]!.t > 3000) falls.splice(i, 1);
        else smash(c, falls[i]!, t, PLATE_W, PITCH, FLOOR_Y, (px, py) => ({ x: px, y: py }), 1);
      }
      if (warn && Math.abs(game.lean) > WARN) {
        const at = standAt(s, game.plates - 1, game.plates);
        const side = game.lean > 0 ? -1 : 1;
        const x = Math.max(8, Math.min(172, at.x + side * 30));
        text(c, '!', x, Math.max(36, at.y - 12), { scale: 3, align: 'center', colour: PAL.bad, shadow: true });
      }
      if (t - smashedAt < 700) text(c, 'CRASH!', game.x > MID ? 40 : 140, 70, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
      if (!slid && f.t < 6000 && Math.abs(game.lean) > 0.15) finger(c, Math.round(game.x + Math.sign(game.lean) * ((f.t % 700) / 30)));

      text(c, String(game.plates), 176, 3, { scale: 3, align: 'right', colour: PAL.white, shadow: true });
      const rows: RivalRow[] = ctx.players.map((p) => {
        const n = p.id === me ? game.plates : counts.get(p.id);
        return { id: p.id, name: p.name, colour: p.colour, character: p.character, score: n ?? null, text: n === undefined ? '' : String(n) };
      });
      drawRivalStrip(c, 0, 26, rows, me, { direction: 'higher-wins' });
    },
    score: () => game.plates,
    handIn: () => tell(),
  };
}
