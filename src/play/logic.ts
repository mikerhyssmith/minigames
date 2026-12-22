// Pure helpers for the phone client. No DOM access, so they run under vitest in Node.
import { MAX_NAME_LENGTH, ROOM_CODE_LENGTH } from '../shared/constants';
import type { Standing } from '../shared/protocol';
import { packs } from '../minigames/meta';
import { PX_H, PX_W, choosePixelScale } from '../minigames/pixel/canvas';

export function normaliseCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, ROOM_CODE_LENGTH);
}

// The `?playlist=a,b,c` testing aid: the games the host's Start button asks
// for, or undefined when the address has none. The server checks the ids.
export function playlistFromSearch(search: string): string[] | undefined {
  const raw = new URLSearchParams(search).get('playlist');
  const ids = (raw ?? '').split(',').map((id) => id.trim()).filter(Boolean);
  return ids.length > 0 ? ids : undefined;
}

// The `?pack=a,b` on the address: packs to put on the host's menu, switched on, even if they are parked.
// Names that are not packs are dropped.
export function packsFromSearch(search: string): string[] {
  const named = (new URLSearchParams(search).get('pack') ?? '').split(',').map((p) => p.trim());
  return packs().filter((p) => named.includes(p));
}

export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

export function ordinal(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

export function makeToken(random: () => number = Math.random, bytes = 16): string {
  let out = '';
  for (let i = 0; i < bytes; i++) out += Math.floor(random() * 256).toString(16).padStart(2, '0');
  return out;
}

// What the big overlay shows before GO: null = nothing, 'Get ready' while more
// than three seconds remain, then 3, 2, 1, and 'GO!' for a moment after goAt. A game
// may put its own word in place of GO! (meta.goWord), or '' for none.
export const GO_SHOWN_MS = 700;
export function countdownLabel(goAt: number, now: number, goWord = 'GO!'): string | null {
  const remaining = goAt - now;
  if (remaining <= 0) return remaining > -GO_SHOWN_MS && goWord !== '' ? goWord : null;
  if (remaining > 3000) return 'Get ready';
  return String(Math.ceil(remaining / 1000));
}

// Where the countdown goes over a game. The game's 180 x 320 picture is centred in its box. With a
// tall enough strip above it the number sits there, big ('above'). Otherwise (a phone in a browser,
// where the picture fills the height) it is a small badge in the picture's top right corner, over
// the score, which is still nothing: it must not cover the game's title or the strip under it, which
// is what a newcomer reads during the countdown. top and right are CSS px from the box's edges.
// In the corner the digits are 2x and the words (GET READY, GO!) 1x, so nothing reaches the title.
export const COUNT_ABOVE_PX = 32; // art px the big number needs: 3 padding, a 3x glyph, 2 spare
export interface CountdownSpot { place: 'above' | 'corner'; top: number; right: number }
export function countdownSpot(boxW: number, boxH: number, dpr: number, px: number): CountdownSpot {
  const d = Math.max(1, dpr || 1);
  const devW = Math.max(1, Math.round(boxW * d));
  const lay = choosePixelScale(devW, Math.max(1, Math.round(boxH * d)), PX_W, PX_H);
  const above = lay.offY / d;
  if (above >= COUNT_ABOVE_PX * px) return { place: 'above', top: 0, right: 0 };
  return { place: 'corner', top: above, right: Math.max(0, devW - lay.offX - lay.destW) / d };
}

// 1 until goAt, then draining to 0 at goAt + durationMs.
export function timeLeftFraction(now: number, goAt: number, durationMs: number): number {
  return Math.max(0, Math.min(1, 1 - (now - goAt) / durationMs));
}

export type Movement = { direction: 'up' | 'down' | 'same' | 'new'; places: number };

export function movement(s: Pick<Standing, 'rank' | 'previousRank'>): Movement {
  if (s.previousRank === null) return { direction: 'new', places: 0 };
  const moved = s.previousRank - s.rank;
  if (moved > 0) return { direction: 'up', places: moved };
  if (moved < 0) return { direction: 'down', places: -moved };
  return { direction: 'same', places: 0 };
}

export function movementText(m: Movement): string {
  const places = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;
  switch (m.direction) {
    case 'up': return `Up ${places(m.places)}!`;
    case 'down': return `Down ${places(m.places)}`;
    case 'same': return 'Holding your place';
    case 'new': return '';
  }
}

export function pointsText(n: number): string {
  return `${n} ${n === 1 ? 'point' : 'points'}`;
}

// Sends progress at most `minGapMs` apart and only when the value changed.
// A value held back by the limit is sent as soon as the gap has passed.
export interface ProgressSender {
  report(value: number): void;
  stop(): void;
}

export function createProgressSender(
  send: (value: number) => void,
  now: () => number,
  minGapMs = 250,
  timers: {
    set: (fn: () => void, ms: number) => unknown;
    clear: (handle: unknown) => void;
  } = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) },
): ProgressSender {
  let lastSent: number | null = null;
  let lastSentAt = -Infinity;
  let latest: number | null = null;
  let handle: unknown = null;

  function flush(): void {
    handle = null;
    if (latest === null || latest === lastSent) return;
    lastSent = latest;
    lastSentAt = now();
    send(latest);
  }

  return {
    report(value) {
      latest = Math.max(0, Math.min(1, value));
      if (latest === lastSent || handle !== null) return;
      const wait = lastSentAt + minGapMs - now();
      if (wait <= 0) flush();
      else handle = timers.set(flush, wait);
    },
    stop() {
      if (handle !== null) timers.clear(handle);
      handle = null;
      latest = null;
    },
  };
}
