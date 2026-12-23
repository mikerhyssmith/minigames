// Good Boy on the phone: swipe the way the treat went, leave the cucumber alone. The rules are in logic.ts.

import type { MinigameContext, MinigameInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { type Game, type Kit, type Point, type RivalRow, drawRivalStrip, mountGame } from '../kit';
import { ICON, PAL, drawCharacter, shadow, text } from '../pixel';
import { ACTS, type Act, type Answer, type Cue, DURATION_MS, Pupil, actOf, cueAt, makeCues } from './logic';
import { SIT, TRICKS, hand, room, swipeHint } from './draw';

const DEMO: Act[] = ['down', 'up'];

declare global {
  interface Window {
    __goodboy?: { pupil: Pupil; cues: readonly Cue[]; t(): number; rivals(): string[] };
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true });
  return { ...game, destroy() { delete window.__goodboy; game.destroy(); } };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const cues = makeCues(ctx.seed);
  const pupil = new Pupil(cues);
  const from = new Map<number, Point>(); // where each finger came down; gone once it has swiped
  let last: { answer: Answer; at: number } | null = null;
  const scores = new Map<string, number>();

  kit.input({
    maxPointers: 5,
    hold(down, at, id) {
      if (down) from.set(id, at);
      else from.delete(id);
    },
    drag(_dx, _dy, at, id) {
      const start = from.get(id);
      const act = start && actOf(at.x - start.x, at.y - start.y);
      if (!act) return;
      from.delete(id);
      const answer = pupil.swipe(act, kit.t);
      if (!answer) return;
      last = { answer, at: kit.t };
      try { navigator.vibrate?.(answer.verdict === 'good' ? 20 : [60, 40, 60]); } catch { /* unsupported */ }
      kit.send(['r', answer.cue.index, ACTS.indexOf(act), pupil.total]);
    },
  });
  kit.onMessage((m) => {
    if (!Array.isArray(m.data) || m.data[0] !== 'r' || typeof m.data[3] !== 'number') return;
    scores.set(m.from, m.data[3]);
    // After a reload: the points already made.
    if (m.from === me && pupil.answers.size === 0) pupil.total = m.data[3];
  });
  window.__goodboy = { pupil, cues, t: () => kit.t, rivals: () => ctx.players.filter((p) => p.id !== me).map((p) => p.id) };

  return {
    update(_dt, t) {
      kit.progress(t / DURATION_MS);
    },
    draw(c, f) {
      const demo = f.phase === 'ready';
      const t = demo ? f.readyMs % 1300 : f.t;
      const turn = Math.floor(f.readyMs / 1300) % 3; // the demo: down, up, and a cucumber left alone
      const cue: Cue | null = demo
        ? { index: 0, at: 150, end: 1250, act: DEMO[turn] ?? 'up', treat: turn < 2, side: 1 }
        : cueAt(cues, t);
      room(c, 180, 320, 196, { x: 14, y: 226, w: 152, h: 62 }, !!cue && !cue.treat);
      // The trick lasts until the next cue.
      const done = last && (cue ? last.answer.cue.index === cue.index || t - last.at < 250 : t - last.at < 900) ? last : null;
      shadow(c, 90, 265, 34);
      drawCharacter(c, 90, 266, {
        character: ctx.me.character as CharacterId, colour: ctx.me.colour, view: 'front', scale: 2,
        anim: done ? TRICKS[done.answer.act] : demo && cue?.treat && t > 600 ? TRICKS[cue.act] : SIT, t: done ? t - done.at : t,
      });
      if (demo && t < 150) hand(c, null, t, 90, 126, { x: 52, y: 48 }, 2);
      else hand(c, cue, t, 90, 126, { x: 52, y: 48 }, 2);

      if (done) {
        const { verdict, points } = done.answer;
        const word = verdict === 'good' ? `+${points}` : verdict === 'wrong' ? 'OOPS!' : 'YUCK!';
        text(c, word, 90, 274, { scale: 3, align: 'center', colour: verdict === 'good' ? PAL.yellow : PAL.bad, shadow: true });
      } else if (!demo && cue && !cue.treat && t > cue.end - 200) text(c, ICON.tick, 90, 274, { scale: 3, align: 'center', colour: PAL.good, shadow: true });
      if (!demo) {
        text(c, String(pupil.total), 176, 3, { scale: 2, align: 'right', shadow: true });
        const rows: RivalRow[] = ctx.players.map((p) => {
          const s = p.id === me ? pupil.total : scores.get(p.id);
          return { id: p.id, name: p.name, colour: p.colour, character: p.character, score: s ?? null, text: s === undefined ? '' : String(s) };
        });
        drawRivalStrip(c, 0, 20, rows, me, { direction: 'higher-wins' });
      } else if (cue && !cue.treat) text(c, 'LEAVE IT!', 90, 274, { scale: 2, align: 'center', shadow: true });
      else if (cue && t > 400) swipeHint(c, cue.act, 152, cue.act === 'up' ? 298 : 274, t - 400);
    },
    score: () => pupil.total,
    handIn: (score) => kit.send(['r', -1, -1, score]),
  };
}
