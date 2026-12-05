import { describe, expect, it } from 'vitest';
import { Harness } from './harness';

describe('silent player connections', () => {
  it('treats a player socket that has sent nothing for silentPlayerMs as gone, and passes the host on', () => {
    const h = new Harness({ silentPlayerMs: 45_000 });
    h.stage();
    h.join('a', 'Ann');
    h.join('b', 'Ben');
    expect(h.state('stage').players.find((p) => p.isHost)!.name).toBe('Ann');
    // Ben keeps pinging; Ann's phone vanished without closing its socket
    for (let t = 0; t < 60_000; t += 5000) {
      h.advance(5000);
      h.send('b', { type: 'sync', t0: 1 });
    }
    expect(h.closed).toEqual(['a']);
    const st = h.state('stage');
    expect(st.players.find((p) => p.name === 'Ann')?.connected ?? false).toBe(false);
    expect(st.players.find((p) => p.isHost)!.name).toBe('Ben');
    // the stage only listens and never pings: it is not closed
    expect(h.closed).not.toContain('stage');
  });

  it('closes nobody who keeps talking, and nobody at all without the option', () => {
    const h = new Harness({ silentPlayerMs: 45_000 });
    h.join('a', 'Ann');
    for (let i = 0; i < 40; i++) {
      h.advance(10_000);
      h.send('a', { type: 'sync', t0: 1 });
    }
    expect(h.closed).toEqual([]);
    const off = new Harness();
    off.join('a', 'Ann');
    off.advance(600_000);
    expect(off.closed).toEqual([]);
  });

  it('lets the player back in with the same token after being closed', () => {
    const h = new Harness({ silentPlayerMs: 45_000 });
    h.join('a', 'Ann');
    h.advance(61_000);
    expect(h.closed).toEqual(['a']);
    h.join('a2', 'Ann', 'token-a-xxxx');
    expect(h.state('a2').players).toHaveLength(1);
    expect(h.state('a2').players[0]!.connected).toBe(true);
  });
});
