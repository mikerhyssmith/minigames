// Head Count on the phone: a clicker. The herd is on the TV, so the buttons are big enough to find without
// looking, and each tap buzzes: once for plus, twice for minus. The rules are in logic.ts.

import type { CharacterId } from '../../shared/characters';
import type { MinigameContext, MinigameInstance } from '../types';
import { type Game, type Kit, mountGame } from '../kit';
import { PAL, bar, drawCharacter, drawHead, rect, text } from '../pixel';
import { COUNT_MS, HERDS, MANY, MAX_COUNT, type Phase, ROUND_MS, Tally, phaseAt } from './logic';

type C = CanvasRenderingContext2D;
interface Box { x: number; y: number; w: number; h: number }
// Art px. The canvas edge is the edge of the button: a thumb that strays outside still has its half.
const MINUS: Box = { x: 4, y: 170, w: 68, h: 144 };
const PLUS: Box = { x: 76, y: 170, w: 100, h: 144 };
const SPLIT = 74;
const SEND_MS = 120;
const TV_FIRST_MS = 400;           // the phone says how you did this long after the TV

declare global {
  interface Window {
    __headcount?: { tally: Tally; phase(): Phase; count(): number; spots(): { plus: Box; minus: Box }; rivals(): string[] };
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true, calm: true });
  return { ...game, destroy() { delete window.__headcount; game.destroy(); } };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const tally = new Tally(ctx.seed, ctx.players.map((p) => p.id));
  const now = (): number => ctx.now();
  const phase = (): Phase => phaseAt(now());
  const counts = HERDS.map(() => 0);
  const touched = HERDS.map(() => false);
  let press = { plus: true, at: -1e9 };
  let sentAt = -Infinity;
  let sent: string | null = null;    // what the server was last told

  const open = (): number | null => {
    const p = phase();
    return now() >= 0 && (p.kind === 'call' || p.kind === 'run' || p.kind === 'last') ? p.herd : null;
  };
  kit.onMessage((m) => {
    tally.handle(m);
    // After a reload: the clicks already made.
    if (m.from !== me || !Array.isArray(m.data)) return;
    const herd = m.data[1] as number;
    const said = tally.answer(herd, me);
    if (said === null || touched[herd]) return;
    counts[herd] = said;
  });
  kit.input({
    maxPointers: 5,
    hold(down, at) {
      const herd = open();
      if (!down || herd === null || at.y / 2 < PLUS.y - 8) return;
      const plus = at.x / 2 >= SPLIT;
      const next = counts[herd]! + (plus ? 1 : -1);
      if (next < 0 || next > MAX_COUNT) return;
      counts[herd] = next;
      touched[herd] = true;
      press = { plus, at: now() };
      try { navigator.vibrate?.(plus ? 30 : [25, 45, 25]); } catch { /* unsupported */ }
    },
  });
  window.__headcount = {
    tally,
    phase,
    count: () => counts[open() ?? 0]!,
    spots: () => {
      const twice = (b: Box): Box => ({ x: b.x * 2, y: b.y * 2, w: b.w * 2, h: b.h * 2 });
      return { plus: twice(PLUS), minus: twice(MINUS) };
    },
    rivals: () => tally.ids.filter((id) => id !== me),
  };

  // At once if it can, and the last click always.
  function pump(): void {
    const t = now();
    const p = phase();
    const herd = p.kind === 'show' ? p.herd : open();
    if (herd === null || !touched[herd] || t - sentAt < SEND_MS) return;
    const say = `${herd}:${counts[herd]}`;
    if (say === sent) return;
    sent = say;
    sentAt = t;
    kit.send(['n', herd, counts[herd]!]);
  }

  function key(c: C, b: Box, plus: boolean, live: boolean): void {
    const down = live && press.plus === plus && now() - press.at < 90;
    const face = !live ? PAL.slate : plus ? PAL.good : PAL.orange;
    const y = b.y + (down ? 6 : 0);
    rect(c, b.x, b.y + 6, b.w, b.h - 6, PAL.ink);
    rect(c, b.x + 1, b.y + 8, b.w - 2, b.h - 9, live ? (plus ? PAL.grassD : PAL.trackD) : PAL.navy);
    rect(c, b.x, y, b.w, b.h - 8, PAL.ink);
    rect(c, b.x + 1, y + 1, b.w - 2, b.h - 10, face);
    rect(c, b.x + 3, y + 3, b.w - 6, 3, down ? face : PAL.white);
    const cx = b.x + b.w / 2;
    const cy = y + (b.h - 8) / 2;
    const r = plus ? 24 : 16;
    rect(c, cx - r, cy - 5, r * 2, 10, PAL.ink);
    if (plus) rect(c, cx - 5, cy - r, 10, r * 2, PAL.ink);
  }

  return {
    update() {
      pump();
      const p = phase();
      kit.progress(Math.max(0, now()) / ROUND_MS);
      if (p.kind === 'over') kit.finish(tally.score(me));
    },
    draw(c, f) {
      const demo = f.phase === 'ready';
      const t = now();
      const p = phaseAt(Math.max(0, t));
      rect(c, 0, 0, 180, 320, PAL.night);
      if (!('herd' in p)) {
        drawCharacter(c, 90, 180, { character: ctx.me.character as CharacterId, colour: ctx.me.colour, view: 'front', scale: 2, anim: 'cheer', t });
        text(c, `${tally.score(me)} PTS`, 90, 210, { scale: 3, align: 'center', colour: PAL.yellow, shadow: true });
        return;
      }
      const { target, count } = tally.herds[p.herd]!;
      drawHead(c, 72, 8, { character: target, colour: ctx.me.colour, scale: 3 });
      text(c, MANY[target], 90, 50, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
      const mine = counts[p.herd]!;
      const shown = demo ? Math.floor(f.readyMs / 500) % 5 : mine;
      if (demo) press = { plus: true, at: t - (f.readyMs % 500) };
      const live = p.kind !== 'show';
      const told = p.kind === 'show' && t - p.start > COUNT_MS + TV_FIRST_MS;
      const pts = tally.points(p.herd, me);
      const pop = live && t - press.at < 90 ? 2 : 0;
      text(c, String(shown), 90, 78 - pop, { scale: 9, align: 'center', colour: told ? (pts > 0 ? PAL.good : PAL.bad) : PAL.white, shadow: true });
      if (live) {
        bar(c, 4, 156, 172, 6, p.kind === 'last' ? (p.end - t) / (p.end - p.start) : 1, PAL.bad);
        key(c, MINUS, false, demo || t >= 0);
        key(c, PLUS, true, demo || t >= 0);
      } else if (told) {
        text(c, pts === 100 ? 'SPOT ON!' : `IT WAS ${count}`, 90, 180, { scale: 3, align: 'center', colour: pts === 100 ? PAL.yellow : PAL.white, shadow: true });
        text(c, `+${pts}`, 90, 220, { scale: 4, align: 'center', colour: pts > 0 ? PAL.yellow : PAL.lavender, shadow: true });
      }
    },
    score: () => tally.score(me),
  };
}
