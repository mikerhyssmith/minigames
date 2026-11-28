import type { MinigameContext, MinigameInstance } from '../types';
import {
  checkTap,
  generateSequence,
  LEAD_IN_MS,
  levelLength,
  levelSequence,
  progressFor,
  scoreFor,
  showState,
} from './logic';
import './style.css';

type Phase = 'ready' | 'show' | 'input' | 'over';
type NoticeKind = 'clear' | 'buzz';

// Colour AND shape per pad, so the game works without telling colours apart.
const SHAPES = [
  '<circle cx="50" cy="50" r="38"/>',
  '<polygon points="50,10 92,86 8,86"/>',
  '<rect x="14" y="14" width="72" height="72" rx="6"/>',
  '<polygon points="50,6 61,38 94,38 67,58 77,92 50,71 23,92 33,58 6,38 39,38"/>',
];

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const sequence = generateSequence(ctx.seed);

  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'mg-memory-root mg-memory-ready';
  root.innerHTML = `<div class="mg-memory-body">
    <div class="mg-memory-head">
      <div class="mg-memory-level" data-level></div>
      <div class="mg-memory-status" data-status></div>
      <div class="mg-memory-pips" data-pips></div>
    </div>
    <div class="mg-memory-grid">
      ${SHAPES.map(
        (shape, i) =>
          `<div class="mg-memory-pad mg-memory-pad-${i}" data-pad="${i}"><svg viewBox="0 0 100 100">${shape}</svg></div>`,
      ).join('')}
    </div></div>`;
  container.appendChild(root);

  const levelEl = root.querySelector<HTMLElement>('[data-level]')!;
  const statusEl = root.querySelector<HTMLElement>('[data-status]')!;
  const pipsEl = root.querySelector<HTMLElement>('[data-pips]')!;
  const padEls = Array.from(root.querySelectorAll<HTMLElement>('[data-pad]'));

  let phase: Phase = 'ready';
  let level = 1;
  let position = 0;
  let showStart = 0;
  let startAt = 0;
  let levelsCleared = 0;
  let remainingAtLastClear = 0;
  let notice: { text: string; kind: NoticeKind; until: number } | null = null;
  let litPad = -1;
  let raf = 0;

  function setPhase(p: Phase): void {
    phase = p;
    root.dataset['phase'] = p;
    root.classList.toggle('mg-memory-turn', p === 'input');
    root.classList.toggle('mg-memory-over', p === 'over');
  }

  function setStatus(text: string, kind: 'watch' | 'turn' | 'clear' | 'buzz' | 'idle'): void {
    if (statusEl.textContent === text && statusEl.dataset['kind'] === kind) return;
    statusEl.textContent = text;
    statusEl.dataset['kind'] = kind;
    statusEl.className = `mg-memory-status mg-memory-status-${kind}`;
  }

  function renderPips(): void {
    const n = levelLength(level);
    if (pipsEl.childElementCount !== n) {
      pipsEl.innerHTML = '<span class="mg-memory-pip"></span>'.repeat(n);
    }
    Array.from(pipsEl.children).forEach((pip, i) => {
      pip.classList.toggle('mg-memory-pip-done', i < position);
    });
  }

  function renderLevel(): void {
    levelEl.textContent = `Level ${level}`;
    root.dataset['level'] = String(level);
    root.dataset['length'] = String(levelLength(level));
    renderPips();
  }

  function setLit(i: number): void {
    if (i === litPad) return;
    if (litPad >= 0) padEls[litPad]!.classList.remove('mg-memory-lit');
    litPad = i;
    if (i >= 0) padEls[i]!.classList.add('mg-memory-lit');
  }

  function beginShow(now: number): void {
    setPhase('show');
    position = 0;
    showStart = now;
    renderLevel();
  }

  function tick(): void {
    raf = requestAnimationFrame(tick);
    if (phase !== 'show') return;
    const now = performance.now();
    const state = showState(level, now - showStart);
    if (state.done) {
      setLit(-1);
      setPhase('input');
      setStatus('Your turn!', 'turn');
      return;
    }
    setLit(state.lit >= 0 ? levelSequence(sequence, level)[state.lit]! : -1);
    if (notice && now < notice.until) setStatus(notice.text, notice.kind);
    else setStatus('Watch', 'watch');
  }

  function shake(): void {
    root.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-2.5cqw)' },
        { transform: 'translateX(2.5cqw)' },
        { transform: 'translateX(-1.5cqw)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 260 },
    );
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (phase !== 'input') return;
    const pad = Number((e.currentTarget as HTMLElement).dataset['pad']);
    const now = performance.now();
    const target = levelSequence(sequence, level);
    const result = checkTap(target, position, pad);
    const el = padEls[pad]!;

    if (result === 'wrong') {
      navigator.vibrate?.([30, 40, 30]);
      el.animate([{ filter: 'brightness(0.4)' }, { filter: 'none' }], { duration: 200 });
      shake();
      notice = { text: 'Oops! Again', kind: 'buzz', until: now + LEAD_IN_MS };
      setStatus(notice.text, 'buzz');
      beginShow(now);
      return;
    }

    navigator.vibrate?.(10);
    el.animate(
      [{ transform: 'translateY(5px) scale(0.97)', filter: 'brightness(1.4)' }, { transform: 'none', filter: 'none' }],
      { duration: 160 },
    );
    position++;
    if (result === 'ok') {
      renderPips();
      return;
    }

    // Level cleared.
    levelsCleared++;
    remainingAtLastClear = Math.max(0, ctx.durationMs - (now - startAt));
    ctx.reportProgress(progressFor(levelsCleared));
    renderPips();
    level++;
    notice = { text: 'Nice!', kind: 'clear', until: now + LEAD_IN_MS };
    setStatus(notice.text, 'clear');
    beginShow(now);
    // beginShow reset the pips for the new level.
  }

  const onContextMenu = (e: Event): void => e.preventDefault();
  root.addEventListener('contextmenu', onContextMenu);
  padEls.forEach((el) => el.addEventListener('pointerdown', onPointerDown));

  renderLevel();
  setStatus('Get ready...', 'idle');

  return {
    start() {
      if (phase !== 'ready') return;
      root.classList.remove('mg-memory-ready');
      startAt = performance.now();
      beginShow(startAt);
      setStatus('Watch', 'watch');
      raf = requestAnimationFrame(tick);
    },
    end() {
      if (phase !== 'over') {
        cancelAnimationFrame(raf);
        setLit(-1);
        setPhase('over');
        setStatus("Time's up!", 'idle');
      }
      return scoreFor(levelsCleared, remainingAtLastClear, ctx.durationMs);
    },
    destroy() {
      cancelAnimationFrame(raf);
      root.removeEventListener('contextmenu', onContextMenu);
      padEls.forEach((el) => el.removeEventListener('pointerdown', onPointerDown));
      container.innerHTML = '';
    },
  };
}
