// The pixel grid and how a low-resolution buffer reaches the screen
// (docs/art.md, "The pixel grid" and "Scaling"). Art is drawn into a buffer at
// the grid size and copied to the screen canvas with smoothing off, at a whole
// number of device pixels per art pixel where that is not much smaller than the
// best fit.

import { PAL } from './palette';

export const PX_W = 180; // phone arena, in art pixels
export const PX_H = 320;

// Logical arena units (360 x 640) to art pixels: 1 px = 2 logical units.
export function toPx(logical: number): number {
  return Math.round(logical / 2);
}

// A whole-number scale is used unless it would leave the arena under this
// fraction of the size that fits; then the copy uses the fractional scale.
export const WHOLE_SCALE_MIN = 0.85;

export interface PixelLayout {
  scale: number;      // device pixels per art pixel (whole unless `whole` is false)
  whole: boolean;
  offX: number;       // device pixels from the canvas's left edge to the grid's left edge (whole)
  offY: number;
  destW: number;      // the grid's size on the canvas, in whole device pixels
  destH: number;
}

// Pure: how a w x h grid sits in an availW x availH canvas (both in device pixels).
export function choosePixelScale(availW: number, availH: number, w: number, h: number): PixelLayout {
  const aw = Math.max(1, availW);
  const ah = Math.max(1, availH);
  const fit = Math.min(aw / w, ah / h);
  const floor = Math.floor(fit);
  const whole = floor >= 1 && floor >= fit * WHOLE_SCALE_MIN;
  const scale = whole ? floor : fit;
  const destW = Math.max(1, Math.round(w * scale));
  const destH = Math.max(1, Math.round(h * scale));
  return {
    scale,
    whole,
    offX: Math.max(0, Math.floor((aw - destW) / 2)),
    offY: Math.max(0, Math.floor((ah - destH) / 2)),
    destW,
    destH,
  };
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

// A context for art: smoothing off, opaque state.
export function artContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  return c;
}

export interface PixelCanvas {
  canvas: HTMLCanvasElement;           // the screen canvas, filling the container
  c: CanvasRenderingContext2D;         // draws in art pixels on a w x h buffer
  layout(): PixelLayout & { dpr: number }; // the current layout (device pixels)
  present(): void;                     // copy the buffer to the screen
  // Pointer event -> art pixels (fractional; floor it for a cell, unclamped in the letterbox).
  toPx(e: { clientX: number; clientY: number }): { x: number; y: number };
  destroy(): void;
}

// A pixel canvas inside `container` (position it yourself). Used by the kit's
// pixel mode and by stage views and the shell; `onResize` is called after the
// layout changes (redraw then).
export function createPixelCanvas(
  container: HTMLElement,
  w: number,
  h: number,
  onResize?: () => void,
): PixelCanvas {
  const canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;image-rendering:pixelated;' +
    'user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;outline:none';
  container.appendChild(canvas);
  const g = artContext(canvas);
  const buffer = makeCanvas(w, h);
  const c = artContext(buffer);

  let lay: PixelLayout & { dpr: number } = { ...choosePixelScale(w, h, w, h), dpr: 1 };
  const measure = (): void => {
    const box = container.getBoundingClientRect();
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const devW = Math.max(1, Math.round(box.width * dpr));
    const devH = Math.max(1, Math.round(box.height * dpr));
    if (canvas.width !== devW) canvas.width = devW;
    if (canvas.height !== devH) canvas.height = devH;
    g.imageSmoothingEnabled = false;
    lay = { ...choosePixelScale(devW, devH, w, h), dpr };
  };
  measure();

  const observer = new ResizeObserver(() => {
    measure();
    onResize?.();
  });
  observer.observe(container);

  const blockMenu = (e: Event): void => e.preventDefault();
  canvas.addEventListener('contextmenu', blockMenu);
  canvas.addEventListener('selectstart', blockMenu);

  return {
    canvas,
    c,
    layout: () => lay,
    present() {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.imageSmoothingEnabled = false;
      g.fillStyle = PAL.night;
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(buffer, 0, 0, w, h, lay.offX, lay.offY, lay.destW, lay.destH);
    },
    toPx(e) {
      const box = canvas.getBoundingClientRect();
      const k = lay.scale / lay.dpr; // CSS px per art px
      return { x: (e.clientX - box.left - lay.offX / lay.dpr) / k, y: (e.clientY - box.top - lay.offY / lay.dpr) / k };
    },
    destroy() {
      observer.disconnect();
      canvas.removeEventListener('contextmenu', blockMenu);
      canvas.removeEventListener('selectstart', blockMenu);
      canvas.remove();
    },
  };
}
