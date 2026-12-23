// Foldover on the phone: the pen, the buttons, the vote. The rules, the clock and the scores are in
// logic.ts, which every phone and the stage run on the same stream. Your own ink shows at once and goes
// out in chunks; the stream's echo tells how much of it has arrived.

import type { MinigameContext, MinigameInstance } from '../types';
import { type Game, type Kit, type Point, mountGame } from '../kit';
import { ICON, PAL, bar, button, drawCharacter, drawHead, inkOn, rect, tag, text, textWidth } from '../pixel';
import type { CharacterId } from '../../shared/characters';
import {
  DRAW_MS, Ink, MAX_INK, PAPER_H, PAPER_W, PASS_MS, type Phase, READ_MS, Show, type Slot, fillToken, penToken, pointToken, rankable,
  slotOf, undoToken, wrap,
} from './logic';
import { FOLD, Gallery, InkLayer, PAPER, PENS, guideCanvas } from './ink';

type C = CanvasRenderingContext2D;
interface Rect { x: number; y: number; w: number; h: number }

const SEND_EVERY_MS = 160;
const RESEND_MS = 1500;
const CHUNK = 150;       // characters; the channel takes 200 bytes a message
const MIN_STEP = 2;      // ink units between points
const SLIDE_MS = 500;    // a new sheet coming in

// Art px (180 x 320).
const SHEET: Rect = { x: 2, y: 66, w: PAPER_W, h: PAPER_H };
const FILL: Rect = { x: 2, y: 277, w: 38, h: 30 };
const UNDO: Rect = { x: 43, y: 277, w: 38, h: 30 };
const HINT: Rect = { x: 84, y: 277, w: 24, h: 30 };
const DONE: Rect = { x: 111, y: 277, w: 67, h: 30 };
// Two rows of five, in an order that keeps the light ones apart. The numbers are the pens' on the wire.
const SWATCHES = [0, 1, 2, 3, 8, 4, 5, 6, 7, 9].map((pen, i) => ({ pen, x: 2 + (i % 5) * 35.2, y: 230 + Math.floor(i / 5) * 23, w: 35.2, h: 23 }));
const LABELS = ['THE HEAD OF', 'THE BODY OF', 'THE LEGS OF', 'FLOOR UNDER'];
const TAP = 6; // a finger that moves less than this in fill mode is a tap

const inside = (r: Rect, p: Point, grow = 0): boolean =>
  p.x >= r.x - grow && p.x < r.x + r.w + grow && p.y >= r.y - grow && p.y < r.y + r.h + grow;

interface DoodleDebug {
  phase(): Phase;
  show: Show;
  // Where things are, in logical units (360 x 640), for the scripted players.
  spots(): { sheet: Rect; done: Rect; undo: Rect; fill: Rect; hint: Rect; cells: { pick: number; own: boolean; rect: Rect }[] };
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
  const mine = Array.from({ length: plan.turns }, (_, turn) => {
    const section = slotOf(plan, turn, me)?.section ?? 0;
    return { ink: new Ink(), layer: new InkLayer(section), guide: guideCanvas(section), began: Infinity, sent: 0, sentAt: 0 };
  });
  let pumpedAt = 0;
  let colour = 0;
  let pen: { x: number; y: number } | null = null; // the last point of the stroke being drawn
  let filling = false;                             // the FILL button is on
  let tapAt: Point | null = null;                  // a finger down in fill mode, not yet a tap or a line
  let sheetTurn = 0;                               // a new sheet starts with the pen, not the fill
  let hintTurn = -1;                               // the turn whose hint is showing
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

  // My own clock: it starts with my first line, which this phone knows before the stream does.
  function myTime(turn: number, open: number): { began: boolean; end: number } {
    const own = show.ownTimes(turn, me, open);
    if (own.began) return own;
    const began = mine[turn]!.began;
    return { began: Math.min(began, open + READ_MS) <= now(), end: Math.min(began, open + READ_MS) + DRAW_MS };
  }
  // The turn whose sheet takes ink right now, or -1.
  const openTurn = (): number => {
    const p = phase();
    return p.kind === 'draw' && now() >= p.open && now() < myTime(p.turn, p.open).end ? p.turn : -1;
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

  const onSheet = (at: Point): Point => ({ x: Math.round(at.x - SHEET.x), y: Math.round(at.y - SHEET.y) });
  function inked(turn: number): void {
    mine[turn]!.began = Math.min(mine[turn]!.began, now());
    if (isDone(turn)) sayDone(turn, false);
  }

  function draw(at: Point): void {
    const turn = openTurn();
    if (turn < 0) {
      pen = tapAt = null;
      pressed = false; // a line does not carry over to the next sheet
      return;
    }
    if (tapAt) {
      // Fill mode, but the finger is drawing: that is a line, so go back to the pen.
      if (Math.hypot(at.x - tapAt.x, at.y - tapAt.y) < TAP) return;
      const from = tapAt;
      tapAt = null;
      filling = false;
      draw(from);
    }
    const { x, y } = onSheet(at);
    if (x < -3 || y < -3 || x > PAPER_W + 2 || y > PAPER_H + 2) {
      pen = null; // off the paper: the line stops, and starts again where the finger comes back
      return;
    }
    const ink = mine[turn]!.ink;
    if (pen && Math.hypot(x - pen.x, y - pen.y) < MIN_STEP) return;
    if (ink.raw.length > MAX_INK - 60) return; // room is kept for undo
    ink.push((pen ? '' : penToken(colour)) + pointToken(x, y));
    pen = { x, y };
    inked(turn);
  }

  function fill(at: Point): void {
    const turn = openTurn();
    if (turn < 0) return;
    const { ink, layer } = mine[turn]!;
    const x = Math.max(0, Math.min(PAPER_W - 1, onSheet(at).x));
    const y = Math.max(0, Math.min(PAPER_H - 1, onSheet(at).y));
    layer.sync(ink);
    if (layer.raster.px[y * PAPER_W + x] === colour + 1 || ink.raw.length > MAX_INK - 60) return; // nothing to do
    ink.push(fillToken(colour) + pointToken(x, y));
    inked(turn);
  }

  const toArt = (p: Point): Point => ({ x: p.x / 2, y: p.y / 2 });

  function press(at: Point): void {
    const p = phase();
    if (p.kind === 'draw') {
      for (const s of SWATCHES) if (inside(s, at)) colour = s.pen;
      if (inside(FILL, at)) filling = !filling;
      if (inside(HINT, at)) hintTurn = hintTurn === p.turn ? -1 : p.turn;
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
        if (filling) tapAt = at;
        else draw(at);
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
      else {
        if (tapAt) fill(tapAt);
        tapAt = null;
        pressed = false;
      }
    },
    drag(_dx, _dy, at) {
      if (pressed) draw(toArt(at));
    },
  });

  // ---- the ballot

  // What can be tapped: whole pictures to put in order, or (up to three players) single sections.
  // The pictures stand side by side, as wide as they will go.
  const colW = Math.floor(176 / plan.pictures.length);
  const VOTE_Y = 68;
  function cells(): { pick: number; own: boolean; rect: Rect }[] {
    const w = colW - 2;
    const h = Math.floor((w * PAPER_H) / PAPER_W);
    const can = rankable(plan, me);
    return plan.pictures.flatMap((pic) => {
      const x = 3 + pic.index * colW;
      if (plan.vote !== 'part') return [{ pick: pic.index, own: !can.includes(pic.index), rect: { x, y: VOTE_Y, w, h: Math.round((w * PAPER_H * pic.slots.length) / PAPER_W) } }];
      return pic.slots.map((s, i) => ({ pick: s.index, own: s.player === me, rect: { x, y: VOTE_Y + i * (h + 2), w, h } }));
    });
  }

  // ---- drawing the screen

  // A heading, the seconds left and a bar.
  function clock(c: C, label: string, left: number, whole: number): void {
    const secs = Math.ceil(Math.max(0, left) / 1000);
    text(c, label, 3, 2, { scale: 2, colour: PAL.yellow, shadow: true });
    // Before go the shell's countdown sits here.
    if (now() >= 0) text(c, String(secs), 177, 2, { scale: 2, align: 'right', colour: secs <= 5 ? PAL.bad : PAL.white });
    bar(c, 2, 20, 176, 5, Math.max(0, left) / whole, secs <= 5 ? PAL.bad : PAL.yellow);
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

  function sheet(c: C, slot: Slot, own: (typeof mine)[number], dx: number): void {
    const { y, w, h } = SHEET;
    const x = SHEET.x + dx;
    rect(c, x, y, w, h, PAPER);
    c.drawImage(own.guide, x, y);
    c.drawImage(own.layer.sync(own.ink), x, y);
    const fold = (fy: number): void => {
      for (let i = 2; i < w; i += 6) rect(c, x + i, fy, 3, 1, FOLD);
    };
    if (slot.section > 0) fold(y);
    if (slot.section < plan.pictures[slot.picture]!.slots.length - 1) fold(y + h - 1);
  }

  function drawScreen(c: C, p: Extract<Phase, { kind: 'draw' }>): void {
    const slot = slotOf(plan, p.turn, me)!;
    const own = mine[p.turn]!;
    const { prompt } = plan.pictures[slot.picture]!;
    const since = now() - p.start;
    const time = myTime(p.turn, p.open);
    clock(c, p.turn > 0 && since < PASS_MS ? 'PASS IT ON!' : LABELS[slot.section]!, time.began ? time.end - now() : DRAW_MS, DRAW_MS);

    const hint = hintTurn === p.turn;
    const lines = wrap(hint ? prompt.hints[slot.section]! : prompt.text, 14);
    lines.forEach((l, i) => text(c, l, 90, 28 + i * 17 + (2 - lines.length) * 8, { scale: 2, align: 'center', shadow: true, colour: hint ? PAL.mist : PAL.white }));

    // The last sheet slides away to the left as the new one comes in from the right.
    const slide = p.turn > 0 ? Math.min(1, since / SLIDE_MS) : 1;
    if (slide < 1) sheet(c, slotOf(plan, p.turn - 1, me)!, mine[p.turn - 1]!, Math.round(-slide * 184));
    sheet(c, slot, own, Math.round((1 - slide) * 184));

    for (const s of SWATCHES) {
      const x = Math.round(s.x);
      const w = Math.round(s.x + s.w) - x;
      if (s.pen === colour) {
        rect(c, x, s.y, w, s.h, PAL.white);
        rect(c, x + 2, s.y + 2, w - 4, s.h - 4, PAL.ink);
        rect(c, x + 4, s.y + 4, w - 8, s.h - 8, PENS[s.pen]!);
      } else rect(c, x + 1, s.y + 1, w - 2, s.h - 2, s.pen === 0 ? PAL.steel : PENS[s.pen]!);
      if (s.pen === 0 && s.pen !== colour) rect(c, x + 2, s.y + 2, w - 4, s.h - 4, PENS[0]);
    }
    const out = now() >= time.end;
    const ready = isDone(p.turn) || out;
    button(c, FILL.x, FILL.y, FILL.w, FILL.h, 'FILL', { main: filling, pressed: filling });
    button(c, UNDO.x, UNDO.y, UNDO.w, UNDO.h, 'UNDO');
    button(c, HINT.x, HINT.y, HINT.w, HINT.h, '?', { main: hint, pressed: hint });
    button(c, DONE.x, DONE.y, DONE.w, DONE.h, out ? 'TIME!' : ready ? 'WAITING...' : 'DONE', { main: !ready && own.ink.strokes.length > 0, pressed: ready });
  }

  function voteScreen(c: C, p: Extract<Phase, { kind: 'vote' }>): void {
    const part = plan.vote === 'part';
    clock(c, part ? 'BEST BIT?' : 'CLOSEST?', p.end - now(), p.end - p.start);
    text(c, part ? 'Tap one. Not your own!' : 'Tap in order, closest first', 90, 31, { align: 'center', colour: PAL.mist });
    // Three across leaves room for nine letters. Four across: every other name sits a line lower.
    const four = plan.pictures.length > 3;
    for (const pic of plan.pictures) {
      const name = four ? pic.prompt.short : pic.prompt.short.slice(0, Math.floor((colW - 1) / 6));
      const half = textWidth(name) / 2;
      const x = Math.max(2 + half, Math.min(178 - half, 3 + pic.index * colW + (colW - 2) / 2));
      const low = !four || pic.index % 2 === 1;
      if (!low) rect(c, 3 + pic.index * colW + Math.floor(colW / 2) - 1, 54, 1, VOTE_Y - 56, PAL.lavender);
      text(c, name, x, low ? 57 : 45, { align: 'center' });
    }
    for (const cell of cells()) {
      const { x, y, w, h } = cell.rect;
      const at = picks.indexOf(cell.pick);
      if (at >= 0) rect(c, x - 1, y - 1, w + 2, h + 2, PAL.yellow);
      if (part) {
        rect(c, x, y, w, h, cell.own ? PAL.lavender : PAPER);
        c.imageSmoothingEnabled = true;
        c.drawImage(gallery.section(cell.pick), x, y, w, h);
        c.imageSmoothingEnabled = false;
        if (cell.own) tag(c, x + 1, y + 1, 'YOU', PAL.indigo);
        if (at >= 0) text(c, ICON.heart, x + w - 14, y + 2, { scale: 2, colour: PAL.bad });
        continue;
      }
      gallery.draw(c, plan.pictures[cell.pick]!, x, y, w);
      if (cell.own) tag(c, x + Math.round((w - textWidth('YOURS')) / 2) - 2, y + h - 12, 'YOURS', PAL.indigo);
      if (at >= 0) {
        rect(c, x + w / 2 - 9, y + h - 9, 18, 20, PAL.yellow); // hangs off the bottom, clear of the drawing
        text(c, String(at + 1), x + w / 2, y + h - 6, { scale: 2, align: 'center', colour: inkOn(PAL.yellow) });
      }
    }
    crowd(c, 288, (id) => show.hasVoted(id));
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
      return { sheet: up(SHEET), done: up(DONE), undo: up(UNDO), fill: up(FILL), hint: up(HINT), cells: cells().map((c) => ({ ...c, rect: up(c.rect) })) };
    },
    rivals: () => ctx.players.filter((p) => p.id !== me).map((p) => p.id),
  };

  return {
    update() {
      const p = phase();
      if (p.kind === 'draw' && p.turn !== sheetTurn) {
        sheetTurn = p.turn;
        filling = false;
      }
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
