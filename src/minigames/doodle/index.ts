// Foldover on the phone: the pen, the buttons, the vote. The rules, the clock and the scores are in
// logic.ts, which every phone and the stage run on the same stream. Your own ink shows at once and goes
// out in chunks; the stream's echo tells how much of it has arrived.

import type { MinigameContext, MinigameInstance } from '../types';
import { type Game, type Kit, type Point, mountGame } from '../kit';
import { ICON, PAL, bar, button, circle, drawCharacter, drawHead, inkOn, panel, rect, tag, text, textWidth } from '../pixel';
import type { CharacterId } from '../../shared/characters';
import {
  COLOURS, Ink, JOINS, MAX_INK, PAPER_H, PAPER_W, type Phase, SECTION_NAMES, Show, type Slot, penToken, pointToken, rankable,
  slotOf, undoToken, wrap,
} from './logic';
import { FOLD, Gallery, InkLayer, PAPER, PENS } from './ink';

type C = CanvasRenderingContext2D;
interface Rect { x: number; y: number; w: number; h: number }

const SEND_EVERY_MS = 160;
const RESEND_MS = 1500;
const CHUNK = 150;       // characters; the channel takes 200 bytes a message
const MIN_STEP = 2;      // ink units between points
const SLIDE_MS = 500;    // a new sheet coming in

// Art px (180 x 320).
const SHEET: Rect = { x: 2, y: 118, w: PAPER_W, h: PAPER_H };
const SWATCH = { x: 2, y: 210, w: 22, h: 24 };
const UNDO: Rect = { x: 2, y: 242, w: 70, h: 30 };
const DONE: Rect = { x: 78, y: 242, w: 100, h: 30 };

const inside = (r: Rect, p: Point, grow = 0): boolean =>
  p.x >= r.x - grow && p.x < r.x + r.w + grow && p.y >= r.y - grow && p.y < r.y + r.h + grow;

interface DoodleDebug {
  phase(): Phase;
  show: Show;
  // Where things are, in logical units (360 x 640), for the scripted players.
  spots(): { sheet: Rect; done: Rect; undo: Rect; cells: { pick: number; own: boolean; rect: Rect }[] };
  rivals(): string[];
}
declare global {
  interface Window {
    __doodle?: DoodleDebug;
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true });
  return {
    ...game,
    destroy() {
      delete window.__doodle;
      game.destroy();
    },
  };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const show = new Show(ctx.seed, ctx.players.map((p) => p.id));
  const { plan } = show;
  const gallery = new Gallery(show);

  // My ink, turn by turn: what I have drawn, what has been sent, and (in the show) what has arrived.
  const mine = Array.from({ length: plan.turns }, () => ({ ink: new Ink(), layer: new InkLayer(), sent: 0, sentAt: 0 }));
  let pumpedAt = 0;
  let colour = 0;
  let pen: { x: number; y: number } | null = null; // the last point of the stroke being drawn
  let pressed = false;                             // the finger came down on the sheet
  let done = false;                                // what I last said about this turn
  let doneTurn = -1;
  let picks: number[] = [];                        // my ballot, shown before its echo

  const now = (): number => ctx.now();
  const phase = (): Phase => show.phaseAt(now());

  kit.onMessage((m) => {
    show.handle(m);
    if (m.from !== me) return;
    // After a reload the stream gives back what this phone had drawn and chosen.
    mine.forEach((own, turn) => {
      const echoed = show.ink(turn, me).raw;
      if (echoed.length > own.ink.raw.length) {
        own.ink.add(0, echoed);
        own.sent = Math.max(own.sent, echoed.length);
      }
    });
    if (picks.length === 0) picks = show.ballots.get(me)?.slice() ?? [];
  });

  // The turn whose sheet takes ink right now, or -1.
  const openTurn = (): number => {
    const p = phase();
    return p.kind === 'draw' && now() >= p.open ? p.turn : -1;
  };
  const isDone = (turn: number): boolean => (doneTurn === turn ? done : show.isDone(turn, me));

  function pump(all: boolean): void {
    const t = now();
    if (!all && t - pumpedAt < SEND_EVERY_MS) return;
    pumpedAt = t;
    mine.forEach((own, turn) => {
      const arrived = show.ink(turn, me).raw.length;
      if (arrived < own.sent && t - own.sentAt > RESEND_MS) own.sent = arrived; // a chunk was lost
      if (own.sent >= own.ink.raw.length) return;
      const chunk = own.ink.raw.slice(own.sent, own.sent + CHUNK);
      kit.send(['i', turn, own.sent, chunk]);
      own.sent += chunk.length;
      own.sentAt = t;
    });
  }

  function sayDone(turn: number, on: boolean): void {
    done = on;
    doneTurn = turn;
    kit.send(['d', turn, on ? 1 : 0]);
  }

  // ---- the pen

  function draw(at: Point): void {
    const turn = openTurn();
    if (turn < 0) {
      pen = null;
      pressed = false; // a line does not carry over to the next sheet
      return;
    }
    const x = Math.round(at.x - SHEET.x);
    const y = Math.round(at.y - SHEET.y);
    if (x < -3 || y < -3 || x > PAPER_W + 2 || y > PAPER_H + 2) {
      pen = null; // off the paper: the line stops, and starts again where the finger comes back
      return;
    }
    const ink = mine[turn]!.ink;
    if (pen && Math.hypot(x - pen.x, y - pen.y) < MIN_STEP) return;
    if (ink.raw.length > MAX_INK - 60) return; // room is kept for undo
    ink.push((pen ? '' : penToken(colour)) + pointToken(x, y));
    pen = { x, y };
    if (isDone(turn)) sayDone(turn, false);
  }

  const toArt = (p: Point): Point => ({ x: p.x / 2, y: p.y / 2 });

  function press(at: Point): void {
    const p = phase();
    if (p.kind === 'draw') {
      for (let i = 0; i < COLOURS; i++) if (inside({ ...SWATCH, x: SWATCH.x + i * SWATCH.w }, at)) colour = i;
      const turn = openTurn();
      if (turn < 0) return;
      const ink = mine[turn]!.ink;
      if (inside(UNDO, at) && ink.strokes.length > 0) ink.push(undoToken());
      else if (inside(DONE, at) && ink.strokes.length > 0) {
        pump(true);
        sayDone(turn, !isDone(turn));
      } else if (inside(SHEET, at, 3)) {
        pressed = true;
        pen = null;
        draw(at);
      }
    } else if (p.kind === 'vote') {
      const cell = cells().find((c) => inside(c.rect, at));
      if (!cell || cell.own) return;
      if (plan.vote === 'part') picks = [cell.pick];
      else picks = picks.includes(cell.pick) ? picks.filter((x) => x !== cell.pick) : [...picks, cell.pick];
      kit.send([plan.vote === 'part' ? 'p' : 'v', ...picks]);
    }
  }

  kit.input({
    hold(down, at) {
      if (down) press(toArt(at));
      else pressed = false;
    },
    drag(_dx, _dy, at) {
      if (pressed) draw(toArt(at));
    },
  });

  // ---- the ballot

  // What can be tapped: whole pictures to put in order, or (up to three players) single sections.
  function cells(): { pick: number; own: boolean; rect: Rect }[] {
    if (plan.vote === 'part') {
      const w = Math.floor(176 / plan.pictures.length) - 2;
      const h = Math.floor((w * PAPER_H) / PAPER_W);
      return plan.pictures.flatMap((pic) =>
        pic.slots.map((s, i) => ({ pick: s.index, own: s.player === me, rect: { x: 3 + pic.index * (w + 2), y: 90 + i * (h + 2), w, h } })),
      );
    }
    const can = rankable(plan, me);
    return plan.pictures.map((pic) => ({
      pick: pic.index,
      own: !can.includes(pic.index),
      rect: { x: 3 + (pic.index % 2) * 88, y: 46 + Math.floor(pic.index / 2) * 122, w: 86, h: 119 },
    }));
  }

  // ---- drawing the screen

  function clock(c: C, p: Phase, label: string): void {
    const t = Math.max(0, now());
    const from = p.kind === 'draw' ? p.open : p.start;
    const left = Math.max(0, p.end - Math.max(t, from));
    const secs = Math.ceil(left / 1000);
    text(c, label, 3, 5, { colour: PAL.mist });
    // Before go the shell's countdown sits here.
    if (now() >= 0) text(c, String(secs), 177, 2, { scale: 2, align: 'right', colour: secs <= 5 ? PAL.bad : PAL.white });
    bar(c, 2, 20, 176, 5, left / Math.max(1, p.end - from), secs <= 5 ? PAL.bad : PAL.yellow);
  }

  // Everyone in the round, with a tick once they are in.
  function crowd(c: C, y: number, ready: (id: string) => boolean): void {
    const n = ctx.players.length;
    const step = Math.min(24, Math.floor(174 / n));
    ctx.players.forEach((p, i) => {
      const x = Math.round(90 - (n * step) / 2 + i * step + (step - 10) / 2);
      drawHead(c, x, y, { character: p.character as CharacterId, colour: p.colour });
      if (p.id === me) rect(c, x, y + 13, 10, 1, p.colour);
      if (ready(p.id)) text(c, ICON.tick, x + 3, y + 15, { colour: PAL.good });
    });
  }

  function sheet(c: C, slot: Slot, layer: HTMLCanvasElement, dx: number): void {
    const { y, w, h } = SHEET;
    const x = SHEET.x + dx;
    const last = plan.pictures[slot.picture]!.slots.length - 1;
    rect(c, x, y, w, h, PAPER);
    const fold = (fy: number, join: readonly [number, number], inward: number): void => {
      for (let i = 2; i < w; i += 6) rect(c, x + i, fy, 3, 1, FOLD);
      for (const jx of join) rect(c, x + jx - 1, inward > 0 ? fy : fy - 5, 2, 6, PAL.lavender);
    };
    if (slot.section > 0) fold(y, JOINS[slot.section - 1]!, 1);
    if (slot.section < last) fold(y + h - 1, JOINS[slot.section]!, -1);
    c.drawImage(layer, x, y);
  }

  function drawScreen(c: C, p: Extract<Phase, { kind: 'draw' }>): void {
    const slot = slotOf(plan, p.turn, me)!;
    const own = mine[p.turn]!;
    const { prompt } = plan.pictures[slot.picture]!;
    const since = now() - p.start;
    clock(c, p, p.turn > 0 && since < 2500 ? 'PASS IT ON!' : plan.turns > 1 ? `DRAWING ${p.turn + 1} OF ${plan.turns}` : 'DRAW YOUR BIT');

    const lines = wrap(prompt.text, 14);
    lines.forEach((l, i) => text(c, l, 90, 28 + i * 17 + (3 - lines.length) * 8, { scale: 2, align: 'center', shadow: true }));
    text(c, `DRAW THE ${SECTION_NAMES[slot.section]!}`, 90, 85, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
    text(c, prompt.hints[slot.section]!, 90, 104, { align: 'center', colour: PAL.mist });

    // The last sheet slides away to the left as the new one comes in from the right.
    const slide = p.turn > 0 ? Math.min(1, since / SLIDE_MS) : 1;
    if (slide < 1) {
      const before = slotOf(plan, p.turn - 1, me)!;
      const prev = mine[p.turn - 1]!;
      sheet(c, before, prev.layer.sync(prev.ink), Math.round(-slide * 184));
    }
    sheet(c, slot, own.layer.sync(own.ink), Math.round((1 - slide) * 184));

    PENS.forEach((ink, i) => {
      const x = SWATCH.x + i * SWATCH.w;
      const on = i === colour;
      if (on) rect(c, x, SWATCH.y, SWATCH.w, SWATCH.h, PAL.white);
      rect(c, x + 2, SWATCH.y + 2, SWATCH.w - 4, SWATCH.h - 4, PAPER);
      circle(c, x + SWATCH.w / 2, SWATCH.y + SWATCH.h / 2, on ? 8 : 6, ink);
    });
    const ready = isDone(p.turn);
    button(c, UNDO.x, UNDO.y, UNDO.w, UNDO.h, 'UNDO');
    button(c, DONE.x, DONE.y, DONE.w, DONE.h, ready ? 'WAITING...' : 'DONE', { main: !ready && own.ink.strokes.length > 0, pressed: ready });
    crowd(c, 284, (id) => (id === me ? ready : show.isDone(p.turn, id)));
  }

  function voteScreen(c: C, p: Extract<Phase, { kind: 'vote' }>): void {
    const part = plan.vote === 'part';
    clock(c, p, 'VOTE');
    if (part) {
      text(c, 'THE BEST BIT?', 90, 40, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
      text(c, 'Tap one. Not your own!', 90, 62, { align: 'center', colour: PAL.mist });
      for (const pic of plan.pictures) {
        const col = cells().find((x) => x.pick === pic.slots[0]!.index)!.rect;
        // Three across leaves room for nine letters: the longest names are cut.
        text(c, pic.prompt.short.slice(0, Math.floor((col.w + 1) / 6)), col.x + col.w / 2, col.y - 11, { align: 'center' });
      }
    } else {
      text(c, 'Tap in order, closest first', 90, 32, { align: 'center', colour: PAL.yellow });
    }
    for (const cell of cells()) {
      const { x, y, w, h } = cell.rect;
      const at = picks.indexOf(cell.pick);
      if (part) {
        if (at >= 0) rect(c, x - 2, y - 2, w + 4, h + 4, PAL.yellow);
        rect(c, x, y, w, h, cell.own ? PAL.lavender : PAPER);
        c.imageSmoothingEnabled = true;
        c.drawImage(gallery.section(cell.pick), x, y, w, h);
        c.imageSmoothingEnabled = false;
        if (cell.own) tag(c, x + 1, y + 1, 'YOU', PAL.indigo);
        if (at >= 0) text(c, ICON.heart, x + w - 14, y + 2, { scale: 2, colour: PAL.bad });
        continue;
      }
      const pic = plan.pictures[cell.pick]!;
      if (at >= 0) rect(c, x - 1, y - 1, w + 2, h + 2, PAL.yellow);
      panel(c, x, y, w, h, { raised: at >= 0 });
      text(c, pic.prompt.short, x + w / 2, y + 4, { align: 'center' });
      const pw = Math.min(66, Math.floor(((h - 20) * PAPER_W) / (PAPER_H * pic.slots.length)));
      const ph = (pw * PAPER_H * pic.slots.length) / PAPER_W;
      gallery.draw(c, pic, Math.round(x + (w - pw) / 2), Math.round(y + 15 + (h - 20 - ph) / 2), pw);
      if (cell.own) tag(c, x + Math.round((w - textWidth('YOURS')) / 2) - 2, y + 60, 'YOURS', PAL.indigo);
      if (at >= 0) {
        rect(c, x + 3, y + 16, 17, 20, PAL.yellow);
        text(c, String(at + 1), x + 12, y + 19, { scale: 2, align: 'center', colour: inkOn(PAL.yellow) });
      }
    }
    if (part) crowd(c, 282, (id) => show.hasVoted(id));
    else crowd(c, 294, (id) => show.hasVoted(id));
  }

  function lookUp(c: C, title: string, sub: string, cheer: boolean): void {
    drawCharacter(c, 90, 160, { character: ctx.me.character as CharacterId, colour: ctx.me.colour, anim: cheer ? 'cheer' : 'idle', t: Math.max(0, now()), view: 'front', scale: 2 });
    text(c, title, 90, 172, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
    text(c, sub, 90, 196, { align: 'center', colour: PAL.mist });
  }

  window.__doodle = {
    phase,
    show,
    spots: () => {
      const up = (r: Rect): Rect => ({ x: r.x * 2, y: r.y * 2, w: r.w * 2, h: r.h * 2 });
      return { sheet: up(SHEET), done: up(DONE), undo: up(UNDO), cells: cells().map((c) => ({ ...c, rect: up(c.rect) })) };
    },
    rivals: () => ctx.players.filter((p) => p.id !== me).map((p) => p.id),
  };

  return {
    update() {
      const p = phase();
      if (p.kind === 'draw' || p.kind === 'settle') pump(false);
      kit.progress(Math.max(0, now()) / show.voteEnd);
      if (p.kind === 'over') kit.finish(show.score(me));
    },
    draw(c) {
      const p = phase();
      if (p.kind === 'draw') drawScreen(c, p);
      else if (p.kind === 'vote') voteScreen(c, p);
      else if (p.kind === 'settle' || p.kind === 'reveal') lookUp(c, 'PENS DOWN!', 'Look at the TV', false);
      else lookUp(c, `${show.score(me)} PTS`, 'Look at the TV', show.score(me) >= 500);
    },
    score: () => show.score(me),
  };
}
