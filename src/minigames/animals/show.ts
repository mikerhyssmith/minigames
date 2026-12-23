// What the four animal games' stage views share: a pixel canvas over the whole live area, a frame loop, and
// the debug object the e2e test reads. A view draws from the synced clock and the stream alone, so a
// reloaded stage shows the same thing.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { createPixelCanvas, drawHead, rect, text, textWidth, PAL } from '../pixel';

export const SHOW_W = 304;
// Whole art pixels on a 720p or 1080p TV: the header's timer takes a little more of the height.
export const SHOW_H = 139;         // a game with ownClock
export const TIMED_H = 132;
type C = CanvasRenderingContext2D;
export type Who = { id: string; name: string; colour: string; character: string };

export interface ShowOptions {
  h: number;                                        // SHOW_H or TIMED_H
  debug: string;                                    // window[debug] while the view is up
  draw(c: C, t: number): void;
  score(id: string): number;
  lowest?: boolean;                                 // the lowest score is the best
  status(): string;
}

export function mountShow(container: HTMLElement, ctx: StageContext, o: ShowOptions): StageViewInstance {
  container.innerHTML = '';
  const px = createPixelCanvas(container, SHOW_W, o.h);
  const w = window as unknown as Record<string, unknown>;
  const standings = (): { id: string; score: number }[] =>
    ctx.players.map((p) => ({ id: p.id, score: o.score(p.id) })).sort((a, b) => (o.lowest ? a.score - b.score : b.score - a.score));
  let raf = 0;
  const frame = (): void => {
    raf = requestAnimationFrame(frame);
    px.c.globalAlpha = 1;
    rect(px.c, 0, 0, SHOW_W, o.h, PAL.night);
    o.draw(px.c, ctx.now());
    px.present();
  };
  frame();
  w[o.debug] = { standings, status: o.status };
  return {
    status: o.status,
    destroy() {
      cancelAnimationFrame(raf);
      window.__sportsStageLast = standings() as Window['__sportsStageLast']; // the e2e test compares it with the server's results
      delete w[o.debug];
      px.destroy();
      container.innerHTML = '';
    },
  };
}

// A head and as much of a name as fits `room` px (just the head if that is next to nothing), centred on cx. y: the head's top.
export function label(c: C, p: Who, cx: number, y: number, room: number, colour: string = PAL.white): void {
  const fits = Math.floor((room - 13) / 6);
  const name = fits < Math.min(3, p.name.length) ? '' : p.name.slice(0, fits); // one letter tells nobody anything
  const x = Math.round(cx - (13 + (name ? textWidth(name) : -3)) / 2);
  drawHead(c, x, y, { character: p.character as CharacterId, colour: p.colour });
  text(c, name, x + 13, y + 3, { colour });
}

// The best score on show and whose it is: "Mum leads". '' while nobody has scored.
export function leader(players: readonly Who[], score: (id: string) => number): string {
  const best = Math.max(...players.map((p) => score(p.id)));
  const at = players.filter((p) => score(p.id) === best);
  return best <= 0 ? '' : at.length === 1 ? `${at[0]!.name} leads` : `${at.length} level at the top`;
}
