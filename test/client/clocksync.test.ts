import { describe, expect, it } from 'vitest';
import { ClockSync } from '../../src/client/connection';

describe('ClockSync', () => {
  it('takes the offset from the sample with the smallest round trip', () => {
    const c = new ClockSync();
    // true offset 1000; the reply waited in a queue on the way back (offset looks too small)
    c.add(0, 1000 + 10, 120);
    expect(c.offset).toBe(1010 - 60);
    c.add(200, 1000 + 210, 220); // 20 ms round trip, symmetric
    expect(c.offset).toBe(1000);
    c.add(300, 1000 + 400, 600); // slow, ignored
    expect(c.offset).toBe(1000);
  });

  it('keeps samples across pings, but only the last 24', () => {
    const c = new ClockSync();
    c.add(0, 500, 10); // the best sample: offset 495
    for (let i = 1; i <= 23; i++) c.add(i * 1000, i * 1000 + 600, i * 1000 + 40); // offset 580
    expect(c.offset).toBe(495);
    c.add(30_000, 30_600, 30_040); // the 25th: the best one falls out of the window
    expect(c.offset).toBe(580);
  });

  it('ignores replies that cannot be right, and keeps its offset over a restart until new samples come', () => {
    const c = new ClockSync();
    c.add(100, 1100, 120);
    c.add(500, 9999, 400); // negative round trip
    c.add(600, Number.NaN, 610);
    expect(c.offset).toBe(990);
    c.restart();
    expect(c.offset).toBe(990);
    c.add(1000, 3000, 1100); // worse than the forgotten sample, but the only one now
    expect(c.offset).toBe(1950);
  });
});
