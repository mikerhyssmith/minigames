// Good Boy on the big screen: the hand, and the whole class doing what it thinks it was told.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { PAL, drawCharacter, shadow, text } from '../pixel';
import { TIMED_H, SHOW_W, label, leader, mountShow } from '../animals/show';
import { ACTS, type Act, type Verdict, cueAt, judge, makeCues } from './logic';
import { SIT, TRICKS, hand, room } from './draw';

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const cues = makeCues(ctx.seed);
  const totals = new Map<string, number>();
  const last = new Map<string, { cue: number; act: Act; verdict: Verdict; at: number }>();
  ctx.onMessage((m) => {
    if (!Array.isArray(m.data) || m.data[0] !== 'r') return;
    const [, index, a, total] = m.data as unknown[];
    if (typeof total === 'number') totals.set(m.from, total);
    const cue = cues[index as number];
    const act = ACTS[a as number];
    if (cue && act) last.set(m.from, { cue: cue.index, act, verdict: judge(cue, act), at: m.at });
  });
  const score = (id: string): number => totals.get(id) ?? 0;

  return mountShow(container, ctx, {
    h: TIMED_H,
    debug: '__goodboyStage',
    score,
    status: () => cueAt(cues, ctx.now())?.treat === false ? 'LEAVE IT!' : leader(ctx.players, score) || 'Follow the treat',
    draw(c, now) {
      const cue = cueAt(cues, now);
      room(c, SHOW_W, TIMED_H, 56, { x: 4, y: 64, w: SHOW_W - 8, h: TIMED_H - 66 }, !!cue && !cue.treat);
      const n = ctx.players.length;
      const perRow = n > 6 ? Math.ceil(n / 2) : n;
      const cw = (SHOW_W - 8) / perRow;
      const big = n <= 3;
      ctx.players.forEach((p, i) => {
        const row = Math.floor(i / perRow);
        const inRow = row === 0 ? perRow : n - perRow;
        const x = Math.round(SHOW_W / 2 + ((i % perRow) - (inRow - 1) / 2) * cw);
        const y = n > 6 ? 73 + row * 42 : 115;
        const a = last.get(p.id);
        const doing = a && now - a.at < 1300 && (!cue || a.cue >= cue.index - (now - cue.at < 200 ? 1 : 0)) ? a : null;
        shadow(c, x, y - 1, big ? 30 : 16);
        drawCharacter(c, x, y, {
          character: p.character as CharacterId, colour: p.colour, view: 'front', scale: big ? 2 : 1,
          anim: doing ? TRICKS[doing.act] : SIT, t: doing ? now - doing.at : now,
        });
        if (doing && doing.verdict !== 'good') text(c, doing.verdict === 'fooled' ? 'YUCK!' : 'OOPS!', x, y - (doing.act === 'down' ? 24 : 40) * (big ? 1.5 : 1), { align: 'center', colour: PAL.bad, shadow: true });
        label(c, p, x - 10, y + 4, Math.max(13, cw - 28));
        text(c, String(score(p.id)), x + cw / 2 - 3, y + 7, { align: 'right', colour: PAL.yellow, shadow: true });
      });
      hand(c, cue, now, SHOW_W / 2, 30, { x: 80, y: 18 }, n <= 6 ? 2 : 1);
    },
  });
}
