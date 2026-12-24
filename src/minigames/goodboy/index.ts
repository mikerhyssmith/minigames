// Good Boy on the phone: swipe towards the treat and your animal leaps to catch it; leave the cucumber alone.
// The rules are in logic.ts.

import type { MinigameContext, MinigameInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { type Game, type Kit, type Point, type RivalRow, drawRivalStrip, mountGame } from '../kit';
import { PAL, text } from '../pixel';
import { DIRS, DURATION_MS, LEAP_MS, Pupil, REACH_MS, type Throw, airborne, dirOf, makeThrows } from './logic';
import { type Leap, type Seat, finger, room, scene, verdict, word } from './draw';

const SEAT: Seat = { x: 90, y: 252, k: 2, b: 2, from: 100, spot: 40, top: 264, over: 100 };

// The demo before go, over and over: a treat from the left, one from above, and a cucumber left alone.
const DEMO_MS = 1800;
const demoThrow = (dir: Throw['dir'], treat: boolean): Throw => ({ index: 0, at: 100, fly: 900, end: 1450, dir, treat });
const DEMO: { th: Throw; leap: Leap | null }[] = [
  { th: demoThrow('left', true), leap: null },
  { th: demoThrow('up', true), leap: null },
  { th: demoThrow('right', false), leap: null },
];
for (const d of DEMO) {
  d.leap = d.th.treat
    ? { th: d.th, kind: 'catch', dir: d.th.dir, t: 800, meet: 800 + LEAP_MS, points: 100 }
    : { th: d.th, kind: 'held', dir: null, t: d.th.end, meet: d.th.end, points: 40 };
}

declare global {
  interface Window {
    __goodboy?: { pupil: Pupil; throws: readonly Throw[]; t(): number; rivals(): string[] };
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true });
  return { ...game, destroy() { delete window.__goodboy; game.destroy(); } };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const who = { character: ctx.me.character as CharacterId, colour: ctx.me.colour };
  const throws = makeThrows(ctx.seed);
  const pupil = new Pupil(throws);
  const from = new Map<number, Point>(); // where each finger came down; gone once it has swiped
  const leaps: Leap[] = [];
  const scores = new Map<string, number>();
  let started = false;
  const tell = (index: number, dir: number): void => kit.send(['r', index, dir, pupil.total]);

  kit.input({
    maxPointers: 5,
    hold(down, at, id) {
      if (down) from.set(id, at);
      else from.delete(id);
    },
    drag(_dx, _dy, at, id) {
      const start = from.get(id);
      const dir = start && dirOf(at.x - start.x, at.y - start.y);
      if (!dir) return;
      from.delete(id);
      const t = kit.t;
      if (t < pupil.stunned) return;
      const result = pupil.swipe(dir, t);
      // A swipe at nothing is a hop at nothing.
      leaps.push(result ?? { th: null, kind: 'wrong', dir, t, meet: t, points: 0 });
      if (!result) return;
      try { navigator.vibrate?.(result.kind === 'catch' ? 20 : [60, 40, 60]); } catch { /* unsupported */ }
      tell(result.th.index, DIRS.indexOf(dir));
    },
  });
  kit.onMessage((m) => {
    if (!Array.isArray(m.data) || m.data[0] !== 'r' || typeof m.data[3] !== 'number') return;
    scores.set(m.from, m.data[3]);
    // After a reload: the points already made.
    if (m.from === me && pupil.results.size === 0) pupil.total = m.data[3];
  });
  window.__goodboy = { pupil, throws, t: () => kit.t, rivals: () => ctx.players.filter((p) => p.id !== me).map((p) => p.id) };

  return {
    update(_dt, t) {
      // A phone that reloaded starts late: what went by while it was away has been counted.
      if (!started) pupil.skip(t - 500);
      started = true;
      for (const r of pupil.tick(t)) {
        leaps.push(r);
        tell(r.th.index, -1);
      }
      kit.progress(t / DURATION_MS);
    },
    draw(c, f) {
      const demo = f.phase === 'ready';
      const turn = Math.floor(f.readyMs / DEMO_MS) % DEMO.length;
      const show = DEMO[turn]!;
      const t = demo ? f.readyMs % DEMO_MS : f.t;
      const list = demo ? [show.th] : throws;
      const done = demo ? (t >= show.leap!.t ? [show.leap!] : []) : leaps;
      const no = list.some((th) => !th.treat && t >= th.at && t < th.end);
      room(c, 180, 320, 232, { x: 14, y: 240, w: 152, h: 30 }, no);
      scene(c, SEAT, who, list, done, t);

      const said = verdict(done, t);
      if (said) word(c, said, 90, 278, 3);
      else if (demo && !show.th.treat) text(c, 'LEAVE IT!', 90, 278, { scale: 3, align: 'center', shadow: true });
      if (demo) {
        if (show.th.treat && t >= show.th.at + REACH_MS && t < 920) finger(c, show.th.dir, 90, 284, t - 560);
        return;
      }
      text(c, String(pupil.total), 176, 3, { scale: 2, align: 'right', shadow: true });
      const rows: RivalRow[] = ctx.players.map((p) => {
        const s = p.id === me ? pupil.total : scores.get(p.id);
        return { id: p.id, name: p.name, colour: p.colour, character: p.character, score: s ?? null, text: s === undefined ? '' : String(s) };
      });
      drawRivalStrip(c, 0, 20, rows, me, { direction: 'higher-wins' });
      // The very first one says what to do.
      const first = throws[0]!;
      if (airborne([first], t).length && !pupil.results.has(first.index)) finger(c, first.dir, 90, 284, (t - first.at) % 700 - 200);
    },
    score: () => pupil.total,
    handIn: (score) => kit.send(['r', -1, -1, score]),
  };
}
