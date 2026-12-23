// Imposter on the TV: who has answered, then the real question over everybody's answers for the length of
// the argument, then the votes and the unmasking. Drawn from the same folded state as the phones
// (logic.ts) and ctx.now(), so a reloaded stage shows the same picture. It fills the whole live screen (meta.ownHeader).

import type { SpokenLine, StageContext, StageViewInstance } from '../types';
import { PAL, createPixelCanvas, drawCharacter, drawHead, rect, teamRamp, text, textWidth } from '../pixel';
import { HALF, HURRY, LATE, VOTES, WAS, questionLine, verdictLine } from './spoken';
import { isCharacterId } from '../../shared/characters';
import {
  ANSWER_MS, DISCUSS_MS, MIN_PLAYERS, SUSPENSE_AT, UNMASK_AT,
  accused, apply, caught, clockText, phaseAt, setup, start, tally, timeLeft, wrap, type State,
} from './logic';

const W = 304; // the live screen inside the stage's margins, so one art px is the stage's own
const H = 164;
const FRESH_MS = 1500;

export interface ImposterStageDebug {
  phase(): string;
  state(): State;
}
declare global {
  interface Window { __imposterStage?: ImposterStageDebug }
}

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  let state = start(setup(ctx.seed, ctx.players));
  const off = ctx.onMessage((m) => {
    state = apply(state, m);
  });
  const players = new Map(ctx.players.map((p) => [p.id, p]));
  const nameOf = (id: string): string => players.get(id)?.name ?? '?';
  const px = createPixelCanvas(container, W, H, () => draw());
  const c = px.c;

  function headOf(id: string, x: number, y: number, scale = 1): void {
    const p = players.get(id);
    if (p) drawHead(c, x, y, { character: isCharacterId(p.character) ? p.character : 'npc', colour: p.colour, scale });
  }

  // Centred lines at `scale`; returns the y below them.
  function block(str: string, y: number, scale: number, colour: string, x = W / 2, width = W): number {
    for (const line of wrap(str, Math.floor((width + scale) / (6 * scale)))) {
      text(c, line, x, y, { scale, colour, align: 'center', shadow: true });
      y += 9 * scale + 2;
    }
    return y;
  }

  function drawAnswering(t: number): void {
    const left = timeLeft(state, t);
    block('Answer on your phone', 6, 2, PAL.yellow);
    block('One of you has a different question', 28, 1, PAL.mist);
    text(c, clockText(left), W / 2, 46, { scale: 5, colour: left <= 10_000 ? PAL.bad : PAL.teal, align: 'center', shadow: true });
    // Two rows of up to six: head, name, and a tick once they are in.
    const ids = state.setup.ids;
    const perRow = ids.length <= 6 ? ids.length : Math.ceil(ids.length / 2);
    ids.forEach((id, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, ids.length - row * perRow);
      const cx = Math.round(W / 2 + ((i % perRow) - (inRow - 1) / 2) * 50);
      const y = 102 + row * 32;
      const done = state.answers.has(id);
      headOf(id, cx - 5, y);
      text(c, nameOf(id).slice(0, 7), cx, y + 13, { align: 'center', colour: done ? PAL.white : PAL.lavender });
      if (done) text(c, '✓', cx + 12, y + 1, { colour: PAL.good });
    });
  }

  function drawDiscussion(t: number): void {
    const ids = state.setup.ids;
    const late = phaseAt(state, t) === 'lastCall';
    const left = timeLeft(state, t);
    const everyone = ids.every((id) => state.votes.has(id) || state.away.has(id));
    text(c, clockText(left), W, 0, { scale: 2, colour: late || left <= 10_000 ? PAL.bad : PAL.teal, align: 'right', shadow: true });

    // The question everyone else had, beside the clock; smaller type when it or the room is big.
    const qw = W - 56;
    const scale = ids.length <= 8 && wrap(state.setup.real, Math.floor(qw / 12)).length <= 3 ? 2 : 1;
    text(c, 'The real question', 0, 0, { colour: PAL.mist });
    let y = 12;
    for (const line of wrap(state.setup.real, Math.floor((qw + scale) / (6 * scale)))) {
      text(c, line, 0, y, { scale, colour: PAL.yellow, shadow: true });
      y += 9 * scale + 1;
    }
    y = Math.max(y + 2, 30);

    const foot = H - 12;
    const stride = Math.min(20, Math.floor((foot - 2 - y) / ids.length));
    const nameW = Math.max(...ids.map((id) => textWidth(nameOf(id))));
    ids.forEach((id, i) => {
      const top = y + i * stride;
      const h = stride - 1;
      const ramp = teamRamp(players.get(id)!.colour);
      rect(c, 0, top, W, h, PAL.indigo);
      rect(c, 0, top, 2, h, ramp.mid);
      if (h >= 11) headOf(id, 6, top + Math.floor((h - 10) / 2));
      const mid = top + Math.ceil((h - 7) / 2);
      text(c, nameOf(id), 21, mid, { colour: PAL.white });
      const raw = state.answers.get(id);
      const answer = raw === undefined ? 'No answer' : state.setup.kind === 'who' ? nameOf(raw) : raw;
      const x = 21 + nameW + 8;
      const big = h >= 17 && textWidth(answer, 2) <= W - x - 16;
      text(c, answer, x, big ? top + Math.floor((h - 14) / 2) : mid, { scale: big ? 2 : 1, colour: raw === undefined ? PAL.lavender : PAL.yellow });
      if (state.votes.has(id)) text(c, '✓', W - 9, mid, { colour: PAL.good });
    });

    const line = everyone ? 'Everyone has voted' : late ? 'Time is up. Vote now!' : 'Who is the imposter? Vote on your phone any time';
    text(c, line, W / 2, foot + 2, { align: 'center', colour: everyone ? PAL.good : late ? PAL.bad : PAL.white, shadow: true });
  }

  function drawVotes(): void {
    const rows = tally(state);
    block(rows.length > 0 && !accused(state) ? 'It is a tie!' : 'The votes are in', 4, 2, PAL.yellow);
    if (rows.length === 0) block('Nobody voted!', 74, 2, PAL.white);
    const stride = Math.min(22, Math.floor(134 / Math.max(1, rows.length)));
    rows.forEach((r, i) => {
      const top = 28 + i * stride;
      const h = stride - 1;
      rect(c, 0, top, W, h, PAL.indigo);
      rect(c, 0, top, 2, h, teamRamp(players.get(r.id)!.colour).mid);
      const mid = top + Math.ceil((h - 7) / 2);
      headOf(r.id, 6, mid - 2);
      text(c, nameOf(r.id), 21, mid, { colour: PAL.white });
      r.voters.forEach((v, k) => headOf(v, 108 + k * 14, mid - 2));
      text(c, String(r.voters.length), W - 5, h >= 17 ? top + Math.floor((h - 14) / 2) : mid, { scale: h >= 17 ? 2 : 1, colour: PAL.yellow, align: 'right' });
    });
  }

  function drawUnmasking(since: number): void {
    const id = state.setup.imposter;
    const p = players.get(id)!;
    if (since < UNMASK_AT) {
      block('The imposter was', 60, 2, PAL.white);
      text(c, '.'.repeat(1 + (Math.floor((since - SUSPENSE_AT) / 700) % 3)), W / 2, 84, { scale: 3, colour: PAL.yellow, align: 'center' });
      return;
    }
    const got = caught(state);
    const t = since - UNMASK_AT;
    const x = 62;
    drawCharacter(c, x, 104, { character: isCharacterId(p.character) ? p.character : 'npc', colour: p.colour, anim: got ? 'slump' : 'cheer', t, scale: 3 });
    const cx = 210;
    const width = 188;
    const nameScale = textWidth(p.name, 3) <= width ? 3 : 2;
    let y = 12;
    y = block(p.name, y, nameScale, teamRamp(p.colour).light, cx, width);
    y = block('was the imposter', y + 1, 1, PAL.mist, cx, width);
    block(got ? 'Caught!' : 'Got away with it!', y + 8, got ? 4 : 2, got ? PAL.good : PAL.bad, cx, got ? width : 100); // two even lines
    // Both questions, so the room can see how close it was.
    y = 114;
    text(c, 'Their question', W / 2, y, { colour: PAL.mist, align: 'center' });
    y = block(state.setup.fake, y + 11, wrap(state.setup.fake, 25).length <= 2 ? 2 : 1, PAL.white);
  }

  function draw(): void {
    const t = ctx.now();
    rect(c, 0, 0, W, H, PAL.night);
    if (ctx.players.length < MIN_PLAYERS) block('Imposter needs three players', 64, 2, PAL.white);
    else {
      const phase = phaseAt(state, t);
      if (phase === 'answer') drawAnswering(t);
      else if (phase === 'discuss' || phase === 'lastCall') drawDiscussion(t);
      else if (t < state.voteEnd + SUSPENSE_AT) drawVotes();
      else drawUnmasking(t - state.voteEnd);
    }
    px.present();
  }

  // The announcer: each line once, and only if its moment has just come (not on a reload in the middle of the round).
  const said = new Set<string>();
  function say(key: string, at: number, t: number, line: SpokenLine): void {
    if (t < at || said.has(key)) return;
    said.add(key);
    if (t - at <= FRESH_MS) ctx.say?.(line);
  }
  function announce(t: number): void {
    if (ctx.players.length < MIN_PLAYERS) return;
    if (t < state.answerEnd) {
      if (state.answerEnd > ANSWER_MS) say('hurry', ANSWER_MS - 10_000, t, { say: [HURRY] });
      return;
    }
    if (t < state.voteEnd) {
      say('question', state.answerEnd, t, questionLine(state.setup.real));
      say('half', state.answerEnd + DISCUSS_MS - 30_000, t, { say: [HALF] });
      say('late', state.answerEnd + DISCUSS_MS, t, { say: [LATE] });
      return;
    }
    say('votes', state.voteEnd, t, { say: [VOTES] });
    say('was', state.voteEnd + SUSPENSE_AT, t, { say: [WAS] });
    say('who', state.voteEnd + UNMASK_AT, t, verdictLine(nameOf(state.setup.imposter), caught(state)));
  }

  let raf = 0;
  const frame = (): void => {
    draw();
    announce(ctx.now());
    raf = requestAnimationFrame(frame);
  };
  frame();
  window.__imposterStage = { phase: () => phaseAt(state, ctx.now()), state: () => state };

  return {
    destroy() {
      cancelAnimationFrame(raf);
      off();
      px.destroy();
      delete window.__imposterStage;
    },
  };
}
