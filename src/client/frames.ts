// How often a picture is redrawn. A phone's battery goes on redrawing, and some screens ask for 120 frames a
// second: nothing here needs more than 60, and a screen where little moves needs far fewer.

export const FAST_FPS = 60;
export const CALM_FPS = 30;   // a quiz, a clicker, a drawing nobody is touching
export const SHELL_FPS = 15;  // the menus' characters (a pose lasts 90 ms or more), the time bar

const EARLY_MS = 6; // a frame this much early is on time: a 90 Hz screen keeps its 90, a 120 Hz one gets 60

// Whether a frame offered at `now` should be drawn, the last one having been drawn at `last`.
export function frameDue(now: number, last: number, fps: number): boolean {
  return now < last || now - last >= 1000 / fps - EARLY_MS;
}

// One slow clock for everything small in the shell. Hidden pages get no frames, as with requestAnimationFrame.
const subscribers = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function beat(): void {
  timer = null;
  if (subscribers.size === 0) return;
  requestAnimationFrame(() => {
    for (const fn of [...subscribers]) fn();
    if (subscribers.size > 0) timer ??= setTimeout(beat, 1000 / SHELL_FPS - EARLY_MS);
  });
}

// Calls fn about SHELL_FPS times a second until the returned function is called.
export function onShellFrame(fn: () => void): () => void {
  subscribers.add(fn);
  timer ??= setTimeout(beat, 0);
  return () => {
    subscribers.delete(fn);
  };
}
