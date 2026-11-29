import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import {
  DURATION_MS, FINISH_D, HIT_DIST, LANES, PENALTY_PER_ROW_MS, ROWS, SLIDE_MS, SPEED_END, SPEED_START, START_D,
  STALL_MS, buildRows, cartPos, finishScore, hitsBarrier, isOpen, progressOf, reachable, rowsPassed, singleChance,
  speedAt, startRace, stepRace, tap, unfinishedScore, type Race, type Row,
} from '../../src/minigames/rail/logic';

const STEP = 1000 / 60;
const openLanes = (row: Row): number[] => [0, 1, 2].filter((l) => isOpen(row, l));

// A lane for every row that is open and at most one switch from the one before
// and can still be continued to the end. Prefers to stay put.
function safePath(rows: Row[]): number[] {
  const ok: boolean[][] = rows.map(() => [false, false, false]);
  for (let i = rows.length - 1; i >= 0; i--) {
    for (const l of openLanes(rows[i]!)) {
      ok[i]![l] = i === rows.length - 1 || [l - 1, l, l + 1].some((n) => n >= 0 && n < LANES && ok[i + 1]![n]);
    }
  }
  const path: number[] = [];
  let lane = 1;
  for (let i = 0; i < rows.length; i++) {
    const options = [lane, lane - 1, lane + 1].filter((n) => n >= 0 && n < LANES && ok[i]![n]);
    expect(options.length, `row ${i}`).toBeGreaterThan(0);
    lane = options[0]!;
    path.push(lane);
  }
  return path;
}

interface Result {
  race: Race;
  t: number;
}

// Plays the course. `delayMs` is how long after crossing a barrier the player
// taps to be in the right track for the next one; `skip` rows are ignored.
function play(rows: Row[], opts: { bot: boolean; delayMs?: number; limitMs?: number } = { bot: true }): Result {
  const r = startRace();
  const path = opts.bot ? safePath(rows) : [];
  const delay = opts.delayMs ?? 0;
  const limit = opts.limitMs ?? DURATION_MS;
  let crossedAt = 0;
  let seen = 0;
  let tapped = -1;
  let t = 0;
  for (let step = 1; step * STEP <= limit + 1e-6; step++) {
    t = step * STEP;
    if (opts.bot) {
      if (r.checked !== seen) {
        seen = r.checked;
        crossedAt = t;
      }
      const target = path[r.checked];
      if (target !== undefined && r.lane !== target && tapped !== r.checked && t - crossedAt >= delay) {
        tap(r, target > r.lane ? 1 : -1);
        if (Math.abs(target - r.lane) <= 1) tapped = r.checked;
      }
    }
    stepRace(r, rows, STEP, t);
    if (r.finishedAt !== null) break;
  }
  return { race: r, t };
}

describe('rail rows', () => {
  it('has 60 rows, each blocking one or two tracks', () => {
    for (let seed = 0; seed < 100; seed++) {
      const rows = buildRows(seed);
      expect(rows).toHaveLength(ROWS);
      for (const row of rows) expect([1, 2]).toContain(openLanes(row).length);
    }
  });

  it('is the same for the same seed and differs between seeds', () => {
    expect(buildRows(11)).toEqual(buildRows(11));
    expect(buildRows(11)).not.toEqual(buildRows(12));
  });

  it('always leaves an open track within one switch of every open track of the row before', () => {
    for (let seed = 0; seed < 300; seed++) {
      const rows = buildRows(seed);
      expect(reachable(0b010, rows[0]!.open), `seed ${seed} row 0`).toBe(true);
      for (let i = 1; i < rows.length; i++) {
        expect(reachable(rows[i - 1]!.open, rows[i]!.open), `seed ${seed} row ${i}`).toBe(true);
      }
    }
  });

  it('reachable() rejects a jump across two tracks', () => {
    expect(reachable(0b001, 0b100)).toBe(false);
    expect(reachable(0b001, 0b010)).toBe(true);
    expect(reachable(0b101, 0b001)).toBe(false); // from track 2 nothing open is near
    expect(reachable(0b101, 0b010)).toBe(true);
  });

  it('gets harder: more single-open rows late than early', () => {
    let early = 0;
    let late = 0;
    for (let seed = 0; seed < 100; seed++) {
      const rows = buildRows(seed);
      early += rows.slice(0, 20).filter((r) => openLanes(r).length === 1).length;
      late += rows.slice(40).filter((r) => openLanes(r).length === 1).length;
    }
    expect(late).toBeGreaterThan(early * 1.8);
    expect(singleChance(ROWS - 1)).toBeGreaterThan(singleChance(0));
  });

  it('never needs a switch on three rows in a row', () => {
    for (let seed = 0; seed < 100; seed++) {
      const rows = buildRows(seed);
      let run = 0;
      for (let i = 1; i < rows.length; i++) {
        run = (rows[i - 1]!.open & rows[i]!.open) === 0 ? run + 1 : 0;
        expect(run, `seed ${seed} row ${i}`).toBeLessThanOrEqual(2);
      }
    }
  });
});

describe('rail speed and the clean run', () => {
  it('rises through the course', () => {
    expect(speedAt(START_D, 5000)).toBeCloseTo(SPEED_START);
    expect(speedAt(FINISH_D, 5000)).toBeCloseTo(SPEED_END);
    expect(speedAt(30, 5000)).toBeGreaterThan(speedAt(10, 5000));
    expect(speedAt(START_D, 0)).toBeLessThan(speedAt(START_D, 5000)); // pulls away
  });

  it('takes about 24 s without a crash, for every seed', () => {
    for (let seed = 0; seed < 60; seed++) {
      const { race } = play(buildRows(seed));
      expect(race.crashes, `seed ${seed}`).toBe(0);
      expect(race.finishedAt, `seed ${seed}`).not.toBeNull();
      expect(race.finishedAt!).toBeGreaterThan(23000);
      expect(race.finishedAt!).toBeLessThan(25500);
    }
  });

  it('is clearable even when the player taps 150 ms after each barrier', () => {
    for (let seed = 0; seed < 80; seed++) {
      const { race } = play(buildRows(seed), { bot: true, delayMs: 150 });
      expect(race.crashes, `seed ${seed}`).toBe(0);
    }
  });
});

describe('rail crashes', () => {
  const rows: Row[] = Array.from({ length: ROWS }, () => ({ open: 0b101 })); // middle track blocked every row

  it('stalls for 1.2 s and then carries on', () => {
    const r = startRace();
    let t = 0;
    let crashAt = -1;
    let resumeAt = -1;
    for (let step = 1; step < 400; step++) {
      t = step * STEP;
      const before = r.d;
      stepRace(r, rows, STEP, t);
      if (crashAt < 0 && r.crashes === 1) crashAt = t;
      if (crashAt >= 0 && resumeAt < 0 && r.d > before + 1e-4 && t > crashAt) resumeAt = t;
    }
    expect(r.crashes).toBeGreaterThanOrEqual(1);
    expect(resumeAt - crashAt).toBeGreaterThanOrEqual(STALL_MS);
    expect(resumeAt - crashAt).toBeLessThanOrEqual(STALL_MS + 2 * STEP);
  });

  it('stops against the barrier, not past it, and counts the row only once through', () => {
    const r = startRace();
    for (let step = 1; step < 600 && r.crashes === 0; step++) stepRace(r, rows, STEP, step * STEP);
    expect(r.crashes).toBe(1);
    expect(r.d).toBeLessThan(1);
    expect(r.d).toBeGreaterThan(0.99);
    expect(rowsPassed(r)).toBe(0);
    expect(r.lastCrashRow).toBe(0);
  });

  it('a player who never taps crashes a lot and does not finish', () => {
    const rs = buildRows(2);
    const { race } = play(rs, { bot: false });
    expect(race.finishedAt).toBeNull();
    expect(race.crashes).toBeGreaterThan(8);
    expect(unfinishedScore(race)).toBeGreaterThan(DURATION_MS);
  });

  it('one crash costs 1.2 s of finish time', () => {
    const open: Row[] = Array.from({ length: ROWS }, () => ({ open: 0b111 }));
    const blocked = open.map((r, i) => (i === 10 ? { open: 0b101 } : r));
    const clean = play(open, { bot: false }).race;
    const crashed = play(blocked, { bot: false }).race;
    expect(clean.crashes).toBe(0);
    expect(crashed.crashes).toBe(1);
    expect(crashed.finishedAt! - clean.finishedAt!).toBeGreaterThanOrEqual(STALL_MS - STEP);
    expect(crashed.finishedAt! - clean.finishedAt!).toBeLessThanOrEqual(STALL_MS + 2 * STEP);
  });
});

describe('rail hit detection', () => {
  const row: Row = { open: 0b110 }; // track 0 blocked

  it('hits the cart in a blocked track and not in an open one', () => {
    expect(hitsBarrier(row, 0)).toBe(true);
    expect(hitsBarrier(row, 1)).toBe(false);
    expect(hitsBarrier(row, 2)).toBe(false);
  });

  it('forgives a cart that is mostly across: it must overlap the barrier by a clear margin', () => {
    expect(hitsBarrier(row, HIT_DIST - 0.01)).toBe(true);
    expect(hitsBarrier(row, HIT_DIST + 0.01)).toBe(false);
  });

  it('what you see is what you hit: the slide takes 70 ms and uses the same position', () => {
    const r = startRace();
    tap(r, -1);
    stepRace(r, [{ open: 0b111 }], STEP, 1000);
    expect(r.lane).toBe(0);
    expect(cartPos(r, 1000)).toBeCloseTo(1);
    expect(cartPos(r, 1000 + SLIDE_MS / 2)).toBeLessThan(0.5);
    expect(cartPos(r, 1000 + SLIDE_MS)).toBeCloseTo(0);
    // Mid-slide, clear of the barrier already (cart has left the blocked track 1 for the open 0)
    const blocked1: Row = { open: 0b101 };
    expect(hitsBarrier(blocked1, cartPos(r, 1000 + SLIDE_MS * 0.5))).toBe(false);
  });

  it('stays inside the line and one switch per tap', () => {
    const r = startRace();
    tap(r, -1);
    tap(r, -1);
    tap(r, -1);
    stepRace(r, buildRows(1), STEP, STEP);
    expect(r.lane).toBe(0);
    tap(r, 1);
    stepRace(r, buildRows(1), STEP, 2 * STEP);
    expect(r.lane).toBe(1);
  });
});

describe('rail scoring and progress', () => {
  it('scores the finish time in whole ms and formats it', () => {
    const { race } = play(buildRows(1));
    expect(race.finishedAt).not.toBeNull();
    const s = finishScore(race.finishedAt!);
    expect(Number.isInteger(s)).toBe(true);
    expect(s).toBeLessThan(DURATION_MS);
    expect(formatScore('rail', s)).toBe(`${(s / 1000).toFixed(2)}s`);
    expect(progressOf(race)).toBe(1);
  });

  it('scores a run that did not finish as the limit plus 200 ms per row left', () => {
    const rs = buildRows(3);
    const { race } = play(rs, { bot: true, limitMs: 12000 });
    const passed = rowsPassed(race);
    expect(passed).toBeGreaterThan(10);
    expect(passed).toBeLessThan(ROWS);
    expect(unfinishedScore(race)).toBe(DURATION_MS + (ROWS - passed) * PENALTY_PER_ROW_MS);
    expect(formatScore('rail', unfinishedScore(race))).toBe('Did not finish');
  });

  it('ranks by how far an unfinished runner got, and below any finisher', () => {
    const rs = buildRows(3);
    const far = unfinishedScore(play(rs, { bot: true, limitMs: 20000 }).race);
    const near = unfinishedScore(play(rs, { bot: true, limitMs: 10000 }).race);
    expect(far).toBeLessThan(near);
    expect(far).toBeGreaterThan(DURATION_MS);
  });

  it('counts at least one row left even after the last barrier, so it never ties the limit', () => {
    const r = startRace();
    r.d = ROWS + 0.5;
    expect(rowsPassed(r)).toBe(ROWS);
    expect(unfinishedScore(r)).toBe(DURATION_MS + PENALTY_PER_ROW_MS);
  });

  it('reports progress as rows passed over 60', () => {
    const r = startRace();
    expect(progressOf(r)).toBe(0);
    r.d = 30;
    expect(progressOf(r)).toBeCloseTo(0.5);
    r.d = 60.2;
    expect(progressOf(r)).toBe(1);
  });

  it('matches the meta: 35 s, lower wins, race', () => {
    const m = MINIGAMES['rail']!;
    expect(m.durationMs).toBe(DURATION_MS);
    expect(m.scoring).toBe('lower-wins');
    expect(m.live).toBe('race');
  });
});
