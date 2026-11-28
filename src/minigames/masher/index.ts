import type { MinigameContext, MinigameInstance } from '../types';
import { applyTap, initialMasherState, nextSides, progressFor, recentRate, TARGET_TAPS } from './logic';
import type { Side } from './logic';
import './style.css';

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'mg-masher-root mg-masher-ready';
  root.innerHTML = `
    <div class="mg-masher-top">
      <div class="mg-masher-score">
        <div class="mg-masher-count" data-count>0</div>
        <div class="mg-masher-sub" data-sub>Get ready...</div>
      </div>
      <div class="mg-masher-track"><div class="mg-masher-rail">
        <div class="mg-masher-finish"></div>
        <div class="mg-masher-runner" data-runner></div>
      </div></div>
    </div>
    <div class="mg-masher-pads">
      <div class="mg-masher-pad mg-masher-left" data-side="left"><div class="mg-masher-arrow"></div>LEFT</div>
      <div class="mg-masher-pad mg-masher-right" data-side="right"><div class="mg-masher-arrow"></div>RIGHT</div>
    </div>`;
  container.appendChild(root);

  const countEl = root.querySelector<HTMLElement>('[data-count]')!;
  const subEl = root.querySelector<HTMLElement>('[data-sub]')!;
  const runnerEl = root.querySelector<HTMLElement>('[data-runner]')!;
  const pads: Record<Side, HTMLElement> = {
    left: root.querySelector<HTMLElement>('[data-side="left"]')!,
    right: root.querySelector<HTMLElement>('[data-side="right"]')!,
  };

  let state = initialMasherState();
  let running = false;
  let tapTimes: number[] = [];
  let rateTimer = 0;

  function refresh(): void {
    countEl.textContent = String(state.taps);
    runnerEl.style.left = `${progressFor(state.taps) * 100}%`;
    const next = nextSides(state);
    for (const side of ['left', 'right'] as const) {
      pads[side].classList.toggle('mg-masher-next', next.includes(side));
    }
  }

  function updateRate(): void {
    const rate = recentRate(tapTimes, performance.now());
    subEl.textContent = `${rate.toFixed(1)} taps / sec`;
  }

  function press(side: Side, valid: boolean): void {
    const pad = pads[side];
    if (valid) {
      pad.animate(
        [{ transform: 'translateY(6px) scale(0.97)', filter: 'brightness(1.3)' }, { transform: 'none', filter: 'none' }],
        { duration: 140 },
      );
      navigator.vibrate?.(10);
    } else {
      pad.animate(
        [
          { transform: 'translateX(0)' },
          { transform: 'translateX(-2.5cqw)' },
          { transform: 'translateX(2.5cqw)' },
          { transform: 'translateX(-1.5cqw)' },
          { transform: 'translateX(0)' },
        ],
        { duration: 220 },
      );
    }
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const side = (e.currentTarget as HTMLElement).dataset['side'] as Side;
    e.preventDefault();
    if (!running) return;
    const result = applyTap(state, side);
    press(side, result.valid);
    if (!result.valid) return;
    state = result.state;
    tapTimes.push(performance.now());
    refresh();
    updateRate();
    ctx.reportProgress(progressFor(state.taps));
  }

  const onContextMenu = (e: Event): void => e.preventDefault();
  root.addEventListener('contextmenu', onContextMenu);
  pads.left.addEventListener('pointerdown', onPointerDown);
  pads.right.addEventListener('pointerdown', onPointerDown);
  refresh();

  return {
    start() {
      if (running || root.classList.contains('mg-masher-over')) return;
      running = true;
      root.classList.remove('mg-masher-ready');
      subEl.textContent = 'Go! Left, right, left...';
      rateTimer = window.setInterval(updateRate, 250);
    },
    end() {
      if (running) {
        running = false;
        window.clearInterval(rateTimer);
        root.classList.add('mg-masher-over');
        subEl.textContent = state.taps >= TARGET_TAPS ? 'Wow, finish line!' : 'Time!';
      }
      return state.taps;
    },
    destroy() {
      running = false;
      window.clearInterval(rateTimer);
      root.removeEventListener('contextmenu', onContextMenu);
      pads.left.removeEventListener('pointerdown', onPointerDown);
      pads.right.removeEventListener('pointerdown', onPointerDown);
      tapTimes = [];
      container.innerHTML = '';
    },
  };
}
