// The one requestAnimationFrame loop. Screens subscribe to get the synced
// server time each frame; nothing else in the stage runs its own timer.
import { useEffect, useState } from 'preact/hooks';

let clock: () => number = Date.now;
const subscribers = new Set<(now: number) => void>();
let running = false;

export function setClock(fn: () => number): void {
  clock = fn;
}

export const serverTime = (): number => clock();

function frame(): void {
  const now = clock();
  for (const fn of subscribers) {
    try {
      fn(now);
    } catch (err) {
      console.error(err);
    }
  }
  requestAnimationFrame(frame);
}

export function subscribe(fn: (now: number) => void): () => void {
  subscribers.add(fn);
  if (!running) {
    running = true;
    requestAnimationFrame(frame);
  }
  return () => {
    subscribers.delete(fn);
  };
}

export function useNow(): number {
  const [now, setNow] = useState(clock());
  useEffect(() => subscribe(setNow), []);
  return now;
}
