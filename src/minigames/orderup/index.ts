// Order Up on the phone: the ticket with the customer's burger at the top, your plate in the middle and the
// eight ingredients under your thumbs. The rules are in logic.ts.

import type { MinigameContext, MinigameInstance } from '../types';
import { CHARACTER_IDS, type CharacterId } from '../../shared/characters';
import { type Game, type Kit, type RivalRow, drawRivalStrip, mountGame } from '../kit';
import { PAL, drawCharacter, drawHead, drawSprite, rect, sprite, text } from '../pixel';
import { kitchen } from '../cooking/kitchen';
import { BURGER, Cook, DURATION_MS, KINDS, type Kind, makeOrders } from './logic';
import { blob, bunBottom, burger, cross, layer, round } from './draw';

type C = CanvasRenderingContext2D;

const FLIP_MS = 150;
const DROP_MS = 90;
const AWAY_MS = 450;
const SLIP_MS = 500;
const PLATE = { x: 92, y: 206 };
const BUTTON = { w: 42, h: 48, x: (i: number) => 2 + (i % 4) * 44, y: (i: number) => 218 + Math.floor(i / 4) * 50 };

// What has just happened on this plate: enough to draw the moment.
interface Moment {
  served: number; layers: number; up: boolean; wasUp: boolean;
  flipAt: number; dropAt: number; servedAt: number; wrongAt: number;
  wrong: Kind; pressAt: number; press: Kind; blockedUntil: number;
}
const fresh = (): Moment => ({
  served: 0, layers: 0, up: true, wasUp: true, flipAt: -1e4, dropAt: -1e4, servedAt: -1e4, wrongAt: -1e4,
  wrong: 'patty', pressAt: -1e4, press: 'patty', blockedUntil: 0,
});

// A tap on the rules, and what it sets moving in the picture.
function tap(cook: Cook, m: Moment, kind: Kind, t: number): 'layer' | 'served' | 'wrong' | null {
  const was = cook.up;
  const out = cook.tap(kind, t);
  if (!out) return out;
  m.press = kind;
  m.pressAt = t;
  if (out === 'wrong') { m.wrong = kind; m.wrongAt = t; }
  else if (out === 'served') m.servedAt = t;
  else m.dropAt = t;
  if (cook.up !== was || out === 'served') {
    m.flipAt = t;
    m.wasUp = was;
  }
  m.served = cook.served;
  m.layers = cook.layers;
  m.up = cook.up;
  m.blockedUntil = cook.blockedUntil;
  return out;
}

// The demo before go, over and over: a look, three taps, served.
const DEMO_MS = 2600;
const DEMO_ORDERS: Kind[][] = [['patty', 'cheese', 'lettuce'], ['egg', 'tomato', 'bacon']];
const DEMO_TAPS = [700, 1100, 1500];
function demo(t: number): { cook: Cook; m: Moment } {
  const cook = new Cook(DEMO_ORDERS);
  const m = fresh();
  DEMO_TAPS.forEach((at, i) => { if (t >= at) tap(cook, m, DEMO_ORDERS[0]![i]!, at); });
  return { cook, m };
}

const GLOVE = sprite({ keys: { O: 'ink', W: 'white', S: 'silver' }, rows: [
  '..OO..........', '.OWWO.........', '.OWWO.........', '.OWWO.........', '.OWWOOOO......', '.OWWOWWWOO....', '.OWWWWWWWWO...', 'OOWWWWWWWWWO..',
  'OWWWWWWWWWWO..', '.OWWWWWWWWWO..', '..OWWWWWWWWO..', '..OWSWSWSWWO..', '...OWWWWWWO...', '...OSSSSSSO...', '....OOOOOO....',
] });

declare global {
  interface Window {
    __orderup?: {
      rivals(): string[];
      state(): { served: number; layers: number; up: boolean };
      order(): readonly Kind[];
      button(kind: Kind): { x: number; y: number };
    };
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true });
  return { ...game, destroy() { delete window.__orderup; game.destroy(); } };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const who = { character: ctx.me.character as CharacterId, colour: ctx.me.colour };
  const cook = new Cook(makeOrders(ctx.seed));
  const mine = fresh();
  const scores = new Map<string, number>();
  const tell = (): void => kit.send(['b', cook.served, cook.layers]);

  kit.input({
    maxPointers: 5,
    hold(down, at) {
      if (!down) return;
      const x = at.x / 2;
      const y = at.y / 2;
      if (y < BUTTON.y(0) - 3) return;
      // No dead gaps: every touch down there is on the nearest button.
      const i = Math.min(3, Math.max(0, Math.floor((x - 2) / 44))) + (y < BUTTON.y(4) - 1 ? 0 : 4);
      const out = tap(cook, mine, KINDS[i]!, kit.t);
      if (!out) return;
      try { navigator.vibrate?.(out === 'wrong' ? [60, 40, 60] : out === 'served' ? [20, 30, 40] : 15); } catch { /* unsupported */ }
      if (out === 'wrong') kit.send(['x', i]);
      else tell();
    },
  });
  kit.onMessage((msg) => {
    if (!Array.isArray(msg.data) || msg.data[0] !== 'b') return;
    const [, served, layers] = msg.data as [string, number, number];
    scores.set(msg.from, served * BURGER + layers);
    // After a reload: the burgers already made.
    if (msg.from === me && served * BURGER + layers > cook.score) {
      Object.assign(cook, { served, layers, up: layers === 0 });
      Object.assign(mine, { served, layers, up: cook.up });
    }
  });
  window.__orderup = {
    rivals: () => ctx.players.filter((p) => p.id !== me).map((p) => p.id),
    state: () => ({ served: cook.served, layers: cook.layers, up: cook.up }),
    order: () => cook.order,
    button: (kind) => {
      const i = KINDS.indexOf(kind);
      return { x: (BUTTON.x(i) + BUTTON.w / 2) * 2, y: (BUTTON.y(i) + BUTTON.h / 2) * 2 };
    },
  };

  // The order slip on its rail, turning over, and the customer who is waiting for it.
  function ticket(c: C, orders: Cook, m: Moment, t: number): void {
    const p = Math.min(1, (t - m.flipAt) / FLIP_MS);
    // In the first half of a turn it still shows the old side: maybe the burger just served.
    const before = p < 0.5;
    const served = before && m.servedAt === m.flipAt ? m.served - 1 : m.served;
    const up = before ? m.wasUp : m.up;
    const turn = Math.abs(1 - 2 * p);
    const w = Math.max(3, Math.round(96 * turn));
    const x = 90 - Math.floor(w / 2);
    rect(c, 36, 29, 108, 4, PAL.ink);
    rect(c, 37, 30, 106, 2, PAL.silver);
    blob(c, x, 31, w, 104, 2, up ? PAL.snow : PAL.snowShade);
    if (turn > 0.3) {
      if (up) burger(c, 90, 131, orders.orders[served % orders.orders.length]!, Math.round(68 * turn), 9, true);
      else text(c, '?', 90, 65, { scale: 5, align: 'center', colour: PAL.indigo });
    }
    blob(c, 80, 27, 20, 9, 2, PAL.steel);
    const face = CHARACTER_IDS[(ctx.seed + served * 7) % CHARACTER_IDS.length]!;
    const colour = [PAL.teal, PAL.pink, PAL.blue, PAL.orange, PAL.good][served % 5]!;
    drawHead(c, 8, t - m.wrongAt < 600 ? 60 + (Math.floor(t / 70) % 2) : 60, { character: face, colour, scale: 3 });
  }

  function plate(c: C, orders: Cook, m: Moment, t: number): void {
    const shake = t - m.wrongAt < 250 ? (Math.floor(t / 40) % 2 ? 2 : -2) : 0;
    const x = PLATE.x + shake;
    blob(c, x - 42, PLATE.y - 5, 84, 11, 5, PAL.white);
    rect(c, x - 34, PLATE.y + 2, 68, 2, PAL.silver);
    const on = orders.orders[m.served % orders.orders.length]!.slice(0, m.layers);
    const drop = Math.round(14 * Math.max(0, 1 - (t - m.dropAt) / DROP_MS));
    burger(c, x, PLATE.y, on, 62, 8, false, drop);
    const slip = (t - m.wrongAt) / SLIP_MS;
    if (slip >= 0 && slip < 1) {
      const slide = Math.max(0, slip - 0.25) / 0.75;
      layer(c, m.wrong, x + Math.round(70 * slide), PLATE.y - 8 * (on.length + 2) + Math.round(60 * slide * slide), 60, 9);
    }
    // The finished one goes off to its customer while the next is already being made.
    const gone = (t - m.servedAt) / AWAY_MS;
    if (gone >= 0 && gone < 1) {
      const done = orders.orders[(m.served - 1) % orders.orders.length]!;
      burger(c, x + Math.round(150 * gone * gone), PLATE.y - Math.round(16 * Math.sin(gone * 2)), done, 62, 8, true);
    }
    if (t - m.wrongAt < 350) cross(c, x, PLATE.y - 8 * (on.length + 1) - 4, 9);
  }

  function buttons(c: C, m: Moment, t: number): void {
    KINDS.forEach((kind, i) => {
      const pressed = m.press === kind && t - m.pressAt < 110;
      const x = BUTTON.x(i);
      const y = BUTTON.y(i) + (pressed ? 2 : 0);
      const blocked = t < m.blockedUntil;
      blob(c, x, y, BUTTON.w, BUTTON.h - (pressed ? 2 : 0), 6, PAL.steel);
      round(c, x + 1, y + 1, BUTTON.w - 2, BUTTON.h - 6, 5, blocked ? PAL.lavender : pressed ? PAL.yellow : PAL.iceD);
      layer(c, kind, x + BUTTON.w / 2, y + (kind === 'cheese' ? 8 : 14), 32, 17);
    });
  }

  return {
    update(_dt, t) {
      kit.progress(t / DURATION_MS);
    },
    draw(c, f) {
      const ready = f.phase === 'ready';
      const t = ready ? f.readyMs % DEMO_MS : f.t + f.overMs;
      const { cook: shown, m } = ready ? demo(t) : { cook, m: mine };
      kitchen(c, 180, 320, 196);
      const cheer = t - m.servedAt < 700;
      drawCharacter(c, 26, 208, { ...who, view: 'front', scale: 2, anim: cheer ? 'cheer' : t - m.wrongAt < 700 ? 'slump' : 'idle', t });
      ticket(c, shown, m, t);
      plate(c, shown, m, t);
      buttons(c, m, t);

      // The readout: burgers served.
      bunBottom(c, 154, 162, 22, 6);
      burger(c, 154, 168, ['patty', 'lettuce'], 22, 4, true);
      text(c, String(m.served), 154, 172, { scale: 3, align: 'center', colour: PAL.bad, shadow: true });
      if (t - m.wrongAt < 600) text(c, 'NOPE!', 92, 138, { scale: 2, align: 'center', colour: PAL.bad, shadow: true });
      else if (cheer) text(c, 'YUM!', 92, 138, { scale: 2, align: 'center', colour: PAL.pink, shadow: true });

      if (ready) {
        // A finger on each button in turn, a little ahead of its tap.
        const next = DEMO_TAPS.findIndex((at) => t < at + 130);
        if (next >= 0 && t > 300) {
          const i = KINDS.indexOf(DEMO_ORDERS[0]![next]!);
          const dip = Math.abs(t - DEMO_TAPS[next]!) < 110 ? 0 : 6;
          c.save();
          c.translate(BUTTON.x(i) + 17, BUTTON.y(i) + 28 + dip);
          c.scale(2, 2);
          drawSprite(c, GLOVE, 0, 0);
          c.restore();
        }
        return;
      }
      const rows: RivalRow[] = ctx.players.map((p) => {
        const s = p.id === me ? cook.score : scores.get(p.id);
        const n = s === undefined ? null : Math.floor(s / BURGER); // the strip counts in burgers
        return { id: p.id, name: p.name, colour: p.colour, character: p.character, score: n, text: n === null ? '' : String(n) };
      });
      drawRivalStrip(c, 0, 13, rows, me, { direction: 'higher-wins' });
    },
    score: () => cook.score,
    handIn: () => tell(),
  };
}
