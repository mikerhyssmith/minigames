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

describe('a room nobody is using', () => {
  const MIN = 60_000;
  function room() {
    let idleCloses = 0;
    const h = new Harness({ silentPlayerMs: 45_000, helloTimeoutMs: 10_000, idleCloseMs: 30 * MIN, onIdleClose: () => idleCloses++ });
    // Time passing with the given phones' pages open: they ping every 5 s, as real ones do.
    const quiet = (ms: number, ...phones: string[]) => {
      for (let t = 0; t < ms; t += 5000) {
        h.advance(5000);
        for (const id of phones) h.send(id, { type: 'sync', t0: 1 });
      }
    };
    return { h, quiet, count: () => idleCloses };
  }

  it('closes after idleCloseMs in the lobby, telling the stage and the phones, once', () => {
    const { h, quiet, count } = room();
    h.stage();
    h.join('a', 'Ann');
    quiet(29 * MIN, 'a');
    expect(h.closed).toEqual([]);
    quiet(2 * MIN, 'a');
    expect(h.errors('stage')).toEqual(['room-closed']);
    expect(h.errors('a')).toEqual(['room-closed']);
    expect(h.closed.sort()).toEqual(['a', 'stage']);
    expect(count()).toBe(1);
    expect(h.timers).toEqual([]);
  });

  it('closes a stage nobody ever joined', () => {
    const { h, quiet, count } = room();
    h.stage();
    quiet(31 * MIN);
    expect(h.errors('stage')).toEqual(['room-closed']);
    expect(count()).toBe(1);
  });

  it('starts counting again when somebody does something or a new player joins', () => {
    const { h, quiet } = room();
    h.stage();
    h.join('a', 'Ann');
    quiet(20 * MIN, 'a');
    h.send('a', { type: 'emote' });
    quiet(20 * MIN, 'a');
    h.join('b', 'Ben');
    quiet(20 * MIN, 'a', 'b');
    expect(h.closed).toEqual([]);
  });

  it('does not count a phone or a stage reconnecting as somebody playing', () => {
    const { h, quiet, count } = room();
    h.stage();
    h.join('a', 'Ann');
    quiet(20 * MIN, 'a');
    h.join('a2', 'Ann', 'token-a-xxxx');
    h.stage('stage2');
    quiet(11 * MIN, 'a2');
    expect(count()).toBe(1);
  });

  it('never closes during a party, and counts from its finale', () => {
    const { h, quiet, count } = room();
    h.stage();
    h.join('a', 'Ann');
    h.send('a', { type: 'start', playlist: Array(12).fill('tiles') }); // nobody plays: every round runs out its clock
    let minutes = 0;
    while (h.state('stage').beat.kind !== 'finale' && minutes < 60) {
      quiet(MIN, 'a');
      expect(count()).toBe(0);
      minutes++;
    }
    expect(h.state('stage').beat.kind).toBe('finale');
    quiet(28 * MIN, 'a');
    expect(count()).toBe(0);
    quiet(3 * MIN, 'a');
    expect(count()).toBe(1);
  });
});
