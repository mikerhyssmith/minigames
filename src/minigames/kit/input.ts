// Pointer input for canvas games: relative drag, tap and press-and-hold, built
// on pointer events (not click). Coordinates are logical arena units. One
// primary pointer by default; ask for more with maxPointers. Handlers only fire
// while `active()` is true, so nothing counts before start or after the end.

import { isTap, type Point } from './geometry';

export interface InputHandlers {
  // Relative drag: how far the pointer moved since the last event, in logical
  // units. Move an avatar by this, so the finger never covers it.
  drag?(dx: number, dy: number, at: Point, id: number): void;
  // A quick press and release without moving much. Fires on release; for
  // instant reactions use hold(true) instead. t is the game time of the PRESS.
  tap?(at: Point, id: number, t: number): void;
  // down = true on press, false on release or cancel. t is the game time of
  // this event in ms (not rounded to a step), taken from the event's own stamp,
  // so it can be a little before the newest step: judge a press against the
  // world as it was at t, not as it is when the next step runs.
  hold?(down: boolean, at: Point, id: number, t: number): void;
  maxPointers?: number; // default 1: only the first (primary) pointer
}

interface Tracked {
  last: Point;
  downT: number;
  cssX: number;
  cssY: number;
  downAt: number;
  movedPx: number;
}

export function bindInput(
  el: HTMLElement,
  toLogical: (e: { clientX: number; clientY: number }) => Point,
  active: () => boolean,
  h: InputHandlers,
  gameTime: () => number = () => 0,
  lagOf: (e: PointerEvent) => number = () => 0, // ms since the browser took the event (inputLag)
): () => void {
  const max = h.maxPointers ?? 1;
  const pointers = new Map<number, Tracked>();

  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (!active() || pointers.has(e.pointerId)) return;
    if (max === 1 ? !e.isPrimary : pointers.size >= max) return;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone
    }
    const at = toLogical(e);
    const t = Math.max(0, gameTime() - lagOf(e));
    pointers.set(e.pointerId, { last: at, downT: t, cssX: e.clientX, cssY: e.clientY, downAt: e.timeStamp, movedPx: 0 });
    h.hold?.(true, at, e.pointerId, t);
  };

  const move = (e: PointerEvent): void => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    if (!active()) return;
    const at = toLogical(e);
    p.movedPx = Math.max(p.movedPx, Math.hypot(e.clientX - p.cssX, e.clientY - p.cssY));
    const dx = at.x - p.last.x;
    const dy = at.y - p.last.y;
    p.last = at;
    if (dx !== 0 || dy !== 0) h.drag?.(dx, dy, at, e.pointerId);
  };

  const up = (e: PointerEvent): void => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (!active()) return;
    const at = toLogical(e);
    h.hold?.(false, at, e.pointerId, Math.max(0, gameTime() - lagOf(e)));
    if (e.type === 'pointerup' && isTap(e.timeStamp - p.downAt, p.movedPx)) h.tap?.(at, e.pointerId, p.downT);
  };

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    pointers.clear();
  };
}
