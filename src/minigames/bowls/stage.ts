// Feeding Time on the big screen: the bowls, who has picked, and then who ran where.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { ICON, PAL, drawCharacter, rect, text } from '../pixel';
import { SHOW_H, SHOW_W, label, leader, mountShow } from '../animals/show';
import { Kennel, MEALS, type Phase, RUN_MS } from './logic';
import { bowl, fight } from './draw';

type C = CanvasRenderingContext2D;

const BOWL_Y = 52;
const HOME_Y = 122;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const kennel = new Kennel(ctx.seed, ctx.players.map((p) => p.id));
  ctx.onMessage((m) => kennel.handle(m));
  const n = ctx.players.length;
  const bowls = kennel.meals[0]!.length;
  const small = n > 7;
  const bowlX = (i: number): number => Math.round((SHOW_W / bowls) * (i + 0.5));
  const homeX = (i: number): number => Math.round((SHOW_W / n) * (i + 0.5));
  const phase = (): Phase => kennel.phaseAt(ctx.now());
  // Points as far as they have been shown.
  const shown = (id: string): number => {
    const p = phase();
    return p.kind === 'ready' ? 0 : p.kind === 'pick' ? kennel.score(id, p.meal) : p.kind === 'show' ? kennel.score(id, p.meal + (ctx.now() - p.start > RUN_MS + 300 ? 1 : 0)) : kennel.score(id);
  };

  function yard(c: C): void {
    rect(c, 0, 0, SHOW_W, SHOW_H, PAL.grassD);
    for (let i = 0; i < 90; i++) rect(c, (i * 97) % SHOW_W, (i * 53) % SHOW_H, 2, 1, PAL.grass);
    for (let x = 0; x < SHOW_W; x += 10) {
      rect(c, x, 0, 8, 16, PAL.wood);
      rect(c, x + 7, 0, 1, 16, PAL.woodD);
    }
    rect(c, 0, 16, SHOW_W, 1, PAL.ink);
  }

  function draw(c: C, now: number): void {
    const p = phase();
    yard(c);
    const meal = p.kind === 'pick' || p.kind === 'show' ? p.meal : p.kind === 'ready' ? 0 : -1;
    const since = p.kind === 'show' ? now - p.start : 0;
    const there = p.kind === 'show' && since > RUN_MS;
    if (meal >= 0) {
      kennel.meals[meal]!.forEach((value, i) => {
        bowl(c, bowlX(i), BOWL_Y, value, there && kennel.at(meal, i).length === 1 && since > RUN_MS + 900);
        if (!there) text(c, String(value), bowlX(i), BOWL_Y + 3, { scale: 2, align: 'center', shadow: true });
      });
    }
    ctx.players.forEach((pl, i) => {
      const pick = meal >= 0 && p.kind === 'show' ? kennel.pick(meal, pl.id) : null;
      let x = homeX(i);
      let y = HOME_Y;
      const at = pick === null ? [] : kennel.at(meal, pick);
      if (pick !== null) {
        const k = Math.min(1, since / RUN_MS);
        const seat = (at.indexOf(pl.id) - (at.length - 1) / 2) * 7;
        x += (bowlX(pick) + seat - x) * k;
        y += (BOWL_Y + (small ? 18 : 32) - y) * k;
      }
      if (there && at.length > 1) return; // in the cloud
      const out = p.kind === 'result' || p.kind === 'over';
      const best = out && shown(pl.id) === Math.max(...kennel.ids.map(shown));
      drawCharacter(c, x, y, {
        character: pl.character as CharacterId, colour: pl.colour, size: small ? 'far' : 'normal',
        view: pick !== null && !there ? 'back' : 'front',
        anim: pick !== null && !there ? 'run' : (there && at.length === 1) || best ? 'cheer' : p.kind === 'show' && pick === null ? 'slump' : 'idle', t: now,
      });
      if (p.kind === 'pick' && kennel.pick(meal, pl.id) !== null) text(c, ICON.tick, x, y - (small ? 24 : 40), { align: 'center', colour: PAL.good, shadow: true });
      if (there && at.length === 1) text(c, `+${kennel.won(meal, pl.id)}`, Math.min(x + 12, SHOW_W - 38), BOWL_Y + 4, { scale: 2, colour: PAL.yellow, shadow: true });
    });
    if (there) {
      kennel.meals[meal]!.forEach((_, i) => {
        const at = kennel.at(meal, i);
        if (at.length < 2) return;
        fight(c, bowlX(i), BOWL_Y + 6, 14 + Math.min(4, at.length), now, ctx.players.filter((pl) => at.includes(pl.id)));
        // Who is in there.
        at.forEach((id, j) => label(c, ctx.players.find((pl) => pl.id === id)!, bowlX(i) + ((j % 3) - (Math.min(3, at.length) - 1) / 2) * 13, BOWL_Y + 28 + Math.floor(j / 3) * 13, 13));
      });
    }
    ctx.players.forEach((pl, i) => {
      const w = SHOW_W / n;
      label(c, pl, homeX(i) - 7, HOME_Y + 3, w - 15);
      text(c, String(shown(pl.id)), homeX(i) + w / 2 - 2, HOME_Y + 6, { align: 'right', colour: PAL.yellow, shadow: true });
    });
    if (p.kind === 'pick') {
      const left = Math.ceil((p.full - now) / 1000);
      rect(c, SHOW_W - 22, 0, 22, 19, PAL.night);
      text(c, String(left), SHOW_W - 5, 2, { scale: 2, align: 'right', colour: left <= 3 ? PAL.bad : PAL.white, shadow: true });
    }
    if (p.kind === 'result' || p.kind === 'over') text(c, leader(ctx.players, shown).replace('leads', 'is full!') || 'Nobody ate', SHOW_W / 2, 40, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
  }

  return mountShow(container, ctx, {
    h: SHOW_H,
    debug: '__bowlsStage',
    score: (id) => kennel.score(id),
    status: () => {
      const p = phase();
      return p.kind === 'pick' || p.kind === 'show' ? `Meal ${p.meal + 1} of ${MEALS}` : p.kind === 'ready' ? 'Pick a bowl' : 'All gone!';
    },
    draw,
  });
}
