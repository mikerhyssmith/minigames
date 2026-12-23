// Head Count on the big screen: the herd goes by, then the ones that mattered line up and are counted out, and
// everyone's answer is turned over.

import type { CharacterId } from '../../shared/characters';
import type { StageContext, StageViewInstance } from '../types';
import { PLAYER_COLOURS } from '../../shared/constants';
import { ICON, PAL, drawCharacter, drawHead, rect, text } from '../pixel';
import { SHOW_H, SHOW_W, label, leader, mountShow } from '../animals/show';
import { COUNT_MS, HERDS, MANY, type Phase, Tally, phaseAt, runnerX } from './logic';

type C = CanvasRenderingContext2D;
const laneY = (lane: number): number => 61 + lane * 24;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const tally = new Tally(ctx.seed, ctx.players.map((p) => p.id));
  ctx.onMessage((m) => tally.handle(m));
  const n = ctx.players.length;
  const phase = (): Phase => phaseAt(Math.max(0, ctx.now()));
  const shown = (id: string): number => {
    const p = phase();
    return 'herd' in p ? tally.score(id, p.herd + (p.kind === 'show' && ctx.now() - p.start > COUNT_MS + 300 ? 1 : 0)) : tally.score(id);
  };

  function field(c: C): void {
    rect(c, 0, 0, SHOW_W, 26, PAL.sky);
    rect(c, 0, 26, SHOW_W, SHOW_H - 26, PAL.grassD);
    for (let i = 0; i < 80; i++) rect(c, (i * 97) % SHOW_W, 29 + ((i * 53) % (SHOW_H - 30)), 3, 1, PAL.grass);
  }
  // What to count, always in sight.
  function sign(c: C, herd: number): void {
    const { target } = tally.herds[herd]!;
    const name = MANY[target];
    const w = 22 + name.length * 12 + 8;
    const x = Math.round((SHOW_W - w) / 2);
    rect(c, x, 0, w, 21, PAL.ink);
    rect(c, x + 1, 0, w - 2, 20, PAL.navy);
    drawHead(c, x + 6, 4, { character: target, colour: PAL.white });
    text(c, name, x + 24, 3, { scale: 2, colour: PAL.yellow, shadow: true });
  }
  function call(c: C, herd: number, now: number): void {
    const { target } = tally.herds[herd]!;
    text(c, 'COUNT THE', SHOW_W / 2, 34, { scale: 2, align: 'center', shadow: true });
    text(c, MANY[target], SHOW_W / 2, 52, { scale: 3, align: 'center', colour: PAL.yellow, shadow: true });
    drawCharacter(c, SHOW_W / 2, SHOW_H - 4, { character: target, colour: PAL.blue, view: 'front', scale: 2, anim: 'wave', t: now });
  }
  function reveal(c: C, herd: number, since: number): void {
    const { target, count } = tally.herds[herd]!;
    const upTo = Math.min(count, Math.floor((since / COUNT_MS) * count) + 1);
    const step = Math.min(24, (SHOW_W - 30) / (count - 1));
    for (let i = 0; i < upTo; i++) {
      const late = since - (i * COUNT_MS) / count;
      drawCharacter(c, SHOW_W / 2 + (i - (count - 1) / 2) * step, 92 - Math.round(Math.max(0, 6 - late / 25)), {
        character: target, colour: PLAYER_COLOURS[i % 12]!, view: 'front', anim: since > COUNT_MS ? 'cheer' : 'idle', t: since,
      });
    }
    text(c, String(upTo), SHOW_W / 2, 26, { scale: 4, align: 'center', colour: since > COUNT_MS ? PAL.yellow : PAL.white, shadow: true });
    const told = since > COUNT_MS + 300;
    const w = SHOW_W / n;
    ctx.players.forEach((p, i) => {
      const x = w * (i + 0.5);
      label(c, p, x, 98, w - 4);
      const said = tally.answer(herd, p.id);
      const pts = tally.points(herd, p.id);
      text(c, said === null ? '-' : String(said), x, 113, { scale: 2, align: 'center', colour: !told ? PAL.white : pts === 100 ? PAL.good : pts > 0 ? PAL.yellow : PAL.bad, shadow: true });
      if (told && pts > 0) text(c, `+${pts}`, x, 130, { align: 'center', colour: PAL.yellow, shadow: true });
    });
  }
  function result(c: C, now: number): void {
    const best = Math.max(...ctx.players.map((p) => tally.score(p.id)));
    text(c, leader(ctx.players, shown).replace('leads', 'counts best!') || 'Nobody was close', SHOW_W / 2, 34, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
    const w = SHOW_W / n;
    ctx.players.forEach((p, i) => {
      const x = w * (i + 0.5);
      const won = best > 0 && tally.score(p.id) === best;
      drawCharacter(c, x, 104, { character: p.character as CharacterId, colour: p.colour, view: 'front', anim: won ? 'cheer' : 'idle', t: now, size: n > 9 ? 'far' : 'normal' });
      if (won) text(c, ICON.crown, x, n > 9 ? 74 : 60, { align: 'center', colour: PAL.yellow, shadow: true });
      label(c, p, x, 108, w - 4);
      text(c, String(tally.score(p.id)), x, 124, { scale: n > 9 ? 1 : 2, align: 'center', colour: won ? PAL.yellow : PAL.white, shadow: true });
    });
  }

  return mountShow(container, ctx, {
    h: SHOW_H,
    debug: '__headcountStage',
    score: (id) => tally.score(id),
    status: () => {
      const p = phase();
      return p.kind === 'last' ? 'Last clicks!' : 'herd' in p ? `Herd ${p.herd + 1} of ${HERDS.length}` : 'All counted';
    },
    draw(c, now) {
      const p = phase();
      field(c);
      if (!('herd' in p)) return result(c, now);
      if (p.kind === 'call') return call(c, p.herd, now);
      if (p.kind === 'run') {
        for (const r of tally.herds[p.herd]!.runners) { // lane by lane, the far ones first
          const x = runnerX(r, now - p.start);
          if (x !== null) drawCharacter(c, x, laneY(r.lane), { character: r.kind, colour: PLAYER_COLOURS[r.shirt]!, facing: r.dir === 1 ? 'right' : 'left', anim: 'run', t: now + r.at });
        }
      }
      if (p.kind === 'last') text(c, 'HOW MANY?', SHOW_W / 2, 66, { scale: 3, align: 'center', shadow: true });
      if (p.kind === 'show') reveal(c, p.herd, now - p.start);
      sign(c, p.herd);
    },
  });
}
