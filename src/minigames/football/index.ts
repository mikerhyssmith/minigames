// Penalty Save: a stub until the game's builder replaces it. It only has to build and run.

import type { MinigameContext, MinigameInstance } from '../types';
import { mountGame } from '../kit';
import { PAL, text } from '../pixel';

declare global {
  interface Window {
    __football?: unknown;
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let lastT = 0;
  const instance = mountGame(
    container,
    ctx,
    (kit) => ({
      update(_dt, t) {
        kit.progress(t / ctx.durationMs); // the stage's race count needs some progress
      },
      draw(c, f) {
        lastT = f.t;
        c.fillStyle = PAL.night;
        c.fillRect(0, 0, 180, 320);
        text(c, 'PENALTY SAVE', 90, 140, { align: 'center', scale: 2, colour: PAL.yellow, shadow: true });
        text(c, 'COMING SOON', 90, 170, { align: 'center', colour: PAL.mist });
      },
      score: () => 0,
    }),
    { pixel: true },
  );
  const debug = { stub: true, t: () => lastT, rivals: () => [] };
  window.__football = debug;
  return {
    ...instance,
    destroy() {
      if (window.__football === debug) delete window.__football; // a later mount's object stays
      instance.destroy();
    },
  };
}
