// Fair Shares on the big screen: the food everyone is cutting, then everyone's halves, the closest last.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { ICON, PAL, drawCharacter, rect, text } from '../pixel';
import { SHOW_H, SHOW_W, type Who, label, leader, mountShow } from '../animals/show';
import { kitchen } from '../cooking/kitchen';
import { Board, FOODS, type Phase, splitText } from './logic';
import { bounds, cloche, crown, food, plate } from './draw';

type C = CanvasRenderingContext2D;

interface Card { x: number; y: number; w: number; h: number }

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const board = new Board(ctx.seed, ctx.players.map((p) => p.id));
  ctx.onMessage((m) => board.handle(m));
  const n = ctx.players.length;
  const phase = (): Phase => board.phaseAt(ctx.now());
  const boxes = board.foods.map(bounds);
  const who = (id: string): Who => ctx.players.find((p) => p.id === id)!;

  // The best has the right of the screen to itself; the rest share what is left.
  const big: Card = n === 1 ? { x: 92, y: 2, w: 120, h: 135 } : n <= 3 ? { x: 172, y: 2, w: 130, h: 135 } : { x: 210, y: 2, w: 92, h: 135 };
  const cards: Card[] = [];
  if (n > 1) {
    const rest = n - 1;
    const cols = rest <= 3 ? rest : rest <= 6 ? 3 : rest <= 8 ? 4 : 6;
    const rows = Math.ceil(rest / cols);
    const w = Math.floor((big.x - 2) / cols);
    const h = Math.floor(135 / rows);
    for (let i = 0; i < rest; i++) cards.push({ x: 2 + (i % cols) * w, y: 2 + Math.floor(i / cols) * h, w: w - 2, h: h - 2 });
  }
  cards.push(big);

  function card(c: C, at: Card, id: string, meal: number, up: number, best: boolean, crowned: boolean): void {
    const winner = at === big;
    rect(c, at.x, at.y, at.w, at.h, winner ? PAL.yellow : PAL.ink);
    rect(c, at.x + 1, at.y + 1, at.w - 2, at.h - 2, winner ? PAL.ink : PAL.night);
    rect(c, at.x + 2, at.y + 2, at.w - 4, at.h - 4, PAL.navy);
    const cx = at.x + Math.floor(at.w / 2);
    const top = at.y + (winner ? 12 : 2);
    label(c, who(id), cx, top + 1, at.w - 2);
    // The picture, on a pale mat so that every food stands out.
    const foot = winner ? 26 : 11;
    const edge = winner ? 3 : 1; // a small card gives its food all the width there is
    const mat: Card = { x: at.x + edge, y: top + 13, w: at.w - 2 * edge, h: at.y + at.h - foot - top - 13 };
    rect(c, mat.x, mat.y, mat.w, mat.h, PAL.snow);
    if (up < 0) {
      cloche(c, cx, mat.y + Math.floor(mat.h * 0.72), Math.min(20, Math.floor(mat.w / 2) - 5));
      return;
    }
    const box = boxes[meal]!;
    const cut = board.cut(meal, id);
    const gap = Math.min(winner ? 3 : 2, up / 70);
    const scale = Math.min((mat.w - edge - 2) / box.w, (mat.h - 6) / box.h, 2);
    food(c, board.foods[meal]!, cx - (box.w * scale) / 2, mat.y + (mat.h - box.h * scale) / 2, scale, { box, ...(cut ? { cut, gap } : {}) });
    const share = board.share(meal, id);
    const colour = share === null ? PAL.bad : best ? PAL.yellow : PAL.white;
    const split = share === null ? (at.w < 44 ? 'none' : 'no cut') : at.w < 44 ? splitText(share).replace(/ /g, '') : splitText(share);
    text(c, split, cx, at.y + at.h - (winner ? 24 : 10), { scale: winner ? 2 : 1, align: 'center', colour });
    if (winner) text(c, `+${board.points(meal, id)}`, cx, at.y + at.h - 9, { align: 'center', colour: PAL.good });
    if (crowned) crown(c, winner ? cx : at.x + at.w - 8, winner ? at.y + 4 : at.y + 14);
  }

  function cutting(c: C, p: Extract<Phase, { kind: 'cut' | 'ready' }>, now: number): void {
    const meal = p.kind === 'cut' ? p.food : 0;
    plate(c, SHOW_W / 2, 57, 56);
    food(c, board.foods[meal]!, SHOW_W / 2 - 60, -3, 1.5);
    const w = SHOW_W / n;
    ctx.players.forEach((pl, i) => {
      const x = Math.round(w * (i + 0.5));
      const done = p.kind === 'cut' && board.cut(meal, pl.id) !== null;
      rect(c, x - Math.floor(w / 2) + 1, 115, Math.floor(w) - 2, 23, done ? PAL.grassD : PAL.night);
      label(c, pl, x, 117, Math.min(70, w - 2));
      // The running total, and a tick when the cut is in.
      const total = String(board.score(pl.id, meal));
      text(c, total, x - (done ? 4 : 0), 129, { align: 'center', colour: PAL.yellow });
      if (done) text(c, ICON.tick, x + total.length * 3 + 1, 129, { align: 'center', colour: PAL.white });
    });
    if (p.kind === 'cut') {
      const left = Math.ceil((p.full - now) / 1000);
      rect(c, SHOW_W - 24, 2, 22, 19, PAL.night);
      text(c, String(left), SHOW_W - 7, 4, { scale: 2, align: 'right', colour: left <= 3 ? PAL.bad : PAL.white, shadow: true });
    }
  }

  function reveal(c: C, meal: number, since: number): void {
    const order = board.order(meal);
    const closest = board.share(meal, order.at(-1)!);
    const turned = since >= board.turnAt(n - 1);
    order.forEach((id, i) => {
      const up = since - board.turnAt(i);
      const best = turned && closest !== null && board.share(meal, id) === closest;
      card(c, cards[i]!, id, meal, up, best, best);
    });
  }

  function totals(c: C, now: number): void {
    const list = [...ctx.players].sort((a, b) => board.score(b.id) - board.score(a.id));
    const top = board.score(list[0]!.id);
    text(c, leader(ctx.players, (id) => board.score(id)) || 'Nobody cut a thing', SHOW_W / 2, 4, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
    const cols = n > 5 ? 2 : 1;
    const rows = Math.ceil(n / cols);
    const step = Math.min(20, Math.floor(100 / rows));
    const w = cols === 1 ? 120 : 130;
    list.forEach((pl, i) => {
      const left = cols === 1 ? (SHOW_W - w) / 2 : 14 + Math.floor(i / rows) * (w + 20);
      const y = 26 + (i % rows) * step;
      const mid = y + Math.floor((step - 2) / 2);
      rect(c, left, y, w, step - 2, PAL.navy);
      label(c, pl, left + 45, mid - 5, 84);
      text(c, String(board.score(pl.id)), left + w - 5, mid - 3, { align: 'right', colour: PAL.yellow });
      if (top > 0 && board.score(pl.id) === top) crown(c, left - 7, mid - 2);
    });
    const winner = list[0]!;
    if (cols === 1 && top > 0) drawCharacter(c, 48, 118, { character: winner.character as CharacterId, colour: winner.colour, view: 'front', scale: 2, anim: 'cheer', t: now });
  }

  function draw(c: C, now: number): void {
    const p = phase();
    kitchen(c, SHOW_W, SHOW_H, 100);
    if (p.kind === 'ready' || p.kind === 'cut') cutting(c, p, now);
    else if (p.kind === 'show') reveal(c, p.food, now - p.start);
    else totals(c, now);
  }

  return mountShow(container, ctx, {
    h: SHOW_H,
    debug: '__halvesStage',
    score: (id) => board.score(id),
    status: () => {
      const p = phase();
      return p.kind === 'cut' || p.kind === 'show' ? `${board.foods[p.food]!.name}: ${p.food + 1} of ${FOODS}` : p.kind === 'ready' ? 'Cut it in half' : 'All sliced!';
    },
    draw,
  });
}
