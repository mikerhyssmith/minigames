import type { MinigameContext, MinigameInstance } from '../types';
import {
  generateTries,
  markerPosition,
  missFor,
  RESULT_SHOW_MS,
  TIMEOUT_MISS,
  totalWithTimeouts,
  TRIES,
  TRY_TIMEOUT_MS,
  verdict,
} from './logic';
import './style.css';

type Phase = 'ready' | 'sweep' | 'result' | 'over';

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const tries = generateTries(ctx.seed);

  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'mg-timing-root';
  root.innerHTML = `
    <div class="mg-timing-head">
      <span class="mg-timing-try" data-try></span>
      <span class="mg-timing-total">Total off: <b data-total>0</b></span>
    </div>
    <div class="mg-timing-stage">
      <div class="mg-timing-msg" data-msg></div>
      <div class="mg-timing-bar" data-bar>
        <div class="mg-timing-target" data-target></div>
        <div class="mg-timing-marker" data-marker></div>
      </div>
      <div class="mg-timing-dots" data-dots></div>
    </div>
    <div class="mg-timing-foot" data-foot></div>`;
  container.appendChild(root);

  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const tryEl = q('[data-try]');
  const totalEl = q('[data-total]');
  const msgEl = q('[data-msg]');
  const targetEl = q('[data-target]');
  const markerEl = q('[data-marker]');
  const dotsEl = q('[data-dots]');
  const footEl = q('[data-foot]');
  const dotEls: HTMLElement[] = [];
  for (let i = 0; i < TRIES; i++) {
    const d = document.createElement('div');
    d.className = 'mg-timing-dot';
    dotsEl.appendChild(d);
    dotEls.push(d);
  }

  let phase: Phase = 'ready';
  let index = 0;
  let tryStart = 0;
  let resultUntil = 0;
  let markerAt = 0;
  const misses: number[] = [];
  let finalScore: number | null = null;
  let raf = 0;

  function setPhase(p: Phase): void {
    phase = p;
    root.dataset['phase'] = p;
    root.classList.toggle('mg-timing-stopped', p === 'result' || p === 'over');
  }

  function showMessage(text: string, kind: 'good' | 'bad' | 'hint'): void {
    msgEl.textContent = text;
    msgEl.className = `mg-timing-msg mg-timing-msg-${kind}`;
  }

  function renderTry(): void {
    const t = tries[Math.min(index, TRIES - 1)]!;
    tryEl.textContent = `Try ${Math.min(index + 1, TRIES)} of ${TRIES}`;
    targetEl.style.left = `${t.center * 100}%`;
    root.dataset['target'] = t.center.toFixed(4);
    root.dataset['try'] = String(Math.min(index, TRIES - 1));
    dotEls.forEach((d, i) => {
      const done = i < misses.length;
      d.textContent = done ? String(misses[i]) : String(i + 1);
      d.classList.toggle('mg-timing-dot-done', done);
      d.classList.toggle('mg-timing-dot-now', i === index && phase !== 'over');
    });
    totalEl.textContent = String(misses.reduce((a, b) => a + b, 0));
  }

  function drawMarker(pos: number): void {
    markerAt = pos;
    markerEl.style.left = `${pos * 100}%`;
  }

  function beginTry(now: number): void {
    tryStart = now;
    setPhase('sweep');
    renderTry();
    showMessage('Tap anywhere!', 'hint');
    footEl.textContent = 'Stop the marker in the target';
  }

  function stopTry(miss: number, now: number): void {
    misses.push(miss);
    setPhase('result');
    resultUntil = now + RESULT_SHOW_MS;
    showMessage(verdict(miss), miss <= 25 ? 'good' : 'bad');
    footEl.textContent = miss >= TIMEOUT_MISS ? 'Off by 100' : `Off by ${miss}`;
    renderTry();
    ctx.reportProgress(misses.length / TRIES);
  }

  function tick(): void {
    raf = requestAnimationFrame(tick);
    const now = performance.now();
    if (phase === 'sweep') {
      const elapsed = now - tryStart;
      if (elapsed >= TRY_TIMEOUT_MS) {
        drawMarker(markerPosition(TRY_TIMEOUT_MS, tries[index]!.speed));
        stopTry(TIMEOUT_MISS, now);
      } else {
        drawMarker(markerPosition(elapsed, tries[index]!.speed));
      }
    } else if (phase === 'result' && now >= resultUntil) {
      index++;
      if (index >= TRIES) {
        finishGame();
      } else {
        beginTry(now);
      }
    }
  }

  function finishGame(): void {
    cancelAnimationFrame(raf);
    finalScore = totalWithTimeouts(misses);
    setPhase('over');
    renderTry();
    showMessage(`Total ${finalScore}`, finalScore <= 100 ? 'good' : 'hint');
    footEl.textContent = 'All five done!';
    ctx.finish(finalScore);
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (phase !== 'sweep') return;
    const now = performance.now();
    const elapsed = Math.min(now - tryStart, TRY_TIMEOUT_MS);
    const pos = markerPosition(elapsed, tries[index]!.speed);
    drawMarker(pos);
    navigator.vibrate?.(10);
    stopTry(missFor(pos, tries[index]!.center), now);
  }

  const onContextMenu = (e: Event): void => e.preventDefault();
  root.addEventListener('contextmenu', onContextMenu);
  root.addEventListener('pointerdown', onPointerDown);

  renderTry();
  drawMarker(0);
  showMessage('Get ready...', 'hint');
  footEl.textContent = 'Tap anywhere to stop the marker';

  return {
    start() {
      if (phase !== 'ready') return;
      beginTry(performance.now());
      raf = requestAnimationFrame(tick);
    },
    end() {
      if (finalScore !== null) return finalScore;
      cancelAnimationFrame(raf);
      finalScore = totalWithTimeouts(misses);
      setPhase('over');
      drawMarker(markerAt);
      renderTry();
      showMessage("Time's up!", 'bad');
      footEl.textContent = `Total ${finalScore}`;
      return finalScore;
    },
    destroy() {
      cancelAnimationFrame(raf);
      root.removeEventListener('contextmenu', onContextMenu);
      root.removeEventListener('pointerdown', onPointerDown);
      container.innerHTML = '';
    },
  };
}
