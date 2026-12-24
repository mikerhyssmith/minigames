// Poodle Parlour on the phone: drag the clippers, take off the grey fluff, leave the white. The clippers sit
// above the finger, so the cut can be seen. The rules are in logic.ts.

import type { MinigameContext, MinigameInstance } from '../types';
import { type Game, type Kit, type Point, mountGame } from '../kit';
import { ICON, PAL, bar, rect, text } from '../pixel';
import { CUTS, GH, Groom, LIFT, Parlour, type Phase, TRIM_MS, overAt, phaseAt, point } from './logic';
import { Portrait } from './draw';

type C = CanvasRenderingContext2D;

// The poodle on the screen, art px; two px a cell.
const K = 2;
const X = 18;
const Y = 50;
const REACH = 26;                  // the blade is this far above the finger, art px
const CHUNK = 120;                 // characters in a message
const SEND_MS = 160;
const LOST_MS = 1600;              // no echo for this long: send again from what did arrive

declare global {
  interface Window {
    __poodle?: { mine: Groom; phase(): Phase; spot(x: number, y: number): Point; rivals(): string[]; echoed(): number };
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true });
  return { ...game, destroy() { delete window.__poodle; game.destroy(); } };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const n = ctx.players.length;
  const parlour = new Parlour(ctx.seed, ctx.players.map((p) => p.id)); // what has reached the server
  const heard = parlour.dogs.get(me)!;
  const mine = new Groom(parlour.coat);                                 // what this finger has done
  const portrait = new Portrait(mine);
  const now = (): number => ctx.now();
  let blade = { x: 90, y: Y + GH * K + 12 };                            // art px
  let cutting = false;
  let sent = 0;
  let sentAt = -Infinity;
  let echoAt = 0;
  let tufts: { x: number; y: number; at: number; dx: number }[] = [];

  kit.onMessage((m) => {
    parlour.handle(m);
    if (m.from !== me) return;
    echoAt = now();
    // After a reload: the cuts already made.
    if (heard.text.length > mine.text.length) {
      mine.add(mine.text.length, heard.text.slice(mine.text.length));
      sent = mine.text.length;
    }
  });

  const cut = (): void => {
    const was = mine.gone + mine.bald;
    mine.add(mine.text.length, point((blade.x - X) / K, (blade.y - Y) / K));
    if (mine.gone + mine.bald - was > 15) tufts = [...tufts.slice(-14), { x: blade.x, y: blade.y, at: now(), dx: ((tufts.length * 7) % 5) - 2 }];
  };
  const lift = (): void => {
    if (cutting && !mine.text.endsWith(LIFT)) mine.add(mine.text.length, LIFT);
    cutting = false;
  };
  const place = (at: Point): void => {
    blade = { x: at.x / 2, y: at.y / 2 - REACH };
  };
  kit.input({
    hold(down, at) {
      if (!down || now() >= TRIM_MS) return lift();
      place(at);
      cutting = true;
      cut();
    },
    drag(_dx, _dy, at) {
      if (!cutting) return;
      if (now() >= TRIM_MS) return lift();
      place(at);
      cut();
    },
  });

  function pump(): void {
    const t = now();
    if (sent > heard.text.length && t - Math.max(echoAt, sentAt) > LOST_MS) sent = heard.text.length;
    if (sent >= mine.text.length || t - sentAt < SEND_MS) return;
    const part = mine.text.slice(sent, sent + CHUNK);
    kit.send(['c', sent, part]);
    sent += part.length;
    sentAt = t;
  }

  function clippers(c: C, t: number): void {
    const x = Math.round(blade.x) + (cutting ? (Math.floor(t / 40) % 2) : 0);
    const y = Math.round(blade.y);
    rect(c, x - 11, y - 9, 22, 12, PAL.ink);
    for (let i = 0; i < 5; i++) rect(c, x - 10 + i * 4 + (cutting && Math.floor(t / 40) % 2 ? 1 : 0), y - 8, 3, 5, PAL.silver);
    rect(c, x - 10, y - 3, 20, 5, PAL.snow);
    rect(c, x - 8, y + 3, 16, 46, PAL.ink);
    rect(c, x - 7, y + 3, 14, 45, PAL.bad);
    rect(c, x - 7, y + 3, 4, 45, PAL.pink);
    rect(c, x - 2, y + 12, 5, 9, PAL.charcoal);
  }

  window.__poodle = {
    mine,
    phase: () => phaseAt(now(), n),
    // Where a finger goes to put the blade on cell (x, y), in logical units.
    spot: (x, y) => ({ x: (X + (x + 0.5) * K) * 2, y: (Y + (y + 0.5) * K + REACH) * 2 }),
    rivals: () => ctx.players.filter((p) => p.id !== me).map((p) => p.id),
    echoed: () => heard.text.length,
  };

  return {
    update() {
      const t = now();
      if (t >= TRIM_MS) lift();
      const p = phaseAt(t, n);
      if (p.kind === 'trim' || p.kind === 'settle') pump();
      kit.progress(t / overAt(n));
      if (p.kind === 'over') kit.finish(parlour.score(me));
    },
    draw(c, f) {
      const demo = f.phase === 'ready';
      const t = now();
      const p = phaseAt(Math.max(0, t), n);
      rect(c, 0, 0, 180, 320, PAL.skyD);
      for (let y = 0; y < 250; y += 24) for (let x = (y / 24) % 2 ? 0 : 12; x < 180; x += 24) rect(c, x, y, 12, 24, PAL.sky);
      rect(c, 0, 226, 180, 94, PAL.piggyD);
      rect(c, 0, 226, 180, 2, PAL.ink);
      rect(c, 0, 228, 180, 8, PAL.piggy);
      portrait.draw(c, X, Y, K, ctx.me.colour);
      const trimming = p.kind === 'trim';
      if (trimming) {
        const left = demo ? TRIM_MS : TRIM_MS - t;
        const secs = Math.ceil(left / 1000);
        bar(c, 26, 4, 150, 7, left / TRIM_MS, secs <= 5 ? PAL.bad : PAL.yellow);
        for (const f2 of tufts) {
          const age = t - f2.at;
          if (age < 700) rect(c, f2.x + f2.dx * (age / 60), f2.y + (age * age) / 5000, 4, 3, PAL.mist);
        }
        if (demo) blade = { x: 90 + 56 * Math.sin(f.readyMs / 500), y: Y + 40 + 24 * Math.sin(f.readyMs / 1000) };
        clippers(c, demo ? f.readyMs : t);
        if (!demo) text(c, `${Math.round(mine.score / 10)}%`, 176, 14, { scale: 3, align: 'right', shadow: true });
        return;
      }
      const runs = parlour.running().indexOf(me);
      const known = p.kind === 'finale' || p.kind === 'over' || (p.kind === 'parade' && p.n >= runs);
      const best = parlour.running().at(-1) === me && parlour.score(me) > 0;
      text(c, known ? `${Math.round(parlour.score(me) / 10)}% NEAT` : 'CLIPPERS DOWN', 90, 12, { scale: 2, align: 'center', colour: PAL.white, shadow: true });
      text(c, known && best && p.kind !== 'parade' ? `${ICON.crown} BEST IN SHOW` : CUTS[parlour.coat.style].name, 90, 32, { align: 'center', colour: PAL.yellow, shadow: true });
      text(c, 'Look at the TV', 90, 262, { align: 'center', colour: PAL.white, shadow: true });
    },
    score: () => parlour.score(me),
  };
}
