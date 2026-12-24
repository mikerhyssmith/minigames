// Sneak Peek on the phone: draw your word, then four big buttons for each drawing on the TV. The rules are
// in logic.ts, the drawing screen is Foldover's (doodle/pad.ts).

import type { MinigameContext, MinigameInstance } from '../types';
import { type Game, type Kit, type Point, mountGame } from '../kit';
import { ICON, PAL, drawCharacter, panel, rect, text } from '../pixel';
import type { CharacterId } from '../../shared/characters';
import { DRAW_MS, PASS_MS, type Phase, Show, type Slot } from './logic';
import { type Rect, SHEET, clock, createPad, inside } from '../doodle/pad';
import { NO_GUIDE } from '../doodle/raster';

type C = CanvasRenderingContext2D;

const SLIDE_MS = 500;
const ANSWERS: readonly Rect[] = [0, 1, 2, 3].map((i) => ({ x: 2, y: 36 + i * 66, w: 176, h: 62 })); // art px

interface SneakDebug {
  phase(): Phase;
  show: Show;
  // Where things are, in logical units (360 x 640), for the scripted players.
  spots(): { sheet: Rect; done: Rect; undo: Rect; fill: Rect; answers: Rect[] };
  rivals(): string[];
}
declare global {
  interface Window {
    __sneak?: SneakDebug;
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true, calm: true });
  return {
    ...game,
    destroy() {
      delete window.__sneak;
      game.destroy();
    },
  };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const show = new Show(ctx.seed, ctx.players.map((p) => p.id));
  const now = (): number => ctx.now();
  const phase = (): Phase => show.phaseAt(now());
  const pad = createPad(kit, {
    me,
    now,
    show,
    turnAt: () => {
      const p = phase();
      return p.kind === 'draw' ? p : null;
    },
    guides: Array.from({ length: show.turns }, () => NO_GUIDE),
  });
  let tapped: { slot: number; option: number; at: number } | null = null; // my guess, before its echo

  kit.onMessage((m) => {
    show.handle(m);
    if (m.from === me) pad.echoed();
  });

  const toArt = (p: Point): Point => ({ x: p.x / 2, y: p.y / 2 });
  // My guess at a drawing: the stream's word once it is back. One that never arrived can be made again.
  function guessAt(slot: number): number | null {
    const got = show.guessesAt(slot).get(me);
    if (got) return got.option;
    return tapped?.slot === slot && now() - tapped.at < 1500 ? tapped.option : null;
  }

  kit.input({
    hold(down, at) {
      if (!down) {
        pad.release();
        return;
      }
      const p = phase();
      if (p.kind === 'draw') pad.press(toArt(at));
      if (p.kind !== 'guess' || show.slots[p.slot]!.player === me || guessAt(p.slot) !== null) return;
      const option = ANSWERS.findIndex((r) => inside(r, toArt(at), 1));
      if (option < 0) return;
      tapped = { slot: p.slot, option, at: now() };
      kit.send(['g', p.slot, option]);
    },
    drag(_dx, _dy, at) {
      pad.drag(toArt(at));
    },
  });

  function drawScreen(c: C, p: Extract<Phase, { kind: 'draw' }>): void {
    const since = now() - p.start;
    const { word } = show.slotOf(p.turn, me)!;
    clock(c, now(), p.turn > 0 && since < PASS_MS ? 'ONE MORE!' : 'DRAW', pad.time(p.turn, p.open).left, DRAW_MS);
    const scale = word.length <= 9 ? 3 : 2;
    text(c, word, 90, scale === 3 ? 33 : 38, { scale, align: 'center', shadow: true });
    const slide = p.turn > 0 ? Math.min(1, since / SLIDE_MS) : 1;
    if (slide < 1) pad.sheet(c, p.turn - 1, Math.round(-slide * 184));
    pad.sheet(c, p.turn, Math.round((1 - slide) * 184));
    pad.controls(c, p.turn, p.open);
  }

  // The four answers. Once the drawing is out, the right one lights up.
  function answers(c: C, slot: Slot, out: boolean): void {
    const mine = guessAt(slot.index);
    slot.options.forEach((word, i) => {
      const { x, y, w, h } = ANSWERS[i]!;
      const right = word === slot.word;
      const told = out || (mine !== null && i === mine); // you hear about your own at once
      if (told && (right || i === mine)) {
        rect(c, x, y, w, h, PAL.ink);
        rect(c, x + 2, y + 2, w - 4, h - 4, right ? PAL.grassD : PAL.bad);
        text(c, right ? ICON.tick : ICON.cross, x + 8, y + 23, { scale: 2 });
      } else panel(c, x, y, w, h, { raised: mine === null && !out });
      text(c, word, 90, y + 23, { scale: 2, align: 'center', shadow: true, colour: mine === null || i === mine || (out && right) ? PAL.white : PAL.lavender });
    });
  }

  function lookUp(c: C, title: string, sub: string, cheer: boolean): void {
    drawCharacter(c, 90, 160, { character: ctx.me.character as CharacterId, colour: ctx.me.colour, anim: cheer ? 'cheer' : 'idle', t: Math.max(0, now()), view: 'front', scale: 2 });
    text(c, title, 90, 172, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
    text(c, sub, 90, 196, { align: 'center', colour: PAL.mist });
  }

  window.__sneak = {
    phase,
    show,
    spots: () => {
      const up = (r: Rect): Rect => ({ x: r.x * 2, y: r.y * 2, w: r.w * 2, h: r.h * 2 });
      return { sheet: up(SHEET), done: up(pad.buttons.done), undo: up(pad.buttons.undo), fill: up(pad.buttons.fill), answers: ANSWERS.map(up) };
    },
    rivals: () => ctx.players.filter((p) => p.id !== me).map((p) => p.id),
  };

  return {
    update() {
      const p = phase();
      if (p.kind === 'draw' || p.kind === 'settle') pad.pump(false);
      kit.progress(Math.max(0, now()) / show.overAt);
      if (p.kind === 'over') kit.finish(show.score(me));
    },
    draw(c) {
      const p = phase();
      if (p.kind === 'draw') drawScreen(c, p);
      else if (p.kind === 'settle') lookUp(c, 'PENS DOWN!', 'Look at the TV', false);
      else if (p.kind === 'guess' || p.kind === 'answer') {
        const slot = show.slots[p.slot]!;
        const out = p.kind === 'answer';
        if (slot.player === me) {
          lookUp(c, out ? `+${show.artistPoints(slot)}` : 'YOURS!', out ? 'They get it, you get points' : 'Keep a straight face', out && show.artistPoints(slot) > 0);
          return;
        }
        const got = show.guessesAt(p.slot).get(me);
        // A guess now is worth this much: it runs down as the picture comes up.
        const left = out ? 0 : p.full - now();
        clock(c, now(), got ? (got.right ? `+${got.points}` : 'NOPE!') : out ? 'TOO SLOW' : 'WHAT IS IT?', left, p.kind === 'guess' ? p.full - p.start : 1);
        answers(c, slot, out);
      } else lookUp(c, `${show.score(me)} PTS`, 'Look at the TV', show.score(me) > 0);
    },
    score: () => show.score(me),
  };
}
