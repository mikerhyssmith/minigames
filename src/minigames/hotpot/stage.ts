// Hot Pot on the big screen: the cauldron and its thermometer, who has picked, the chillies going in, and then
// what each one added.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { ICON, PAL, circle, drawCharacter, rect, text } from '../pixel';
import { SHOW_H, SHOW_W, label, leader, mountShow } from '../animals/show';
import { Cauldron, FALL_MS, MOST, POTS, type Phase, boilAt, landsAt, namesAt, totalsAt } from './logic';
import { boilOver, cauldron, chilli, moonWindow, night, puff, soupColours } from './draw';

type C = CanvasRenderingContext2D;

const POT_X = 136;
const RIM = 43;
const POT_W = 96;
const HOME_Y = 123;
const GLASS_X = 214; // "MAX 54" has to fit beside it
const GLASS_TOP = 24;
const GLASS_FOOT = 84;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const pot = new Cauldron(ctx.seed, ctx.players.map((p) => p.id));
  ctx.onMessage((m) => pot.handle(m));
  const n = ctx.players.length;
  const small = n > 7;
  const room = SHOW_W / n;
  const homeX = (i: number): number => Math.round(room * (i + 0.5));
  const phase = (): Phase => pot.phaseAt(ctx.now());
  // Points as far as they have been shown.
  const shown = (id: string): number => {
    const p = phase();
    if (p.kind === 'ready') return 0;
    if (p.kind === 'pick') return pot.score(id, p.pot);
    if (p.kind === 'show') return pot.score(id, p.pot + (ctx.now() - p.start >= totalsAt(pot.outcome(p.pot).total) ? 1 : 0));
    return pot.score(id);
  };

  // The thermometer holds as much as everyone adding the most; the yellow mark is what the pot can take.
  function thermometer(c: C, count: number, limit: number, boiled: boolean): void {
    const tall = GLASS_FOOT - GLASS_TOP;
    const at = (chillies: number): number => Math.round(GLASS_FOOT - (tall * chillies) / (n * MOST));
    rect(c, GLASS_X - 6, GLASS_TOP - 3, 12, tall + 6, PAL.ink);
    rect(c, GLASS_X - 5, GLASS_TOP - 2, 10, tall + 4, PAL.snow);
    const [fill] = soupColours(Math.max(0.5, count / limit));
    rect(c, GLASS_X - 3, at(count), 6, GLASS_FOOT - at(count) + 6, fill);
    for (let y = GLASS_TOP + 4; y < GLASS_FOOT - 2; y += 6) rect(c, GLASS_X - 5, y, 3, 1, PAL.silver);
    circle(c, GLASS_X, GLASS_FOOT + 9, 9, PAL.ink);
    circle(c, GLASS_X, GLASS_FOOT + 9, 7, fill);
    rect(c, GLASS_X - 4, GLASS_FOOT + 5, 2, 2, PAL.white);
    const y = at(limit);
    rect(c, GLASS_X - 9, y - 1, 18, 3, PAL.ink);
    rect(c, GLASS_X - 8, y, 16, 1, PAL.yellow);
    for (let i = 0; i < 4; i++) rect(c, GLASS_X + 9 + i, y - i, 1, i * 2 + 1, PAL.yellow);
    text(c, `MAX ${limit}`, GLASS_X + 16, Math.min(y - 6, GLASS_FOOT - 8), { scale: 2, colour: boiled ? PAL.white : PAL.yellow, shadow: true });
  }

  function player(c: C, now: number, i: number): void {
    const pl = ctx.players[i]!;
    const p = phase();
    const x = homeX(i);
    const top = HOME_Y - (small ? 24 : 40);
    const out = p.kind === 'show' ? pot.outcome(p.pot) : null;
    const since = p.kind === 'show' ? now - p.start : 0;
    const told = out !== null && since >= namesAt(out.total);
    const burnt = told && out.burnt.includes(pl.id);
    const added = p.kind === 'show' ? pot.added(p.pot, pl.id) : 0;
    const done = p.kind === 'result' || p.kind === 'over';
    const best = done && pot.score(pl.id) === Math.max(...pot.ids.map((id) => pot.score(id)));
    drawCharacter(c, x, HOME_Y, {
      character: pl.character as CharacterId, colour: pl.colour, size: small ? 'far' : 'normal', view: 'front',
      anim: burnt ? 'slump' : (told && added > 0) || best ? 'cheer' : 'idle', t: told ? since : now,
    });
    if (p.kind === 'pick' && pot.pick(p.pot, pl.id) !== null) text(c, ICON.tick, x, top, { scale: 2, align: 'center', colour: PAL.good, shadow: true });
    if (told) {
      // A crowd's numbers stand at two heights, or they run into one.
      const y = top - 4 - Math.min(6, Math.round((since - namesAt(out.total)) / 30)) - (small && i % 2 ? 17 : 0);
      if (burnt) {
        for (let k = 0; k < 3; k++) {
          const life = (now / 800 + k / 3) % 1;
          circle(c, x + Math.sin(k * 3 + now / 200) * 5, HOME_Y - 14 - life * 22, Math.round(4 - life * 3), life < 0.5 ? PAL.charcoal : PAL.steel);
        }
        text(c, String(added), x, y, { scale: 2, align: 'center', colour: PAL.white, shadow: true });
        // Struck through, the number still readable.
        for (let j = -8; j <= 8; j++) rect(c, x + j - 1, y + 6 - Math.round(j / 2) - 1, 3, 4, PAL.ink);
        for (let j = -8; j <= 8; j++) rect(c, x + j, y + 6 - Math.round(j / 2), 1, 2, PAL.bad);
      } else text(c, `+${added}`, x, y, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
    }
    label(c, pl, x - (small ? 4 : 7), HOME_Y + 3, room - (small ? 10 : 15));
    text(c, String(shown(pl.id)), x + room / 2 - 2, HOME_Y + 6, { align: 'right', colour: PAL.yellow, shadow: true });
  }

  function draw(c: C, now: number): void {
    const p = phase();
    const i = p.kind === 'pick' || p.kind === 'show' ? p.pot : p.kind === 'ready' ? 0 : POTS - 1;
    const out = pot.outcome(i);
    const limit = pot.limits[i]!;
    const since = p.kind === 'show' ? now - p.start : 0;
    let count = p.kind === 'result' || p.kind === 'over' ? out.total : 0;
    if (p.kind === 'show') while (count < out.total && since >= landsAt(count, out.total)) count++;
    const after = p.kind === 'show' ? since - boilAt(out.total) : -1;
    const boiled = out.boils && after >= 0;
    night(c, SHOW_W, SHOW_H, 92, boiled);
    moonWindow(c, 18, 16);
    cauldron(c, POT_X, RIM, POT_W, count / limit, now);
    thermometer(c, count, limit, boiled);
    // The chillies on their way down.
    if (p.kind === 'show') {
      for (let k = count; k < out.total; k++) {
        const left = landsAt(k, out.total) - since;
        if (left > FALL_MS) break;
        const q = 1 - left / FALL_MS;
        chilli(c, POT_X - 11 + Math.sin(k * 4.7) * 32, -24 + (RIM + 10) * q * q, 2);
      }
    }
    if (boiled) boilOver(c, POT_X, RIM, POT_W, after);
    else if (after >= 0) puff(c, POT_X, RIM - 6, after);
    ctx.players.forEach((_, k) => player(c, now, k));
    if (p.kind === 'pick') {
      const left = Math.ceil((p.full - now) / 1000);
      text(c, String(left), SHOW_W - 6, 4, { scale: 2, align: 'right', colour: left <= 3 ? PAL.bad : PAL.white, shadow: true });
    }
    if (p.kind === 'result' || p.kind === 'over') text(c, leader(ctx.players, shown).replace('leads', 'is hottest!') || 'All burnt!', SHOW_W / 2, 4, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
  }

  return mountShow(container, ctx, {
    h: SHOW_H,
    debug: '__hotpotStage',
    score: (id) => pot.score(id),
    status: () => {
      const p = phase();
      return p.kind === 'pick' || p.kind === 'show' ? `Pot ${p.pot + 1} of ${POTS}` : p.kind === 'ready' ? 'Add chillies' : 'All served!';
    },
    draw,
  });
}
