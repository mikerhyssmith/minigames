// Ghosts: where the other players are, drawn as translucent avatars. Each phone
// publishes its own position eight times a second as a volatile ['g', x, y]
// message (['g', x, y, s] when the game also sends a pose code s, a small
// non-negative integer that the game maps to a rig anim name in its own table;
// codes are never interpolated) and shows everyone else interpolated a little in the past, so the
// movement is smooth between samples, and carried on briefly past the newest
// sample when the next one is late. Ghosts never touch the simulation or the
// score: they are a picture of other people, with no collisions.

import type { GameMessage, MinigamePlayer } from '../types';
import { drawGhostAvatar } from './draw';

export const GHOST_TAG = 'g';
export const GHOST_INTERVAL_MS = 125;   // 8 per second
export const GHOST_DELAY_MS = 150;      // shown this far behind the newest sample
export const GHOST_SILENCE_MS = 1500;   // nothing heard for this long and the ghost fades...
export const GHOST_FADE_MS = 400;       // ...over this long
// Past the newest sample a ghost keeps going at its last velocity for at most this long, then holds:
// a late sample no longer freezes it (docs/netcode.md, iteration 2).
export const GHOST_EXTRAPOLATE_MS = 100;
const VELOCITY_SPAN_MS = 60;            // the velocity is taken over at least this much time
const KEEP = 12;                        // samples kept per ghost

interface Sample {
  at: number;
  x: number;
  y: number;
  s?: number;
}

export interface GhostPose {
  id: string;
  x: number;
  y: number;
  s?: number; // the pose code of the newest sample at or before the shown time, if the sender gave one
  alpha: number; // 1 while the ghost is being heard from, then fades to 0
}

// The samples of everyone heard from. Pure: time is passed in.
export class GhostBook {
  private tracks = new Map<string, Sample[]>();

  push(id: string, at: number, x: number, y: number, s?: number): void {
    let t = this.tracks.get(id);
    if (!t) this.tracks.set(id, (t = []));
    t.push(s === undefined ? { at, x, y } : { at, x, y, s });
    if (t.length > KEEP) t.shift();
  }

  drop(id: string): void {
    this.tracks.delete(id);
  }

  // Interpolated position of one ghost at game time `now`, or null if there is none to show.
  pose(id: string, now: number): GhostPose | null {
    const t = this.tracks.get(id);
    if (!t || t.length === 0) return null;
    const silence = now - t[t.length - 1]!.at;
    const alpha = silence <= GHOST_SILENCE_MS ? 1 : Math.max(0, 1 - (silence - GHOST_SILENCE_MS) / GHOST_FADE_MS);
    if (alpha <= 0) return null;
    const at = now - GHOST_DELAY_MS;
    let a = t[0]!;
    let b = t[0]!;
    let code = t[0]!.s; // the code of the newest sample at or before `at` (the first one before any)
    for (let i = 0; i < t.length; i++) {
      if (t[i]!.at <= at) {
        a = b = t[i]!;
        code = a.s;
      }
      else {
        b = t[i]!;
        break;
      }
    }
    const last = t[t.length - 1]!;
    if (at > last.at) {
      // Beyond what has arrived: carry on from the newest sample, briefly.
      const dt = Math.min(GHOST_EXTRAPOLATE_MS, at - last.at);
      let from: Sample | null = null;
      for (let i = t.length - 2; i >= 0; i--) {
        if (last.at - t[i]!.at >= VELOCITY_SPAN_MS) {
          from = t[i]!;
          break;
        }
      }
      const ahead: GhostPose = { id, x: last.x, y: last.y, alpha };
      if (from) {
        const span = last.at - from.at;
        ahead.x += ((last.x - from.x) / span) * dt;
        ahead.y += ((last.y - from.y) / span) * dt;
      }
      if (last.s !== undefined) ahead.s = last.s;
      return ahead;
    }
    const k = b.at > a.at ? Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at))) : 0;
    const pose: GhostPose = { id, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, alpha };
    if (code !== undefined) pose.s = code;
    return pose;
  }

  poses(now: number, except?: string): GhostPose[] {
    const out: GhostPose[] = [];
    for (const id of this.tracks.keys()) {
      if (id === except) continue;
      const p = this.pose(id, now);
      if (p) out.push(p);
    }
    return out;
  }
}

export interface KitGhostPose extends GhostPose {
  player: MinigamePlayer;
}

export interface Ghosts {
  // Call every step with the avatar's position. Sends at most eight per second,
  // in whole logical units, and nothing before go or after the game is over.
  // `s` is an optional pose code (a small non-negative integer, sent as the
  // fourth element); without it the message is exactly ['g', x, y].
  publish(x: number, y: number, s?: number): void;
  // Everyone else heard from lately, interpolated, in the round's player order.
  poses(): KitGhostPose[];
  // Translucent avatars with the player's initial.
  draw(c: CanvasRenderingContext2D, opts?: { radius?: number }): void;
  // Stop showing one player now (they have gone out).
  drop(playerId: string): void;
}

export interface GhostsHost {
  me: MinigamePlayer;
  players: MinigamePlayer[];
  clock(): number;                  // game time in ms, continuous, 0 before go
  playing(): boolean;
  send(data: unknown, opts: { volatile: boolean }): void;
}

export function createGhosts(host: GhostsHost): { ghosts: Ghosts; handle(m: GameMessage): void } {
  const book = new GhostBook();
  let lastSent = -Infinity;

  const poses = (): KitGhostPose[] => {
    const now = host.clock();
    const out: KitGhostPose[] = [];
    for (const player of host.players) {
      if (player.id === host.me.id) continue;
      const p = book.pose(player.id, now);
      if (p) out.push({ ...p, player });
    }
    return out;
  };

  const ghosts: Ghosts = {
    publish(x, y, s) {
      if (!host.playing()) return;
      const now = host.clock();
      if (now - lastSent < GHOST_INTERVAL_MS) return;
      lastSent = now;
      const msg: unknown[] = [GHOST_TAG, Math.round(x), Math.round(y)];
      if (s !== undefined) msg.push(Math.max(0, Math.round(s)));
      host.send(msg, { volatile: true });
    },
    poses,
    draw(c, opts = {}) {
      for (const g of poses()) {
        drawGhostAvatar(c, g.x, g.y, opts.radius ?? 16, g.player.colour, g.player.name, g.alpha);
      }
    },
    drop: (id) => book.drop(id),
  };

  return {
    ghosts,
    handle(m) {
      const d = m.data;
      if (!Array.isArray(d) || d[0] !== GHOST_TAG || m.from === host.me.id) return;
      const [, x, y, s] = d;
      if (typeof x === 'number' && typeof y === 'number') book.push(m.from, m.at, x, y, typeof s === 'number' ? s : undefined);
    },
  };
}
