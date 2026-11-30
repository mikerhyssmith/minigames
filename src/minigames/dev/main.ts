import '../../shared/theme.css';
import './dev.css';
import { PLAYER_COLOURS } from '../../shared/constants';
import { MINIGAMES, formatScore } from '../meta';
import { loaders } from '../index';
import type { MinigameInstance, MinigamePlayer } from '../types';

// Dev-only page: /dev-games.html?game=masher&seed=123[&countdown=3][&bare=1][&players=4]
// bare=1 hides the controls and fills the viewport with the game.
// players=N (1..8) sets how many fake players the game gets; you are the first.
interface DevWindow extends Window {
  __state?: 'idle' | 'countdown' | 'playing' | 'done';
  __lastScore?: number | null;
  __lastProgress?: number;
  __finishCalled?: boolean;
  __game?: MinigameInstance | null;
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
const FAKE_NAMES = ['Ava', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus', 'Hana'];
const FAKE_PLAYERS: MinigamePlayer[] = FAKE_NAMES.map((name, i) => ({
  id: `p${i + 1}`,
  name,
  colour: PLAYER_COLOURS[i]!,
}));
const playerCount = Math.min(8, Math.max(1, Math.round(Number(params.get('players') ?? 1)) || 1));
const players = FAKE_PLAYERS.slice(0, playerCount);

const app = document.getElementById('dev-app')!;
if (bare) app.classList.add('dev-bare');
app.innerHTML = `
  <div class="dev-bar" ${bare ? 'hidden' : ''}>
    <select data-game>${ids.map((id) => `<option value="${id}">${MINIGAMES[id]!.title}</option>`).join('')}</select>
    <label>Seed <input data-seed type="number" /></label>
    <button data-play>Play again</button>
    <span class="dev-info" data-info></span>
  </div>
  <div class="dev-stage"><div class="dev-frame" data-frame><div class="dev-game" data-game-box></div></div></div>`;
const gameSel = app.querySelector<HTMLSelectElement>('[data-game]')!;
const seedInput = app.querySelector<HTMLInputElement>('[data-seed]')!;
const playBtn = app.querySelector<HTMLButtonElement>('[data-play]')!;
const infoEl = app.querySelector<HTMLElement>('[data-info]')!;
const frame = app.querySelector<HTMLElement>('[data-frame]')!;
const box = app.querySelector<HTMLElement>('[data-game-box]')!;
gameSel.value = gameId;
seedInput.value = String(seed);

let timers: number[] = [];
let instance: MinigameInstance | null = null;
let runToken = 0;

function setInfo(html: string): void {
  infoEl.innerHTML = html;
}

async function run(): Promise<void> {
  const token = ++runToken;
  timers.forEach((t) => window.clearTimeout(t));
  timers = [];
  instance?.destroy();
  instance = null;
  frame.querySelector('.dev-countdown')?.remove();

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
  setInfo(`${meta.icon} ${meta.title}: ${meta.instruction}`);

  const mod = await loaders[gameId]!();
  if (token !== runToken) return;

  let finished = false;
  const finalize = (score: number): void => {
    finished = true;
    w.__lastScore = score;
    w.__state = 'done';
    setInfo(
      `<b>${meta.title}</b> final: <b>${formatScore(gameId, score)}</b> (raw ${score}) &middot; progress ${Math.round((w.__lastProgress ?? 0) * 100)}%` +
        (w.__finishCalled ? ' &middot; finished early' : ' &middot; time-up'),
    );
  };

  instance = mod.mount(box, {
    seed,
    durationMs: meta.durationMs,
    me: players[0]!,
    players,
    reportProgress(value) {
      w.__lastProgress = value;
      if (!finished) setInfo(`${meta.icon} ${meta.title} &middot; progress ${Math.round(value * 100)}%`);
    },
    send() {},
    onMessage: () => () => {},
    finish(score) {
      if (finished) return;
      w.__finishCalled = true;
      timers.forEach((t) => window.clearTimeout(t));
      finalize(score);
    },
  });
  w.__game = instance;

  const go = (): void => {
    frame.querySelector('.dev-countdown')?.remove();
    w.__state = 'playing';
    instance!.start();
    timers.push(
      window.setTimeout(() => {
        if (finished) return;
        finalize(instance!.end());
      }, meta.durationMs),
    );
  };

  let n = Math.max(0, Math.round(countdownSeconds));
  if (n === 0) return go();
  const overlay = document.createElement('div');
  overlay.className = 'dev-countdown';
  frame.appendChild(overlay);
  const step = (): void => {
    if (n === 0) return go();
    overlay.textContent = String(n--);
    timers.push(window.setTimeout(step, 1000));
  };
  step();
}

playBtn.addEventListener('click', () => void run());
gameSel.addEventListener('change', () => void run());
void run();
