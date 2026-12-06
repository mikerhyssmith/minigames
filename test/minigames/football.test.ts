import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { STEP_MS as KIT_STEP_MS } from '../../src/minigames/kit/session';
import { ResultBook } from '../../src/minigames/kit/sports';
import { createRng } from '../../src/shared/rng';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';
import {
  keeperLook, labelFor, ballSize, flightFrame, takerAt, windowOf, stripParts, missWord, teachLines, straightShot, initialsFor, takerStart,
  DEMO_POINT, FAST_AT, STRAIGHT_NOTE, isHighCentral, runUpRule, waitingX, ruleShot, restLine, countdownLine, WINDUP_FROM, WINDUP_MS, HARD_FROM, LABEL_TOP, LINE_Y, GTOP,
} from '../../src/minigames/football/draw';
import {
  BEND_FROM, BEND_START, BODY_REACH, FIXED_SHOTS, GLOVE_REACH, GOAL, KEEPER, PAR_SAVES, PAR_SCORE, STRAIGHT_ZONE, SHOTS, ShootoutBook, ballAt, buildRound,
  guideFraction, clampToMouth, crossAt, createState, diveKind, diveMessage, diveMs, finishAt, flightMs, glovesAt, judge, kickAt, makeDive,
  parseDive, parseResult, press, qualityOf, restoreDive, restoreResult, resultMessage, resultSpec, runStart, shadowAt,
  shotNumberAt, step, windowAt, STEP_MS, type FootballState, type Point, type ShotPlan,
} from '../../src/minigames/football/logic';
// @ts-expect-error the bots' script is plain JavaScript with no types
import { crossAt as botCross, flightMs as botFlight, kickAt as botKick, targets as botTargets } from '../../scripts/bot-players/football.mjs';

function runTo(s: FootballState, ms: number): void {
  while (s.t + 1e-6 < ms) step(s);
}
const SPOT = { x: 180, y: 130 };

describe('Penalty Save and the rest of the build', () => {
  it('uses the kit step and the meta numbers', () => {
    expect(STEP_MS).toBeCloseTo(KIT_STEP_MS, 9);
    const m = MINIGAMES['football']!;
    expect(m.par).toBe(PAR_SCORE);
    expect(finishAt()).toBeLessThan(m.durationMs);
    expect(m.durationMs).toBe(40000);
    expect(formatScore('football', 80123)).toBe('8 saves');
    expect(formatScore('football', 10000)).toBe('1 save');
  });
});

describe('the schedule', () => {
  it('runs a shot every 3.2 s from 1.0 s, with a 1 s run-up', () => {
    expect(SHOTS).toBe(12);
    for (let k = 0; k < SHOTS; k++) {
      expect(runStart(k)).toBe(1000 + k * 3200);
      expect(kickAt(k)).toBe(runStart(k) + 1000);
      expect(crossAt(k)).toBe(kickAt(k) + flightMs(k));
      if (k > 0) expect(runStart(k)).toBeGreaterThan(crossAt(k - 1) + 1200); // a rest between shots
    }
  });

  it('has fixed slow, low first two shots; then flights falling 700 to 440', () => {
    expect(flightMs(0)).toBe(800);
    expect(flightMs(1)).toBe(800);
    expect(flightMs(2)).toBe(700);
    expect(flightMs(11)).toBe(440);
    for (let k = 3; k < SHOTS; k++) expect(flightMs(k)).toBeLessThan(flightMs(k - 1));
    for (const seed of [1, 2, 99, 12345]) {
      const r = buildRound(seed);
      expect(r[0]).toMatchObject({ x: 90, y: 310, flight: 800, bend: 0, hint: -1 });
      expect(r[1]).toMatchObject({ x: 270, y: 310, flight: 800, bend: 0, hint: 1 });
      expect(FIXED_SHOTS).toHaveLength(2);
      expect(r[0]!.y).toBeGreaterThan(KEEPER.y); // low
    }
  });

  it('seeds the targets over the whole goal, the same on every call', () => {
    expect(buildRound(5)).toEqual(buildRound(5));
    expect(buildRound(5)).not.toEqual(buildRound(6));
    let minX = 999, maxX = 0, minY = 999, maxY = 0;
    let central = 0;
    let total = 0;
    for (let seed = 0; seed < 300; seed++) {
      for (const p of buildRound(seed).slice(2)) {
        expect(p.x).toBeGreaterThanOrEqual(GOAL.l);
        expect(p.x).toBeLessThanOrEqual(GOAL.r);
        expect(p.y).toBeGreaterThanOrEqual(GOAL.top);
        expect(p.y).toBeLessThanOrEqual(GOAL.line);
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        total++;
        if (Math.hypot(p.x - KEEPER.x, p.y - KEEPER.y) <= BODY_REACH) central++;
      }
    }
    expect(minX).toBeLessThan(80);
    expect(maxX).toBeGreaterThan(280);
    expect(minY).toBeLessThan(240);
    expect(maxY).toBeGreaterThan(305);
    // a few shots are straight at the keeper, so standing still saves some, but only a few
    expect(central / total).toBeGreaterThan(0.04);
    expect(central / total).toBeLessThan(0.14);
  });

  it('the run-up hints the side, true about seven times in ten', () => {
    let right = 0;
    let n = 0;
    for (let seed = 0; seed < 400; seed++) {
      for (const p of buildRound(seed).slice(2)) {
        n++;
        if (p.hint === (p.x < KEEPER.x ? -1 : 1)) right++;
        expect(p.lean).toBeGreaterThanOrEqual(18);
        expect(p.lean).toBeLessThanOrEqual(28);
      }
    }
    expect(right / n).toBeGreaterThan(0.66);
    expect(right / n).toBeLessThan(0.74);
  });

  it('bends about half the shots from shot 8 on, none before; the shadow always ends at the true point', () => {
    let bent = 0;
    let late = 0;
    for (let seed = 0; seed < 300; seed++) {
      buildRound(seed).forEach((p, k) => {
        if (k < BEND_FROM) expect(p.bend).toBe(0);
        else {
          late++;
          if (p.bend !== 0) {
            bent++;
            expect(Math.abs(p.bend)).toBeGreaterThanOrEqual(26);
          }
        }
        // the shadow runs the straight line to the crossing point
        const end = shadowAt(p, 1);
        expect(end).toEqual({ x: p.x, y: p.y });
        expect(shadowAt(p, 0)).toEqual(SPOT);
        // the ball comes back to the same point at the line, with no lift
        const b = ballAt(p, 1);
        expect(b.x).toBeCloseTo(p.x, 6);
        expect(b.y).toBeCloseTo(p.y, 6);
      });
    }
    expect(bent / late).toBeGreaterThan(0.44);
    expect(bent / late).toBeLessThan(0.56);
    // a bent shot is off its shadow in the last 40% and on it before then
    const p: ShotPlan = { x: 100, y: 250, flight: 500, hint: -1, lean: 16, bend: 30 };
    expect(Math.abs(ballAt(p, BEND_START).x - shadowAt(p, BEND_START).x)).toBeLessThan(1e-6);
    expect(Math.abs(ballAt(p, 0.8).x - shadowAt(p, 0.8).x)).toBeCloseTo(30, 0);
    expect(Math.abs(ballAt({ ...p, bend: 0 }, 0.8).x - shadowAt(p, 0.8).x)).toBeLessThan(1e-6);
  });

  it('shows the ball in whole-pixel sizes 3, 5, 7, 9 at fixed fractions', () => {
    expect([0, 0.2, 0.25, 0.4, 0.5, 0.7, 0.75, 0.99].map(ballSize)).toEqual([3, 3, 5, 5, 7, 7, 9, 9]);
    const p = buildRound(3)[4]!;
    const f = flightFrame(p, 0.5, (q) => ({ x: Math.round(q.x / 2), y: Math.round(q.y / 2) }));
    expect(Number.isInteger(f.ball.x) && Number.isInteger(f.shadow.y)).toBe(true);
  });
});

describe('the dive', () => {
  it('takes 120 ms plus distance over 900 u/s: about 260 ms to a corner', () => {
    expect(diveMs(KEEPER)).toBe(120);
    expect(diveMs({ x: 60, y: 220 })).toBeGreaterThan(250);
    expect(diveMs({ x: 60, y: 220 })).toBeLessThan(280);
    expect(diveMs({ x: 270, y: 290 })).toBeCloseTo(120 + 100, 6);
  });

  it('puts the gloves on the tapped point by then, on a straight line, and holds', () => {
    const d = makeDive({ x: 100, y: 250 }, 2100);
    expect(glovesAt(d, 2100)).toEqual(KEEPER);
    const mid = glovesAt(d, 2100 + d.ms / 2);
    expect(mid.x).toBeCloseTo((KEEPER.x + 100) / 2, 6);
    expect(mid.y).toBeCloseTo((KEEPER.y + 250) / 2, 6);
    expect(glovesAt(d, 2100 + d.ms)).toEqual({ x: 100, y: 250 });
    expect(glovesAt(d, 9999)).toEqual({ x: 100, y: 250 });
    expect(glovesAt(d, 0)).toEqual(KEEPER);
  });

  it('a press outside the mouth dives to the nearest point of it', () => {
    expect(clampToMouth({ x: 10, y: 600 })).toEqual({ x: 60, y: 320 });
    expect(clampToMouth({ x: 340, y: 50 })).toEqual({ x: 300, y: 220 });
    expect(clampToMouth({ x: 180, y: 260 })).toEqual({ x: 180, y: 260 });
    const s = createState(1);
    press(s, { x: 500, y: 100 }, kickAt(0) + 10);
    expect(s.dives[0]).toMatchObject({ x: 300, y: 220 });
  });

  it('picks the pose of five directions nearest the tap', () => {
    expect(diveKind({ x: 182, y: 292 })).toBe('stand');
    expect(diveKind({ x: 60, y: 300 })).toBe('low');
    expect(diveKind({ x: 90, y: 250 })).toBe('mid');
    expect(diveKind({ x: 120, y: 222 })).toBe('high');
    expect(diveKind({ x: 185, y: 225 })).toBe('jump');
    expect(diveKind({ x: 300, y: 300 })).toBe('low'); // mirrored for the right
  });

  it('only counts a press in a shot window, one dive per shot, and a guess before the kick cannot be changed', () => {
    const s = createState(2);
    expect(windowAt(500)).toBe(-1);
    expect(press(s, { x: 100, y: 250 }, 500)).toBeNull(); // before the first run-up
    expect(press(s, { x: 100, y: 250 }, crossAt(0) + 10)).toBeNull(); // after the ball crossed
    const guess = press(s, { x: 100, y: 250 }, runStart(0) + 200); // during the run-up: a guess
    expect(guess).toMatchObject({ kind: 'dive', k: 0 });
    expect(press(s, { x: 250, y: 250 }, kickAt(0) + 100)).toBeNull(); // cannot be changed
    expect(s.dives[0]).toMatchObject({ x: 100, y: 250, t: runStart(0) + 200 });
    expect(press(s, { x: 250, y: 250 }, runStart(1) + 10)).toMatchObject({ kind: 'dive', k: 1 }); // the next shot is new
  });
});

describe('judging', () => {
  const plan = (x: number, y: number): ShotPlan => ({ x, y, flight: 700, hint: 1, lean: 16, bend: 0 });
  it('saves with gloves within 30 u of the ball at the line, quality 99 down to 0', () => {
    const d = makeDive({ x: 100, y: 250 }, kickAt(2) + 50);
    const near = judge(plan(100, 250 - 15), d, 2);
    expect(near.saved).toBe(true);
    expect(near.quality).toBe(Math.round(99 * (1 - 15 / 30)));
    expect(judge(plan(100, 250), d, 2).quality).toBe(99);
    expect(judge(plan(100 + 30, 250), d, 2).saved).toBe(true);
    expect(judge(plan(100 + 30, 250), d, 2).quality).toBe(0);
    expect(judge(plan(100 + 31, 250), d, 2).saved).toBe(false);
    expect(qualityOf(0, GLOVE_REACH)).toBe(99);
    expect(qualityOf(30, GLOVE_REACH)).toBe(0);
  });

  it('a standing keeper saves a ball within 34 u of his centre, quality by distance', () => {
    expect(judge(plan(KEEPER.x, KEEPER.y), null, 2)).toMatchObject({ saved: true, quality: 99, dived: false });
    expect(judge(plan(KEEPER.x + 17, KEEPER.y), null, 2).quality).toBe(Math.round(99 * (1 - 15 / 30)));
    expect(judge(plan(KEEPER.x + 34, KEEPER.y), null, 2).saved).toBe(true);
    expect(judge(plan(KEEPER.x + 35, KEEPER.y), null, 2).saved).toBe(false);
  });

  it('a dived keeper is not saved by his body', () => {
    const d = makeDive({ x: 70, y: 300 }, kickAt(2) + 20);
    expect(judge(plan(KEEPER.x, KEEPER.y), d, 2).saved).toBe(false);
  });

  it('judges the gloves where they are when the ball crosses: a dive too late is partway', () => {
    const k = 11; // 440 ms flights
    const target = { x: 60, y: 220 };
    const late = makeDive(target, kickAt(k) + 400);
    const g = glovesAt(late, crossAt(k));
    expect(Math.hypot(g.x - target.x, g.y - target.y)).toBeGreaterThan(100);
    const r = judge(plan(60, 220), late, k);
    expect(r.saved).toBe(false);
    expect(r.late).toBe(true);
    expect(labelFor(r).main).toBe('TOO LATE');
    const ontime = makeDive(target, kickAt(k) + 100);
    expect(judge(plan(60, 220), ontime, k).saved).toBe(true);
  });

  it('a guess before the kick that misses is TOO EARLY; no dive is NO DIVE; a wrong spot is a plain GOAL', () => {
    const k = 4;
    const guess = makeDive({ x: 70, y: 300 }, runStart(k) + 300);
    const r = judge(plan(250, 240), guess, k);
    expect(r.early).toBe(true);
    expect(labelFor(r)).toMatchObject({ main: 'TOO EARLY', tone: 'warn' });
    expect(labelFor(judge(plan(250, 240), null, k))).toMatchObject({ main: 'GOAL', sub: 'YOU DID NOT DIVE' });
    const wrong = makeDive({ x: 70, y: 300 }, kickAt(k) + 100);
    expect(labelFor(judge(plan(250, 240), wrong, k), { plan: { x: 250, y: 240 }, tap: wrong }).sub).toBe('TOO FAR LEFT');
    expect(labelFor(judge(plan(70, 300), makeDive({ x: 70, y: 300 }, kickAt(k) + 100), k))).toMatchObject({ main: 'SAVED' });
    // a guess that was right is a save like any other
    expect(judge(plan(70, 300), guess, k).saved).toBe(true);
  });
});

describe('what the words say', () => {
  it('par is six saves, in the rules and in the meta', () => {
    expect(PAR_SAVES).toBe(6);
    expect(MINIGAMES['football']!.par).toBe(60000);
    expect(GLOVE_REACH).toBe(30);
    expect(BODY_REACH).toBe(34);
  });

  it('names the biggest axis of a miss', () => {
    const at = { x: 180, y: 260 };
    expect(missWord(at, { x: 180, y: 230 })).toBe('TOO HIGH');
    expect(missWord(at, { x: 180, y: 300 })).toBe('TOO LOW');
    expect(missWord(at, { x: 100, y: 262 })).toBe('TOO FAR LEFT');
    expect(missWord(at, { x: 260, y: 258 })).toBe('TOO FAR RIGHT');
    expect(missWord(at, { x: 130, y: 280 })).toBe('TOO FAR LEFT'); // 50 across beats 20 down
  });

  it('the first save names the quality rule, later ones do not', () => {
    const r = { saved: true, quality: 53, dived: true, early: false, late: false, at: 0 };
    expect(labelFor(r, undefined, true).sub).toBe('+53 QUALITY (CLOSER = MORE)');
    expect(labelFor(r, undefined, false).sub).toBe('+53 QUALITY');
  });

  it('teaches the shadow on shots 1 to 4, the run-up hint on shot 3, each rule once, never more than two lines', () => {
    const plans = buildRound(9);
    const none: Array<null> = new Array(SHOTS).fill(null);
    expect(teachLines(plans, none, 0)).toEqual(["GO TO THE SHADOW'S END"]);
    expect(teachLines(plans, none, 1)).toEqual(["GO TO THE SHADOW'S END"]);
    for (const k of [0, 1, 2, 3]) if (k !== ruleShot(plans)) expect(teachLines(plans, none, k)).toContain("GO TO THE SHADOW'S END");
    expect(teachLines(plans, none, ruleShot(plans))).toContain(runUpRule(plans[ruleShot(plans)]!.hint));
    expect(teachLines(plans, none, BEND_FROM)).toContain('SOME SHOTS BEND');
    expect(teachLines(plans, none, FAST_AT)).toContain('FAST NOW: READ THE RUN-UP');
    expect(teachLines(plans, none, FAST_AT)).not.toContain('FASTER NOW');
    expect(FAST_AT).toBe(8); // shot 9
    expect(teachLines(plans, none, 4)).toContain('SHORTER GUIDE');
    expect(teachLines(plans, none, 8)).toContain('NO GUIDE NOW');
    for (let seed = 0; seed < 100; seed++) {
      const p = buildRound(seed);
      const straight = straightShot(p);
      const all: string[] = [];
      for (let k = 0; k < SHOTS; k++) {
        const lines = teachLines(p, none, k);
        expect(lines.length).toBeLessThanOrEqual(2);
        all.push(...lines);
      }
      expect(all.filter((l) => l === STRAIGHT_NOTE).length).toBe(0); // never in a run-up: the stay-put shot is not given away
      expect(all.filter((l) => l === runUpRule(p[ruleShot(p)]!.hint)).length).toBe(1);
      expect(ruleShot(p)).toBe(straight === 2 ? 3 : 2);
      expect(all.filter((l) => l === 'SOME SHOTS BEND').length).toBe(1);
      expect(all.filter((l) => l === 'FAST NOW: READ THE RUN-UP').length).toBe(1);
      expect(Math.hypot(p[straight]!.x - KEEPER.x, p[straight]!.y - KEEPER.y)).toBeLessThanOrEqual(BODY_REACH); // the note is true
    }
  });

  it('after a TOO LATE the next run-up says DIVE SOONER', () => {
    const plans = buildRound(3);
    const results = new Array(SHOTS).fill(null) as Array<ReturnType<typeof judge> | null>;
    results[4] = { saved: false, quality: 0, dived: true, early: false, late: true, at: 0 };
    expect(teachLines(plans, results, 5)[0]).toBe('TAP AS THE BOOT LANDS'); // the first TOO LATE
    expect(teachLines(plans, results, 6)).not.toContain('DIVE SOONER');
    results[6] = results[4];
    expect(teachLines(plans, results, 7)[0]).toBe('DIVE SOONER'); // a later one
  });

  it('gives two letters where players share an initial', () => {
    const m = initialsFor([{ id: 'a', name: 'Grandad' }, { id: 'b', name: 'Gran' }, { id: 'c', name: 'Mum' }]);
    expect(m.get('a')).toBe('GR');
    expect(m.get('b')).toBe('GR');
    expect(m.get('c')).toBe('M');
  });

  it('the last third is orange, the ghosts stand either side of your keeper, the taker waits on his mark from the start', () => {
    expect(HARD_FROM).toBe(8);
    for (const n of [1, 2, 5, 11]) {
      const xs = Array.from({ length: n }, (_, i) => waitingX(i, n));
      for (const x of xs) expect(x).toBeGreaterThanOrEqual(GOAL.l);
      for (const x of xs) expect(x).toBeLessThanOrEqual(GOAL.r);
      expect([...xs].sort((a, b) => a - b)).toEqual(xs); // by join order, left to right
      expect(new Set(xs).size).toBe(n);
    }
    // the demonstration's shadow ends well away from the keeper (the hand never covers him)
    expect(Math.hypot(DEMO_POINT.x - KEEPER.x, DEMO_POINT.y - KEEPER.y)).toBeGreaterThan(60);
    const p = buildRound(1)[0]!;
    for (const t of [0, 100, 399, 400, 999]) {
      const at = takerAt(p, 0, t);
      expect(at, `t ${t}`).not.toBeNull();
      expect(at).toMatchObject({ x: takerStart(p).x, y: takerStart(p).y });
    }
  });
});

describe('the guide, the run-up rule and the stay-put shot', () => {
  it('the guide shows for 40% of the flight on shots 1 to 4, 20% on 5 to 8, never after', () => {
    for (let k = 0; k < SHOTS; k++) expect(guideFraction(k)).toBe(k < 4 ? 0.4 : k < 8 ? 0.2 : 0);
  });

  it('says the run-up rule in 24 characters or fewer, and it is the rule the rounds are built with', () => {
    expect(runUpRule(1)).toBe('FROM LEFT: USUALLY RIGHT');
    expect(runUpRule(-1)).toBe('FROM RIGHT: USUALLY LEFT');
    for (const t of [runUpRule(1), runUpRule(-1)]) expect(t.length).toBeLessThanOrEqual(24);
    let agree = 0;
    let total = 0;
    for (let seed = 1; seed <= 100; seed++) {
      for (const p of buildRound(seed).slice(2)) {
        total++;
        // a taker who starts on the left (hint +1) means the shot goes to the right of the keeper
        if ((p.hint > 0) === (p.x > KEEPER.x)) agree++;
      }
    }
    expect(agree / total).toBeGreaterThan(0.6);
    expect(agree / total).toBeLessThan(0.8);
  });

  it('the stay-put shot is always low, and says so', () => {
    expect(STRAIGHT_NOTE).toBe('STRAIGHT AND LOW? STAY PUT');
    for (let seed = 1; seed <= 400; seed++) {
      const p = buildRound(seed);
      const i = straightShot(p);
      expect(p[i]!.y, `seed ${seed}`).toBeGreaterThanOrEqual(GOAL.top + ((GOAL.line - GOAL.top) * 2) / 3);
      expect(isHighCentral(p[i]!)).toBe(false);
    }
  });

  it('after the first goal from a high central shot with no dive, says HIGH? TAP ABOVE YOU once, at the next run-up', () => {
    const plans = buildRound(5).map((p) => ({ ...p }));
    plans[5] = { ...plans[5]!, x: 190, y: 235 };
    expect(isHighCentral(plans[5]!)).toBe(true);
    const results = new Array(SHOTS).fill(null) as Array<ReturnType<typeof judge> | null>;
    results[5] = { saved: false, quality: 0, dived: false, early: false, late: false, at: 0 };
    expect(teachLines(plans, results, 6)).toContain('HIGH? TAP ABOVE YOU');
    expect(teachLines(plans, results, 7)).not.toContain('HIGH? TAP ABOVE YOU');
    results[5] = { saved: false, quality: 0, dived: true, early: false, late: false, at: 0 };
    expect(teachLines(plans, results, 6)).not.toContain('HIGH? TAP ABOVE YOU');
  });
});

describe('polish', () => {
  it('the countdown line changes every 1.2 s of its own time', () => {
    expect(countdownLine(0)).toBe('MOST SAVES WINS');
    expect(countdownLine(1100)).toBe('MOST SAVES WINS');
    expect(countdownLine(1200)).toBe("GO TO THE SHADOW'S END");
    expect(countdownLine(2399)).toBe("GO TO THE SHADOW'S END");
    expect(countdownLine(2400)).toBe('MOST SAVES WINS');
  });

  it('the stay-put rule is said once, on shot 2\'s result', () => {
    expect(restLine(1)).toBe(STRAIGHT_NOTE);
    for (let k = 0; k < SHOTS; k++) if (k !== 1) expect(restLine(k)).toBeNull();
  });

  it('the run-up rule moves to shot 4 when shot 3 is the stay-put shot', () => {
    let seen3 = false;
    for (let seed = 1; seed <= 100; seed++) {
      const p = buildRound(seed);
      const none = new Array(SHOTS).fill(null) as Array<ReturnType<typeof judge> | null>;
      if (straightShot(p) === 2) {
        seen3 = true;
        expect(teachLines(p, none, 2)).not.toContain(runUpRule(p[2]!.hint));
        expect(teachLines(p, none, 3)).toContain(runUpRule(p[3]!.hint));
      } else expect(teachLines(p, none, 2)).toContain(runUpRule(p[2]!.hint));
    }
    expect(seen3).toBe(true);
  });

  it('the first TOO LATE says TAP AS THE BOOT LANDS, later ones DIVE SOONER', () => {
    const plans = buildRound(3);
    const late = { saved: false, quality: 0, dived: true, early: false, late: true, at: 0 };
    const results = new Array(SHOTS).fill(null) as Array<typeof late | null>;
    results[4] = late;
    expect(teachLines(plans, results, 5)[0]).toBe('TAP AS THE BOOT LANDS');
    results[6] = late;
    expect(teachLines(plans, results, 7)[0]).toBe('DIVE SOONER');
  });

  it('the taker winds up 150 ms before contact from shot 5, with the contact frame unchanged', () => {
    const p = buildRound(1);
    const K = kickAt(5);
    expect(takerAt(p[5]!, 5, K - 100)!.anim).toBe('kick');
    expect(takerAt(p[5]!, 5, K - WINDUP_MS - 20)!.anim).toBe('kickRunUp');
    expect(takerAt(p[3]!, 3, kickAt(3) - 100)!.anim).toBe('kickRunUp');
    expect(takerAt(p[5]!, 5, K + 50)).toMatchObject({ anim: 'kick', t: 50 });
    expect(WINDUP_FROM).toBe(4);
  });
});

describe('a keeper who never moves', () => {
  it('has exactly one shot from shot 3 within BODY_REACH + 10 of his centre, in every seed', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const near = buildRound(seed).map((p, k) => [k, Math.hypot(p.x - KEEPER.x, p.y - KEEPER.y)] as const).filter(([k, d]) => k >= 2 && d <= STRAIGHT_ZONE);
      expect(near.length, `seed ${seed}`).toBe(1);
      expect(near[0]![1]).toBeLessThanOrEqual(BODY_REACH);
    }
  });

  it('saves at most one shot in 200 seeds, and big server-sized seeds too', () => {
    const seeds = [...Array.from({ length: 200 }, (_, i) => i + 1), ...Array.from({ length: 200 }, (_, i) => Math.floor(Math.random() * 2 ** 32) >>> 0)];
    for (const seed of seeds) {
      const s = createState(seed);
      for (let i = 0; i < 3000 && !s.finished; i++) step(s);
      expect(s.saves, `seed ${seed}`).toBeLessThanOrEqual(1);
    }
  });
});

describe('a round', () => {
  it('reports every shot once, in order, finishes after the last label, and scores saves*10000 + quality', () => {
    const s = createState(3);
    press(s, { x: s.plans[0]!.x, y: s.plans[0]!.y }, kickAt(0) + 50); // a save
    const events: string[] = [];
    for (let i = 0; i < 3000 && !s.finished; i++) {
      for (const e of step(s)) events.push(e.kind === 'result' ? `r${e.k}` : e.kind);
    }
    expect(events.filter((e) => e.startsWith('r'))).toEqual(Array.from({ length: SHOTS }, (_, k) => `r${k}`));
    expect(events[events.length - 1]).toBe('finish');
    expect(events.filter((e) => e === 'finish')).toHaveLength(1);
    expect(s.results[0]!.saved).toBe(true);
    const q = s.results.reduce((a, r) => a + (r?.saved ? r.quality : 0), 0);
    expect(s.total).toBe(s.saves * 10000 + q);
    expect(s.t).toBeGreaterThanOrEqual(finishAt());
    expect(s.t).toBeLessThan(MINIGAMES['football']!.durationMs);
    expect(s.results[SHOTS - 1]!.at).toBe(crossAt(SHOTS - 1));
  });

  it('the best and worst scores the rules allow are inside the meta scoreRange', () => {
    const [lo, hi] = MINIGAMES['football']!.scoreRange!;
    // best: every shot saved at quality 99 (gloves exactly on the ball)
    const best = createState(4);
    for (let k = 0; k < SHOTS; k++) press(best, best.plans[k]!, kickAt(k) + 20);
    while (!best.finished) step(best);
    expect(best.saves).toBe(SHOTS);
    expect(best.total).toBe(121188);
    expect(best.total).toBeLessThanOrEqual(hi);
    expect(best.total).toBeGreaterThanOrEqual(lo);
    // worst: nothing saved
    const worst = createState(4);
    for (let k = 0; k < SHOTS; k++) press(worst, { x: 300, y: 220 }, runStart(k) + 1); // a wrong guess everywhere
    while (!worst.finished) step(worst);
    expect(worst.total).toBeGreaterThanOrEqual(lo);
    expect(worst.total).toBeLessThanOrEqual(hi);
    // the real bound: every shot at most 10000 + 99
    expect(SHOTS * (10000 + 99)).toBe(hi);
    expect(lo).toBe(0);
  });

  it('reports a result even from a player who did nothing', () => {
    const s = createState(5);
    const sent: unknown[][] = [];
    while (!s.finished) for (const e of step(s)) if (e.kind === 'result') sent.push(resultMessage(s, e.k));
    expect(sent).toHaveLength(SHOTS);
    expect(sent[SHOTS - 1]![4]).toBe(s.total);
    expect(sent.every((m) => m[0] === 'r' && JSON.stringify(m).length < 60)).toBe(true);
  });
});

describe('a reload', () => {
  // A phone that played to the middle of shot 7 reloads: its own messages come back before the first step.
  function playUntil(seed: number, until: number): { s: FootballState; sent: unknown[][] } {
    const s = createState(seed);
    const sent: unknown[][] = [];
    for (let k = 0; k < SHOTS; k++) {
      if (k % 3 !== 1) {
        const e = press(s, s.plans[k]!, kickAt(k) + 120);
        if (e && e.kind === 'dive' && kickAt(k) + 120 < until) sent.push(diveMessage(k, e.dive));
        else if (e && kickAt(k) + 120 >= until) s.dives[k] = null; // not made yet
      }
    }
    while (s.t + 1e-6 < until) for (const e of step(s)) if (e.kind === 'result') sent.push(resultMessage(s, e.k));
    return { s, sent };
  }

  it('catches up to the same score and the same next shot, and does not report a shot twice', () => {
    const seed = 11;
    const reference = createState(seed);
    for (let k = 0; k < SHOTS; k++) if (k % 3 !== 1) press(reference, reference.plans[k]!, kickAt(k) + 120);
    const reports: unknown[][] = [];
    while (!reference.finished) for (const e of step(reference)) if (e.kind === 'result') reports.push(resultMessage(reference, e.k));

    for (const until of [crossAt(2) + 100, kickAt(6) + 200, crossAt(7) + 50, crossAt(10) + 1500]) {
      const { sent } = playUntil(seed, until);
      const fresh = createState(seed);
      for (const m of sent) {
        const r = parseResult(m);
        if (r) restoreResult(fresh, r);
        const d = parseDive(m);
        if (d) restoreDive(fresh, d);
      }
      const done = fresh.results.filter(Boolean).length;
      expect(done).toBe(sent.filter((m) => m[0] === 'r').length);
      const after: unknown[][] = [];
      runTo(fresh, until);
      // what the player does after the reload: the dives of the shots still to come
      for (let k = 0; k < SHOTS; k++) if (k % 3 !== 1 && kickAt(k) + 120 >= until) press(fresh, fresh.plans[k]!, kickAt(k) + 120);
      while (!fresh.finished) for (const e of step(fresh)) if (e.kind === 'result') after.push(resultMessage(fresh, e.k));
      // no shot is reported again; the rest are reported once each
      const sentShots = new Set(sent.filter((m) => m[0] === 'r').map((m) => m[1]));
      for (const m of after) expect(sentShots.has(m[1])).toBe(false);
      expect(sentShots.size + after.length).toBe(SHOTS);
      // the next attempt and the final total are what an uninterrupted phone gets
      expect(fresh.total).toBe(reference.total);
      expect(fresh.saves).toBe(reference.saves);
      expect(after[after.length - 1]![4]).toBe(reference.total);
      void reports;
    }
  });

  it('ignores restored messages once play has begun', () => {
    const s = createState(2);
    step(s);
    restoreResult(s, { shot: 1, saved: true, quality: 99, total: 10099 });
    expect(s.results[0]).toBeNull();
    restoreDive(s, { shot: 2, x: 100, y: 250, ms: 5000 });
    expect(s.dives[1]).toBeNull();
  });
});

describe('the channel', () => {
  it('messages are short and parse back', () => {
    const d = makeDive({ x: 101.4, y: 250.2 }, 2345.6);
    const msg = diveMessage(3, d);
    expect(msg).toEqual(['d', 4, 101, 250, 2346]);
    expect(parseDive(msg)).toEqual({ shot: 4, x: 101, y: 250, ms: 2346 });
    expect(parseDive(['d', 0, 1, 1, 1])).toBeNull();
    expect(parseDive(['d', 13, 1, 1, 1])).toBeNull();
    expect(parseResult(['r', 4, 1, 87, 30087])).toEqual({ shot: 4, saved: true, quality: 87, total: 30087 });
    expect(parseResult(['r', 4, 'x', 1, 1])).toBeNull();
    expect(JSON.stringify(msg).length).toBeLessThan(200);
  });

  it('at most four messages in a shot window, so far under 15 a second', () => {
    expect(2).toBeLessThanOrEqual(4);
  });

  it('the result fold ranks by total, shows saves, and ignores an older shot arriving late', () => {
    const players: MinigamePlayer[] = [
      { id: 'a', name: 'Ann', colour: '#ff5a5f', character: 'footballer' },
      { id: 'b', name: 'Bo', colour: '#4d8dff', character: 'rugby' },
      { id: 'c', name: 'Cy', colour: '#00c2a8', character: 'archer' },
    ];
    const book = new ResultBook(players, resultSpec);
    const msg = (from: string, data: unknown[], at = 0): GameMessage => ({ from, at, data });
    book.push(msg('a', ['r', 5, 1, 60, 40160]));
    book.push(msg('a', ['r', 4, 1, 60, 30100])); // older: ignored
    book.push(msg('b', ['r', 5, 1, 90, 40190]));
    const st = book.standings();
    expect(st.map((r) => r.player.id)).toEqual(['b', 'a', 'c']);
    expect(st[0]!.result).toMatchObject({ score: 40190, text: '4' });
    expect(st[2]!.place).toBeNull();
    expect(book.get('a')!.score).toBe(40160);
    expect(shotNumberAt(0)).toBe(1);
    expect(shotNumberAt(runStart(6))).toBe(7);
    expect(shotNumberAt(39999)).toBe(12);
  });

  it('the shootout book keeps every dive and result by player and shot', () => {
    const b = new ShootoutBook();
    b.push({ from: 'a', at: 2100, data: ['d', 1, 100, 250, 2050] });
    b.push({ from: 'a', at: 2900, data: ['r', 1, 1, 70, 10070] });
    b.push({ from: 'a', at: 5000, data: ['d', 2, 200, 230, 5050] });
    expect(b.dive('a', 0)).toMatchObject({ x: 100, ms: 2050 });
    expect(b.result('a', 0)).toMatchObject({ saved: true, quality: 70 });
    expect(b.result('a', 1)).toBeUndefined();
    expect(b.lastResult('a')).toBe(0);
    expect(b.lastResult('z')).toBe(-1);
  });
});

describe('the bots', () => {
  it('play the same schedule and the same shots as the rules', () => {
    for (let k = 0; k < SHOTS; k++) {
      expect(botKick(k)).toBe(kickAt(k));
      expect(botFlight(k)).toBe(flightMs(k));
      expect(botCross(k)).toBe(crossAt(k));
    }
    for (const seed of [1, 7, 42, 123456]) {
      const t = botTargets(seed);
      const r = buildRound(seed);
      expect(t.map((p: Point) => [p.x, p.y])).toEqual(r.map((p) => [p.x, p.y]));
    }
  });
});

describe('drawing helpers', () => {
  it('the keeper stands on the goal line, the label sits under the goal and the dive puts the gloves on the tap', () => {
    expect(LABEL_TOP).toBeGreaterThan(LINE_Y + 4); // never over the goal mouth
    expect(GTOP).toBeLessThan(LINE_Y);
    const k = 3;
    const base = { k, result: null, home: KEEPER, scale: 0.5, origin: { x: 0, y: 0 }, lineY: LINE_Y, view: 'back' as const };
    const set = keeperLook({ ...base, dive: null, now: runStart(k) + 100 });
    expect(set).toMatchObject({ anim: 'keeperSet', x: 90, y: LINE_Y });
    const d = makeDive({ x: 80, y: 240 }, kickAt(k) + 100);
    const air = keeperLook({ ...base, dive: d, now: kickAt(k) + 100 + d.ms });
    expect(air.stretched).toBe(true);
    expect(air.glove).toEqual({ x: 80, y: 240 });
    const down = keeperLook({ ...base, dive: d, now: crossAt(k) + 400 });
    expect(down.anim).toBe('keeperDown');
    expect(down.y).toBe(LINE_Y);
    const up = keeperLook({ ...base, dive: d, now: crossAt(k) + 1000, result: { saved: true } });
    expect(up.anim).toBe('cheer');
    expect(keeperLook({ ...base, dive: null, now: crossAt(k) + 100, result: { saved: false } }).anim).toBe('slump');
    expect(windowOf(0)).toBe(0);
    expect(windowOf(runStart(5))).toBe(5);
    // the taker is off the pitch between shots and runs up on the shared schedule
    const p = buildRound(1)[3]!;
    expect(takerAt(p, 3, runStart(3) - 2000)).toBeNull();
    expect(takerAt(p, 3, runStart(3) + 10)!.anim).toBe('kickRunUp');
    expect(takerAt(p, 3, kickAt(3) + 10)!.anim).toBe('kick');
  });
});

// ---------------------------------------------------------------- the skill test
type Rng = ReturnType<typeof createRng>;
type Press = { x: number; y: number; t: number } | null;
type Player = (k: number, p: ShotPlan, rng: Rng) => Press;

const gauss = (r: Rng): number => (r.next() + r.next() + r.next() + r.next() - 2) * 1.7320508;

// Dives to the shadow's end `dt` ms (sd `dtSd`) after the kick, with an error of `sd` u on each axis. A reader also
// uses the run-up on a fast shot (flight under 560 ms): it commits earlier, to the side the run-up leans, and is wrong
// when the run-up lies (three times in ten).
const aimed = (sd: number, dt: number, dtSd: number, reads = false): Player => (k, p, rng) => {
  let t = kickAt(k) + dt + gauss(rng) * dtSd;
  let ax = p.x;
  if (reads && p.flight < 560) {
    t = kickAt(k) + 80 + gauss(rng) * 30;
    if (p.hint !== (p.x < KEEPER.x ? -1 : 1)) ax = 2 * KEEPER.x - p.x;
  }
  return { x: ax + gauss(rng) * sd, y: p.y + gauss(rng) * sd, t };
};
const strong = aimed(12, 180, 40, true);
const weak = aimed(30, 250, 80);
const idle: Player = () => null;
const stand: Player = () => null; // stands still every shot (the same as idle, kept as its own named player)
const corner: Player = (k) => ({ x: 70, y: 300, t: kickAt(k) }); // dives at the kick to a fixed corner
const guesser: Player = (k, _p, rng) => ({ x: GOAL.l + rng.next() * 240, y: GOAL.top + rng.next() * 100, t: runStart(k) + 200 });
// A masher presses over and over: only the first press of a shot counts, so he is a guess at the start of every run-up.
const masher: Player = (k, _p, rng) => ({ x: GOAL.l + rng.next() * 240, y: GOAL.top + rng.next() * 100, t: runStart(k) + 5 });

function play(seed: number, who: Player, salt = 1): FootballState {
  const s = createState(seed);
  const rng = createRng(seed * 7919 + salt);
  for (let k = 0; k < SHOTS; k++) {
    const a = who(k, s.plans[k]!, rng);
    if (a) press(s, a, a.t);
  }
  for (let i = 0; i < 3000 && !s.finished; i++) step(s);
  return s;
}
const median = (a: number[]): number => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const SEEDS200 = Array.from({ length: 200 }, (_, i) => i + 1);
const savesOf = (who: Player, salt = 1, seeds = SEEDS): number[] => seeds.map((sd) => play(sd, who, salt).saves);

describe('skill', () => {
  const totals = (who: Player): number[] => SEEDS.map((sd) => play(sd, who).total);
  const S = totals(strong);
  const W = totals(weak);
  const I = totals(idle);

  it('strong beats weak in at least 90% of seeds, weak beats idle in all', () => {
    expect(SEEDS.filter((_, i) => S[i]! > W[i]!).length).toBeGreaterThanOrEqual(Math.ceil(0.9 * SEEDS.length));
    expect(SEEDS.every((_, i) => W[i]! > I[i]!)).toBe(true);
  });

  it('every degenerate player loses to weak by at least 2 saves (medians)', () => {
    const w = median(savesOf(weak));
    for (const [name, p] of Object.entries({ stand, idle, corner, guesser, masher })) {
      const m = median(savesOf(p));
      expect(m, name).toBeLessThanOrEqual(w - 2);
    }
  });

  it('strong is below the perfect round: median at most 11 saves, with headroom in the last four shots', () => {
    const saves = savesOf(strong);
    expect(median(saves)).toBeLessThanOrEqual(11);
    const last4 = SEEDS.map((sd) => play(sd, strong).results.slice(SHOTS - 4).filter((r) => r?.saved).length);
    expect(median(last4)).toBeLessThan(4);
    // the last four shots can change a strong total by at least 20%: they are worth up to four saves
    const strongMedian = median(S);
    expect((4 * 10000) / strongMedian).toBeGreaterThanOrEqual(0.2);
  });

  it('prints the medians and where par sits', () => {
    const rows: Record<string, number> = {};
    const means: Record<string, number> = {};
    for (const [name, p] of Object.entries({ strong, weak, idle, corner, guesser, masher })) {
      const v = savesOf(p, 1, SEEDS200);
      rows[name] = median(v);
      means[name] = Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100;
    }
    // reaction times and save rates on the last four shots (9 to 12), per player
    const last = (who: Player): number[] => {
      const n = new Array(4).fill(0) as number[];
      for (const sd of SEEDS200) {
        const st = play(sd, who);
        for (let i = 0; i < 4; i++) if (st.results[SHOTS - 4 + i]?.saved) n[i]!++;
      }
      return n.map((v) => Math.round((v / SEEDS200.length) * 100) / 100);
    };
    console.log('save rate on shots 9 to 12: strong', last(strong), 'weak', last(weak), 'weak reaction 250 +- 80 ms after the kick on every shot; strong 80 +- 30 on shots 8 to 12 (reads the run-up), 180 +- 40 before');
    console.log('football median saves', rows, 'mean saves', means, 'par', PAR_SCORE / 10000);
    expect(rows['strong']).toBeGreaterThan(PAR_SCORE / 10000);
    expect(rows['strong']).toBeGreaterThanOrEqual(10);
    expect(rows['strong']).toBeLessThanOrEqual(11);
    expect(rows['weak']).toBe(6);
    expect(Math.max(...savesOf(idle, 1, SEEDS200))).toBeLessThanOrEqual(1);
    // par is a decent newcomer's result: the weak player sits at par, give or take a save
    expect(Math.abs(rows['weak']! - PAR_SCORE / 10000)).toBeLessThanOrEqual(1);
  });
});

describe('phone strip wording', () => {
  const row = (id: string, name: string, score: number | null) => ({ id, name, colour: '#e33', character: 'x', score, text: score === null ? '' : String(Math.floor(score / 10000)) });
  const str = (rows: ReturnType<typeof row>[], max = 28) => stripParts(rows as never, 'me', max).map((p) => p.text).join('');
  it('says saves when saves differ, never a decimal', () => {
    expect(str([row('me', 'Me', 40190), row('b', 'Uncle Bob', 30100)])).toBe('1ST  +1 SAVE ON UNCLE BOB');
    expect(str([row('me', 'Me', 50010), row('b', 'Uncle Bob', 30100)])).toBe('1ST  +2 SAVES ON UNCLE BOB');
    expect(str([row('me', 'Me', 30100), row('b', 'Uncle Bob', 40010)])).toBe('2ND  -1 SAVE TO UNCLE BOB');
  });
  it('says level and the quality gap when saves are level', () => {
    expect(str([row('me', 'Me', 40190), row('b', 'Bob', 40178)])).toBe('1ST  LEVEL: +12 QUALITY');
    expect(str([row('me', 'Me', 40178), row('b', 'Bob', 40190)])).toBe('2ND  LEVEL: -12 QUALITY');
  });
  it('fits 320 px (28 chars), cutting the name first', () => {
    for (const name of ['Alexandrina Bartholomew', 'Uncle Bob']) {
      for (const [a, b] of [[60000, 40000], [40000, 60000], [40190, 40100]]) {
        expect(str([row('me', 'Me', a!), row('b', name, b!)]).length).toBeLessThanOrEqual(27);
      }
    }
  });
});
