import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  AIM_MAX, ARROWS, ArrowBook, CENTRE, FACE_R, FLIGHT_MS, FULL_DRAW_MS, LandingFeed, PAR_SCORE, SHOT_MS, STEP_MS, SWAY_BASE,
  SWAY_GROW, SWAY_MAX, WIND_PUSH, WEAK_DROP, WINDOW_MS, addDrag, adoptOwn, arrowAt, buildRound, closeness, createState, deadline, drawMessage, impactOf,
  isX, parseDraw, parseResult, pointsOf, pressDown, release, resultMessage, resultSpec, ringOf, scoreNow, scoreOf, step,
  swayAmplitude, swayAt, windOf, windowStart, type ArcheryEvent, type ArcheryState,
} from '../../src/minigames/archery/logic';

const runTo = (s: ArcheryState, ms: number): ArcheryEvent[] => {
  const out: ArcheryEvent[] = [];
  while (s.t + STEP_MS / 2 < ms) out.push(...step(s));
  return out;
};

describe('archery and the rest of the build', () => {
  it('uses the kit step, the meta par, duration and score range', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    expect(PAR_SCORE).toBe(MINIGAMES['archery']!.par);
    expect(ARROWS * WINDOW_MS).toBeLessThan(MINIGAMES['archery']!.durationMs);
    expect(formatScore('archery', 52123)).toBe('52 pts');
  });

  it('the best and worst scores the rules allow are inside the meta score range', () => {
    const [lo, hi] = MINIGAMES['archery']!.scoreRange!;
    const best = scoreOf(Array.from({ length: ARROWS }, () => ({ ring: 10, x: 0, y: 0 })));
    expect(best).toBe(60720);
    expect(best).toBeLessThanOrEqual(hi);
    expect(scoreOf(Array.from({ length: ARROWS }, () => ({ ring: 0, x: null, y: null })))).toBeGreaterThanOrEqual(lo);
    // every impact the rules can produce (offset 100 + sway * sqrt 2 + wind + drop 40) scores inside it
    for (let x = -260; x <= 260; x += 7) for (let y = -260; y <= 260; y += 7) {
      const v = scoreOf([{ ring: ringOf(x, y), x, y }]);
      expect(v).toBeLessThanOrEqual(10 * 1000 + 120);
    }
  });
});

describe('archery rings', () => {
  it('scores 10 inside 12 u down to 1 inside 120 u, 0 outside, a line being the lower ring', () => {
    expect(ringOf(0, 0)).toBe(10);
    expect(ringOf(11, 0)).toBe(10);
    expect(ringOf(12, 0)).toBe(9);
    expect(ringOf(0, 23)).toBe(9);
    expect(ringOf(0, 24)).toBe(8);
    expect(ringOf(60, 0)).toBe(5);
    expect(ringOf(107, 0)).toBe(2);
    expect(ringOf(108, 0)).toBe(1);
    expect(ringOf(119, 0)).toBe(1);
    expect(ringOf(120, 0)).toBe(0);
    expect(ringOf(-100, 100)).toBe(0);
    expect(FACE_R).toBe(120);
  });

  it('the X ring is inside 6 u and is a 10', () => {
    expect(isX(5, 0)).toBe(true);
    expect(isX(6, 0)).toBe(false);
    expect(isX(4, 4)).toBe(true);
    expect(ringOf(5, 0)).toBe(10);
    expect(ringOf(8, 0)).toBe(10);
  });

  it('closeness is 120 - d down to 0', () => {
    expect(closeness(0, 0)).toBe(120);
    expect(closeness(60, 0)).toBe(60);
    expect(closeness(200, 0)).toBe(0);
  });

  it('the score is points * 1000 + closeness from whole units, and an arrow not shot is nothing', () => {
    const shots = [{ ring: 10, x: 3, y: 4 }, { ring: 7, x: 40, y: 0 }, { ring: 0, x: null, y: null }];
    expect(scoreOf(shots)).toBe(17 * 1000 + Math.round(115 + 80));
    expect(pointsOf(17195)).toBe(17);
    expect(formatScore('archery', 17195)).toBe('17 pts');
  });
});

describe('archery the shot', () => {
  const round = buildRound(7);

  it('the sight is the thumb offset plus the sway; the wind pushes WIND_PUSH u a point; a full draw has no drop', () => {
    const held = 1500;
    const sw = swayAt(round, 2, held);
    const w = windOf(round, 2);
    expect(w).not.toBe(0);
    const imp = impactOf(round, 2, held, { x: 10, y: -5 });
    expect(imp.x).toBe(Math.round(10 + sw.x + w * WIND_PUSH));
    expect(imp.y).toBe(Math.round(-5 + sw.y));
  });

  it('an arrow let go before full draw lands 40 u low', () => {
    const early = impactOf(round, 1, FULL_DRAW_MS - 1, { x: 0, y: 0 });
    const sw = swayAt(round, 1, FULL_DRAW_MS - 1);
    expect(early.y).toBe(Math.round(sw.y + WEAK_DROP));
    const full = impactOf(round, 1, FULL_DRAW_MS, { x: 0, y: 0 });
    expect(full.y).toBe(Math.round(swayAt(round, 1, FULL_DRAW_MS).y));
  });

  it('sway is steady for 2.5 s held, then grows with fatigue up to its cap (fatigue)', () => {
    expect(swayAmplitude(0)).toBe(SWAY_BASE);
    expect(swayAmplitude(2500)).toBe(SWAY_BASE);
    expect(swayAmplitude(3500)).toBe(SWAY_BASE + SWAY_GROW);
    expect(swayAmplitude(4500)).toBe(SWAY_BASE + 2 * SWAY_GROW);
    expect(swayAmplitude(9000)).toBe(SWAY_MAX);
    for (let seed = 1; seed <= 20; seed++) {
      const r = buildRound(seed);
      for (let k = 0; k < ARROWS; k++) for (let h = 0; h < 6000; h += 50) {
        const s = swayAt(r, k, h);
        expect(Math.abs(s.x)).toBeLessThanOrEqual(swayAmplitude(h) + 1e-9);
        expect(Math.abs(s.y)).toBeLessThanOrEqual(swayAmplitude(h) + 1e-9);
      }
    }
  });

  it('arrow 1 is fixed (no wind, a slow constant sway); the wind rises and is strongest in the last two', () => {
    for (let seed = 0; seed < 100; seed++) {
      const r = buildRound(seed);
      expect(r.wind[0]).toBe(0);
      expect(r.sway[0]).toEqual(buildRound(seed + 1000).sway[0]);
      expect(Math.abs(r.wind[4]!)).toBeGreaterThanOrEqual(4);
      expect(Math.abs(r.wind[5]!)).toBeGreaterThanOrEqual(4);
      for (const w of r.wind) expect(Math.abs(w)).toBeLessThanOrEqual(6);
      expect(Math.abs(r.wind[1]!)).toBeGreaterThanOrEqual(1);
      expect(Math.abs(r.wind[1]!)).toBeLessThanOrEqual(3);
    }
    expect(buildRound(5)).toEqual(buildRound(5));
    const sides = new Set(Array.from({ length: 60 }, (_, i) => Math.sign(buildRound(i).wind[3]!)));
    expect(sides.has(1) && sides.has(-1)).toBe(true);
  });

  it('periods are 0.7 to 2.3 s', () => {
    const r = buildRound(3);
    for (const sw of r.sway.slice(1)) for (const a of [sw.x, sw.y]) for (const p of [a.p1, a.p2]) {
      expect(p).toBeGreaterThanOrEqual(700);
      expect(p).toBeLessThanOrEqual(2300);
    }
  });
});

describe('archery input', () => {
  it('a press opens a draw in an open window, the thumb offset is relative and capped at 100 u', () => {
    const s = createState(1);
    expect(pressDown(s, 300)).toEqual([{ kind: 'draw', k: 0 }]);
    addDrag(s, 30, 0);
    addDrag(s, 0, -40);
    expect(s.draw!.offset).toEqual({ x: 30, y: -40 });
    addDrag(s, 300, 0);
    expect(Math.hypot(s.draw!.offset.x, s.draw!.offset.y)).toBeCloseTo(AIM_MAX, 6);
  });

  it('ignores drag without a press, a press in the dead time, and a second press in the same window', () => {
    const s = createState(1);
    addDrag(s, 50, 50);
    expect(s.draw).toBeNull();
    expect(pressDown(s, deadline(0) + 100)).toEqual([]);
    expect(pressDown(s, 100)).toHaveLength(1);
    expect(release(s, 1200)).toEqual([{ kind: 'shot', k: 0 }]);
    expect(pressDown(s, 1500)).toEqual([]);
    expect(s.draw).toBeNull();
  });

  it('judges the release at the touch: a lift before the deadline counts even if the step that sees it is later', () => {
    const s = createState(2);
    pressDown(s, 4000);
    runTo(s, deadline(0) - 40);
    const ev = release(s, deadline(0) - 8);
    expect(ev).toEqual([{ kind: 'shot', k: 0 }]);
    expect(s.shots[0]!.at).toBe(deadline(0) - 8);
    expect(runTo(s, deadline(0) + 60).some((e) => e.kind === 'time')).toBe(false);
  });

  it('holding past the shot clock is TIME, and a later lift does nothing', () => {
    const s = createState(2);
    pressDown(s, 4000);
    const ev = runTo(s, deadline(0) + 50);
    expect(ev.filter((e) => e.kind === 'time')).toHaveLength(1);
    expect(s.draw).toBeNull();
    expect(release(s, deadline(0) + 60)).toEqual([]);
    expect(s.shots[0]!.ring).toBe(0);
    expect(s.shots[0]!.x).toBeNull();
  });

  it('the draw message goes once per arrow', () => {
    const s = createState(2);
    expect(pressDown(s, 100)).toHaveLength(1);
    s.draw = null; // a lift without a shot, as if the draw had been cancelled
    expect(pressDown(s, 200)).toEqual([]);
  });
});

describe('archery schedule', () => {
  it('windows open at k * 6800 whatever the player does, and an idle player is TIME at 5.5 s into each', () => {
    expect(windowStart(3)).toBe(3 * 6800);
    expect(deadline(3)).toBe(3 * 6800 + SHOT_MS);
    expect(arrowAt(0)).toBe(0);
    expect(arrowAt(6799)).toBe(0);
    expect(arrowAt(6800)).toBe(1);
    expect(arrowAt(41000)).toBe(5);
    const s = createState(4);
    const times: number[] = [];
    for (let i = 0; i < 41000 / STEP_MS; i++) for (const e of step(s)) if (e.kind === 'time') times.push(Math.round(s.t));
    expect(times).toHaveLength(ARROWS);
    times.forEach((t, k) => expect(Math.abs(t - deadline(k))).toBeLessThan(STEP_MS + 1));
    expect(s.total).toBe(0);
    expect(s.labels.every((l) => l.text === 'TIME')).toBe(true);
  });

  it('an arrow lands 500 ms after the release, and the score shown moves then', () => {
    const s = createState(9);
    pressDown(s, 100);
    release(s, 1100);
    runTo(s, 1500);
    expect(s.total).toBe(0);
    expect(s.shots[0]!.landed).toBe(false);
    const ev = runTo(s, 1100 + FLIGHT_MS + 40);
    expect(ev.some((e) => e.kind === 'land')).toBe(true);
    expect(s.total).toBe(scoreOf([s.shots[0]]));
    expect(s.lastGain!.at).toBe(1600);
    expect(s.labels).toHaveLength(1);
  });

  it('the last arrow released at the very end of its shot clock still lands before the round is over', () => {
    expect(deadline(5) + FLIGHT_MS).toBeLessThan(MINIGAMES['archery']!.durationMs);
  });

  it('plays out identically for the same seed and inputs', () => {
    const play = (): number => {
      const s = createState(11);
      pressDown(s, 200);
      addDrag(s, 5, 9);
      release(s, 1700);
      runTo(s, 41000);
      return s.total;
    };
    expect(play()).toBe(play());
  });
});

// ---------------------------------------------------------------- results and reload
const P = (id: string): MinigamePlayer => ({ id, name: id.toUpperCase(), colour: '#ff5a8a', character: 'archer' });
const msg = (from: string, at: number, data: unknown): GameMessage => ({ from, at, data });

describe('archery results', () => {
  it('sends one small message per arrow with the ring, whole-unit impact and the total', () => {
    const s = createState(3);
    pressDown(s, 100);
    release(s, 1000);
    const m = resultMessage(s, 0) as unknown[];
    expect(m[0]).toBe('r');
    expect(m[1]).toBe(1);
    expect(JSON.stringify(m).length).toBeLessThan(200);
    expect(JSON.stringify(drawMessage(0))).toBe('["n",1]');
    expect(m[5]).toBe(scoreNow(s));
    runTo(s, deadline(1) + 20);
    const t = resultMessage(s, 1) as unknown[];
    expect(t[2]).toBe(0);
    expect(t[3]).toBeNull();
    expect(parseResult(t)).toMatchObject({ arrow: 2, ring: 0, x: null, y: null });
    expect(parseDraw(['n', 3])).toBe(3);
    expect(parseResult(['r', 9, 1, 0, 0, 0])).toBeNull();
    expect(parseResult(['g', 1, 2])).toBeNull();
  });

  it('feeds the leaderboard: the score is the latest total, the text the points, higher wins; a late older arrow is ignored', () => {
    const book = new ResultBook([P('a'), P('b')], resultSpec);
    book.push(msg('a', 1000, ['r', 1, 10, 2, 2, 10118]));
    book.push(msg('b', 1100, ['r', 1, 5, 40, 20, 5060]));
    book.push(msg('a', 8000, ['r', 2, 9, 10, 10, 19200]));
    book.push(msg('a', 9000, ['r', 1, 10, 2, 2, 10118]));
    expect(book.get('a')!.score).toBe(19200);
    expect(book.get('a')!.text).toBe('19');
    expect(book.standings()[0]!.player.id).toBe('a');
    expect(resultSpec.direction).toBe('higher-wins');
  });

  it('shows a score on the board only once its arrow has landed', () => {
    const book = new ResultBook([P('a')], resultSpec);
    const feed = new LandingFeed((m) => book.push(m));
    feed.add(msg('a', 1000, ['r', 1, 10, 2, 2, 10118]));
    feed.drain(1400);
    expect(book.get('a')).toBeNull();
    feed.drain(1500);
    expect(book.get('a')!.score).toBe(10118);
    feed.add(msg('a', 6300, ['r', 2, 0, null, null, 10118]));
    feed.drain(6300);
    expect(book.get('a')!.attempts).toBe(2);
  });

  it('keeps every arrow of every player and what their archer is doing', () => {
    const arrows = new ArrowBook();
    arrows.push(msg('a', 1000, ['n', 1]));
    expect(arrows.pose('a', 1100).anim).toBe('bowDraw');
    expect(arrows.pose('a', 1600).anim).toBe('bowHold');
    arrows.push(msg('a', 2000, ['r', 1, 10, 1, 1, 10118]));
    expect(arrows.pose('a', 2100).anim).toBe('bowRelease');
    expect(arrows.pose('a', 2600).anim).toBe('cheer');
    expect(arrows.pose('a', 5000).anim).toBe('idle');
    arrows.push(msg('a', 7000, ['r', 2, 3, 80, 0, 13000]));
    expect(arrows.landed('a', 2400)).toHaveLength(0);
    expect(arrows.landed('a', 2500)).toHaveLength(1);
    expect(arrows.arrowsOf('a')).toHaveLength(2);
    arrows.push(msg('a', 7000, ['r', 2, 3, 80, 0, 13000])); // the same arrow twice counts once
    expect(arrows.arrowsOf('a')).toHaveLength(2);
    expect(arrows.pose('a', 7600).anim).toBe('slump');
  });

  it('a phone that reloads keeps its arrows: replaying its own results, the catch-up neither re-sends nor loses them', () => {
    // A first life: shoot arrow 1 and arrow 2, let arrow 3 pass.
    const a = createState(21);
    const wire: GameMessage[] = [];
    const say = (data: unknown, at: number): void => void wire.push(msg('me', at, data));
    const shoot = (k: number, press: number, rel: number, drag: [number, number]): void => {
      runTo(a, press);
      for (const e of pressDown(a, press)) if (e.kind === 'draw') say(drawMessage(e.k), press);
      addDrag(a, drag[0], drag[1]);
      runTo(a, rel);
      for (const e of release(a, rel)) if (e.kind === 'shot') say(resultMessage(a, e.k), rel);
    };
    shoot(0, 400, 1900, [3, -4]);
    shoot(1, windowStart(1) + 300, windowStart(1) + 1700, [-16, 2]);
    for (const e of runTo(a, deadline(2) + 20)) if (e.kind === 'time') say(resultMessage(a, e.k), deadline(2));
    runTo(a, deadline(2) + 1000);
    const before = { total: a.total, points: a.points };
    expect(wire.filter((m) => (m.data as unknown[])[0] === 'r')).toHaveLength(3);

    // A second life: a fresh state is told the replay, then catches up to a time in window 4 (arrow 4 pending).
    const b = createState(21);
    for (const m of wire) {
      const r = parseResult(m.data);
      if (r) adoptOwn(b, r, m.at);
      const n = parseDraw(m.data);
      if (n !== null) b.sent[n - 1] = true;
    }
    const sent: ArcheryEvent[] = [];
    runTo(b, windowStart(3) + 1000);
    // (the catch-up runs the missed steps at once, as the kit does)
    const again = createState(21);
    again.shots = b.shots.map((x) => (x ? { ...x, landed: false } : null));
    for (let i = 0; i < 1; i++) sent.push(...[]);
    expect(b.total).toBe(before.total);
    expect(b.points).toBe(before.points);
    expect(b.shots.slice(0, 3).every((x) => x && x.landed)).toBe(true);
    expect(b.shots[3]).toBeNull();
    expect(b.sent.slice(0, 2)).toEqual([true, true]);
    // The catch-up produced no time or shot events for arrows that were done, and arrow 4 can still be shot.
    const c = createState(21);
    for (const m of wire) { const r = parseResult(m.data); if (r) adoptOwn(c, r, m.at); }
    const events: ArcheryEvent[] = [];
    while (c.t < windowStart(3) + 1000) events.push(...step(c));
    expect(events.filter((e) => e.kind === 'time' || e.kind === 'shot')).toEqual([]);
    expect(pressDown(c, windowStart(3) + 1000)).toEqual([{ kind: 'draw', k: 3 }]);
    expect(release(c, windowStart(3) + 1900)).toEqual([{ kind: 'shot', k: 3 }]);
    expect(scoreNow(c)).toBeGreaterThanOrEqual(before.total);
  });
});

describe('archery drawing', () => {
  it('the drawing and the wiring never use the scripted players\' helpers or ghosts', () => {
    for (const f of ['draw.ts', 'index.ts', 'stage.ts']) {
      const src = readFileSync(new URL(`../../src/minigames/archery/${f}`, import.meta.url), 'utf8');
      const code = src.split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n');
      expect(code, f).not.toMatch(/predict|globalAlpha|\.arc\(|createLinearGradient|scale\(/);
    }
  });
});

// ---------------------------------------------------------------- the skill test
type Skill = 'strong' | 'weak' | 'idle';

interface Action { t: number; run: (s: ArcheryState) => void }

// Scripted players on the real rules, through the same functions the phone's input calls, on the same fixed steps.
//   strong: presses early, aims off for the wind exactly, holds the sight with +-6 u of error, and lets go at a slow
//           point of the sway within 2 s.
//   weak:   ignores the wind, lets go at a random moment 1 to 3 s into the draw, never slides.
function playRound(seed: number, skill: Skill, weakFrom = ARROWS): { total: number; per: number[]; s: ArcheryState } {
  const s = createState(seed);
  const rng = createRng(seed * 7919 + 13);
  const actions: Action[] = [];
  for (let k = 0; k < ARROWS; k++) {
    const kind: Skill = skill === 'strong' && k >= weakFrom ? 'weak' : skill;
    if (kind === 'idle') continue;
    const press = windowStart(k) + (kind === 'strong' ? 300 : 500 + rng.next() * 1500);
    let held: number;
    let off = { x: 0, y: 0 };
    if (kind === 'strong') {
      // the first slow point of the sway near the middle after settling (0.8 s on, within 2 s), then a human's timing
      // error of up to 90 ms on the release
      const cost = (h: number): number => {
        const a = swayAt(s.round, k, h - 15);
        const b = swayAt(s.round, k, h + 15);
        const m = swayAt(s.round, k, h);
        return Math.hypot(m.x, m.y) + 0.1 * (Math.hypot(b.x - a.x, b.y - a.y) / 0.03);
      };
      held = 2000;
      for (let h = 800; h <= 2000; h += 20) {
        if (cost(h) < 34) {
          held = h;
          break;
        }
      }
      held += (rng.next() * 2 - 1) * 90;
      off = { x: -windOf(s.round, k) * WIND_PUSH + (rng.next() * 2 - 1) * 6, y: (rng.next() * 2 - 1) * 6 };
    } else {
      held = 1000 + rng.next() * 2000;
    }
    actions.push({ t: press, run: (st) => void pressDown(st, press) });
    actions.push({ t: press + 1, run: (st) => addDrag(st, off.x, off.y) });
    actions.push({ t: press + held, run: (st) => void release(st, press + held) });
  }
  actions.sort((x, y) => x.t - y.t);
  let i = 0;
  while (s.t < 41500) {
    const next = ((s.steps + 1) * 1000) / 60;
    while (i < actions.length && actions[i]!.t <= next) actions[i++]!.run(s);
    step(s);
  }
  return { total: s.total, per: s.shots.map((x) => x?.ring ?? 0), s };
}

const median = (xs: number[]): number => {
  const a = [...xs].sort((x, y) => x - y);
  return a.length % 2 ? a[(a.length - 1) / 2]! : (a[a.length / 2 - 1]! + a[a.length / 2]!) / 2;
};
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('archery skill', () => {
  const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
  const strong = SEEDS.map((seed) => playRound(seed, 'strong'));
  const weak = SEEDS.map((seed) => playRound(seed, 'weak'));
  const idle = SEEDS.map((seed) => playRound(seed, 'idle'));
  const strongLateWeak = SEEDS.map((seed) => playRound(seed, 'strong', 4));
  const strongLateIdle = SEEDS.map((seed) => {
    const r = playRound(seed, 'strong');
    return scoreOf(r.s.shots.map((x, k) => (k >= 4 ? null : x)));
  });
  const pts = (rs: Array<{ total: number }>): number[] => rs.map((r) => pointsOf(r.total));

  it('prints the medians and the par they suggest', () => {
    const ms = median(pts(strong));
    const mw = median(pts(weak));
    const lastTwo = mean(strong.map((r) => r.per[4]! + r.per[5]!));
    console.log(
      `archery skill over ${SEEDS.length} seeds (points): strong median ${ms} (mean ${mean(pts(strong)).toFixed(1)}, min ${Math.min(...pts(strong))}, ` +
        `max ${Math.max(...pts(strong))}), weak median ${mw} (mean ${mean(pts(weak)).toFixed(1)}), idle median ${median(pts(idle))}; ` +
        `arrows 5 and 6 are worth ${lastTwo.toFixed(1)} points of a strong total (${((lastTwo / mean(pts(strong))) * 100).toFixed(0)}%), ` +
        `strong with the last two played weak scores ${median(pts(strongLateWeak))}; the weak median suggests a par of ${mw * 1000}, meta's par is ${PAR_SCORE}`,
    );
    expect(median(idle.map((r) => r.total))).toBe(0);
  });

  it('strong beats weak in at least 90% of seeds', () => {
    expect(SEEDS.filter((_, i) => strong[i]!.total > weak[i]!.total).length / SEEDS.length).toBeGreaterThanOrEqual(0.9);
  });

  it('weak beats idle in every seed', () => {
    SEEDS.forEach((seed, i) => expect(weak[i]!.total, `seed ${seed}`).toBeGreaterThan(idle[i]!.total));
  });

  it('the strong median is under 90% of the 60 points, so there is always something left to win', () => {
    expect(median(pts(strong))).toBeLessThan(54);
  });

  it('the last two arrows can change a strong total by at least 15 points (and the wind they face matters)', () => {
    expect(median(strong.map((r, i) => pointsOf(r.total) - pointsOf(strongLateIdle[i]!)))).toBeGreaterThanOrEqual(15);
    // played without aiming off for the wind, the last two arrows cost points
    expect(median(strong.map((r, i) => pointsOf(r.total) - pointsOf(strongLateWeak[i]!.total)))).toBeGreaterThan(0);
  });

  it('players stay in play the whole round: every one finishes with six results', () => {
    for (const r of [...strong, ...weak, ...idle]) expect(r.s.shots.every((x) => x && x.landed)).toBe(true);
  });
});

describe('archery stays inside the facts of the arena', () => {
  it('the face is on the arena and the offset cap keeps the sight on the screen', () => {
    expect(CENTRE.x - FACE_R).toBeGreaterThanOrEqual(0);
    expect(CENTRE.x + FACE_R).toBeLessThanOrEqual(360);
    expect(AIM_MAX).toBeLessThan(FACE_R);
  });
});
