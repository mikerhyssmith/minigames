// Imposter on the TV: the card and who has given a clue, then everybody's clues beside the card for the
// length of the argument, the votes, the unmasking, the steal and at last the secret word. Drawn from the
// same folded state as the phones (logic.ts) and ctx.now(), so a reloaded stage shows the same picture. It
// fills the whole live screen (meta.ownHeader). Nothing before wordAt may show which word is secret.

import type { SpokenLine, StageContext, StageViewInstance } from '../types';
import { PAL, createPixelCanvas, drawCharacter, drawHead, rect, teamRamp, text, textWidth } from '../pixel';
import { CLUES, FAILED, HALF, HURRY, LATE, STEAL, STOLE, VOTES, WAS, topicLine, verdictLine } from './spoken';
import { isCharacterId } from '../../shared/characters';
import {
  CLUE_MS, DISCUSS_MS, MIN_PLAYERS, SUSPENSE_AT, UNMASK_AT,
  accused, apply, caught, clockText, phaseAt, setup, start, stealStart, stolen, tally, timeLeft, wordAt, wrap, type State,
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
  const { card } = state.setup;
  const players = new Map(ctx.players.map((p) => [p.id, p]));
  const nameOf = (id: string): string => players.get(id)?.name ?? '?';
  const px = createPixelCanvas(container, W, H, () => draw());
  const c = px.c;

  const characterOf = (id: string) => {
    const p = players.get(id)!;
    return { character: isCharacterId(p.character) ? p.character : ('npc' as const), colour: p.colour };
  };

  function headOf(id: string, x: number, y: number, scale = 1): void {
    drawHead(c, x, y, { ...characterOf(id), scale });
  }

  // Centred lines at `scale`; returns the y below them.
  function block(str: string, y: number, scale: number, colour: string, x = W / 2, width = W): number {
    for (const line of wrap(str, Math.floor((width + scale) / (6 * scale)))) {
      text(c, line, x, y, { scale, colour, align: 'center', shadow: true });
      y += 9 * scale + 2;
    }
    return y;
  }

  function clockAt(t: number, urgent = false): void {
    const left = timeLeft(state, t);
    text(c, clockText(left), W, 0, { scale: 2, colour: urgent || left <= 10_000 ? PAL.bad : PAL.teal, align: 'right', shadow: true });
  }

  // The twelve words, three across.
  function cardAt(x: number, y: number, width: number): void {
    const cw = Math.floor((width - 4) / 3);
    card.words.forEach((w, i) => {
      const cx = x + (i % 3) * (cw + 2);
      const cy = y + Math.floor(i / 3) * 19;
      rect(c, cx, cy, cw, 17, PAL.indigo);
      const scale = textWidth(w, 2) <= cw - 2 ? 2 : 1;
      text(c, w, cx + Math.floor(cw / 2), cy + (scale === 2 ? 2 : 5), { scale, align: 'center' });
    });
  }

  function drawClues(t: number): void {
    text(c, 'Topic', 0, 0, { colour: PAL.mist });
    text(c, card.topic, 36, 0, { scale: textWidth(card.topic, 2) <= 214 ? 2 : 1, colour: PAL.yellow, shadow: true });
    clockAt(t);
    cardAt(0, 19, W);
    text(c, 'Type a one word clue on your phone', W / 2, 99, { align: 'center', colour: PAL.mist });
    // Two rows of up to six: head, name, and a tick once they are in.
    const ids = state.setup.ids;
    const perRow = ids.length <= 6 ? ids.length : Math.ceil(ids.length / 2);
    ids.forEach((id, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, ids.length - row * perRow);
      const cx = Math.round(W / 2 + ((i % perRow) - (inRow - 1) / 2) * 50);
      const y = (ids.length <= 6 ? 126 : 113) + row * 27;
      const done = state.clues.has(id);
      headOf(id, cx - 5, y);
      text(c, nameOf(id).slice(0, 7).trim(), cx, y + 13, { align: 'center', colour: done ? PAL.white : PAL.lavender });
      if (done) text(c, '✓', cx + 12, y + 1, { colour: PAL.good });
    });
  }

  function drawDiscussion(t: number): void {
    const ids = state.setup.ids;
    const late = phaseAt(state, t) === 'lastCall';
    const everyone = ids.every((id) => state.votes.has(id) || state.away.has(id));
    text(c, `Topic: ${card.topic}`, 0, 0, { colour: PAL.mist });
    const line = everyone ? 'Everyone has voted' : late ? 'Time is up. Vote now!' : 'Who is bluffing? Vote on your phone';
    text(c, line, 0, 9, { colour: everyone ? PAL.good : late ? PAL.bad : PAL.yellow, shadow: true });
    clockAt(t, late);

    // The card stays up, down the right hand side.
    const side = 252;
    card.words.forEach((w, i) => {
      const y = 19 + i * 12;
      rect(c, side, y, W - side, 11, PAL.indigo);
      text(c, w, side + Math.floor((W - side) / 2), y + 2, { align: 'center' });
    });

    // The clues: one column for up to six players, two for more.
    const cols = ids.length <= 6 ? 1 : 2;
    const rows = Math.ceil(ids.length / cols);
    const width = side - 4;
    const cw = Math.floor((width - (cols - 1) * 2) / cols);
    const stride = Math.min(36, Math.floor((H - 19 + 1) / rows));
    ids.forEach((id, i) => {
      const x = (i % cols) * (cw + 2);
      const top = 19 + Math.floor(i / cols) * stride;
      const h = stride - 1;
      rect(c, x, top, cw, h, PAL.indigo);
      rect(c, x, top, 2, h, teamRamp(players.get(id)!.colour).mid);
      const big = cols === 1; // room for a 2x head
      headOf(id, x + 4, top + Math.floor((h - (big ? 20 : 10)) / 2), big ? 2 : 1);
      const tx = x + (big ? 28 : 17);
      const room = x + cw - tx - 2;
      const clue = (state.clues.get(id) ?? '...').toUpperCase(); // capitals: no tails to run into the row below
      const scale = stride >= 36 && textWidth(clue, 3) <= room ? 3 : textWidth(clue, 2) <= room ? 2 : 1;
      const block = 9 + 7 * scale;
      const y = top + Math.max(0, Math.floor((h - block) / 2));
      text(c, nameOf(id), tx, y, { colour: PAL.mist });
      text(c, clue, tx, y + 9, { scale, colour: state.clues.has(id) ? PAL.yellow : PAL.lavender });
      if (state.votes.has(id)) text(c, '✓', x + cw - 7, top + 1, { colour: PAL.good });
    });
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
    if (since < UNMASK_AT) {
      block('The imposter was', 60, 2, PAL.white);
      text(c, '.'.repeat(1 + (Math.floor((since - SUSPENSE_AT) / 700) % 3)), W / 2, 84, { scale: 3, colour: PAL.yellow, align: 'center' });
      return;
    }
    const got = caught(state);
    drawCharacter(c, 62, 130, { ...characterOf(id), anim: got ? 'slump' : 'cheer', t: since - UNMASK_AT, scale: 3 });
    const cx = 210;
    const width = 188;
    const name = nameOf(id);
    let y = 34;
    y = block(name, y, textWidth(name, 3) <= width ? 3 : 2, teamRamp(players.get(id)!.colour).light, cx, width);
    y = block('was the imposter', y + 1, 1, PAL.mist, cx, width);
    block(got ? 'Caught!' : 'Got away with it!', y + 8, got ? 4 : 2, got ? PAL.good : PAL.bad, cx, got ? width : 100); // two even lines
  }

  function drawSteal(t: number): void {
    const id = state.setup.imposter;
    text(c, 'Can they steal it?', 0, 0, { scale: 2, colour: PAL.yellow, shadow: true });
    clockAt(t);
    cardAt(0, 21, W);
    drawCharacter(c, 22, 154, { ...characterOf(id), anim: 'idle', t, scale: 1 });
    text(c, state.guess ? `${nameOf(id)} has picked...` : `${nameOf(id)} is picking the secret word`, 44, 130, { colour: PAL.white, shadow: true });
    text(c, 'No helping!', 44, 142, { colour: PAL.mist });
  }

  function drawReveal(since: number): void {
    const id = state.setup.imposter;
    const name = nameOf(id);
    const got = caught(state);
    const won = !got || stolen(state);
    block('The secret word was', 6, 2, PAL.mist);
    block(state.setup.secret.toUpperCase(), 30, 5, PAL.yellow);
    drawCharacter(c, 44, 140, { ...characterOf(id), anim: won ? 'cheer' : 'slump', t: since, scale: 2 });
    const cx = 186;
    const width = 220;
    let y = 92;
    const what = !got ? `${name} got away with it!` : stolen(state) ? `${name} stole it!` : state.guess ? `${name} guessed ${state.guess.word}` : `${name} did not guess`;
    y = block(what, y, textWidth(what, 2) <= width ? 2 : 1, PAL.white, cx, width);
    block(!got ? 'The imposter wins' : stolen(state) ? 'Caught, but they knew the word' : 'Busted!', y + 6, got && !stolen(state) ? 3 : 1, won ? PAL.bad : PAL.good, cx, width);
  }

  function draw(): void {
    const t = ctx.now();
    rect(c, 0, 0, W, H, PAL.night);
    if (ctx.players.length < MIN_PLAYERS) block('Imposter needs three players', 64, 2, PAL.white);
    else {
      const phase = phaseAt(state, t);
      if (phase === 'clue') drawClues(t);
      else if (phase === 'discuss' || phase === 'lastCall') drawDiscussion(t);
      else if (phase === 'steal') drawSteal(t);
      else if (phase === 'verdict') {
        if (t < state.voteEnd + SUSPENSE_AT) drawVotes();
        else drawUnmasking(t - state.voteEnd);
      } else drawReveal(t - wordAt(state));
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
    if (t < state.clueEnd) {
      say('topic', 0, t, topicLine(card.topic));
      if (state.clueEnd > CLUE_MS) say('hurry', CLUE_MS - 10_000, t, { say: [HURRY] });
      return;
    }
    if (t < state.voteEnd) {
      say('clues', state.clueEnd, t, { say: [CLUES] });
      say('half', state.clueEnd + DISCUSS_MS - 30_000, t, { say: [HALF] });
      say('late', state.clueEnd + DISCUSS_MS, t, { say: [LATE] });
      return;
    }
    say('votes', state.voteEnd, t, { say: [VOTES] });
    say('was', state.voteEnd + SUSPENSE_AT, t, { say: [WAS] });
    say('who', state.voteEnd + UNMASK_AT, t, verdictLine(nameOf(state.setup.imposter), caught(state)));
    if (!caught(state)) return;
    say('steal', stealStart(state), t, { say: [STEAL] });
    if (t >= wordAt(state)) say('word', wordAt(state), t, { say: [stolen(state) ? STOLE : FAILED] });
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
