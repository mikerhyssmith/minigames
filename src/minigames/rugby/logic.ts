// Breakaway rules: pure, seeded, no DOM and no kit. A runner runs up the pitch on his own at 190 u/s; the player's
// drag moves a target x 1:1 and he goes to it at up to 450 u/s. A line of defenders sets up 360 u ahead and chases him,
// aiming at where he has been on average over 0.5 s; 130 u out each commits (a crouch, a red chevron) and then turns at
// only 120 degrees a second, so a sidestep made then beats him, and one made early lets him adjust. A tackle drives the runner back 4 m
// and he goes again after a 1.2 s recycle; crossing the line is a try and a new attack starts 50 m out.
//
// Units are the arena's logical units (360 x 640), 1 m = 30 u. `y` is how far up the pitch the runner is in the
// current attack (0 to ATTACK_LEN); the try line is at ATTACK_LEN. The phone draws the pitch scrolling with him.
// Rivals are pictures: nothing here reads another player's message (see the result helpers at the end).

import { createRng, type Rng } from '../../shared/rng';
import type { GameMessage } from '../types';
import type { PlayerResult, ResultSpec } from '../kit/sports';

// ---------------------------------------------------------------- the numbers
export const DURATION_MS = 40000;
// The final whistle blows this long before the clock runs out: the runner stops, the final result goes out, and the stage
// (which a round's end replaces the moment every phone has finished) has a moment with the score that will stand.
export const WHISTLE_MS = 0;
export const END_MS = DURATION_MS - WHISTLE_MS;
export const STEP_MS = 1000 / 60;
export const M = 30;                    // units in a metre
export const ATTACK_LEN = 1200;         // 40 m
export const ATTACK_M = ATTACK_LEN / 30; // metres a try is worth
export const FIELD_L = 20;              // the touchlines
export const FIELD_R = 340;
export const START_X = 180;
export const RUN_SPEED = 190;
export const RUN_UP_MS = 400;           // he sets off from standing (the mark, or getting up) and reaches full speed in this long
export const DRAG_CAP = 450;            // u/s: how fast the runner moves to where the thumb has taken the target
export const LINE_GAP = 220;            // a new line sets up this far in front of the runner
export const TACKLE_R = 22;
export const LANE_HALF = 36;            // fix 11: a committed defender tackles anything within this of his locked lane (u)
export const DRIVE_BACK = 4 * M;        // 120 u
export const RECYCLE_MS = 1200;
export const TRY_PAUSE_MS = 1500;
export const TOUCH_WARN = 30;           // TOUCHLINE! within this many u of a touchline
export const TOUCH_RESTART = 90;        // after touch the ball is brought this far in
export const TURN_RATE = (200 * Math.PI) / 180; // rad/s
export const LEAD_SMOOTH_S = 0.2;       // the lateral speed defenders lead by is smoothed over about this long
export const POSE_SMOOTH_S = 0.08;      // the sidestep pose reads a quicker smoothing
export const LEAD_S = 0.3;              // a defender aims at where the runner will be in 0.3 s
export const MAX_DEFENDERS = 6;
export const LAST_TEN_MS = 30000;
export const LAST_TEN_LABEL_MS = 2000;
export const TRY_LABEL_MS = 1500;
export const TACKLE_LABEL_MS = RECYCLE_MS;
export const GETUP_AT_MS = 480;         // the recycle: `tackled` until here, then `getUp` (720 ms) to the end
export const DIVE_MS = 800;             // the try pause: `tryDive` until here, then `cheer`
export const BACK_STEPS = 4;            // the drive-back is shown in this many steps
export const BACK_STEP_MS = 75;
export const FORM_MS = 180;             // a new line is drawn dithered this long, then solid
export const HINT_RETURN_MS = 3000;     // the drag hint comes back after this long without a drag
export const MORE_NOTE_MS = 3000;       // attack 2's `MORE TACKLERS EACH TRY`
export const PAR_TRIES = 2;
export const PAR_SCORE = 20092;         // meta.par (test/minigames/rugby.test.ts checks they agree)
export const SIDESTEP_POSE = DRAG_CAP / 2;
export const SCORE_MAX = 50300;         // meta.scoreRange[1]

// The very first line is two defenders standing still in the middle, the same on every phone and every seed: he must go
// round them, but nothing can cost anything for the first two seconds, the time he needs to reach them (T3). Every
// other line is seeded.
export const FIRST_LINE_AHEAD = 660;     // attack 1's first line sets up this far ahead (brief: 600; 600 gave contact at 2.9 s)
export const FIRST_SPEED = 150;          // its one defender stands until he commits, then runs at this
export const COMMIT_TTC = 0.45;           // a defender commits when, at the closing speed, he would reach the runner within this many seconds (fix 4; was 170 u)
export const COMMIT_ROW_REACH = 160;    // fix 5: he commits when within this far sideways of the runner (wherever he heads), and 0.45 s from his row
export const COMMIT_WARN_MS = 400;      // a lane that has shown for less than this cannot tackle: contact is a bump
export const BUMP_LATE_MS = 1200;        // from attack 3 on the bump lasts this long
export const BUMP_MS = 400;             // a bump halves the runner's forward speed for this long
export const BUMP_LABEL_MS = 900;
export const NO_COMMIT_END_MS = 500;    // no commit in the last half second of the round          // he commits only when his line passes the runner within this (u)
export const COMMIT_FAN_REACH = 100;     // fix 10: defenders this close together (u) ...
export const COMMIT_FAN_MS = 400;        // ... who would commit within this long of one another commit at the same moment
export const COMMIT_GRACE_MS = 600;      // after every restart and at each attack's start nobody commits for this long
export const LANE_LEN = 60;              // the red lane a committed defender shows: this long, along his heading
export const COMMIT_TURN = (65 * Math.PI) / 180; // rad/s once committed
export const AVG_S = 0.5;                // before he commits a defender aims at where the runner has been on average this long
export const MIN_GAP = 190;              // ... but no nearer to him than this (a tackle's recycle gives him the time to see it)
export const LAST_LINE_MIN = 300;        // once he has passed a line, a new one forms only if the try line is this far off
export const BODY_W = 36;                // defenders in a line keep this far apart side by side (no blobs)
export const TARGET_PAD = 12;            // the drag target stays this far inside each touchline
export const TACKLE_RESTART = 60;        // after a tackle the restart is at least this far from a touchline
export const SIDE_PAD = 16;              // a defender stays wholly inside the touchlines: his centre is this far in
export const TRY_CLEAR = 90;             // a new line never sets up within this of the try line

// ---------------------------------------------------------------- poses
// Ghost pose codes: this table indexes the rig's anim names (the code is what a ghost's `s` carries).
export const POSES = ['carryIdle', 'carryRun', 'sidestepLeft', 'sidestepRight', 'tackled', 'getUp', 'tryDive', 'cheer', 'slump'] as const;
export type PoseName = (typeof POSES)[number];
export const poseCodeOf = (name: PoseName): number => POSES.indexOf(name);
export const poseName = (code: number): PoseName => POSES[Math.max(0, Math.min(POSES.length - 1, Math.round(code)))]!;

// ---------------------------------------------------------------- the line
export const defendersIn = (attack: number): number => Math.min(MAX_DEFENDERS, attack + 1);

// Defender speed range by attack (u/s): slow in attack 1, nearer the top of 150 to 210 from attack 3.
export function speedRange(attack: number): [number, number] {
  if (attack <= 1) return [172, 180];
  if (attack === 2) return [180, 188];
  if (attack === 3) return [244, 254];
  return [260, 270];
}

// Half the width of the line, about the middle of the pitch: the line closes in each attack, so the gaps are small
// and a sidestep has to be bigger to get round it (the line's angles tighten).
export const halfWidthOf = (attack: number): number => [100, 104, 84, 70, 64, 60][Math.min(5, Math.max(0, attack - 1))]!;

// How far the line is staggered in depth (half the range, u): later lines come at him in waves, so a second defender
// arrives soon after the first.
export const depthOf = (attack: number): number => [24, 30, 80, 90, 100, 100][Math.min(5, Math.max(0, attack - 1))]!;

// How loosely the line is spread: a fraction of the slot width. Tighter (more even, smaller gaps) each attack.
export function spreadOf(attack: number): number {
  return attack <= 1 ? 0.5 : attack === 2 ? 0.4 : attack === 3 ? 0.05 : 0.02;
}

export interface Defender {
  id: number;
  x: number;
  y: number;
  a: number;          // heading in radians: 0 is straight down the pitch at the runner, positive towards +x
  speed: number;      // u/s
  fixed: boolean;     // stands still until he commits (the first line)
  bumped?: boolean;  // he has bumped the runner already (once each)
  committed: boolean; // it would reach the runner within COMMIT_TTC: crouching, red chevron, slow turn
  commitAt: number | null;
  passed: boolean;    // the runner is past: it runs on off the bottom and stops mattering
  born: number;       // game time the line formed
  lungeAt: number | null;
}

// A seed for one line: (seed, attack, line) always gives the same line.
export function lineSeed(seed: number, attack: number, line: number): number {
  let h = (seed >>> 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (attack * 0x85ebca6b), 0xc2b2ae35) >>> 0;
  h = Math.imul(h ^ (line * 0x27d4eb2f), 0x165667b1) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}

export interface LineSpec {
  x: number;
  dy: number;        // depth offset from the line's base, u
  speed: number;
  fixed: boolean;
}

// The line for (seed, attack, line): where each defender stands and how fast he runs. Pure.
export function lineSpecs(seed: number, attack: number, line: number): LineSpec[] {
  const rng: Rng = createRng(lineSeed(seed, attack, line));
  if (attack === 1 && line === 1) return [{ x: Math.round(START_X + (rng.next() - 0.5) * 60), dy: 0, speed: FIRST_SPEED, fixed: true }];
  const n = defendersIn(attack);
  const half = halfWidthOf(attack);
  const lo = START_X - half;
  const hi = START_X + half;
  const slot = (hi - lo) / n;
  const spread = spreadOf(attack);
  const [s0, s1] = speedRange(attack);
  const xs: number[] = [];
  for (let i = 0; i < n; i++) xs.push(lo + slot * (i + 0.5) + (rng.next() - 0.5) * 2 * slot * spread * 0.5);
  // never closer than a body width side by side
  for (let i = 1; i < n; i++) if (xs[i]! - xs[i - 1]! < BODY_W) xs[i] = xs[i - 1]! + BODY_W;
  return xs.map((x) => ({ x: Math.round(x), dy: Math.round((rng.next() - 0.5) * 2 * depthOf(attack)), speed: Math.round(s0 + rng.next() * (s1 - s0)), fixed: false }));
}

// ---------------------------------------------------------------- the state
export type Tone = 'good' | 'warn' | 'bad';
export type Mode = 'run' | 'recycle' | 'try' | 'over';

export interface Label {
  text: string;
  sub: string;
  tone: Tone;
  at: number;
  life: number;
}

export interface AttackLog {
  attack: number;
  startedAt: number;
  triedAt: number | null;
}

export interface RugbyState {
  seed: number;
  t: number;
  steps: number;
  mode: Mode;
  modeAt: number;           // game time this mode began
  runFrom: number;          // game time he last set off (the run-up counts from here)
  resumeAt: number;         // a phone that reloaded holds the world still until here
  x: number;
  y: number;
  vx: number;               // lateral speed applied in the last step, u/s
  vxs: number;              // the same, smoothed over about 0.08 s (the sidestep pose)
  vxl: number;              // the same, smoothed over about 0.2 s (what the defenders lead by)
  tx: number;               // the target x: moves with the thumb 1:1, the runner goes to it at up to DRAG_CAP
  xs: number[];             // his x over the last AVG_S, one per step
  attack: number;
  line: number;             // the line in front of the runner (1-based within the attack)
  tries: number;
  defenders: Defender[];    // the line he is facing
  gone: Defender[];         // lines he has passed, still running off the bottom
  nextId: number;
  bumpUntil: number;        // game time the last bump's slowing ends
  tackler: Defender | null; // the defender who made the last tackle (drawn lunging over the runner)
  tackleSide: number;       // -1 or 1: which side of the runner the tackler came from
  tackleY: number;          // where the last tackle happened (before the drive-back)
  backU: number;            // how far it drove him back
  phaseStartY: number;
  draggedThisPhase: boolean;
  everDragged: boolean;
  lastDragAt: number;       // game time of the last drag (the hint comes back after 3 s without one)
  hint: boolean;            // the drag hint is up
  labels: Label[];
  moreAt: number | null;    // when attack 2's note began
  attacks: AttackLog[];
  tackles: number;
  touches: number;
  lastEventAt: number;
  redHintDue: number;       // 0 until the first tackle; 1 when the one-off `STEP AWAY FROM THE RED` is due; 2 once it has shown
  noCommitUntil: number;    // nobody commits before this game time (the restart grace)
  lastTenSaid: boolean;     // LAST 10 SECONDS has been said
  redHintAt: number;        // game time the one-off line began
}

export function createState(seed: number): RugbyState {
  const s: RugbyState = {
    seed, t: 0, steps: 0, mode: 'run', modeAt: 0, runFrom: 0, resumeAt: 0,
    x: START_X, y: 0, vx: 0, vxs: 0, vxl: 0, tx: START_X, xs: [START_X], attack: 1, line: 1, tries: 0,
    defenders: [], gone: [], nextId: 1, bumpUntil: -1e9, tackler: null, tackleSide: 1, tackleY: 0, backU: 0, phaseStartY: 0,
    draggedThisPhase: false, everDragged: false, lastDragAt: 0, hint: true, labels: [], moreAt: null,
    attacks: [{ attack: 1, startedAt: 0, triedAt: null }], tackles: 0, touches: 0, lastEventAt: -1e9, redHintDue: 0, redHintAt: -1e9, lastTenSaid: false, noCommitUntil: COMMIT_GRACE_MS,
  };
  spawnLine(s);
  return s;
}

// Fix 11: the grace is up to COMMIT_GRACE_MS, but never so long that the line, closing on a runner who is still getting up to
// speed, would reach its first commit later than COMMIT_TTC plus a margin before contact: a line near the try line commits sooner.
export function graceOf(s: RugbyState): number {
  let near = Infinity;
  for (const d of s.defenders) near = Math.min(near, (d.y - s.y - TACKLE_R) / (d.speed + RUN_SPEED / 2));
  return Math.max(0, Math.min(COMMIT_GRACE_MS, (near - COMMIT_TTC - 0.15) * 1000));
}

// Line gap by attack: a newcomer gets room early, the later lines come nearer (fix 7).
export const lineGapOf = (attack: number): number => (attack <= 2 ? 250 : LINE_GAP);

// A new line of defenders LINE_GAP ahead of the runner, standing set at the moment it forms.
export function spawnLine(s: RugbyState, restart = false): void {
  const dist = ATTACK_LEN - s.y;
  // 360 u ahead, but not past the line: nearer the line than that a line sets up TRY_CLEAR short of it, and never closer to
  // him than MIN_GAP, so a runner next to the line has them stand on it
  const gap = s.attack === 1 && s.line === 1 ? FIRST_LINE_AHEAD : Math.min(lineGapOf(s.attack), Math.max(dist - TRY_CLEAR, MIN_GAP));
  let ahead = gap;
  const specs = lineSpecs(s.seed, s.attack, s.line);
  if (!(s.attack === 1 && s.line === 1)) {
    // fix 11: the first line after a restart or an attack's start sets up far enough that, when the grace ends, its first
    // commit still leaves COMMIT_TTC of lane: the grace plus the warning, at the closing speed of its fastest defender
    const fastest = Math.max(...specs.map((sp) => sp.speed));
    ahead = Math.max(ahead, TACKLE_R + ((restart ? COMMIT_GRACE_MS / 1000 : 0) + COMMIT_TTC) * (RUN_SPEED + fastest));
  }
  const base = s.y + ahead;
  s.defenders = specs.map((sp) => {
    const y = Math.min(ATTACK_LEN, base + sp.dy);
    const a = sp.fixed ? 0 : Math.atan2(s.x - sp.x, y - s.y);
    return { id: s.nextId++, x: Math.max(FIELD_L + SIDE_PAD, Math.min(FIELD_R - SIDE_PAD, sp.x)), y, a, speed: sp.speed, fixed: sp.fixed, committed: false, commitAt: null, passed: false, born: s.t, lungeAt: null };
  });
  s.phaseStartY = s.y;
}

// ---------------------------------------------------------------- scoring
// Net ground in whole metres: 50 per try plus how far up the current attack he is (drive-backs count against it).
export const groundU = (s: RugbyState): number => (s.mode === 'try' ? 0 : s.y);
export const metresOf = (s: RugbyState): number => s.tries * ATTACK_M + Math.max(0, Math.floor(groundU(s) / M));
export const scoreOf = (s: RugbyState): number => s.tries * 10000 + metresOf(s);
export const dLineOf = (s: RugbyState): number => (s.mode === 'try' ? 0 : Math.max(0, Math.round(ATTACK_LEN - s.y)));
// The ground made altogether, in units: a whole attack for every try and then how far up the one in hand. Rivals are
// placed by this, so someone with more tries is never drawn behind you. A runner at 0 is in the pause after a try (counted).
export const totalGround = (tries: number, dLine: number): number => tries * ATTACK_LEN + (dLine <= 0 ? 0 : ATTACK_LEN - dLine);
// Where a rival stands against you: how much ground ahead (negative: behind) and the words for it. Both runners are
// placed by total ground (tries x attack + the ground in the attack in hand); a rival with more tries than you is `+N TRY`
// however far into his attack he is, and one less than a try ahead is `+N m`.
export function rivalSpot(myTries: number, myTotal: number, rivalTries: number, rivalTotal: number): { ahead: number; gap: string } {
  const ahead = rivalTotal - myTotal;
  const n = rivalTries - myTries;
  const gap = n >= 1 ? `+${n} TRY` : ahead > 0 ? `+${Math.max(1, Math.round(ahead / M))} m` : '';
  return { ahead, gap };
}
// How far above (positive) your runner's feet a rival's feet are drawn, in screen px: 2 u to the px. Someone who is
// ahead is always above you, never below.
export const rivalRise = (ahead: number): number => ahead / 2;
export const scoreFrom = (tries: number, metres: number): number => tries * 10000 + metres;
// The score of someone `dLine` units from the line in an attack, with `tries` so far (a rival's live score). A runner
// at 0 is in the pause after a try: that attack is counted in `tries` already.
export const liveScore = (tries: number, dLine: number): number =>
  scoreFrom(tries, tries * ATTACK_M + (dLine <= 0 ? 0 : Math.max(0, Math.min(ATTACK_M, Math.floor((ATTACK_LEN - dLine) / M)))));
export const triesWord = (n: number): string => (n === 1 ? 'try' : 'tries');
// The stage board's short text (the name gets the room): tries and metres, `3T 192m`.
export const shortText = (score: number): string => `${Math.floor(score / 10000)}  ${score % 10000}m`;
export const scoreText = (score: number): string => `${Math.floor(score / 10000)} ${triesWord(Math.floor(score / 10000))} ${score % 10000}m`;

export function poseOf(s: RugbyState): PoseName {
  if (s.mode === 'recycle') return s.t - s.modeAt < GETUP_AT_MS ? 'tackled' : 'getUp';
  if (s.mode === 'try') return s.t - s.modeAt < DIVE_MS ? 'tryDive' : 'cheer';
  if (s.mode === 'over') return s.tries > 0 ? 'cheer' : 'slump';
  if (s.vxs > SIDESTEP_POSE) return 'sidestepRight';
  if (s.vxs < -SIDESTEP_POSE) return 'sidestepLeft';
  return 'carryRun';
}

// His speed now: 190 u/s, built up over RUN_UP_MS from the moment he sets off.
export const runSpeed = (s: RugbyState): number => RUN_SPEED * Math.max(0, Math.min(1, (s.t - s.runFrom) / RUN_UP_MS)) * (s.t < s.bumpUntil ? 0.5 : 1);

// ---------------------------------------------------------------- input
// Relative drag: the target x moves by the thumb's horizontal movement, 1:1, clamped to the touchlines (the movement past
// a touchline is lost). The runner goes to the target at up to DRAG_CAP u/s with no easing: a quick swipe is a whole
// sidestep that lands a moment later, however many steps a slow frame runs, so nothing is dropped.
export function addDrag(s: RugbyState, dx: number): void {
  if (s.mode === 'run') s.tx = Math.max(FIELD_L + TARGET_PAD, Math.min(FIELD_R - TARGET_PAD, s.tx + dx));
}

// ---------------------------------------------------------------- labels
const LABEL_KEEP = 4;

function say(s: RugbyState, text: string, sub: string, tone: Tone, life: number): void {
  // a LAST 10 SECONDS said in this very step gives way to the newcomer and waits for the next free slot
  if (text !== 'LAST 10 SECONDS') {
    const k = s.labels.findIndex((x) => x.text === 'LAST 10 SECONDS' && s.t - x.at < STEP_MS * 1.5);
    if (k >= 0) { s.labels.splice(k, 1); s.lastTenSaid = false; }
  }
  s.labels.push({ text, sub, tone, at: s.t, life });
  if (s.labels.length > LABEL_KEEP) s.labels.shift();
}

// The one banner showing now (the newest that is still alive), or null: a newer one replaces an older one.
export function bannerAt(s: RugbyState, now: number): Label | null {
  for (let i = s.labels.length - 1; i >= 0; i--) {
    const l = s.labels[i]!;
    if (now >= l.at && now - l.at < l.life) return l;
  }
  return null;
}

// ---------------------------------------------------------------- events
export type RugbyEvent =
  | { kind: 'tackle'; touch: boolean; gained: number; back: number }
  | { kind: 'bump' }
  | { kind: 'try' }
  | { kind: 'attack' }
  | { kind: 'line' }
  | { kind: 'timeup' };

const wrap = (a: number): number => {
  let d = a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
};

// What a defender knows of the runner.
export interface Quarry { x: number; y: number; vxl: number; vx: number; vy: number; avgX: number; t: number; free?: boolean }

// One defender's step. Before he commits he aims at where the runner has been on average over the last 0.5 s (so weaving
// gains nothing) and turns at up to TURN_RATE. When he would reach the runner within COMMIT_TTC he commits: he crouches, and from then on
// aims 0.3 s ahead of the runner but turns at only COMMIT_TURN, so a step made then beats him. A defender with the runner
// behind him keeps his heading. A standing defender (`fixed`) waits until he commits, then runs at his speed.
// Seconds until a defender would reach the runner, were he to run straight at him at his speed (the runner closing from the
// front at his own pace): infinite when he cannot close.
export function timeToContact(d: Defender, q: Quarry): number {
  const rx = d.x - q.x;
  const ry = d.y - q.y;
  const dist = Math.hypot(rx, ry);
  if (ry <= 0) return Infinity;
  // along his real heading: one who is running wide of the runner is not closing, and does not commit until he turns in
  const closing = (d.speed * (ry * Math.cos(d.a) - rx * Math.sin(d.a)) + ry * q.vy) / Math.max(1e-6, dist);
  if (closing <= 1) return Infinity;
  // and he must be going to pass within reach: a defender whose straight line misses the runner by more than this is not
  // diving at anyone yet (he is still turning in)
  const wx = Math.sin(d.a) * d.speed;
  const wy = -Math.cos(d.a) * d.speed - q.vy;
  const w2 = wx * wx + wy * wy;
  const tm = w2 > 1e-6 ? -(rx * wx + ry * wy) / w2 : 0;
  const miss = tm > 0 ? Math.hypot(rx + wx * tm, ry + wy * tm) : dist;
  if (miss > 70) return Infinity;
  return Math.max(0, dist - TACKLE_R) / closing;
}

// Fix 5: seconds until a defender is level with the runner's row (closing in y), or infinity when he is more than
// COMMIT_ROW_REACH away sideways or not closing. It does not look at where the runner is heading: a lane shows before a step
// can carry him into it.
export function timeToRow(d: Defender, q: Quarry): number {
  const ry = d.y - q.y;
  if (ry <= 0 || Math.abs(d.x - q.x) > COMMIT_ROW_REACH) return Infinity;
  const closing = q.vy + d.speed * Math.cos(d.a);
  if (closing <= 1) return Infinity;
  return Math.max(0, ry - TACKLE_R) / closing;
}

// Fix 10: a defender commits; his lane is locked now, from him towards where the runner was heading 0.3 s ahead, and he dives
// along it without re-aiming.
export function commitDefender(d: Defender, q: Quarry): void {
  d.committed = true;
  d.commitAt = q.t;
  d.fixed = false;
  // where the runner will be if he holds the heading he has now, and the first moment this defender could be there
  const rx = q.x - d.x;
  const ry = q.y - d.y; // negative: he is ahead of the runner
  const vx = q.vx;
  const vy = q.vy;
  // |(rx + vx T, ry + vy T)| = speed T
  const A = vx * vx + vy * vy - d.speed * d.speed;
  const B = 2 * (rx * vx + ry * vy);
  const C = rx * rx + ry * ry;
  let T = LEAD_S;
  if (Math.abs(A) < 1e-6) T = B < 0 ? -C / B : T;
  else {
    const disc = B * B - 4 * A * C;
    if (disc >= 0) {
      const r1 = (-B - Math.sqrt(disc)) / (2 * A);
      const r2 = (-B + Math.sqrt(disc)) / (2 * A);
      const ok = [r1, r2].filter((r) => r > 0).sort((a, b) => a - b)[0];
      if (ok !== undefined) T = ok;
    }
  }
  T = Math.min(T, 1.5);
  const tx = q.x + vx * T;
  const ty = q.y + vy * T;
  const dy = d.y - ty;
  if (dy > 4) d.a = Math.atan2(tx - d.x, dy);
}

const wantsCommit = (d: Defender, q: Quarry, chase: boolean): boolean =>
  chase && !d.committed && d.y > q.y && q.free !== false && q.t < DURATION_MS - NO_COMMIT_END_MS && timeToRow(d, q) <= COMMIT_TTC;

export function stepDefender(d: Defender, q: Quarry, dt: number, chase: boolean): void {
  if (wantsCommit(d, q, chase)) commitDefender(d, q);
  if (d.fixed) return;
  if (chase && !d.committed) {
    const tx = q.avgX;
    const ty = q.y + RUN_SPEED * LEAD_S;
    const dy = d.y - ty;
    if (dy > 4) {
      const want = Math.atan2(tx - d.x, dy);
      const diff = wrap(want - d.a);
      const lim = TURN_RATE * dt;
      d.a += Math.max(-lim, Math.min(lim, diff));
    }
  }
  d.x += Math.sin(d.a) * d.speed * dt;
  d.y -= Math.cos(d.a) * d.speed * dt;
  d.x = Math.max(FIELD_L + SIDE_PAD, Math.min(FIELD_R - SIDE_PAD, d.x));
}

// Does this defender reach the runner? Anyone standing is a body (the tackle radius); one who has committed also takes anything
// within LANE_HALF of his locked lane, along its whole drawn length (LANE_LEN) ahead of him: the red strip is the danger.
export function hitsRunner(d: Defender, s: { x: number; y: number; t?: number }): boolean {
  const rx = s.x - d.x;
  const ry = s.y - d.y;
  if (Math.hypot(rx, ry) <= TACKLE_R) return true;
  // the strip hurts only once his lane has shown for COMMIT_WARN_MS; before that only his body counts (a bump)
  if (!d.committed || (s.t ?? 1e9) - (d.commitAt ?? 1e9) < COMMIT_WARN_MS - 1e-6) return false;
  const vx = Math.sin(d.a);
  const vy = -Math.cos(d.a);
  const along = rx * vx + ry * vy;
  const perp = rx * Math.cos(d.a) + ry * Math.sin(d.a);
  return along >= -TACKLE_R && along <= LANE_LEN && Math.abs(perp) <= Math.max(LANE_HALF, TACKLE_R);
}

// A fan dives together: whoever is due to commit takes with him every defender within COMMIT_FAN_REACH of him who would
// commit within COMMIT_FAN_MS of him, all lanes showing at once.
export function commitFans(defs: Defender[], q: Quarry): void {
  const due = defs.filter((d) => wantsCommit(d, q, !d.passed));
  if (due.length === 0) return;
  const late = COMMIT_TTC + COMMIT_FAN_MS / 1000;
  const take = new Set<Defender>(due);
  for (const d of due) {
    for (const o of defs) {
      if (take.has(o) || o.passed || o.committed || o.y <= q.y) continue;
      if (Math.hypot(o.x - d.x, o.y - d.y) <= COMMIT_FAN_REACH && timeToRow(o, q) <= late) take.add(o);
    }
  }
  for (const d of take) commitDefender(d, q);
}

// Defenders that are close side by side are pushed apart to a body width, so a clump never draws as one blob.
export function separate(defs: Defender[]): void {
  for (let i = 0; i < defs.length; i++) {
    for (let j = i + 1; j < defs.length; j++) {
      const a = defs[i]!;
      const b = defs[j]!;
      if (a.passed || b.passed || Math.abs(a.y - b.y) > 24) continue;
      const gap = Math.abs(a.x - b.x);
      if (gap >= BODY_W) continue;
      const push = (BODY_W - gap) / 2;
      const dir = a.x <= b.x ? -1 : 1;
      const lo = FIELD_L + SIDE_PAD;
      const hi = FIELD_R - SIDE_PAD;
      const ax = Math.max(lo, Math.min(hi, a.x + dir * push));
      const short = Math.abs(a.x + dir * push - ax); // what the touchline stopped: the other one makes it up
      a.x = ax;
      b.x = Math.max(lo, Math.min(hi, b.x - dir * (push + short)));
    }
  }
}

function beginRecycle(s: RugbyState, touch: boolean): void {
  const yBefore = s.y;
  const back = Math.min(DRIVE_BACK, s.y);
  s.tackleY = yBefore;
  s.backU = back;
  s.y = yBefore - back;
  const gained = Math.round((yBefore - s.phaseStartY) / M);
  const pad = touch ? TOUCH_RESTART : TACKLE_RESTART; // away from the line he was tackled on, so he does not meet it again
  s.x = Math.max(FIELD_L + pad, Math.min(FIELD_R - pad, s.x));
  s.vx = 0;
  s.vxs = 0;
  s.vxl = 0;
  s.tx = s.x;
  s.xs = [s.x];
  s.mode = 'recycle';
  s.modeAt = s.t;
  s.hint = s.hint || !s.draggedThisPhase;
  const backM = Math.round(back / M);
  // the counter drops by the drive-back: that net change is what the banner says
  const net = backM > 0 ? `-${backM} m` : 'AT THE START';
  say(s, touch ? 'TOUCH' : 'TACKLED', net, 'bad', TACKLE_LABEL_MS);
  s.redHintDue = s.redHintDue === 0 ? 1 : s.redHintDue;
  s.gone = s.gone.filter((d) => d.y > s.y - 400);
  // The next line forms now, standing, and starts to run when he does.
  s.line += 1;
  spawnLine(s, true);
  s.draggedThisPhase = false;
}

// Advances one step of dtMs; `t` is game time at the end of the step. Returns what happened. Call addDrag first.
export function step(s: RugbyState, dtMs: number = STEP_MS): RugbyEvent[] {
  const events: RugbyEvent[] = [];
  s.steps++;
  s.t = s.steps * STEP_MS;
  const dt = dtMs / 1000;
  if (s.mode === 'over') return events;
  if (s.t < s.resumeAt) {
    return events;
  }
  // ---- the clock: time up
  if (s.t >= END_MS - 1e-6) {
    if (s.mode === 'try') s.y = 0; // the try is counted already
    s.mode = 'over';
    s.modeAt = s.t;
    s.vx = s.vxs = s.vxl = 0;
    events.push({ kind: 'timeup' });
    return events;
  }
  // ---- last ten seconds
  // LAST 10 SECONDS waits for a free slot: it never replaces, or is replaced by, a banner showing at the time
  if (s.t >= LAST_TEN_MS && !s.lastTenSaid && s.mode === 'run' && bannerAt(s, s.t) === null) {
    s.lastTenSaid = true;
    say(s, 'LAST 10 SECONDS', '', 'warn', LAST_TEN_LABEL_MS);
  }

  // old lines run on, off the bottom
  for (const d of s.gone) stepDefender(d, { x: 0, y: 0, vxl: 0, vx: 0, vy: 0, avgX: 0, t: s.t }, dt, false);
  s.gone = s.gone.filter((d) => d.y > s.y - 400 && d.x > -60 && d.x < 420);

  if (s.mode === 'recycle') {
    if (s.t - s.modeAt >= RECYCLE_MS - 1e-6) {
      s.mode = 'run';
      s.modeAt = s.t;
      s.runFrom = s.t;
      s.noCommitUntil = s.t + graceOf(s);
      s.tackler = null;
      if (s.redHintDue === 1) { s.redHintDue = 2; s.redHintAt = s.t; }
      events.push({ kind: 'line' });
    }
    return events;
  }
  if (s.mode === 'try') {
    if (s.t - s.modeAt >= TRY_PAUSE_MS - 1e-6) {
      s.attack += 1;
      s.line = 1;
      s.y = 0;
      s.x = START_X;
      s.tx = START_X;
      s.xs = [START_X];
      s.vx = s.vxs = s.vxl = 0;
      s.mode = 'run';
      s.modeAt = s.t;
      s.runFrom = s.t;
      s.noCommitUntil = s.t + graceOf(s);
      s.gone = [];
      s.tackler = null;
      s.draggedThisPhase = false;
      s.attacks.push({ attack: s.attack, startedAt: s.t, triedAt: null });
      spawnLine(s, true);
      if (s.attack === 2) s.moreAt = s.t;
      events.push({ kind: 'attack' });
    }
    return events;
  }

  // ---- running
  const allowed = DRAG_CAP * dt;
  const move = Math.max(-allowed, Math.min(allowed, s.tx - s.x));
  if (move !== 0) {
    s.draggedThisPhase = true;
    s.everDragged = true;
    s.lastDragAt = s.t;
    s.hint = false;
  }
  s.x = Math.max(FIELD_L, Math.min(FIELD_R, s.x + move));
  s.vx = move / dt;
  s.vxs += (s.vx - s.vxs) * (1 - Math.exp(-dt / POSE_SMOOTH_S));
  s.vxl += (s.vx - s.vxl) * (1 - Math.exp(-dt / LEAD_SMOOTH_S));
  s.y += runSpeed(s) * dt;

  s.xs.push(s.x);
  if (s.xs.length > Math.round(AVG_S * 1000 / STEP_MS)) s.xs.shift();
  const q: Quarry = { x: s.x, y: s.y, vxl: s.vxl, avgX: s.xs.reduce((a, b) => a + b, 0) / s.xs.length, vx: s.vx, vy: RUN_SPEED, t: s.t };
  q.free = s.t >= s.noCommitUntil;
  commitFans(s.defenders, q);
  for (const d of s.defenders) stepDefender(d, q, dt, !d.passed);
  for (let k = 0; k < 40; k++) separate(s.defenders); // a few passes: three in a row settle too

  // try first: the ball is over the line
  if (s.y >= ATTACK_LEN) {
    s.y = ATTACK_LEN;
    s.tries += 1;
    s.mode = 'try';
    s.modeAt = s.t;
    s.vx = s.vxs = s.vxl = 0;
    s.gone.push(...s.defenders);
    s.defenders = [];
    s.attacks[s.attacks.length - 1]!.triedAt = s.t;
    s.lastEventAt = s.t;
    say(s, 'TRY!', '+1 TRY', 'good', TRY_LABEL_MS);
    events.push({ kind: 'try' });
    return events;
  }
  // a tackle: a defender's centre within 22 u
  for (const d of s.defenders) {
    if (d.passed) continue;
    if (hitsRunner(d, s)) {
      // a committed defender whose lane has shown for under 400 ms cannot tackle: a bump, once per defender. One who never
      // committed was in plain sight: running into him is a tackle.
      if (d.committed && s.t - (d.commitAt ?? -1e9) < COMMIT_WARN_MS - 1e-6) {
        if (!d.bumped) {
          d.bumped = true;
          s.bumpUntil = s.t + (s.attack >= 3 ? BUMP_LATE_MS : BUMP_MS);
          s.lastEventAt = s.t;
          say(s, 'BUMPED', 'SLOWED', 'bad', BUMP_LABEL_MS);
          events.push({ kind: 'bump' });
        }
        continue;
      }
      d.lungeAt = s.t;
      s.tackler = d;
      s.tackleSide = d.x >= s.x ? 1 : -1;
      s.tackles += 1;
      const yBefore = s.y;
      const gained = Math.round((yBefore - s.phaseStartY) / M);
      beginRecycle(s, false);
      s.lastEventAt = s.t;
      events.push({ kind: 'tackle', touch: false, gained, back: Math.round(s.backU / M) });
      return events;
    }
  }
  // touch: the centre reaches a touchline
  if (s.x <= FIELD_L || s.x >= FIELD_R) {
    s.touches += 1;
    s.tackler = null;
    const gained = Math.round((s.y - s.phaseStartY) / M);
    beginRecycle(s, true);
    s.lastEventAt = s.t;
    events.push({ kind: 'tackle', touch: true, gained, back: Math.round(s.backU / M) });
    return events;
  }
  // passed defenders stop mattering; when the whole line is behind him the next one forms
  let all = s.defenders.length > 0;
  for (const d of s.defenders) {
    if (!d.passed && d.y < s.y - TACKLE_R) d.passed = true;
    if (!d.passed) all = false;
  }
  if (all) {
    s.gone.push(...s.defenders);
    s.line += 1;
    if (ATTACK_LEN - s.y >= LAST_LINE_MIN) spawnLine(s);
    else s.defenders = []; // the last stretch to the line is open
    s.draggedThisPhase = false;
    events.push({ kind: 'line' });
  }
  return events;
}

// The runner is within TOUCH_WARN of a touchline (the words TOUCHLINE! show).
export const nearTouch = (s: RugbyState): boolean => s.mode === 'run' && (s.x - FIELD_L < TOUCH_WARN || FIELD_R - s.x < TOUCH_WARN);

// The defender who has picked him out: the nearest one still to come (his arrow is mist until he commits, then red).
export function pickedOut(s: RugbyState): Defender | null {
  let best: Defender | null = null;
  let bd = Infinity;
  for (const d of s.defenders) {
    if (d.passed || d.y < s.y) continue;
    const dist = Math.hypot(d.x - s.x, d.y - s.y);
    if (dist < bd) {
      bd = dist;
      best = d;
    }
  }
  return best;
}

// Where the display puts the runner's y while the drive-back plays out (stepped, not smooth): `backU` units behind
// his real place at the tackle, in BACK_STEPS steps to nothing.
export function viewBack(s: RugbyState, now: number): number {
  if (s.mode !== 'recycle') return 0;
  const k = Math.min(BACK_STEPS, Math.floor((now - s.modeAt) / BACK_STEP_MS));
  return s.backU * (1 - k / BACK_STEPS);
}

// ---------------------------------------------------------------- results on the channel
// ['r', tries, metres, total, attack, line, y, x, final?]: on every tackle, touch and try, and once at the end of the
// round (final = 1). attack, line, y and x are where the round carries on from (after a try the next attack at 0, in the
// middle).
export const RESULT_TAG = 'r';

export function resultMessage(s: RugbyState, final = false): unknown[] {
  const afterTry = s.mode === 'try' && !final;
  const attack = afterTry ? s.attack + 1 : s.attack;
  const line = afterTry ? 1 : s.line;
  const y = afterTry ? 0 : Math.round(s.y);
  const x = afterTry ? START_X : Math.round(s.x);
  const metres = metresOf(s);
  const msg: unknown[] = [RESULT_TAG, s.tries, metres, scoreFrom(s.tries, metres), attack, line, y, x];
  if (final) msg.push(1);
  return msg;
}

export interface ParsedResult {
  tries: number;
  metres: number;
  total: number;
  attack: number;
  line: number;
  y: number;
  x: number;
  final: boolean;
}

export function parseResult(data: unknown): ParsedResult | null {
  if (!Array.isArray(data) || data[0] !== RESULT_TAG) return null;
  const [, tries, metres, total, attack, line, y, x, final] = data as unknown[];
  for (const v of [tries, metres, total]) if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const n = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : d);
  return {
    tries: Math.round(tries as number), metres: Math.round(metres as number), total: Math.round(total as number),
    attack: Math.max(1, n(attack, 1)), line: Math.max(1, n(line, 1)), y: Math.max(0, Math.min(ATTACK_LEN, n(y, 0))), x: Math.max(FIELD_L, Math.min(FIELD_R, n(x, START_X))), final: final === 1,
  };
}

export const resultSpec: ResultSpec = {
  direction: 'higher-wins',
  fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined {
    const r = parseResult(m.data);
    if (!r) return undefined;
    if (prev?.done) return undefined; // the final result stands
    return { score: r.total, text: `${r.tries}  ${r.metres}m`, attempts: r.attack, done: r.final };
  },
};

// A phone that reloads mid-round: rebuild from this player's latest own result (the channel's replay carries them).
// The tries, the attack, the line and the place come back, and the world holds still until `nowMs` (where the shared
// clock is now) and then the runner goes again from a recycle, so the catch-up never sends a result again and never
// reports less than he had. Call it before the first step.
export function restoreFromResult(s: RugbyState, r: ParsedResult, nowMs: number): void {
  if (s.steps > 0 || r.final) return;
  s.tries = r.tries;
  s.attack = r.attack;
  s.line = r.line;
  s.y = r.y;
  s.x = r.x;
  s.tx = r.x;
  s.xs = [r.x];
  s.vx = s.vxs = s.vxl = 0;
  s.mode = 'recycle';
  s.modeAt = nowMs;
  s.runFrom = nowMs;
  s.resumeAt = nowMs;
  s.backU = 0;
  s.everDragged = true; // he has played already
  s.redHintDue = 2;
  s.lastTenSaid = nowMs >= LAST_TEN_MS + LAST_TEN_LABEL_MS;
  s.hint = false;
  s.gone = [];
  s.tackler = null;
  s.attacks = [{ attack: r.attack, startedAt: nowMs, triedAt: null }];
  s.moreAt = null;
  s.labels = [];
  // the line he would have met next
  spawnLine(s);
}

// ---------------------------------------------------------------- the state message
// ['p', t, x, dLine, attack, line]: a normal message every 2 s while running (whole units; t = ms since go, line = the
// line number the runner is on), so a reload comes back to where he was and not only to his last tackle or try.
export const PROGRESS_TAG = 'p';
export const PROGRESS_EVERY_MS = 2000;

export function progressMessage(s: RugbyState, t: number): unknown[] {
  return [PROGRESS_TAG, Math.round(t), Math.round(s.x), dLineOf(s), s.attack, s.line];
}

export interface ParsedProgress { t: number; x: number; dLine: number; attack: number; line: number }

export function parseProgress(data: unknown): ParsedProgress | null {
  if (!Array.isArray(data) || data[0] !== PROGRESS_TAG) return null;
  const v = data.slice(1, 6);
  if (v.length < 5 || v.some((n) => typeof n !== 'number' || !Number.isFinite(n))) return null;
  const [t, x, dLine, attack, line] = v as number[];
  return {
    t: Math.max(0, Math.round(t!)), x: Math.max(FIELD_L, Math.min(FIELD_R, Math.round(x!))), dLine: Math.max(0, Math.min(ATTACK_LEN, Math.round(dLine!))),
    attack: Math.max(1, Math.round(attack!)), line: Math.max(1, Math.round(line!)),
  };
}

// The result a reload rebuilds from: the newer of the player's own 'r' and 'p' (by the time they were sent). The tries
// come from the result; where he stood (x, how far up the attack, the attack and line) from whichever is newer.
export function restoreTarget(r: { r: ParsedResult; at: number } | null, p: { p: ParsedProgress; at: number } | null): ParsedResult | null {
  if (!r && !p) return null;
  if (!p || (r && r.at >= p.at)) return r!.r;
  const base: ParsedResult = r ? r.r : { tries: 0, metres: 0, total: 0, attack: 1, line: 1, y: 0, x: START_X, final: false };
  // a 'p' from an attack older than the result's (a try came after it) is not newer, so `at` decides; the tries are the result's
  return { ...base, attack: p.p.attack, line: p.p.line, y: ATTACK_LEN - p.p.dLine, x: p.p.x };
}
