import { describe, expect, it } from 'vitest';
import { Harness } from './harness';
import { CONN_BURST, CONN_RATE_PER_S, MAX_MESSAGE_CHARS } from '../../src/server/director';
import { allow, originAllowed } from '../../src/server/gate';
import { COUNTDOWN_MS, INTRO_MS } from '../../src/shared/constants';
import { MINIGAMES } from '../../src/minigames/meta';

function toLive(h: Harness, game = 'tiles'): void {
  h.stage();
  h.join('a', 'Ann');
  h.join('b', 'Ben');
  h.send('a', { type: 'start', playlist: [game] });
  h.advance(INTRO_MS + COUNTDOWN_MS);
  expect(h.state('stage').beat.kind).toBe('live');
}

describe('inbound limits', () => {
  it('closes a connection that sends an oversized message, without parsing it', () => {
    const h = new Harness();
    h.join('a', 'Ann');
    h.clear();
    h.director.onMessage('a', JSON.stringify({ type: 'sync', t0: 1, pad: 'x'.repeat(MAX_MESSAGE_CHARS) }));
    expect(h.closed).toEqual(['a']);
    expect(h.msgs('a')).toEqual([]);
    h.join('b', 'Ben');
    expect(h.state('b').players.find((p) => p.name === 'Ann')!.connected).toBe(false);
  });

  it('drops messages over the per-connection rate without replying, and refills', () => {
    const h = new Harness();
    h.join('a', 'Ann');
    h.clear();
    for (let i = 0; i < 200; i++) h.send('a', { type: 'sync', t0: i });
    const replies = h.msgs('a').filter((m) => m.type === 'sync').length;
    expect(replies).toBe(CONN_BURST - 1); // the hello took one token
    // garbage over the rate gets no error replies either
    for (let i = 0; i < 50; i++) h.director.onMessage('a', 'not json');
    expect(h.errors('a')).toEqual([]);
    h.clear();
    h.advance(1000);
    for (let i = 0; i < 200; i++) h.send('a', { type: 'sync', t0: i });
    expect(h.msgs('a').filter((m) => m.type === 'sync')).toHaveLength(CONN_RATE_PER_S);
  });

  it('closes a connection that never says hello', () => {
    const h = new Harness({ helloTimeoutMs: 10_000 });
    h.connect('lurker');
    h.join('a', 'Ann');
    h.advance(9_000);
    expect(h.closed).toEqual([]);
    h.advance(6_000);
    expect(h.closed).toEqual(['lurker']);
    expect(h.director.connectionCount).toBe(1);
  });
});

describe('names', () => {
  it('removes control and format characters, so a name cannot imitate another', () => {
    const h = new Harness();
    h.join('a', 'Ann');
    h.join('b', 'An​n'); // zero-width space
    h.join('c', '‮Ben‬'); // right-to-left override
    h.join('d', '\u0007‍'); // nothing left
    const names = h.state('a').players.map((p) => p.name);
    expect(names).toEqual(['Ann', 'Ann 2', 'Ben']);
    expect(h.errors('d')).toEqual(['bad-message']);
  });
});

describe('results', () => {
  it('rounds scores to whole numbers', () => {
    const h = new Harness();
    toLive(h);
    h.advance(1000);
    h.send('a', { type: 'result', round: 0, score: 1234.6 });
    h.send('b', { type: 'result', round: 0, score: 10 });
    const reveal = h.state('stage').beat;
    if (reveal.kind !== 'reveal') throw new Error('not revealed');
    expect(reveal.results.find((r) => r.playerId === 'p1')!.score).toBe(1235);
  });

  it("clamps a score into the game's scoreRange when the game declares one", () => {
    const meta = MINIGAMES.tiles!;
    const before = meta.scoreRange;
    meta.scoreRange = [0, 30_000];
    try {
      const h = new Harness();
      toLive(h);
      h.advance(1000);
      h.send('a', { type: 'result', round: 0, score: 999_999 });
      h.send('b', { type: 'result', round: 0, score: -5 });
      const reveal = h.state('stage').beat;
      if (reveal.kind !== 'reveal') throw new Error('not revealed');
      expect(reveal.results.map((r) => r.score)).toEqual([30_000, 0]);
    } finally {
      meta.scoreRange = before;
    }
  });

  it('ignores a result that arrives before go', () => {
    const h = new Harness();
    h.stage();
    h.join('a', 'Ann');
    h.send('a', { type: 'start', playlist: ['tiles'] });
    h.advance(INTRO_MS + COUNTDOWN_MS);
    // a server clock seen 1 s before go: a result then is impossible
    h.time -= 1000;
    h.send('a', { type: 'result', round: 0, score: 30_000 });
    expect(h.state('stage').submitted).toEqual([]);
    h.time += 1000;
    h.send('a', { type: 'result', round: 0, score: 100 });
    expect(h.state('stage').beat.kind).toBe('reveal');
  });
});

describe("the Worker's front door", () => {
  const req = (origin: string | null, url = 'https://abc.trycloudflare.com/api/rooms/BCDF/ws') =>
    new Request(url, { headers: origin ? { Origin: origin } : {} });

  it('lets in its own pages, this machine and scripts with no Origin, and nobody else', () => {
    expect(originAllowed(req('https://abc.trycloudflare.com'))).toBe(true);
    expect(originAllowed(req(null))).toBe(true);
    expect(originAllowed(req('http://localhost:5173', 'http://localhost:8787/api/rooms'))).toBe(true);
    expect(originAllowed(req('https://evil.example'))).toBe(false);
    expect(originAllowed(req('https://abc.trycloudflare.com.evil.example'))).toBe(false);
    expect(originAllowed(req('null'))).toBe(false);
    // A local dev Worker behind a tunnel that rewrote the Host header: the tunnel's pages must still get in.
    expect(originAllowed(req('https://abc.trycloudflare.com', 'http://localhost:8787/api/rooms'))).toBe(true);
  });

  it('limits room creation per address and refills over a minute', () => {
    const t = 5_000_000;
    let ok = 0;
    for (let i = 0; i < 30; i++) if (allow('create', '203.0.113.9', t)) ok++;
    expect(ok).toBe(20);
    expect(allow('create', '203.0.113.10', t)).toBe(true); // another address has its own
    expect(allow('create', '203.0.113.9', t + 3_000)).toBe(true); // 3 s refills one
    expect(allow('create', '203.0.113.9', t + 3_000)).toBe(false);
  });
});
