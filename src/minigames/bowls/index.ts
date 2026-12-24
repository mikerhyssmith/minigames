// Feeding Time on the phone: a button for each bowl. The rules are in logic.ts; the reveal is on the TV, and
// this screen waits for it before it says how you did.

import type { MinigameContext, MinigameInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { type Game, type Kit, mountGame } from '../kit';
import { PAL, bar, drawCharacter, drawHead, panel, rect, text } from '../pixel';
import { Kennel, MEALS, type Phase, RUN_MS } from './logic';
import { bowl, fight } from './draw';

interface Box { x: number; y: number; w: number; h: number }
declare global {
  interface Window {
    __bowls?: { kennel: Kennel; phase(): Phase; spots(): Box[]; rivals(): string[] };
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true, calm: true });
  return { ...game, destroy() { delete window.__bowls; game.destroy(); } };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const kennel = new Kennel(ctx.seed, ctx.players.map((p) => p.id));
  const now = (): number => ctx.now();
  const phase = (): Phase => kennel.phaseAt(now());
  const n = kennel.meals[0]!.length;
  const rows = Math.ceil(n / 2);
  const h = Math.floor(278 / rows);
  const boxes: Box[] = Array.from({ length: n }, (_, i) => {
    const alone = i === n - 1 && n % 2 === 1; // the odd one out sits in the middle
    return { x: alone ? 48 : 3 + (i % 2) * 88, y: 40 + Math.floor(i / 2) * h, w: 86, h: h - 3 };
  });
  let tapped: { meal: number; bowl: number; at: number } | null = null; // my pick, before its echo

  kit.onMessage((m) => kennel.handle(m));
  const picked = (meal: number): number | null =>
    tapped?.meal === meal && now() - tapped.at < 1200 ? tapped.bowl : kennel.pick(meal, me);
  kit.input({
    maxPointers: 5,
    hold(down, at) {
      const p = phase();
      if (!down || p.kind !== 'pick') return;
      const x = at.x / 2;
      const y = at.y / 2;
      const i = boxes.findIndex((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
      if (i < 0 || i === picked(p.meal)) return;
      tapped = { meal: p.meal, bowl: i, at: now() };
      kit.send(['p', p.meal, i]);
      try { navigator.vibrate?.(15); } catch { /* unsupported */ }
    },
  });
  window.__bowls = {
    kennel,
    phase,
    spots: () => boxes.map((b) => ({ x: b.x * 2, y: b.y * 2, w: b.w * 2, h: b.h * 2 })),
    rivals: () => kennel.ids.filter((id) => id !== me),
  };

  function choose(c: CanvasRenderingContext2D, meal: number): void {
    const mine = meal < 0 ? null : picked(meal);
    kennel.meals[Math.max(0, meal)]!.forEach((value, i) => {
      const b = boxes[i]!;
      panel(c, b.x, b.y, b.w, b.h, { raised: i !== mine });
      if (i === mine) {
        rect(c, b.x + 1, b.y + 1, b.w - 2, b.h - 4, PAL.yellow);
        rect(c, b.x + 4, b.y + 4, b.w - 8, b.h - 10, PAL.navy);
        drawHead(c, b.x + 8, b.y + 9, { character: ctx.me.character as CharacterId, colour: ctx.me.colour });
      }
      // Twice the size, on the panel's foot; the number in the corner.
      c.save();
      c.translate(b.x + b.w / 2, b.y + b.h - Math.max(9, Math.round(b.h * 0.28)));
      c.scale(2, 2);
      bowl(c, 0, 0, value);
      c.restore();
      text(c, String(value), b.x + b.w - 7, b.y + 7, { scale: 2, align: 'right', colour: i === mine ? PAL.yellow : PAL.white, shadow: true });
    });
  }

  return {
    update() {
      const p = phase();
      kit.progress(p.kind === 'pick' || p.kind === 'show' ? p.meal / MEALS : p.kind === 'ready' ? 0 : 1);
      if (p.kind === 'over') kit.finish(kennel.score(me));
    },
    draw(c, f) {
      const p = phase();
      rect(c, 0, 0, 180, 320, PAL.night);
      if (f.phase === 'ready' || p.kind === 'ready' || p.kind === 'pick') {
        const picking = p.kind === 'pick';
        choose(c, picking && f.phase !== 'ready' ? p.meal : -1);
        text(c, picking && picked(p.meal) !== null ? 'SHHH!' : 'PICK A BOWL', 90, 8, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
        const left = picking ? (p.full - now()) / (p.full - p.start) : 1;
        bar(c, 4, 28, 172, 7, left, left < 0.3 ? PAL.bad : PAL.yellow);
        return;
      }
      const t = now();
      if (p.kind === 'show') {
        const since = t - p.start;
        const mine = kennel.pick(p.meal, me);
        const told = since > RUN_MS + 500; // the TV goes first
        const won = kennel.won(p.meal, me);
        const together = mine === null ? 0 : kennel.at(p.meal, mine).length;
        rect(c, 0, 214, 180, 106, PAL.grassD);
        rect(c, 0, 214, 180, 2, PAL.ink);
        if (told && together > 1) fight(c, 90, 180, 34, t, ctx.players.filter((q) => mine !== null && kennel.at(p.meal, mine).includes(q.id)));
        else drawCharacter(c, 90, 216, { character: ctx.me.character as CharacterId, colour: ctx.me.colour, view: 'front', scale: 2, anim: !told ? 'run' : won ? 'cheer' : 'slump', t: since });
        if (mine !== null && !(told && together > 1)) bowl(c, 90, 238, kennel.meals[p.meal]![mine]!, told && won > 0);
        const word = !told ? '' : mine === null ? 'NO DINNER' : won ? `+${won}` : 'FIGHT!';
        text(c, word, 90, 78, { scale: 3, align: 'center', colour: won ? PAL.yellow : PAL.bad, shadow: true });
        text(c, `${kennel.score(me, p.meal + (told ? 1 : 0))} TREATS`, 90, 262, { scale: 2, align: 'center', shadow: true });
        return;
      }
      drawCharacter(c, 90, 180, { character: ctx.me.character as CharacterId, colour: ctx.me.colour, view: 'front', scale: 2, anim: 'cheer', t });
      text(c, `${kennel.score(me)} TREATS`, 90, 210, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
    },
    score: () => kennel.score(me),
  };
}
