// Hot Pot on the phone: how much the pot can take, and six buttons of chillies. The rules are in logic.ts; the
// reveal is on the TV, and this screen waits for it before it says how you did.

import type { MinigameContext, MinigameInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { type Game, type Kit, mountGame } from '../kit';
import { PAL, bar, drawCharacter, drawGestureHint, panel, rect, text } from '../pixel';
import { Cauldron, MOST, POTS, type Phase, namesAt } from './logic';
import { boilOver, cauldron, chilli, night, puff } from './draw';

interface Box { x: number; y: number; w: number; h: number }
declare global {
  interface Window {
    __hotpot?: { pot: Cauldron; phase(): Phase; spots(): Box[]; rivals(): string[] };
  }
}

const TV_FIRST = 500; // this screen says nothing until the TV has

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true, calm: true });
  return { ...game, destroy() { delete window.__hotpot; game.destroy(); } };
}

const buzz = (pattern: number | number[]): void => {
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
};

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const pot = new Cauldron(ctx.seed, ctx.players.map((p) => p.id));
  const now = (): number => ctx.now();
  const phase = (): Phase => pot.phaseAt(now());
  const boxes: Box[] = Array.from({ length: MOST + 1 }, (_, i) => ({ x: 3 + (i % 2) * 88, y: 97 + Math.floor(i / 2) * 74, w: 86, h: 72 }));
  let tapped: { pot: number; n: number; at: number } | null = null; // my pick, before its echo
  let buzzed = -1;

  kit.onMessage((m) => pot.handle(m));
  const picked = (i: number): number | null => (tapped?.pot === i && now() - tapped.at < 1200 ? tapped.n : pot.pick(i, me));
  kit.input({
    maxPointers: 5,
    hold(down, at) {
      const p = phase();
      if (!down || p.kind !== 'pick') return;
      const x = at.x / 2;
      const y = at.y / 2;
      const n = boxes.findIndex((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
      if (n < 0) return;
      buzz(10 + n * 8); // the hotter the button, the longer the buzz
      if (n === picked(p.pot)) return;
      tapped = { pot: p.pot, n, at: now() };
      kit.send(['p', p.pot, n]);
    },
  });
  window.__hotpot = {
    pot,
    phase,
    spots: () => boxes.map((b) => ({ x: b.x * 2, y: b.y * 2, w: b.w * 2, h: b.h * 2 })),
    rivals: () => pot.ids.filter((id) => id !== me),
  };

  function button(c: CanvasRenderingContext2D, n: number, chosen: boolean, t: number): void {
    const b = boxes[n]!;
    panel(c, b.x, b.y, b.w, b.h, { raised: !chosen });
    if (chosen) {
      rect(c, b.x + 1, b.y + 1, b.w - 2, b.h - 4, PAL.yellow);
      rect(c, b.x + 5, b.y + 5, b.w - 10, b.h - 12, PAL.night);
    }
    if (n === 0) chilli(c, b.x + b.w / 2 - 11, b.y + 10, 2, 'faded');
    for (let i = 0; i < n; i++) {
      const hop = chosen && Math.floor(t / 160) % n === i ? 2 : 0;
      chilli(c, b.x + b.w / 2 - 11 + (i - (n - 1) / 2) * 13, b.y + 10 - hop, 2);
    }
    text(c, String(n), b.x + b.w / 2, b.y + 44, { scale: 3, align: 'center', colour: chosen ? PAL.yellow : PAL.white, shadow: true });
  }

  function chooser(c: CanvasRenderingContext2D, i: number, t: number, chosen: number | null): void {
    cauldron(c, 44, 49, 58, 0.2, t);
    const max = `MAX ${pot.limits[i]}`;
    text(c, max, 176, 50, { scale: 3, align: 'right', colour: PAL.yellow, shadow: true });
    for (let k = 0; k < POTS; k++) {
      rect(c, 109 + k * 13, 76, 9, 9, PAL.ink);
      rect(c, 110 + k * 13, 77, 7, 7, k < i ? PAL.slate : k === i ? PAL.yellow : PAL.indigo);
    }
    for (let n = 0; n <= MOST; n++) button(c, n, n === chosen, t);
  }

  return {
    update() {
      const p = phase();
      kit.progress(p.kind === 'pick' || p.kind === 'show' ? p.pot / POTS : p.kind === 'ready' ? 0 : 1);
      if (p.kind === 'over') kit.finish(pot.score(me));
    },
    draw(c, f) {
      const p = phase();
      const look = { character: ctx.me.character as CharacterId, colour: ctx.me.colour, view: 'front', scale: 2 } as const;
      night(c, 180, 320, 296);
      if (f.phase === 'ready' || p.kind === 'ready') {
        // The demonstration: a hand taps one button, then another.
        const loop = Math.floor(f.readyMs / 1800);
        const n = [3, 1, 4, 2][loop % 4]!;
        chooser(c, 0, f.readyMs, f.readyMs % 1800 > 600 ? n : null);
        const b = boxes[n]!;
        drawGestureHint(c, 'tap-spot', b.x + b.w / 2 + 8, b.y + 36, f.readyMs, undefined, 2);
        text(c, 'ADD CHILLIES', 90, 16, { scale: 2, align: 'center', shadow: true });
        return;
      }
      const t = now();
      if (p.kind === 'pick') {
        const mine = picked(p.pot);
        chooser(c, p.pot, t, mine);
        text(c, mine === null ? 'ADD CHILLIES' : 'SHHH!', 90, 16, { scale: 2, align: 'center', colour: mine === null ? PAL.white : PAL.yellow, shadow: true });
        const left = (p.full - t) / (p.full - p.start);
        bar(c, 4, 87, 172, 7, left, left < 0.3 ? PAL.bad : PAL.yellow);
        return;
      }
      if (p.kind === 'show') {
        const since = t - p.start;
        const out = pot.outcome(p.pot);
        const after = since - namesAt(out.total) - TV_FIRST;
        const told = after >= 0;
        const burnt = out.burnt.includes(me);
        if (told && buzzed < p.pot) {
          buzzed = p.pot;
          buzz(burnt ? [90, 50, 90] : 25);
        }
        if (told && out.boils) night(c, 180, 320, 296, true);
        const n = pot.added(p.pot, me);
        cauldron(c, 90, 146, 100, told ? Math.min(1, out.total / pot.limits[p.pot]!) : 0.3, t);
        if (told && out.boils) boilOver(c, 90, 146, 100, after);
        else if (told) puff(c, 90, 132, after);
        drawCharacter(c, 90, 288, { ...look, anim: !told ? 'idle' : burnt ? 'slump' : n ? 'cheer' : 'idle', t: since });
        // What I put in: charred if it cost me.
        for (let i = 0; i < n; i++) chilli(c, 90 - 11 + (i - (n - 1) / 2) * 24, 52, 2, told && burnt ? 'burnt' : 'fresh');
        if (!n) chilli(c, 79, 52, 2, 'faded');
        if (!told) return;
        text(c, burnt ? 'BURNT!' : `+${n}`, 90, 16, { scale: burnt ? 3 : 4, align: 'center', colour: burnt ? PAL.white : PAL.yellow, shadow: true });
      } else {
        cauldron(c, 90, 146, 100, 0.3, t);
        drawCharacter(c, 90, 288, { ...look, anim: 'cheer', t });
      }
      const total = pot.score(me, p.kind === 'show' ? p.pot + 1 : POTS);
      chilli(c, 120, 262, 2);
      text(c, String(total), 147, 266, { scale: 3, colour: PAL.yellow, shadow: true });
    },
    score: () => pot.score(me),
  };
}
