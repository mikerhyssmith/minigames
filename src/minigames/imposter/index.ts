// Imposter on the phone: your question and a box to answer in, then the list of suspects. DOM, not a
// canvas, because it needs a real text field; the look is the shell's (docs/art.md), sized in --px.
// Everything shown comes from the state folded in logic.ts and ctx.now(), so a reloaded phone picks up where it was.

import './style.css';
import type { MinigameContext, MinigameInstance, MinigamePlayer } from '../types';
import { PAL, drawHead, teamRamp, text, textHeight, textWidth } from '../pixel';
import { isCharacterId } from '../../shared/characters';
import {
  ANSWER_MS, ANSWER_TAG, MAX_ANSWER, MIN_PLAYERS, UNMASK_AT, VOTE_TAG,
  apply, caught, cleanAnswer, clockText, phaseAt, questionFor, scoreOf, setup, start as startState, timeLeft, wrap, type State,
} from './logic';

const TICK_MS = 100;      // a timer, not animation frames: a phone lying dark on the table must still finish the round
const RESEND_MS = 1500;   // the echo is the truth; if it has not come by then the message was lost
const TOO_FEW_MS = 4000;
const W = 176;            // art px of text across

type Scene = 'ready' | 'tooFew' | 'answer' | 'answered' | 'vote' | 'suspense' | 'unmasked';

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
  const mine = questionFor(state.setup, me);
  const nameOf = (id: string): string => ctx.players.find((p) => p.id === id)?.name ?? '?';

  let live = false;
  let over = false;
  let sceneKey = '';
  let scene: Scene = 'ready';
  let input: HTMLInputElement | null = null;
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
      case 'answer': return state.answers.has(me) || pending.has(ANSWER_TAG) ? 'answered' : 'answer';
      case 'discuss':
      case 'lastCall': return 'vote';
      default: return t < state.voteEnd + UNMASK_AT ? 'suspense' : 'unmasked';
    }
  }

  function playerButton(p: MinigamePlayer, sub: string | null, on: boolean, pick: () => void): HTMLElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = on ? 'im-pick on' : 'im-pick';
    b.dataset.player = p.id;
    b.setAttribute('aria-pressed', String(on));
    const ramp = teamRamp(p.colour);
    b.style.setProperty('--dark', ramp.dark);
    b.style.setProperty('--mid', ramp.mid);
    const words = el('span', 'im-pick-text', label(p.name));
    if (sub !== null) words.append(label(sub, 1, on ? PAL.white : PAL.mist));
    b.append(head(p), words);
    if (on) b.append(label('✓', 2, PAL.yellow, true));
    b.addEventListener('click', pick);
    return b;
  }

  function build(): Node[] {
    clock = null;
    clockShown = '';
    input = null;
    const timer = (): HTMLElement => (clock = el('div', 'im-clock'));
    switch (scene) {
      case 'ready':
        return [el('div', 'im-mid', lines('Hide your screen', 2, PAL.yellow, true), lines('One of you is about to get a different question.', 1, PAL.mist))];
      case 'tooFew':
        return [el('div', 'im-mid', lines('This one needs three players', 2, PAL.white, true))];
      case 'answer': {
        const big = wrap(mine, Math.floor(W / 12)).length <= 5;
        const question = lines(mine, big ? 2 : 1, PAL.white, true);
        question.classList.add('im-question');
        if (state.setup.kind === 'who') {
          return [timer(), question, el('div', 'im-list', ...ctx.players.map((p) => playerButton(p, null, false, () => send(ANSWER_TAG, p.id))))];
        }
        const field = document.createElement('input');
        field.className = 'im-field';
        if (state.setup.kind !== 'number') field.maxLength = MAX_ANSWER;
        field.inputMode = state.setup.kind === 'number' ? 'numeric' : 'text';
        field.autocomplete = 'off';
        field.setAttribute('enterkeyhint', 'done');
        field.setAttribute('aria-label', 'Your answer');
        field.placeholder = state.setup.kind === 'number' ? 'A number' : 'Your answer';
        // Some keyboards offer more than digits: drop the rest as it is typed, so what shows is what is sent.
        if (state.setup.kind === 'number') field.addEventListener('input', () => {
          const digits = cleanAnswer(field.value, 'number');
          if (field.value !== digits) field.value = digits;
        });
        // Android and iOS scroll the page to show a field over the keyboard; put it back afterwards.
        field.addEventListener('blur', () => window.scrollTo(0, 0));
        input = field;
        const go = document.createElement('button');
        go.type = 'submit';
        go.className = 'im-go';
        go.append(label('Lock it in', 2, PAL.ink));
        const form = document.createElement('form');
        form.className = 'im-form';
        form.append(field, go);
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          submitDraft();
        });
        return [timer(), question, form];
      }
      case 'answered':
        return [timer(), el('div', 'im-mid', lines('Locked in', 2, PAL.good, true), lines('Keep a straight face', 1, PAL.mist))];
      case 'vote': {
        const vote = myVote();
        const rows = ctx.players.filter((p) => p.id !== me).map((p) => playerButton(p, answerText(p.id), vote === p.id, () => send(VOTE_TAG, p.id)));
        const late = phaseAt(state, ctx.now()) === 'lastCall';
        const title = vote ? 'Voted. Tap to change' : late ? 'Vote now!' : 'Who is the imposter?';
        return [timer(), lines(title, 1, vote ? PAL.good : late ? PAL.bad : PAL.yellow), el('div', 'im-list', ...rows)];
      }
      case 'suspense':
        return [el('div', 'im-mid', lines('Look at the TV', 2, PAL.white, true))];
      case 'unmasked': {
        const got = caught(state);
        const isMe = state.setup.imposter === me;
        const [title, colour] = isMe
          ? got ? ['Busted!', PAL.bad] : ['You got away with it!', PAL.good]
          : got ? ['You got them!', PAL.good] : ['Fooled!', PAL.bad];
        return [el('div', 'im-mid', lines(title, 3, colour, true), lines(isMe ? 'You were the imposter' : `${nameOf(state.setup.imposter)} was the imposter`, 1, PAL.white))];
      }
    }
  }

  const myVote = (): string | undefined => pending.get(VOTE_TAG)?.value ?? state.votes.get(me);
  function answerText(id: string): string {
    const a = state.answers.get(id);
    return a === undefined ? 'No answer' : state.setup.kind === 'who' ? nameOf(a) : a;
  }

  function submitDraft(): void {
    const value = cleanAnswer(input?.value ?? '', state.setup.kind);
    if (value) send(ANSWER_TAG, value);
    else input?.focus();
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
    // Time is up with something typed but not sent: hand it in.
    if (scene === 'answer' && t >= ANSWER_MS && input && cleanAnswer(input.value, state.setup.kind)) submitDraft();
    for (const [tag, p] of pending) {
      const open = tag === ANSWER_TAG ? t < state.answerEnd : t < state.voteEnd;
      if (!open) pending.delete(tag);
      else if (t - p.at >= RESEND_MS) {
        p.at = t;
        ctx.send([tag, p.value]);
      }
    }
    render();
    ctx.reportProgress(state.votes.has(me) ? 1 : state.answers.has(me) ? 0.5 : 0); // the stage's bars, should its view not load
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
