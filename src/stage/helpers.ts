// Pure helpers for the stage: no DOM, no timers. Everything the screens derive
// from beat timestamps lives here so it can be unit tested in Node.
import qrcode from 'qrcode-generator';
import type { Award, PlayerInfo, RoundResult, Standing } from '../shared/protocol';

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const clamp01 = (v: number): number => clamp(v, 0, 1);
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3);

// The address in the QR code. A `?playlist=a,b,c` on the stage's own address
// (a testing aid) is passed on, so the host's phone asks for those games.
export function joinUrl(origin: string, code: string, stageSearch = ''): string {
  const playlist = new URLSearchParams(stageSearch).get('playlist');
  const pack = new URLSearchParams(stageSearch).get('pack');
  const extra = (playlist ? `&playlist=${playlist.split(',').map(encodeURIComponent).join(',')}` : '')
    + (pack ? `&pack=${pack.split(',').map(encodeURIComponent).join(',')}` : '');
  return `${origin}/?room=${encodeURIComponent(code)}${extra}`;
}

// One SVG path covering every dark module, plus a 4-module quiet zone.
export function qrPath(text: string): { size: number; path: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  let path = '';
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!qr.isDark(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && qr.isDark(r, c)) c++;
      path += `M${start + quiet} ${r + quiet}h${c - start}v1h-${c - start}z`;
    }
  }
  return { size: n + quiet * 2, path };
}

// Countdown is 4 s long: "Ready?", 3, 2, 1, then GO at goAt. 'GO!' here names the moment; the screens
// show the game's own word in its place when it has one (meta.goWord).
export function countdownLabel(msUntilGo: number): string {
  if (msUntilGo > 3000) return 'Ready?';
  if (msUntilGo > 2000) return '3';
  if (msUntilGo > 1000) return '2';
  if (msUntilGo > 0) return '1';
  return 'GO!';
}

// The size of the word that ends the countdown: `base` for the three characters of GO!, less for a
// longer word so it takes the same width.
export function goScale(base: number, goWord: string): number {
  return Math.max(4, Math.round((base * 3) / Math.max(3, Array.from(goWord).length)));
}

export const GO_FLASH_MS = 900;

export function timerFraction(now: number, goAt: number, durationMs: number): number {
  return clamp01((goAt + durationMs - now) / durationMs);
}

// Best first. Ties keep the server's order.
export function sortResults(results: RoundResult[]): RoundResult[] {
  return results.map((r, i) => ({ r, i })).sort((a, b) => a.r.place - b.r.place || a.i - b.i).map((x) => x.r);
}

// Offsets (ms after startedAt) at which each row appears, in reveal order:
// last place first, winner last with the longest suspense before it.
export function revealTimes(count: number, durationMs: number): number[] {
  const lead = 500;
  const tail = Math.min(2200, durationMs * 0.35);
  const span = Math.max(0, durationMs - lead - tail);
  if (count <= 0) return [];
  if (count === 1) return [lead + span / 2];
  const gaps = count - 1;
  const weights = Array.from({ length: gaps }, (_, i) => (i === gaps - 1 ? 2 : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  const times = [lead];
  let acc = 0;
  for (const w of weights) {
    acc += w;
    times.push(lead + (span * acc) / total);
  }
  return times;
}

export function winnerResults(results: RoundResult[]): RoundResult[] {
  return results.filter((r) => r.place === 1 && r.score !== null);
}

// Standings animation timeline, ms after startedAt.
export const MOVE_AT = 1100;
export const MOVE_MS = 1000;
export const COUNT_AT = 1300;
export const COUNT_MS = 1600;
export const AWARDS_AT = 3300;
export const AWARD_GAP_MS = 650;

export function sortStandings(standings: Standing[], useNewRank: boolean): Standing[] {
  const key = (s: Standing): number => (useNewRank ? s.rank : (s.previousRank ?? s.rank));
  return standings.map((s, i) => ({ s, i })).sort((a, b) => key(a.s) - key(b.s) || a.i - b.i).map((x) => x.s);
}

export function awardsShown(awards: Award[], sinceStart: number, startAt: number, gap: number): number {
  if (sinceStart < startAt) return 0;
  return Math.min(awards.length, 1 + Math.floor((sinceStart - startAt) / gap));
}

export interface PodiumGroup {
  rank: number;
  ids: string[];
}

// Groups of players sharing rank 1, 2 or 3 (a tie for first leaves no second).
export function podiumGroups(standings: Standing[]): PodiumGroup[] {
  const groups: PodiumGroup[] = [];
  for (const s of sortStandings(standings, true)) {
    if (s.rank > 3) break;
    const last = groups[groups.length - 1];
    if (last && last.rank === s.rank) last.ids.push(s.playerId);
    else groups.push({ rank: s.rank, ids: [s.playerId] });
  }
  return groups;
}

// Left to right with the winner in the middle: 2nd, 1st, 3rd.
export function podiumLayout(groups: PodiumGroup[]): PodiumGroup[] {
  const [first, second, third] = groups;
  return [second, first, third].filter((g): g is PodiumGroup => !!g);
}

// Offsets at which each group is revealed, lowest rank first (same index as `groups` reversed).
export function podiumTimes(count: number): number[] {
  if (count <= 1) return [1000];
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? 3200 : 700 + i * 1100));
}

// Row height in `u` units (1u = 1% of a 16:9 viewport width) so n rows always fit.
export function rowSize(count: number, budgetU = 35, min = 3.0, max = 7): number {
  return clamp(budgetU / Math.max(1, count), min, max);
}

export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const numberWord = (n: number): string => WORDS[n] ?? String(n);

// ---- announcer lines
// A confident sports commentator: short, punchy, and varied by round number so
// five rounds do not repeat one sentence. Same input, same line.

function pick<T>(options: T[], n: number): T {
  return options[n % options.length]!;
}

// Then the rules, every time: someone may be new to the game (the owner's call).
export function introSpeech(round: number, totalRounds: number, title: string, rules: string): string {
  const label = round === totalRounds - 1 && totalRounds > 1 ? 'Final round' : `Round ${numberWord(round + 1)}`;
  return `${pick([`${label}. ${title}.`, `${label} is ${title}.`], round)} ${rules}`.trim();
}

export function winsSpeech(names: string[], round: number): string {
  const who = joinNames(names);
  if (names.length === 1) return pick([`${who} takes it.`, `${who} wins it.`, `${who} on top.`, `${who} with the win.`], round);
  return pick([`${who} take it.`, `${who} share it.`, `${who} finish level on top.`], round);
}

export function leadSpeech(name: string, round: number): string {
  return pick([`${name} takes the lead.`, `Lead change. ${name} moves in front.`, `New leader. ${name}.`], round);
}

export function championSpeech(names: string[]): string {
  const who = joinNames(names);
  return names.length === 1 ? `That's the party. ${who} is your champion.` : `That's the party. ${who} share the title.`;
}

export function knockoutSpeech(name: string, round: number): string {
  return pick([`${name} is out first.`, `First one down. ${name}.`, `And ${name} is gone.`], round);
}

export function lastStandingSpeech(name: string, round: number): string {
  return pick([`${name} is the last one standing.`, `${name} survives.`, `Only ${name} is left.`], round);
}

// ---- survival rounds
// The server only says WHO has submitted, not when. In a survival game a
// result that arrives before time-up means the player went out, so the stage
// notes when it first sees each id in `submitted`. A phone that is still in
// at the end submits at time-up; OUT_MARGIN_MS covers clock error there.

export const OUT_MARGIN_MS = 500;

export function noteSubmissions(seenAt: Map<string, number>, submitted: string[], now: number): void {
  for (const id of submitted) if (!seenAt.has(id)) seenAt.set(id, now);
}

export function isOut(seenAt: number | undefined, goAt: number, durationMs: number): boolean {
  return seenAt !== undefined && seenAt < goAt + durationMs - OUT_MARGIN_MS;
}

export function leaderChange(standings: Standing[]): Standing | null {
  const leaders = standings.filter((s) => s.rank === 1);
  const leader = leaders[0];
  if (leaders.length !== 1 || !leader) return null;
  return leader.previousRank !== null && leader.previousRank !== 1 ? leader : null;
}

export function nameMap(players: PlayerInfo[]): Map<string, PlayerInfo> {
  return new Map(players.map((p) => [p.id, p]));
}

export const FINALE_AWARDS_AT = 4500;
