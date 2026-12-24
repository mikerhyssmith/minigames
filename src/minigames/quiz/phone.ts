// The quiz games' phone side, as far as it is the same: the mount, the debug object, before go and after the
// last question. A game supplies its screen and its touches, in art px.
import type { MinigameContext, MinigameInstance } from '../types';
import { type Kit, type Point, mountGame } from '../kit';
import { type Rect, hero } from './draw';
import type { Phase, QuizShow } from './show';

export interface QuizDebug {
  game: string;
  phase(): Phase;
  show: QuizShow;
  spots(): Rect[]; // where to touch now, in logical units (360 x 640): what they are is the game's business
  rivals(): string[];
}
declare global {
  interface Window {
    __quiz?: QuizDebug;
  }
}

export interface QuizScreen {
  draw(c: CanvasRenderingContext2D, p: Extract<Phase, { kind: 'ask' | 'reveal' }>, now: number): void;
  press(at: Point, p: Phase, now: number): void;
  drag?(at: Point, p: Phase, now: number): void;
  release?(p: Phase, now: number): void;
  tick?(p: Phase, now: number): void;
  spots(p: Phase): Rect[];
  closing(): { title: string; cheer: boolean };
}

export const OPENING_MS = 250; // a tap meant for the last screen is not an answer to a question that has just come up

export function mountQuiz(id: string, container: HTMLElement, ctx: MinigameContext, show: QuizShow, build: (kit: Kit) => QuizScreen): MinigameInstance {
  const now = (): number => ctx.now();
  const toArt = (p: Point): Point => ({ x: p.x / 2, y: p.y / 2 });
  const game = mountGame(
    container,
    ctx,
    (kit) => {
      kit.onMessage((m) => show.handle(m));
      const screen = build(kit);
      kit.input({
        hold(down, at) {
          const p = show.phaseAt(now());
          if (down) screen.press(toArt(at), p, now());
          else screen.release?.(p, now());
        },
        drag(_dx, _dy, at) {
          screen.drag?.(toArt(at), show.phaseAt(now()), now());
        },
      });
      window.__quiz = {
        game: id,
        phase: () => show.phaseAt(now()),
        show,
        spots: () => screen.spots(show.phaseAt(now())).map((r) => ({ x: r.x * 2, y: r.y * 2, w: r.w * 2, h: r.h * 2 })),
        rivals: () => ctx.players.filter((p) => p.id !== ctx.me.id).map((p) => p.id),
      };
      return {
        update() {
          const p = show.phaseAt(now());
          screen.tick?.(p, now());
          kit.progress((p.q + (p.kind === 'ask' ? 0 : 1)) / show.count);
          if (p.kind === 'over') kit.finish(show.score(ctx.me.id));
        },
        draw(c, f) {
          const p = show.phaseAt(now());
          if (f.phase === 'ready') hero(c, ctx.me, f.readyMs, '', '', false);
          else if (p.kind === 'over') {
            const { title, cheer } = screen.closing();
            hero(c, ctx.me, now(), title, '', cheer);
          } else screen.draw(c, p, now());
        },
        score: () => show.score(ctx.me.id),
      };
    },
    { pixel: true, calm: true },
  );
  return {
    ...game,
    destroy() {
      delete window.__quiz;
      game.destroy();
    },
  };
}
