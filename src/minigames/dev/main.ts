import '../../shared/theme.css';
import './dev.css';
import { PLAYER_COLOURS } from '../../shared/constants';
import { CHARACTER_IDS } from '../../shared/characters';
import { MINIGAMES, formatScore } from '../meta';
import { loaders } from '../index';
import { stageViews } from '../stage-views';
import type { MinigameInstance, MinigamePlayer, StageViewInstance } from '../types';
import { createDevRelay, type DevRelay } from './relay';
import { startStep, type DevStepApi, type StepHandle } from './step';

// Dev-only page: /dev-games.html?game=masher&seed=123[&countdown=3][&bare=1][&players=4]
//   bare=1     hides the controls and fills the viewport with the game.
//   players=N  (1..12) how many fake players the game gets; you are the first.
// Split screen, for games that talk to each other (docs: README, "Game channel"):
//   split=1    one copy of the game per player, side by side, joined by an in-page
//              relay that follows the room server's channel rules.
//   stage=1    also mount the game's stage view (if it has one) beside them.
//   lag=80     add this many ms of network delay to every delivery.
// Step mode, for a critic playing from screenshots (README, "Minigame dev harness"):
//   step=1     a virtual clock that moves only when window.__devStep.advance(ms) is called: the intro
//              card (6 s), the game in its ready state under the countdown (4 s), play, done. Not with split=1.
interface DevWindow extends Window {
  __state?: 'idle' | 'countdown' | 'playing' | 'done';
  __lastScore?: number | null;
  __lastProgress?: number;
  __finishCalled?: boolean;
  __game?: MinigameInstance | null;
  // Split-screen state for scripted checks: one entry per player.
  __devStep?: DevStepApi;
  __split?: { slots: { player: MinigamePlayer; instance: MinigameInstance | null; score: number | null; finishedEarly: boolean }[]; relay: DevRelay | null };
}
const w = window as DevWindow;

const params = new URLSearchParams(location.search);
const ids = Object.keys(MINIGAMES);
let gameId = params.get('game') ?? ids[0]!;
if (!MINIGAMES[gameId]) gameId = ids[0]!;
let seed = Number(params.get('seed') ?? 1);
if (!Number.isFinite(seed)) seed = 1;
const countdownSeconds = Number(params.get('countdown') ?? 3);
const bare = params.get('bare') === '1';
const split = params.get('split') === '1';
const stepMode = params.get('step') === '1';
const withStage = params.get('stage') === '1';
const lagMs = Math.max(0, Number(params.get('lag') ?? 0) || 0);
const FAKE_NAMES = ['Ava', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus', 'Hana', 'Ivy', 'Jon', 'Kit', 'Lea'];
const FAKE_PLAYERS: MinigamePlayer[] = FAKE_NAMES.map((name, i) => ({
  id: `p${i + 1}`,
  name,
  colour: PLAYER_COLOURS[i]!,
  character: CHARACTER_IDS[i]!,
}));
const playerCount = Math.min(12, Math.max(1, Math.round(Number(params.get('players') ?? 1)) || 1));
const players = FAKE_PLAYERS.slice(0, playerCount);

const app = document.getElementById('dev-app')!;
if (stepMode && split) {
  app.innerHTML = '<p class="dev-error">step=1 cannot be combined with split=1: step mode plays one phone on a virtual clock.</p>';
  throw new Error('step=1 and split=1 together');
}
if (bare) app.classList.add('dev-bare');
if (split) app.classList.add('dev-split-mode');
app.style.setProperty('--slots', String(playerCount));
app.innerHTML = `
  <div class="dev-bar" ${bare ? 'hidden' : ''}>
    <select data-game>${ids.map((id) => `<option value="${id}">${MINIGAMES[id]!.title}</option>`).join('')}</select>
    <label>Seed <input data-seed type="number" /></label>
    <button data-play>Play again</button>
    <span class="dev-info" data-info></span>
  </div>
  <div class="dev-stage">${
    split
      ? `<div class="dev-split" data-split>${players
          .map(
            (p) => `<div class="dev-slot" data-slot="${p.id}">
              <div class="dev-who"><i style="background:${p.colour}"></i><b>${p.name}</b><span data-score></span></div>
              <div class="dev-frame"><div class="dev-game" data-game-box></div></div>
            </div>`,
          )
          .join('')}${withStage ? '<div class="dev-stagebox" data-stagebox></div>' : ''}</div>`
      : '<div class="dev-frame" data-frame><div class="dev-game" data-game-box></div></div>'
  }</div>`;
const gameSel = app.querySelector<HTMLSelectElement>('[data-game]')!;
const seedInput = app.querySelector<HTMLInputElement>('[data-seed]')!;
const playBtn = app.querySelector<HTMLButtonElement>('[data-play]')!;
const infoEl = app.querySelector<HTMLElement>('[data-info]')!;
gameSel.value = gameId;
seedInput.value = String(seed);

interface Slot {
  player: MinigamePlayer;
  frame: HTMLElement;
  box: HTMLElement;
  scoreEl: HTMLElement | null;
  instance: MinigameInstance | null;
  score: number | null;
  finishedEarly: boolean;
}
const slots: Slot[] = split
  ? players.map((player) => {
      const root = app.querySelector<HTMLElement>(`[data-slot="${player.id}"]`)!;
      return {
        player,
        frame: root.querySelector<HTMLElement>('.dev-frame')!,
        box: root.querySelector<HTMLElement>('[data-game-box]')!,
        scoreEl: root.querySelector<HTMLElement>('[data-score]'),
        instance: null,
        score: null,
        finishedEarly: false,
      };
    })
  : [
      {
        player: players[0]!,
        frame: app.querySelector<HTMLElement>('[data-frame]')!,
        box: app.querySelector<HTMLElement>('[data-game-box]')!,
        scoreEl: null,
        instance: null,
        score: null,
        finishedEarly: false,
      },
    ];
const stageBox = app.querySelector<HTMLElement>('[data-stagebox]');

let timers: number[] = [];
let stageView: StageViewInstance | null = null;
let relay: DevRelay | null = null;
let runToken = 0;
let stepHandle: StepHandle | null = null;

function setInfo(html: string): void {
  infoEl.innerHTML = html;
}

async function run(): Promise<void> {
  const token = ++runToken;
  timers.forEach((t) => window.clearTimeout(t));
  timers = [];
  for (const s of slots) {
    s.instance?.destroy();
    s.instance = null;
    s.score = null;
    s.finishedEarly = false;
    s.frame.querySelector('.dev-countdown')?.remove();
    if (s.scoreEl) s.scoreEl.textContent = '';
  }
  stageView?.destroy();
  stageView = null;
  relay?.close();
  relay = null;
  stepHandle?.destroy();
  stepHandle = null;
  delete w.__devStep;

  gameId = gameSel.value;
  seed = Number(seedInput.value) || 0;
  const meta = MINIGAMES[gameId]!;
  const url = new URL(location.href);
  url.searchParams.set('game', gameId);
  url.searchParams.set('seed', String(seed));
  history.replaceState(null, '', url);

  w.__state = 'countdown';
  w.__lastScore = null;
  w.__lastProgress = 0;
  w.__finishCalled = false;
  w.__game = null;
  w.__split = { slots, relay: null };
  setInfo(`${meta.icon} ${meta.title}: ${meta.instruction}`);

  const mod = await loaders[gameId]!();
  const stageMod = withStage && stageViews[gameId] ? await stageViews[gameId]!() : null;
  if (token !== runToken) return;
  if (stepMode) {
    const handle = startStep({
      meta,
      seed,
      players,
      module: mod,
      frame: slots[0]!.frame,
      box: slots[0]!.box,
      setInfo,
      setState: (state) => (w.__state = state),
      onProgress: (value) => (w.__lastProgress = value),
      onScore(score, early) {
        slots[0]!.score = score;
        w.__lastScore = score;
        w.__finishCalled = early;
        setInfo(
          `<b>${meta.title}</b> final: <b>${formatScore(gameId, score)}</b> (raw ${score}) &middot; progress ${Math.round((w.__lastProgress ?? 0) * 100)}%` +
            (early ? ' &middot; finished early' : ' &middot; time-up'),
        );
      },
    });
    stepHandle = handle;
    w.__game = null;
    w.__split.relay = handle.relay;
    w.__devStep = handle.api;
    return;
  }
  if (stageBox) stageBox.hidden = !stageMod;

  const roundPlayers = slots.map((s) => s.player);
  const countdownMs = Math.max(0, Math.round(countdownSeconds)) * 1000;
  const goAt = Date.now() + countdownMs;
  relay = createDevRelay({ players: roundPlayers, durationMs: meta.durationMs, lagMs });
  relay.open(goAt);
  w.__split.relay = relay;

  let remaining = slots.length;
  const finalizeSlot = (s: Slot, score: number, early: boolean): void => {
    if (s.score !== null) return;
    s.score = score;
    s.finishedEarly = early;
    if (s.scoreEl) s.scoreEl.textContent = formatScore(gameId, score);
    if (slots.length === 1) {
      w.__lastScore = score;
      w.__finishCalled = early;
      setInfo(
        `<b>${meta.title}</b> final: <b>${formatScore(gameId, score)}</b> (raw ${score}) &middot; progress ${Math.round((w.__lastProgress ?? 0) * 100)}%` +
          (early ? ' &middot; finished early' : ' &middot; time-up'),
      );
    }
    if (--remaining === 0) w.__state = 'done';
  };

  slots.forEach((s, i) => {
    s.instance = mod.mount(s.box, {
      seed,
      durationMs: meta.durationMs,
      me: s.player,
      players: split ? roundPlayers : players,
      now: () => Date.now() - goAt,
      reportProgress(value) {
        if (i === 0) {
          w.__lastProgress = value;
          if (slots.length === 1 && s.score === null) setInfo(`${meta.icon} ${meta.title} &middot; progress ${Math.round(value * 100)}%`);
        }
      },
      finish(score) {
        finalizeSlot(s, score, true);
      },
      ...relay!.playerContext(s.player.id),
    });
  });
  w.__game = slots[0]!.instance;

  if (stageMod && stageBox) {
    stageView = stageMod.mountStage(stageBox, {
      seed,
      durationMs: meta.durationMs,
      players: roundPlayers,
      ...relay.stageContext(),
    });
  }

  const go = (): void => {
    for (const s of slots) s.frame.querySelector('.dev-countdown')?.remove();
    w.__state = 'playing';
    for (const s of slots) s.instance!.start();
    timers.push(
      window.setTimeout(() => {
        for (const s of slots) if (s.score === null) finalizeSlot(s, s.instance!.end(), false);
      }, meta.durationMs),
    );
    if (split) {
      const stats = window.setInterval(() => {
        const st = relay?.stats();
        const header = stageView?.status?.(); // what the stage's header would say
        if (st) setInfo(`${meta.icon} ${meta.title} &middot; relay: ${st.accepted} accepted, ${st.dropped} dropped${lagMs ? ` &middot; lag ${lagMs} ms` : ''}${header ? ` &middot; stage header: ${header}` : ''}`);
        if (w.__state === 'done') window.clearInterval(stats);
      }, 500);
      timers.push(stats);
    }
  };

  let n = Math.ceil(countdownMs / 1000);
  if (n === 0) return go();
  const overlays = slots.map((s) => {
    const o = document.createElement('div');
    o.className = 'dev-countdown';
    s.frame.appendChild(o);
    return o;
  });
  const step = (): void => {
    if (n === 0) return go();
    for (const o of overlays) o.textContent = String(n);
    n--;
    timers.push(window.setTimeout(step, Math.max(0, goAt - n * 1000 - Date.now())));
  };
  step();
}

playBtn.addEventListener('click', () => void run());
gameSel.addEventListener('change', () => void run());
void run();
