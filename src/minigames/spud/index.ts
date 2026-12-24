// Spud Bash on the phone: swipe the skin off the potato; bare, it goes in the pot and the next drops in.
// The rules are in logic.ts.

import type { MinigameContext, MinigameInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { type Game, type Kit, type RivalRow, drawRivalStrip, mountGame } from '../kit';
import { PAL, drawCharacter, rect } from '../pixel';
import { kitchen } from '../cooking/kitchen';
import { BLADE, CX, CY, DURATION_MS, Peeler, Spud, cellX, cellY } from './logic';
import { Portrait, figure, fleck, peelStrip, peeled, peeler, pot } from './draw';

type C = CanvasRenderingContext2D;

const SEND_MS = 250;
const COUNTER = 224;
const POT = { x: 132, y: 270 };
const FLY_MS = 420;                // a finished potato, to the pot
const DROP_MS = 130;               // the next one, from above
const STRIP = 90;                  // the longest a strip grows before it tears off, px
const spuds = (score: number): string => (Math.floor(score / 10) / 10).toFixed(1); // as formatScore has it

interface Bit { x: number; y: number; vx: number; vy: number; at: number; life: number; len: number; curl: number; big: boolean }

declare global {
  interface Window {
    __spud?: { rivals(): string[]; spuds(): number; percent(): number; box(): { x: number; y: number; w: number; h: number } };
  }
}

// Everything that moves about a potato: the picture of it, the strip coming off, what has flown, the last one.
class Board {
  readonly peel: Peeler;
  portrait: Portrait;
  last: { portrait: Portrait; at: number } | null = null;
  private bits: Bit[] = [];
  private strip = 0;               // how long the one on the blade is
  private dir = { x: 0, y: 1 };
  private rock = { x: 0, y: 0, at: -1e9 };
  private turn = 0;
  droppedAt = -1e9;
  now = 0;

  constructor(seed: number) {
    const spud = new Spud(seed);
    this.peel = new Peeler(spud);
    this.portrait = new Portrait(spud.potato, spud.bare);
    spud.watch = {
      cut: (cells, dx, dy) => this.cut(cells, dx, dy),
      done: (potato, bare) => {
        // The last scraps burst off, and away it goes.
        let n = 0;
        for (let i = 0; i < bare.length; i++) {
          if (!potato.skin[i] || bare[i]) continue;
          bare[i] = 1;
          if (n++ % 9 === 0) this.throwBit(cellX(i), cellY(i), (cellX(i) - CX) * 4 + (n % 7) * 30 - 90, (cellY(i) - CY) * 4 - 60 - (n % 5) * 30, n % 54 === 1 ? 24 : 0);
        }
        this.portrait.peel([...bare.keys()]);
        this.last = { portrait: this.portrait, at: this.now };
        this.portrait = new Portrait(spud.potato, spud.bare);
        this.droppedAt = this.now;
      },
    };
  }

  private cut(cells: readonly number[], dx: number, dy: number): void {
    this.portrait.peel(cells);
    if (!dx && !dy) return;
    // Turning back tears the strip off.
    if (dx * this.dir.x + dy * this.dir.y < 0) this.tear();
    this.dir = { x: dx, y: dy };
    this.strip += cells.length / (BLADE * 0.5);
    if (this.strip > STRIP) this.tear();
    this.rock = { x: dx * 4, y: dy * 4, at: this.now };
    for (let i = 0; i < cells.length; i += 24) {
      const cell = cells[i]!;
      this.throwBit(cellX(cell), cellY(cell), dx * 120 + ((i % 5) - 2) * 30, dy * 120 - 50, 0);
    }
  }

  private throwBit(x: number, y: number, vx: number, vy: number, len: number): void {
    this.bits.push({ x, y, vx, vy, at: this.now, life: len ? 700 : 400, len, curl: ++this.turn % 2 ? 1 : -1, big: this.turn % 3 === 0 });
    if (this.bits.length > 70) this.bits.shift();
  }

  // The strip on the blade flies off the way it was going.
  tear(): void {
    const { x, y } = this.peel;
    if (this.strip > 8) this.throwBit(x, y, this.dir.x * 260, this.dir.y * 260 - 70, Math.min(STRIP, this.strip));
    this.strip = 0;
  }

  drawPotato(c: C): void {
    const since = this.now - this.droppedAt;
    const drop = since < DROP_MS ? (since / DROP_MS - 1) * 46 : 0;
    const age = this.now - this.rock.at;
    const swing = age < 300 ? Math.cos(age / 34) * (1 - age / 300) : 0;
    rect(c, CX - 44, COUNTER + 3, 88, 5, PAL.woodD);
    this.portrait.draw(c, this.rock.x * swing, drop + this.rock.y * swing);
    if (this.last) {
      const k = (this.now - this.last.at) / FLY_MS;
      if (k >= 1) this.last = null;
      else this.last.portrait.draw(c, (POT.x - CX) * k, (POT.y - CY) * k - Math.sin(k * Math.PI) * 70, 1 - k * 0.86);
    }
  }

  drawPeel(c: C, colour: string): void {
    this.bits = this.bits.filter((b) => this.now - b.at < b.life);
    for (const b of this.bits) {
      const s = (this.now - b.at) / 1000;
      const x = b.x + b.vx * s;
      const y = b.y + b.vy * s + 380 * s * s;
      if (b.len) peelStrip(c, x, y, Math.atan2(b.vy, b.vx) + b.curl * s * 9, b.len * 0.8, b.curl);
      else fleck(c, x, y, b.big);
    }
    const { x, y, held } = this.peel;
    if (!held) return;
    if (this.strip > 4) peelStrip(c, x + this.dir.x * 5, y + this.dir.y * 5, Math.atan2(this.dir.y, this.dir.x), Math.min(46, this.strip), this.dir.x > 0 ? -1 : 1);
    peeler(c, x, y, this.dir.x, this.dir.y, colour);
  }
}

// The demo before go: a finger takes three strips off, one after another, and starts again.
const DEMO_MS = 2400;
const DEMO_STROKES = [[68, 82, 62, 214], [94, 218, 92, 78], [116, 90, 122, 208]] as const;

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true });
  return { ...game, destroy() { delete window.__spud; game.destroy(); } };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const who = { character: ctx.me.character as CharacterId, colour: ctx.me.colour };
  const board = new Board(ctx.seed);
  const spud = board.peel.spud;
  const scores = new Map<string, number>();
  let demo: Board | null = null;
  let demoTurn = -1;
  let told = 0;                    // potatoes the last ordered message had
  let sentAt = -Infinity;
  let sent = 0;

  const send = (keep: boolean): void => {
    kit.send(['s', spud.done, spud.percent()], keep ? undefined : { volatile: true });
    told = spud.done;
    sent = spud.score();
  };
  // Every potato is told at once, whatever else is.
  const counted = (): void => {
    if (spud.done === told) return;
    try { navigator.vibrate?.(30); } catch { /* unsupported */ }
    send(true);
  };

  kit.input({
    maxPointers: 5,
    hold(down, at, id) {
      board.now = kit.t;
      if (down) {
        board.tear();
        board.peel.down(id, at.x / 2, at.y / 2);
      } else {
        board.peel.move(id, at.x / 2, at.y / 2);
        board.tear();
        board.peel.up(id);
      }
      counted();
    },
    drag(_dx, _dy, at, id) {
      board.now = kit.t;
      board.peel.move(id, at.x / 2, at.y / 2);
      counted();
    },
  });
  kit.onMessage((m) => {
    if (!Array.isArray(m.data) || m.data[0] !== 's') return;
    const [, done, percent] = m.data as number[];
    scores.set(m.from, done! * 100 + percent!);
    // After a reload: the potatoes already in the pot.
    if (m.from === me && done! > spud.done) {
      spud.skip(done!);
      told = spud.done;
      board.portrait = new Portrait(spud.potato, spud.bare);
    }
  });
  window.__spud = {
    rivals: () => ctx.players.filter((p) => p.id !== me).map((p) => p.id),
    spuds: () => spud.done,
    percent: () => spud.percent(),
    box: () => ({ x: (CX - spud.potato.rx) * 2, y: (CY - spud.potato.ry) * 2, w: spud.potato.rx * 4, h: spud.potato.ry * 4 }),
  };

  function showDemo(c: C, readyMs: number): void {
    const t = readyMs % DEMO_MS;
    const turn = Math.floor(readyMs / DEMO_MS);
    if (turn !== demoTurn) {
      demo = new Board(ctx.seed);
      demoTurn = turn;
    }
    const d = demo!;
    d.now = readyMs;
    const n = Math.floor(t / 700);
    const stroke = DEMO_STROKES[n];
    const k = (t % 700) / 450;
    if (stroke && k < 1) {
      const x = stroke[0] + (stroke[2] - stroke[0]) * k;
      const y = stroke[1] + (stroke[3] - stroke[1]) * k;
      if (!d.peel.held) d.peel.down(1, stroke[0], stroke[1]);
      d.peel.move(1, x, y);
    } else if (d.peel.held) {
      d.tear();
      d.peel.up(1);
    }
    d.drawPotato(c);
    d.drawPeel(c, ctx.me.colour);
    if (d.peel.held) finger(c, d.peel.x, d.peel.y);
  }

  return {
    update(_dt, t) {
      board.now = t;
      if (t - sentAt >= SEND_MS && spud.score() !== sent) {
        sentAt = t;
        send(false);
      }
      kit.progress(t / DURATION_MS);
    },
    draw(c, f) {
      kitchen(c, 180, 320, COUNTER);
      const playing = f.phase !== 'ready';
      // Cheering for a moment after each potato.
      board.now = f.t + f.overMs;
      const cheer = playing && board.now - board.droppedAt < 600;
      drawCharacter(c, 42, 314, { ...who, anim: cheer ? 'cheer' : 'idle', t: playing ? board.now : f.readyMs, scale: 2, view: 'front' });
      pot(c, POT.x, POT.y, spud.done);
      if (!playing) return showDemo(c, f.readyMs);
      board.drawPotato(c);
      board.drawPeel(c, ctx.me.colour);
      peeled(c, 62, 48, 7);
      figure(c, spud.done, 98, 35, 4, PAL.yellow);
      const rows: RivalRow[] = ctx.players.map((p) => {
        const s = p.id === me ? spud.score() : scores.get(p.id);
        return { id: p.id, name: p.name, colour: p.colour, character: p.character, score: s ?? null, text: s === undefined ? '' : spuds(s) };
      });
      drawRivalStrip(c, 0, 18, rows, me, { direction: 'higher-wins', gapText: spuds });
    },
    score: () => spud.score(),
    handIn: () => send(true),
  };
}

// The demo's fingertip.
function finger(c: C, x: number, y: number): void {
  const px = Math.round(x);
  const py = Math.round(y);
  rect(c, px - 4, py - 1, 9, 24, PAL.ink);
  rect(c, px - 9, py + 14, 20, 20, PAL.ink);
  rect(c, px - 3, py, 7, 24, PAL.white);
  rect(c, px - 8, py + 15, 18, 18, PAL.white);
  rect(c, px - 8, py + 29, 18, 4, PAL.silver);
}
