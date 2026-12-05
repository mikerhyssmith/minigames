import { describe, expect, it } from 'vitest';
import {
  GHOST_DELAY_MS, GHOST_FADE_MS, GHOST_SILENCE_MS, GhostBook, createGhosts,
} from '../../src/minigames/kit/ghosts';
import type { MinigamePlayer } from '../../src/minigames/types';

describe('GhostBook', () => {
  it('interpolates 150 ms behind the clock', () => {
    const b = new GhostBook();
    b.push('p2', 1000, 100, 200);
    b.push('p2', 1125, 150, 200);
    b.push('p2', 1250, 150, 300);
    // at game time 1000 + 150 + 62.5 the display time is 1062.5: halfway through the first segment
    const p = b.pose('p2', 1000 + GHOST_DELAY_MS + 62.5)!;
    expect(p.x).toBeCloseTo(125);
    expect(p.y).toBeCloseTo(200);
    expect(b.pose('p2', 1250 + GHOST_DELAY_MS - 62.5)!.y).toBeCloseTo(250);
  });

  it('holds the first position before it, and the last one after it', () => {
    const b = new GhostBook();
    b.push('p2', 1000, 10, 20);
    b.push('p2', 1125, 30, 40);
    expect(b.pose('p2', 1000)).toMatchObject({ x: 10, y: 20 });
    expect(b.pose('p2', 1500)).toMatchObject({ x: 30, y: 40 });
  });

  it('stays solid up to 1.5 s of silence, then fades out, then is gone', () => {
    const b = new GhostBook();
    b.push('p2', 1000, 10, 20);
    expect(b.pose('p2', 1000 + GHOST_SILENCE_MS)!.alpha).toBe(1);
    expect(b.pose('p2', 1000 + GHOST_SILENCE_MS + GHOST_FADE_MS / 2)!.alpha).toBeCloseTo(0.5);
    expect(b.pose('p2', 1000 + GHOST_SILENCE_MS + GHOST_FADE_MS)).toBeNull();
    b.push('p2', 3000, 11, 21); // speaks again: back at once
    expect(b.pose('p2', 3100)!.alpha).toBe(1);
  });

  it('drops a ghost on request and knows nobody it has not heard', () => {
    const b = new GhostBook();
    b.push('p2', 1000, 1, 1);
    b.push('p3', 1000, 2, 2);
    b.drop('p2');
    expect(b.pose('p2', 1100)).toBeNull();
    expect(b.pose('nobody', 1100)).toBeNull();
    expect(b.poses(1100).map((p) => p.id)).toEqual(['p3']);
    expect(b.poses(1100, 'p3')).toEqual([]);
  });

  it('keeps only recent samples', () => {
    const b = new GhostBook();
    for (let i = 0; i < 100; i++) b.push('p2', i * 125, i, 0);
    expect(b.pose('p2', 99 * 125 + GHOST_DELAY_MS)!.x).toBeCloseTo(99);
  });
});

const P = (n: number): MinigamePlayer => ({ id: `p${n}`, name: `Player${n}`, colour: '#ff0000', character: 'swimmer' });

function setup() {
  const sent: { data: unknown; volatile: boolean }[] = [];
  const s = { now: 0, playing: true };
  const { ghosts, handle } = createGhosts({
    me: P(1),
    players: [P(1), P(2), P(3)],
    clock: () => s.now,
    playing: () => s.playing,
    send: (data, opts) => sent.push({ data, volatile: opts.volatile }),
  });
  return { s, sent, ghosts, handle };
}

describe('createGhosts', () => {
  it('publishes eight times a second as volatile whole numbers', () => {
    const { s, sent, ghosts } = setup();
    for (let t = 0; t <= 1000; t += 1000 / 60) {
      s.now = t;
      ghosts.publish(100.4 + t / 100, 200.6);
    }
    expect(sent.length).toBe(8); // steps are 16.7 ms, so one every 133 ms
    expect(sent[0]).toEqual({ data: ['g', 100, 201], volatile: true });
    expect(Math.min(...sent.map((m) => (m.data as number[])[1]!))).toBe(100);
  });

  it('sends nothing before go or after the game is over', () => {
    const { s, sent, ghosts } = setup();
    s.playing = false;
    ghosts.publish(1, 1);
    s.playing = true;
    ghosts.publish(1, 1);
    s.playing = false;
    s.now = 5000;
    ghosts.publish(1, 1);
    expect(sent).toHaveLength(1);
  });

  it('shows other players only, in the round order, and ignores other tags and its own echo', () => {
    const { s, ghosts, handle } = setup();
    handle({ from: 'p3', at: 1000, data: ['g', 30, 31] });
    handle({ from: 'p2', at: 1000, data: ['g', 20, 21] });
    handle({ from: 'p1', at: 1000, data: ['g', 10, 11] }); // never sent to us, but be safe
    handle({ from: 'p2', at: 1010, data: ['out'] });
    handle({ from: 'p2', at: 1010, data: ['g', 'x', 1] });
    handle({ from: 'p9', at: 1010, data: ['g', 1, 1] }); // not in this round
    s.now = 1200;
    const poses = ghosts.poses();
    expect(poses.map((p) => p.player.id)).toEqual(['p2', 'p3']);
    expect(poses[0]).toMatchObject({ x: 20, y: 21, alpha: 1 });
    ghosts.drop('p2');
    expect(ghosts.poses().map((p) => p.player.id)).toEqual(['p3']);
  });
});

describe('ghost pose codes', () => {
  it('GhostBook keeps the code of the newest sample at or before the shown time, never interpolated', () => {
    const b = new GhostBook();
    b.push('p2', 1000, 0, 0, 1);
    b.push('p2', 1125, 100, 0, 4);
    b.push('p2', 1250, 200, 0, 2);
    // shown time = now - 150
    expect(b.pose('p2', 1000 + GHOST_DELAY_MS)!.s).toBe(1);
    expect(b.pose('p2', 1062 + GHOST_DELAY_MS)!.s).toBe(1); // halfway in x, still code 1
    expect(b.pose('p2', 1062 + GHOST_DELAY_MS)!.x).toBeCloseTo(49.6, 0);
    expect(b.pose('p2', 1125 + GHOST_DELAY_MS)!.s).toBe(4);
    expect(b.pose('p2', 1200 + GHOST_DELAY_MS)!.s).toBe(4);
    expect(b.pose('p2', 1250 + GHOST_DELAY_MS)!.s).toBe(2);
    expect(b.pose('p2', 1300 + GHOST_DELAY_MS)!.s).toBe(2);
    expect(b.poses(1125 + GHOST_DELAY_MS)[0]!.s).toBe(4);
  });

  it('a pose without a code has no s at all', () => {
    const b = new GhostBook();
    b.push('p2', 1000, 5, 6);
    expect(b.pose('p2', 1200)).toEqual({ id: 'p2', x: 5, y: 6, alpha: 1 });
    expect('s' in b.pose('p2', 1200)!).toBe(false);
  });

  it('publish sends the code as a fourth element, and the plain form stays exactly [g, x, y]', () => {
    const { s, sent, ghosts } = setup();
    ghosts.publish(10.4, 20.6, 3);
    s.now = 200;
    ghosts.publish(11, 21);
    s.now = 400;
    ghosts.publish(12, 22, 0);
    expect(sent.map((m) => m.data)).toEqual([['g', 10, 21, 3], ['g', 11, 21], ['g', 12, 22, 0]]);
    expect(sent.every((m) => m.volatile)).toBe(true);
  });

  it('round trip: what one phone publishes another shows, code included', () => {
    const a = setup();
    const b = setup();
    a.ghosts.publish(50, 60, 5);
    b.handle({ from: 'p2', at: 1000, data: a.sent[0]!.data });
    b.s.now = 1200;
    expect(b.ghosts.poses()[0]).toMatchObject({ x: 50, y: 60, s: 5, alpha: 1 });
  });

  it('ignores a code that is not a number', () => {
    const { s, ghosts, handle } = setup();
    handle({ from: 'p2', at: 1000, data: ['g', 1, 2, 'x'] });
    s.now = 1200;
    expect(ghosts.poses()[0]!.s).toBeUndefined();
  });
});

