// What the quiz games' stage views share: a pixel canvas over the whole live screen, the header with the
// question, the announcer, and the debug object. A game supplies the picture for each phase. Everything comes
// from the show and ctx.now(), so a reloaded stage shows the same thing.
import type { MinigamePlayer, SpokenLine, StageContext, StageViewInstance } from '../types';
import { ICON, PAL, bar, text } from '../pixel';
import { HEAD, boxed, head } from './draw';
import type { Phase, QuizShow } from './show';
import { type Theme, THEME_TITLE } from './themes';
import { fit } from './wrap';

type C = CanvasRenderingContext2D;
const FRESH_MS = 1500;

export interface QuizStageDebug {
  phase(): Phase;
  standings(): { id: string; score: number }[];
  status(): string;
  show: QuizShow;
}
declare global {
  interface Window {
    __quizStage?: QuizStageDebug;
  }
}

export interface Screen { c: C; W: number; H: number; unit: number } // art px; unit: device px per art px

export interface QuizStageOptions {
  theme(q: number): Theme;
  question(q: number): string;
  // Below the question, from y down.
  draw(s: Screen, p: Extract<Phase, { kind: 'ask' | 'reveal' }>, y: number, now: number): void;
  // Lines for the announcer: each once, when its moment comes.
  lines?(p: Extract<Phase, { kind: 'reveal' }>): { at: number; line: SpokenLine }[];
}

export function mountQuizStage(container: HTMLElement, ctx: StageContext, show: QuizShow, opts: QuizStageOptions): StageViewInstance {
  const off = ctx.onMessage((m) => show.handle(m));
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  container.innerHTML = '';
  container.appendChild(canvas);
  const s: Screen = { c: canvas.getContext('2d')!, W: 304, H: 164, unit: 1 };
  const measure = (): void => {
    const box = container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(box.width * dpr));
    canvas.height = Math.max(1, Math.round(box.height * dpr));
    s.unit = Math.max(1, Math.round(canvas.width / 304));
    s.W = Math.floor(canvas.width / s.unit);
    s.H = Math.floor(canvas.height / s.unit);
  };
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(container);

  const said = new Set<string>();
  function say(key: string, at: number, now: number, line: SpokenLine): void {
    if (now < at || said.has(key)) return;
    said.add(key);
    if (now - at <= FRESH_MS) ctx.say?.(line);
  }

  // Theme, which question, time and the question itself. Returns where the picture may begin.
  function header(p: Extract<Phase, { kind: 'ask' | 'reveal' }>, now: number): number {
    const { c, W } = s;
    text(c, THEME_TITLE[opts.theme(p.q)].toUpperCase(), 2, 3, { colour: PAL.yellow });
    text(c, `${p.q + 1} of ${show.count}`, W / 2, 3, { align: 'center', colour: PAL.mist });
    if (p.kind === 'ask') {
      const left = p.full - now;
      const secs = Math.max(0, Math.ceil(left / 1000));
      const hot = secs <= 4;
      text(c, String(secs), W - 2, 0, { scale: 2, align: 'right', colour: hot ? PAL.bad : PAL.white, shadow: true });
      bar(c, 2, 15, W - 4, 4, left / (p.full - p.start), hot ? PAL.bad : PAL.yellow);
    }
    const q = opts.question(p.q);
    const h = fit(q, W - 8, 54).lines.length * 18;
    boxed(c, q, { x: 4, y: 21, w: W - 8, h });
    return 21 + h + 3;
  }

  // The last question is done: everyone, in no order. Who won is the reveal's to tell.
  function curtain(): void {
    const { c, W, H } = s;
    text(c, "THAT'S IT!", W / 2, 30, { scale: 3, align: 'center', colour: PAL.yellow, shadow: true });
    const cols = Math.min(6, ctx.players.length);
    ctx.players.forEach((p, i) => {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, ctx.players.length - row * cols);
      head(c, p, W / 2 + ((i % cols) - (inRow - 1) / 2) * 34 - 10, H / 2 - 4 + row * 32, 2);
    });
  }

  const standings = (): { id: string; score: number }[] =>
    show.ids.map((id) => ({ id, score: show.score(id) })).sort((a, b) => b.score - a.score);
  function status(): string {
    const p = show.phaseAt(ctx.now());
    return p.kind === 'over' ? 'All done' : `Question ${p.q + 1} of ${show.count}`;
  }

  let raf = 0;
  const frame = (): void => {
    raf = requestAnimationFrame(frame);
    const { c, unit, W, H } = s;
    c.setTransform(unit, 0, 0, unit, 0, 0);
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, W + 1, H + 1);
    const now = ctx.now();
    if (now < 0) return;
    const p = show.phaseAt(now);
    if (p.kind === 'over') return curtain();
    opts.draw(s, p, header(p, now), now);
    if (p.kind === 'ask') say(`q${p.q}`, p.start, now, { say: [opts.question(p.q)] });
    else opts.lines?.(p).forEach((l, i) => say(`a${p.q}.${i}`, l.at, now, l.line));
  };
  frame();
  window.__quizStage = { phase: () => show.phaseAt(ctx.now()), standings, status, show };

  return {
    status,
    destroy() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      off();
      window.__sportsStageLast = standings(); // the e2e test compares it with the server's results
      delete window.__quizStage;
      container.innerHTML = '';
    },
  };
}

// Everyone in the round along a row, a tick by those who are in.
export function whoIsIn(s: Screen, players: readonly MinigamePlayer[], isIn: (id: string) => boolean, y: number): void {
  const step = Math.min(30, (s.W - 4) / players.length);
  const x0 = (s.W - step * players.length) / 2;
  players.forEach((p, i) => {
    const x = Math.round(x0 + i * step + (step - HEAD - 7) / 2);
    head(s.c, p, x, y);
    text(s.c, isIn(p.id) ? ICON.tick : '.', x + HEAD + 1, y + 1, { colour: isIn(p.id) ? PAL.good : PAL.lavender });
  });
}
