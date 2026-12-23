// Poodle Parlour on the big screen: every poodle as it is being clipped, then a parade, worst first.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { ICON, PAL, drawCharacter, rect, text } from '../pixel';
import { SHOW_H, SHOW_W, label, mountShow } from '../animals/show';
import { CUTS, GH, GW, Parlour, TRIM_MS, phaseAt } from './logic';
import { Portrait } from './draw';

type C = CanvasRenderingContext2D;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const parlour = new Parlour(ctx.seed, ctx.players.map((p) => p.id));
  const portraits = new Map(ctx.players.map((p) => [p.id, new Portrait(parlour.dogs.get(p.id)!)]));
  const who = new Map(ctx.players.map((p) => [p.id, p]));
  const n = ctx.players.length;
  const cut = CUTS[parlour.coat.style].name;
  ctx.onMessage((m) => parlour.handle(m));
  const phase = () => phaseAt(Math.max(0, ctx.now()), n);
  const percent = (id: string): string => `${Math.round(parlour.score(id) / 10)}%`;

  function wall(c: C): void {
    rect(c, 0, 0, SHOW_W, SHOW_H, PAL.skyD);
    for (let x = 0; x < SHOW_W; x += 24) rect(c, x, 0, 12, SHOW_H, PAL.sky);
    rect(c, 0, SHOW_H - 12, SHOW_W, 12, PAL.piggyD);
  }
  // Everyone at once. A big room's poodles are drawn at half size.
  function salon(c: C): void {
    const k = n <= 4 ? 1 : 0.5;
    const cols = n <= 4 ? n : Math.min(6, Math.ceil(n / (n > 6 ? 2 : 1)));
    const rows = Math.ceil(n / cols);
    const ph = GH * k;
    ctx.players.forEach((p, i) => {
      const x = (SHOW_W / cols) * ((i % cols) + 0.5);
      const y = 12 + (SHOW_H - 12) * ((Math.floor(i / cols) + 0.5) / rows);
      const top = Math.round(y - (ph + 14) / 2);
      portraits.get(p.id)!.draw(c, Math.round(x - (GW * k) / 2), top, k, p.colour);
      label(c, p, x, top + ph + 3, SHOW_W / cols - 4, PAL.ink);
    });
    const left = Math.max(0, TRIM_MS - Math.max(0, ctx.now()));
    text(c, cut, SHOW_W / 2, 1, { align: 'center', colour: PAL.ink });
    text(c, String(Math.ceil(left / 1000)), SHOW_W - 3, 1, { scale: 2, align: 'right', colour: left <= 5000 ? PAL.bad : PAL.white, shadow: true });
  }
  // The poodle that is on, its groomer beside it, and those that have been on along the side.
  function catwalk(c: C, shown: number, finale: boolean): void {
    const order = parlour.running();
    rect(c, 70, SHOW_H - 26, 164, 26, PAL.bad);
    rect(c, 74, SHOW_H - 26, 156, 26, PAL.trackD);
    order.slice(0, finale ? n - 1 : shown).forEach((id, i) => {
      const side = i % 2 ? SHOW_W - 24 : 24;
      const y = 14 + Math.floor(i / 2) * 21;
      label(c, who.get(id)!, side - (n > 7 ? 12 : 0), y - 4, n > 7 ? 13 : 46, PAL.ink);
      text(c, percent(id), n > 7 ? side - 3 : side, n > 7 ? y : y + 8, { align: n > 7 ? 'left' : 'center', colour: PAL.white, shadow: true });
    });
    const id = order[finale ? n - 1 : shown]!;
    const p = who.get(id)!;
    const since = ctx.now() - phase().start;
    const slide = finale ? 0 : Math.max(0, 1 - since / 250) * 60;
    portraits.get(id)!.draw(c, SHOW_W / 2 - GW / 2 - Math.round(slide), 34, 1, p.colour);
    drawCharacter(c, 214 - slide, SHOW_H - 16, { character: p.character as CharacterId, colour: p.colour, facing: 'left', anim: finale ? 'cheer' : 'idle', t: Math.max(0, since) });
    if (finale || since > 300) text(c, percent(id), SHOW_W / 2, 14, { scale: 2, align: 'center', shadow: true });
    text(c, finale ? `${ICON.crown} BEST IN SHOW ${ICON.crown}` : cut, SHOW_W / 2, 2, { align: 'center', colour: finale ? PAL.yellow : PAL.ink, shadow: finale });
  }

  return mountShow(container, ctx, {
    h: SHOW_H,
    debug: '__poodleStage',
    score: (id) => parlour.score(id),
    status: () => {
      const p = phase();
      return p.kind === 'trim' ? 'Clip the grey fluff' : p.kind === 'settle' ? 'Clippers down!' : p.kind === 'parade' ? `Poodle ${p.n + 1} of ${n}` : 'Best in show';
    },
    draw(c) {
      wall(c);
      const p = phase();
      if (p.kind === 'trim' || p.kind === 'settle') salon(c);
      else catwalk(c, p.kind === 'parade' ? p.n : n - 1, p.kind !== 'parade');
    },
  });
}
