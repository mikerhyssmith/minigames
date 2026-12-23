// Sunday Roast on the phone: hold to creep up the kitchen, let go before the cook turns round. The rules are
// in logic.ts; the cook on this screen is the one on the TV, so either can be watched.

import type { MinigameContext, MinigameInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { type Game, type Kit, mountGame } from '../kit';
import { PAL, drawCharacter, drawGestureHint, rect, text } from '../pixel';
import { type CookBeat, DURATION_MS, MODES, TRIP, Thief, cookAt, makeShift } from './logic';
import { cook, counter, drumstick, floor, roast, shadow, wall } from './draw';

declare global {
  interface Window {
    __roast?: { thief: Thief; cook(t: number): CookBeat; t(): number; rivals(): string[] };
  }
}

const DOOR_Y = 306; // feet, art px
const COUNTER_Y = 146;
const yOf = (p: number): number => Math.round(DOOR_Y - (DOOR_Y - COUNTER_Y) * (p / TRIP));

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true });
  return { ...game, destroy() { delete window.__roast; game.destroy(); } };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const thief = new Thief(makeShift(ctx.seed));
  const fingers = new Set<number>();
  let told = 0; // the last bite sent
  const others = ctx.players.filter((p) => p.id !== ctx.me.id);
  // Everyone has a strip of floor of their own, mine in the middle.
  const laneOf = (id: string): number => {
    const i = others.findIndex((p) => p.id === id);
    const step = 72 / Math.max(1, Math.ceil(others.length / 2));
    return Math.round(90 + (i % 2 ? 1 : -1) * (12 + step * (Math.floor(i / 2) + 0.5)));
  };

  kit.input({
    maxPointers: 5,
    hold(down, _at, id) {
      if (down) fingers.add(id);
      else fingers.delete(id);
    },
  });
  kit.onMessage((m) => {
    // After a reload: the bites already taken.
    if (m.from !== ctx.me.id || !Array.isArray(m.data) || m.data[0] !== 'r' || typeof m.data[1] !== 'number') return;
    thief.bites = Math.max(thief.bites, Math.floor(m.data[1] / TRIP));
    told = Math.max(told, thief.bites);
  });
  window.__roast = { thief, cook: (t) => cookAt(thief.shift, t), t: () => kit.t, rivals: () => others.map((p) => p.id) };

  return {
    update(dt, t) {
      const was = thief.mode;
      thief.step(dt, t, fingers.size > 0);
      if (thief.mode !== was && (thief.mode === 'seen' || thief.mode === 'dash')) {
        try { navigator.vibrate?.(thief.mode === 'seen' ? 120 : 30); } catch { /* unsupported */ }
      }
      if (thief.bites > told) {
        told = thief.bites;
        kit.send(['r', thief.score]);
      }
      kit.ghosts.publish(thief.p, 0, MODES.indexOf(thief.mode));
      kit.progress(t / DURATION_MS);
    },
    draw(c, f) {
      const demo = f.phase === 'ready';
      const t = demo ? f.readyMs % 2000 : f.t;
      const beat: CookBeat = demo ? { kind: 'work', from: 0, to: 9999 } : cookAt(thief.shift, t);
      const alarm = beat.kind === 'look';
      wall(c, 180, 100, alarm);
      cook(c, 90, 98, beat, t, 2);
      floor(c, 0, 100, 180, 220);
      counter(c, 0, 96, 180, 32);
      roast(c, 90, 82, 2);

      const crowd = others.length > 6 ? 'crowd' as const : true as const;
      const figures = kit.ghosts.poses().map((g) => ({ y: yOf(g.x), g })).sort((a, b) => a.y - b.y);
      for (const { y, g } of figures) {
        const mode = MODES[g.s ?? 0] ?? 'still';
        drawCharacter(c, laneOf(g.id), y, {
          character: g.player.character as CharacterId, colour: g.player.colour, view: mode === 'seen' || mode === 'dash' ? 'front' : 'back',
          anim: mode === 'still' ? 'idle' : 'run', t: mode === 'still' ? 0 : mode === 'creep' ? t / 2 : t, ghost: crowd,
        });
      }
      const y = yOf(demo ? 0 : thief.p);
      const { mode } = thief;
      shadow(c, 90, y - 1, 14);
      const home = mode === 'dash' || (mode === 'seen' && thief.p > 0);
      drawCharacter(c, 90, y, {
        character: ctx.me.character as CharacterId, colour: ctx.me.colour, view: home ? 'front' : 'back',
        anim: home || mode === 'creep' ? 'run' : mode === 'seen' ? 'slump' : 'idle', t: mode === 'creep' ? t / 2 : home ? t : 0,
      });
      if (mode === 'dash') drumstick(c, 98, y - 18);

      // Turned round: the whole edge of the screen says so, for eyes that are on the feet.
      if (alarm && !demo) for (const r of [[0, 0, 180, 3], [0, 317, 180, 3], [0, 0, 3, 320], [177, 0, 3, 320]] as const) rect(c, r[0], r[1], r[2], r[3], PAL.bad);
      for (let i = 0; i < thief.bites; i++) drumstick(c, 168 - i * 10, 6);
      const since = t - thief.modeAt;
      if (mode === 'seen' && since < 1000) text(c, 'CAUGHT!', 90, 200, { scale: 3, align: 'center', colour: PAL.bad, shadow: true });
      if (mode === 'dash') text(c, 'YUM!', 90, 200, { scale: 3, align: 'center', colour: PAL.yellow, shadow: true });
      if (demo) drawGestureHint(c, 'hold-modulate', 90, 210, f.readyMs);
    },
    score: () => thief.score,
    handIn: (score) => kit.send(['r', score]),
  };
}
