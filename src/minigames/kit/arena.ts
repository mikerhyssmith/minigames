// The canvas arena: a 360 x 640 logical, portrait drawing area scaled to fit
// its container (letterboxed, centred), crisp on high-DPR screens, reflowing
// when the container resizes. Games draw in logical units and never see pixels.

import { ARENA_H, ARENA_W, fitArena, toLogicalPoint, type ArenaLayout, type Point } from './geometry';
import { PALETTE } from './colour';
import { PAL } from '../pixel/palette';
import { PX_H, PX_W, createPixelCanvas } from '../pixel/canvas';

export interface Arena {
  readonly canvas: HTMLCanvasElement;
  // Pointer event -> logical coordinates (unclamped, see toLogicalPoint).
  toLogical(e: { clientX: number; clientY: number }): Point;
  // Starts a frame: clears the letterbox, fills the arena background, and
  // returns a context already scaled to logical units and clipped to the arena.
  begin(): CanvasRenderingContext2D;
  end(): void;
  destroy(): void;
}

export interface ArenaOpts {
  // Pixel mode: begin() returns a 180 x 320 art-pixel context (docs/art.md);
  // toLogical still gives logical units.
  pixel?: boolean;
}

export function createArena(container: HTMLElement, onResize: () => void, opts: ArenaOpts = {}): Arena {
  container.innerHTML = '';
  if (opts.pixel) return createPixelArena(container, onResize);
  const canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;' +
    'user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;outline:none';
  container.appendChild(canvas);
  const g = canvas.getContext('2d')!;

  let layout: ArenaLayout = fitArena(1, 1, 1);

  const measure = (): void => {
    const rect = container.getBoundingClientRect();
    layout = fitArena(rect.width, rect.height, window.devicePixelRatio);
    if (canvas.width !== layout.pxW) canvas.width = layout.pxW;
    if (canvas.height !== layout.pxH) canvas.height = layout.pxH;
  };
  measure();

  const observer = new ResizeObserver(() => {
    measure();
    onResize();
  });
  observer.observe(container);

  const blockMenu = (e: Event): void => e.preventDefault();
  canvas.addEventListener('contextmenu', blockMenu);
  canvas.addEventListener('selectstart', blockMenu);

  return {
    canvas,
    toLogical(e) {
      const rect = canvas.getBoundingClientRect();
      return toLogicalPoint(layout, e.clientX - rect.left, e.clientY - rect.top);
    },
    begin() {
      const k = layout.dpr;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.fillStyle = PALETTE.bg;
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.setTransform(k * layout.scale, 0, 0, k * layout.scale, k * layout.offX, k * layout.offY);
      g.save();
      g.beginPath();
      g.rect(0, 0, ARENA_W, ARENA_H);
      g.clip();
      return g;
    },
    end() {
      g.restore();
      // A thin frame so the letterboxed arena reads as a deliberate panel.
      g.strokeStyle = PALETTE.surfaceRaised;
      g.lineWidth = 2;
      g.strokeRect(-1, -1, ARENA_W + 2, ARENA_H + 2);
    },
    destroy() {
      observer.disconnect();
      canvas.removeEventListener('contextmenu', blockMenu);
      canvas.removeEventListener('selectstart', blockMenu);
      canvas.remove();
    },
  };
}

// Pixel mode: games draw on a 180 x 320 buffer (1 px = 2 logical units) that is
// copied to the screen at a whole number of device pixels per px, smoothing off.
function createPixelArena(container: HTMLElement, onResize: () => void): Arena {
  const pc = createPixelCanvas(container, PX_W, PX_H, onResize);
  return {
    canvas: pc.canvas,
    toLogical(e) {
      const p = pc.toPx(e);
      return { x: p.x * 2, y: p.y * 2 };
    },
    begin() {
      const c = pc.c;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.imageSmoothingEnabled = false;
      c.fillStyle = PAL.night;
      c.fillRect(0, 0, PX_W, PX_H);
      return c;
    },
    end() {}, // the canvas is the picture
    destroy() {
      pc.destroy();
    },
  };
}
