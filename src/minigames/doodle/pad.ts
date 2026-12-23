// The drawing pack's drawing screen on the phone: the paper, the marker, the fill, the colours and the
// buttons under it. Your own ink shows at once and goes out in chunks; the stream's echo (the game's show)
// tells how much of it has arrived.

import type { Kit, Point } from '../kit';
import { PAL, bar, button, rect, text } from '../pixel';
import {
  DRAW_MS, Ink, MAX_INK, PAPER_H, PAPER_W, READ_MS, type Turns, fillToken, penToken, pointToken, undoToken,
} from './drawing';
import { InkLayer, PAPER, PENS, guideCanvas } from './ink';
import { NO_GUIDE } from './raster';

type C = CanvasRenderingContext2D;
export interface Rect { x: number; y: number; w: number; h: number }

const SEND_EVERY_MS = 160;
const RESEND_MS = 1500;
const CHUNK = 150;       // characters; the channel takes 200 bytes a message
const MIN_STEP = 2;      // ink units between points
const TAP = 6;           // a finger that moves less than this in fill mode is a tap

// Art px (180 x 320).
export const SHEET: Rect = { x: 2, y: 66, w: PAPER_W, h: PAPER_H };
const ROW = { y: 277, h: 30 };
const WITH_HINT = { fill: { x: 2, w: 38, ...ROW }, undo: { x: 43, w: 38, ...ROW }, hint: { x: 84, w: 24, ...ROW }, done: { x: 111, w: 67, ...ROW } };
const NO_HINT = { fill: { x: 2, w: 48, ...ROW }, undo: { x: 53, w: 48, ...ROW }, hint: null, done: { x: 104, w: 74, ...ROW } };
// Two rows of five, in an order that keeps the light ones apart. The numbers are the pens' on the wire.
const SWATCHES = [0, 1, 2, 3, 8, 4, 5, 6, 7, 9].map((pen, i) => ({ pen, x: 2 + (i % 5) * 35.2, y: 230 + Math.floor(i / 5) * 23, w: 35.2, h: 23 }));

export const inside = (r: Rect, p: Point, grow = 0): boolean =>
  p.x >= r.x - grow && p.x < r.x + r.w + grow && p.y >= r.y - grow && p.y < r.y + r.h + grow;

// A heading, the seconds left and a bar.
export function clock(c: C, now: number, label: string, left: number, whole: number): void {
  const secs = Math.ceil(Math.max(0, left) / 1000);
  text(c, label, 3, 2, { scale: 2, colour: PAL.yellow, shadow: true });
  // Before go the shell's countdown sits here.
  if (now >= 0) text(c, String(secs), 177, 2, { scale: 2, align: 'right', colour: secs <= 5 ? PAL.bad : PAL.white });
  bar(c, 2, 20, 176, 5, Math.max(0, left) / whole, secs <= 5 ? PAL.bad : PAL.yellow);
}

export interface PadOptions {
  me: string;
  now(): number;
  show: Turns;
  turnAt(): { turn: number; open: number } | null; // the turn being drawn, if one is
  guides: readonly number[];                       // the faint body under each turn's sheet, or NO_GUIDE
  hint?: boolean;                                  // a ? button
}

export interface Pad {
  buttons: { fill: Rect; undo: Rect; hint: Rect | null; done: Rect };
  press(at: Point): void; // art px, all three
  drag(at: Point): void;
  release(): void;
  pump(all: boolean): void; // sends what is waiting; call it every step while ink may still arrive
  echoed(): void;           // the show has taken one of my own messages
  time(turn: number, open: number): { began: boolean; end: number; left: number };
  hintOn(turn: number): boolean;
  sheet(c: C, turn: number, dx: number): void;
  controls(c: C, turn: number, open: number): void;
}

export function createPad(kit: Kit, o: PadOptions): Pad {
  const { me, now } = o;
  const buttons = o.hint ? WITH_HINT : NO_HINT;
  // My ink, turn by turn: what I have drawn, what has been sent, and (in the show) what has arrived.
  const mine = o.guides.map((guide) => ({ ink: new Ink(), layer: new InkLayer(guide), guide: guideCanvas(guide), began: Infinity, sent: 0, sentAt: 0 }));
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

  // My own clock: it starts with my first line, which this phone knows before the stream does.
  function myTime(turn: number, open: number): { began: boolean; end: number } {
    const own = o.show.ownTimes(turn, me, open);
    if (own.began) return own;
    const began = mine[turn]!.began;
    return { began: Math.min(began, open + READ_MS) <= now(), end: Math.min(began, open + READ_MS) + DRAW_MS };
  }
  // The turn whose sheet takes ink right now, or -1.
  const openTurn = (): number => {
    const p = o.turnAt();
    return p && now() >= p.open && now() < myTime(p.turn, p.open).end ? p.turn : -1;
  };
  const isDone = (turn: number): boolean => (doneTurn === turn ? done : o.show.isDone(turn, me));

  function pump(all: boolean): void {
    const t = now();
    if (!all && t - pumpedAt < SEND_EVERY_MS) return;
    pumpedAt = t;
    mine.forEach((own, turn) => {
      const arrived = o.show.ink(turn, me).raw.length;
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

  function press(at: Point): void {
    const p = o.turnAt();
    if (!p) return;
    for (const s of SWATCHES) if (inside(s, at)) colour = s.pen;
    if (inside(buttons.fill, at)) filling = !filling;
    if (buttons.hint && inside(buttons.hint, at)) hintTurn = hintTurn === p.turn ? -1 : p.turn;
    const turn = openTurn();
    if (turn < 0) return;
    const ink = mine[turn]!.ink;
    if (inside(buttons.undo, at) && ink.strokes.length > 0) ink.push(undoToken());
    else if (inside(buttons.done, at) && ink.strokes.length > 0) {
      pump(true);
      sayDone(turn, !isDone(turn));
    } else if (inside(SHEET, at, 3)) {
      pressed = true;
      pen = null;
      if (filling) tapAt = at;
      else draw(at);
    }
  }

  return {
    buttons,
    press,
    drag(at) {
      if (pressed) draw(at);
    },
    release() {
      if (tapAt) fill(tapAt);
      tapAt = null;
      pressed = false;
    },
    pump(all) {
      const p = o.turnAt();
      if (p && p.turn !== sheetTurn) {
        sheetTurn = p.turn;
        filling = false;
        // White on a sheet with nothing on it looks like a broken pen.
        if (o.guides[p.turn] === NO_GUIDE && PENS[colour] === PAPER) colour = 0;
      }
      pump(all);
    },
    echoed() {
      mine.forEach((own, turn) => {
        const arrived = o.show.ink(turn, me).raw;
        if (arrived.length > own.ink.raw.length) {
          own.ink.add(0, arrived);
          own.sent = Math.max(own.sent, arrived.length);
        }
      });
    },
    time(turn, open) {
      const t = myTime(turn, open);
      return { ...t, left: t.began ? t.end - now() : DRAW_MS };
    },
    hintOn: (turn) => hintTurn === turn,
    sheet(c, turn, dx) {
      const own = mine[turn]!;
      rect(c, SHEET.x + dx, SHEET.y, SHEET.w, SHEET.h, PAPER);
      c.drawImage(own.guide, SHEET.x + dx, SHEET.y);
      c.drawImage(own.layer.sync(own.ink), SHEET.x + dx, SHEET.y);
    },
    controls(c, turn, open) {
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
      const out = now() >= myTime(turn, open).end;
      const ready = isDone(turn) || out;
      const { fill: f, undo: u, hint: h, done: d } = buttons;
      const hint = hintTurn === turn;
      button(c, f.x, f.y, f.w, f.h, 'FILL', { main: filling, pressed: filling });
      button(c, u.x, u.y, u.w, u.h, 'UNDO');
      if (h) button(c, h.x, h.y, h.w, h.h, '?', { main: hint, pressed: hint });
      button(c, d.x, d.y, d.w, d.h, out ? 'TIME!' : ready ? 'WAITING...' : 'DONE', { main: !ready && mine[turn]!.ink.strokes.length > 0, pressed: ready });
    },
  };
}
