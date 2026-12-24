// Imposter on the phone: the card with the secret word (or the news that you are the imposter), a box for
// your clue, the list of suspects, and for a caught imposter the twelve words to pick from. DOM, not a
// canvas, because it needs a real text field; the look is the shell's (docs/art.md), sized in --px.
// Everything shown comes from the state folded in logic.ts and ctx.now(), so a reloaded phone picks up where it was.
//
// The imposter's screen and everyone else's are built from the same parts in the same colours and sizes,
// so a glance from across the sofa does not tell them apart.

import './style.css';
import type { MinigameContext, MinigameInstance, MinigamePlayer } from '../types';
import { PAL, drawHead, teamRamp, text, textHeight, textWidth } from '../pixel';
import { isCharacterId } from '../../shared/characters';
import {
  CLUE_MS, CLUE_TAG, GUESS_TAG, MAX_CLUE, MIN_PLAYERS, SCORE, UNMASK_AT, VOTE_TAG,
  apply, caught, cleanClue, clockText, clueProblem, phaseAt, scoreOf, setup, start as startState, timeLeft, wrap, type State,
} from './logic';

const TICK_MS = 100;      // a timer, not animation frames: a phone lying dark on the table must still finish the round
const RESEND_MS = 1500;   // the echo is the truth; if it has not come by then the message was lost
const TOO_FEW_MS = 4000;
const W = 176;            // art px of text across

type Scene = 'ready' | 'tooFew' | 'clue' | 'clued' | 'vote' | 'suspense' | 'face' | 'steal' | 'guessed' | 'reveal';

export interface ImposterDebug {
  me: string;
  scene(): Scene;
  phase(): string;
  state(): State;
}
declare global {
  interface Window { __imposter?: ImposterDebug }
}

function el(tag: string, cls: string, ...kids: Node[]): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  e.append(...kids);
  return e;
}

// <PixelText> without Preact: the bitmap font on a canvas, the words themselves hidden beside it for screen readers and tests.
function label(str: string, scale = 1, colour: string = PAL.white, shadow = false): HTMLElement {
  const w = Math.max(1, textWidth(str, scale));
  const h = textHeight(scale) + (shadow ? 1 : 0);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.setAttribute('aria-hidden', 'true');
  text(canvas.getContext('2d')!, str, 0, 0, { scale, colour, shadow });
  const words = el('span', 'im-words');
  words.textContent = str;
  const box = el('span', 'im-label', canvas, words);
  box.style.cssText = `width:calc(var(--px,2px)*${w});height:calc(var(--px,2px)*${h})`;
  return box;
}

function lines(str: string, scale: number, colour: string = PAL.white, shadow = false): HTMLElement {
  return el('div', 'im-lines', ...wrap(str, Math.floor((W + scale) / (6 * scale))).map((l) => label(l, scale, colour, shadow)));
}

function head(p: MinigamePlayer): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'im-head';
  canvas.width = canvas.height = 16;
  drawHead(canvas.getContext('2d')!, 3, 3, { character: isCharacterId(p.character) ? p.character : 'npc', colour: p.colour });
  return canvas;
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const me = ctx.me.id;
  const enough = ctx.players.length >= MIN_PLAYERS;
  let state = startState(setup(ctx.seed, ctx.players));
  const { card, secret, imposter } = state.setup;
  const isImposter = imposter === me;
  const nameOf = (id: string): string => ctx.players.find((p) => p.id === id)?.name ?? '?';

  let live = false;
  let over = false;
  let sceneKey = '';
  let scene: Scene = 'ready';
  let input: HTMLInputElement | null = null;
  let note: HTMLElement | null = null;
  let clock: HTMLElement | null = null;
  let clockShown = '';
  const pending = new Map<string, { value: string; at: number }>(); // tag -> sent, and not echoed yet

  container.innerHTML = '';
  const root = el('div', 'im-root');
  container.appendChild(root);

  function send(tag: string, value: string): void {
    if (over) return;
    pending.set(tag, { value, at: ctx.now() });
    ctx.send([tag, value]);
    render();
  }

  const off = ctx.onMessage((m) => {
    state = apply(state, m);
    if (m.from === me && Array.isArray(m.data)) {
      const sent = pending.get(m.data[0]);
      if (sent?.value === m.data[1]) pending.delete(m.data[0]);
    }
    render();
  });

  function currentScene(t: number): Scene {
    if (!live) return 'ready';
    if (!enough) return 'tooFew';
    switch (phaseAt(state, t)) {
      case 'clue': return state.clues.has(me) || pending.has(CLUE_TAG) ? 'clued' : 'clue';
      case 'discuss':
      case 'lastCall': return 'vote';
      case 'verdict': return t < state.voteEnd + UNMASK_AT ? 'suspense' : 'face';
      case 'steal': return !isImposter ? 'face' : state.guess || pending.has(GUESS_TAG) ? 'guessed' : 'steal';
      default: return 'reveal';
    }
  }

  // Your part in this round, on every screen until the vote is over.
  function banner(): HTMLElement {
    return el('div', 'im-banner',
      label(isImposter ? 'YOU ARE' : 'SECRET WORD', 1, PAL.mist),
      label(isImposter ? 'THE IMPOSTER' : secret.toUpperCase(), 2, PAL.yellow, true));
  }

  function cardGrid(pick?: (word: string) => void): HTMLElement {
    const cells = card.words.map((w) => {
      const lit = !pick && !isImposter && w === secret;
      const cell = document.createElement(pick ? 'button' : 'div');
      cell.className = lit ? 'im-word lit' : 'im-word';
      cell.dataset.word = w;
      cell.append(label(w, 1, lit ? PAL.yellow : PAL.white));
      if (pick) {
        (cell as HTMLButtonElement).type = 'button';
        cell.addEventListener('click', () => pick(w));
      }
      return cell;
    });
    return el('div', pick ? 'im-card pick' : 'im-card', ...cells);
  }

  function playerButton(p: MinigamePlayer, clue: string, big: boolean, on: boolean, pick: () => void): HTMLElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = on ? 'im-pick on' : 'im-pick';
    b.dataset.player = p.id;
    b.setAttribute('aria-pressed', String(on));
    const ramp = teamRamp(p.colour);
    b.style.setProperty('--dark', ramp.dark);
    b.style.setProperty('--mid', ramp.mid);
    const scale = big && textWidth(clue, 2) <= 130 ? 2 : 1;
    b.append(head(p), el('span', 'im-pick-text', label(p.name, 1, on ? PAL.white : PAL.mist), label(clue, scale, PAL.yellow)));
    if (on) b.append(label('✓', 2, PAL.yellow, true));
    b.addEventListener('click', pick);
    return b;
  }

  function outcome(): { title: string; colour: string; sub: string } {
    const name = nameOf(imposter);
    switch (scoreOf(state, me)) {
      case SCORE.busted: return { title: 'Busted!', colour: PAL.bad, sub: 'You were the imposter' };
      case SCORE.stole_it: return { title: 'You stole it!', colour: PAL.good, sub: 'Caught, but you knew the word' };
      case SCORE.got_away: return { title: 'You got away with it!', colour: PAL.good, sub: 'You were the imposter' };
      case SCORE.nice_catch: return { title: 'You got them!', colour: PAL.good, sub: `${name} was the imposter` };
      case SCORE.so_close: return { title: 'They stole it!', colour: PAL.bad, sub: `${name} guessed the word` };
      default: return { title: 'Fooled!', colour: PAL.bad, sub: `${name} was the imposter` };
    }
  }

  function build(): Node[] {
    clock = null;
    clockShown = '';
    input = null;
    note = null;
    const timer = (): HTMLElement => (clock = el('div', 'im-clock'));
    const mid = (...kids: Node[]): HTMLElement => el('div', 'im-mid', ...kids);
    switch (scene) {
      case 'ready':
        return [mid(lines('Hide your screen', 2, PAL.yellow, true), lines('One of you will not get the secret word.', 1, PAL.mist))];
      case 'tooFew':
        return [mid(lines('This one needs three players', 2, PAL.white, true))];
      case 'clue': {
        const field = document.createElement('input');
        field.className = 'im-field';
        field.maxLength = MAX_CLUE;
        field.autocomplete = 'off';
        field.setAttribute('enterkeyhint', 'done');
        field.setAttribute('aria-label', 'Your one word clue');
        field.placeholder = 'One word';
        // Android and iOS scroll the page to show a field over the keyboard; put it back afterwards.
        field.addEventListener('blur', () => window.scrollTo(0, 0));
        field.addEventListener('input', () => note?.replaceChildren());
        input = field;
        const go = document.createElement('button');
        go.type = 'submit';
        go.className = 'im-go';
        go.append(label('Give clue', 2, PAL.ink));
        const form = document.createElement('form');
        form.className = 'im-form';
        note = el('div', 'im-note');
        form.append(field, note, go);
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          submitDraft();
        });
        return [timer(), banner(), form, cardGrid()];
      }
      case 'clued':
        return [timer(), banner(), mid(lines('Clue locked in', 2, PAL.good, true), lines('Keep a straight face', 1, PAL.mist)), cardGrid()];
      case 'vote': {
        const vote = myVote();
        const others = ctx.players.filter((p) => p.id !== me);
        const rows = others.map((p) => playerButton(p, state.clues.get(p.id) ?? '...', others.length <= 5, vote === p.id, () => send(VOTE_TAG, p.id)));
        const late = phaseAt(state, ctx.now()) === 'lastCall';
        const title = vote ? 'Voted. Tap to change' : late ? 'Vote now!' : 'Who is the imposter?';
        const mine = lines(`Your clue: ${state.clues.get(me) ?? '...'}`, 1, PAL.mist);
        return [timer(), banner(), lines(title, 1, vote ? PAL.good : late ? PAL.bad : PAL.yellow), el('div', 'im-list', ...rows), mine];
      }
      case 'suspense':
        return [mid(lines('Look at the TV', 2, PAL.white, true))];
      case 'face': {
        if (!caught(state)) return [mid(lines('Look at the TV', 2, PAL.white, true))];
        return [mid(
          lines(isImposter ? 'Caught!' : 'Got them!', 3, isImposter ? PAL.bad : PAL.good, true),
          lines(isImposter ? 'Get ready to guess the word' : 'Can they steal it?', 1, PAL.white),
        )];
      }
      case 'steal':
        return [timer(), lines('Steal it!', 2, PAL.yellow, true), lines('Tap the secret word', 1, PAL.white), cardGrid((w) => send(GUESS_TAG, w))];
      case 'guessed':
        return [mid(lines(state.guess?.word ?? pending.get(GUESS_TAG)?.value ?? '', 2, PAL.yellow, true), lines('Look at the TV', 1, PAL.white))];
      case 'reveal': {
        const o = outcome();
        return [mid(lines(o.title, 3, o.colour, true), lines(o.sub, 1, PAL.white), el('div', 'im-banner', label('SECRET WORD', 1, PAL.mist), label(secret.toUpperCase(), 2, PAL.yellow, true)))];
      }
    }
  }

  const myVote = (): string | undefined => pending.get(VOTE_TAG)?.value ?? state.votes.get(me);

  function submitDraft(): void {
    const raw = input?.value ?? '';
    const problem = clueProblem(raw, card);
    if (!problem) return send(CLUE_TAG, cleanClue(raw));
    note?.replaceChildren(lines(problem, 1, PAL.bad));
    input?.focus();
  }

  // Rebuilds the screen only when it would differ, so the text field and its keyboard are left alone.
  function render(): void {
    const t = ctx.now();
    scene = currentScene(t);
    const key = scene === 'vote' ? `vote|${myVote() ?? ''}|${phaseAt(state, t)}` : scene;
    if (key !== sceneKey) {
      const scroll = sceneKey.startsWith('vote') && scene === 'vote' ? (root.querySelector('.im-list')?.scrollTop ?? 0) : 0;
      sceneKey = key;
      root.dataset.scene = scene;
      root.replaceChildren(...build());
      const list = root.querySelector('.im-list');
      if (list) list.scrollTop = scroll;
    }
    if (clock) {
      const left = timeLeft(state, t);
      const shown = clockText(left);
      if (shown !== clockShown) {
        clockShown = shown;
        (clock as HTMLElement).replaceChildren(label(shown, 2, left <= 10_000 ? PAL.bad : PAL.teal, true));
      }
    }
  }

  function finish(): void {
    if (over) return;
    over = true;
    ctx.finish(enough ? scoreOf(state, me) : 0);
  }

  function tick(): void {
    if (!live || over) return;
    const t = ctx.now();
    if (!enough) {
      render();
      if (t >= TOO_FEW_MS) finish();
      return;
    }
    // Time is up with a good clue typed but not sent: hand it in.
    if (scene === 'clue' && t >= CLUE_MS && input && !clueProblem(input.value, card)) submitDraft();
    const phase = phaseAt(state, t);
    for (const [tag, p] of pending) {
      const open = tag === CLUE_TAG ? phase === 'clue' : tag === VOTE_TAG ? t < state.voteEnd : phase === 'steal' && !state.guess;
      if (!open) pending.delete(tag);
      else if (t - p.at >= RESEND_MS) {
        p.at = t;
        ctx.send([tag, p.value]);
      }
    }
    render();
    ctx.reportProgress(state.votes.has(me) ? 1 : state.clues.has(me) ? 0.5 : 0); // the stage's bars, should its view not load
    if (phaseAt(state, t) === 'over') finish();
  }

  const timer = window.setInterval(tick, TICK_MS);
  render();

  window.__imposter = { me, scene: () => scene, phase: () => phaseAt(state, ctx.now()), state: () => state };

  return {
    start() {
      live = true;
      tick();
    },
    end() {
      over = true;
      return enough ? scoreOf(state, me) : 0;
    },
    destroy() {
      window.clearInterval(timer);
      off();
      delete window.__imposter;
      container.innerHTML = '';
    },
  };
}
