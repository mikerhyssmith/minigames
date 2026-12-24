// Foldover on the phone: whose section, and the vote. The drawing screen is pad.ts. The rules, the clock
// and the scores are in logic.ts, which every phone and the stage run on the same stream.

import type { MinigameContext, MinigameInstance } from '../types';
import { type Game, type Kit, type Point, mountGame } from '../kit';
import { ICON, PAL, drawCharacter, drawHead, inkOn, rect, tag, text, textWidth } from '../pixel';
import type { CharacterId } from '../../shared/characters';
import { DRAW_MS, PAPER_H, PAPER_W, PASS_MS, type Phase, Show, type Slot, rankable, slotOf, wrap } from './logic';
import { FOLD, Gallery, PAPER } from './ink';
import { type Rect, SHEET, clock, createPad, inside } from './pad';

type C = CanvasRenderingContext2D;

const SLIDE_MS = 500;    // a new sheet coming in

const LABELS = ['THE HEAD OF', 'THE BODY OF', 'THE LEGS OF', 'FLOOR UNDER'];

interface DoodleDebug {
  phase(): Phase;
  show: Show;
  // Where things are, in logical units (360 x 640), for the scripted players.
  spots(): { sheet: Rect; done: Rect; undo: Rect; fill: Rect; hint: Rect; cells: { pick: number; own: boolean; rect: Rect }[] };
  rivals(): string[];
}
declare global {
  interface Window {
    __doodle?: DoodleDebug;
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true, calm: true });
  return {
    ...game,
    destroy() {
      delete window.__doodle;
      game.destroy();
    },
  };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const show = new Show(ctx.seed, ctx.players.map((p) => p.id));
  const { plan } = show;
  const gallery = new Gallery(show);

  const pad = createPad(kit, {
    me,
    now: () => ctx.now(),
    show,
    turnAt: () => {
      const p = phase();
      return p.kind === 'draw' ? p : null;
    },
    guides: Array.from({ length: plan.turns }, (_, turn) => slotOf(plan, turn, me)?.section ?? 0),
    hint: true,
  });
  let picks: number[] = [];                        // my ballot, shown before its echo

  const now = (): number => ctx.now();
  const phase = (): Phase => show.phaseAt(now());

  kit.onMessage((m) => {
    show.handle(m);
    if (m.from !== me) return;
    pad.echoed(); // after a reload the stream gives back what this phone had drawn and chosen
    if (picks.length === 0) picks = show.ballots.get(me)?.slice() ?? [];
  });

  const toArt = (p: Point): Point => ({ x: p.x / 2, y: p.y / 2 });

  function press(at: Point): void {
    const p = phase();
    if (p.kind === 'draw') {
      pad.press(at);
    } else if (p.kind === 'vote') {
      const cell = cells().find((c) => inside(c.rect, at));
      if (!cell || cell.own) return;
      if (plan.vote === 'part') picks = [cell.pick];
      else picks = picks.includes(cell.pick) ? picks.filter((x) => x !== cell.pick) : [...picks, cell.pick];
      kit.send([plan.vote === 'part' ? 'p' : 'v', ...picks]);
    }
  }

  kit.input({
    hold(down, at) {
      if (down) press(toArt(at));
      else pad.release();
    },
    drag(_dx, _dy, at) {
      pad.drag(toArt(at));
    },
  });

  // ---- the ballot

  // What can be tapped: whole pictures to put in order, or (up to three players) single sections.
  // The pictures stand side by side, as wide as they will go.
  const colW = Math.floor(176 / plan.pictures.length);
  const VOTE_Y = 68;
  function cells(): { pick: number; own: boolean; rect: Rect }[] {
    const w = colW - 2;
    const h = Math.floor((w * PAPER_H) / PAPER_W);
    const can = rankable(plan, me);
    return plan.pictures.flatMap((pic) => {
      const x = 3 + pic.index * colW;
      if (plan.vote !== 'part') return [{ pick: pic.index, own: !can.includes(pic.index), rect: { x, y: VOTE_Y, w, h: Math.round((w * PAPER_H * pic.slots.length) / PAPER_W) } }];
      return pic.slots.map((s, i) => ({ pick: s.index, own: s.player === me, rect: { x, y: VOTE_Y + i * (h + 2), w, h } }));
    });
  }

  // ---- drawing the screen

  // Everyone in the round, with a tick once they are in.
  function crowd(c: C, y: number, ready: (id: string) => boolean): void {
    const n = ctx.players.length;
    const step = Math.min(24, Math.floor(174 / n));
    ctx.players.forEach((p, i) => {
      const x = Math.round(90 - (n * step) / 2 + i * step + (step - 10) / 2);
      drawHead(c, x, y, { character: p.character as CharacterId, colour: p.colour });
      if (p.id === me) rect(c, x, y + 13, 10, 1, p.colour);
      if (ready(p.id)) text(c, ICON.tick, x + 3, y + 15, { colour: PAL.good });
    });
  }

  function sheet(c: C, slot: Slot, turn: number, dx: number): void {
    const { y, w, h } = SHEET;
    const x = SHEET.x + dx;
    pad.sheet(c, turn, dx);
    const fold = (fy: number): void => {
      for (let i = 2; i < w; i += 6) rect(c, x + i, fy, 3, 1, FOLD);
    };
    if (slot.section > 0) fold(y);
    if (slot.section < plan.pictures[slot.picture]!.slots.length - 1) fold(y + h - 1);
  }

  function drawScreen(c: C, p: Extract<Phase, { kind: 'draw' }>): void {
    const slot = slotOf(plan, p.turn, me)!;
    const { prompt } = plan.pictures[slot.picture]!;
    const since = now() - p.start;
    const time = pad.time(p.turn, p.open);
    clock(c, now(), p.turn > 0 && since < PASS_MS ? 'PASS IT ON!' : LABELS[slot.section]!, time.left, DRAW_MS);

    const hint = pad.hintOn(p.turn);
    const lines = wrap(hint ? prompt.hints[slot.section]! : prompt.text, 14);
    lines.forEach((l, i) => text(c, l, 90, 28 + i * 17 + (2 - lines.length) * 8, { scale: 2, align: 'center', shadow: true, colour: hint ? PAL.mist : PAL.white }));

    // The last sheet slides away to the left as the new one comes in from the right.
    const slide = p.turn > 0 ? Math.min(1, since / SLIDE_MS) : 1;
    if (slide < 1) sheet(c, slotOf(plan, p.turn - 1, me)!, p.turn - 1, Math.round(-slide * 184));
    sheet(c, slot, p.turn, Math.round((1 - slide) * 184));

    pad.controls(c, p.turn, p.open);
  }

  function voteScreen(c: C, p: Extract<Phase, { kind: 'vote' }>): void {
    const part = plan.vote === 'part';
    clock(c, now(), part ? 'BEST BIT?' : 'CLOSEST?', p.end - now(), p.end - p.start);
    text(c, part ? 'Tap one. Not your own!' : 'Tap in order, closest first', 90, 31, { align: 'center', colour: PAL.mist });
    // Three across leaves room for nine letters. Four across: every other name sits a line lower.
    const four = plan.pictures.length > 3;
    for (const pic of plan.pictures) {
      const name = four ? pic.prompt.short : pic.prompt.short.slice(0, Math.floor((colW - 1) / 6));
      const half = textWidth(name) / 2;
      const x = Math.max(2 + half, Math.min(178 - half, 3 + pic.index * colW + (colW - 2) / 2));
      const low = !four || pic.index % 2 === 1;
      if (!low) rect(c, 3 + pic.index * colW + Math.floor(colW / 2) - 1, 54, 1, VOTE_Y - 56, PAL.lavender);
      text(c, name, x, low ? 57 : 45, { align: 'center' });
    }
    for (const cell of cells()) {
      const { x, y, w, h } = cell.rect;
      const at = picks.indexOf(cell.pick);
      if (at >= 0) rect(c, x - 1, y - 1, w + 2, h + 2, PAL.yellow);
      if (part) {
        rect(c, x, y, w, h, cell.own ? PAL.lavender : PAPER);
        c.imageSmoothingEnabled = true;
        c.drawImage(gallery.section(cell.pick), x, y, w, h);
        c.imageSmoothingEnabled = false;
        if (cell.own) tag(c, x + 1, y + 1, 'YOU', PAL.indigo);
        if (at >= 0) text(c, ICON.heart, x + w - 14, y + 2, { scale: 2, colour: PAL.bad });
        continue;
      }
      gallery.draw(c, plan.pictures[cell.pick]!, x, y, w);
      if (cell.own) tag(c, x + Math.round((w - textWidth('YOURS')) / 2) - 2, y + h - 12, 'YOURS', PAL.indigo);
      if (at >= 0) {
        rect(c, x + w / 2 - 9, y + h - 9, 18, 20, PAL.yellow); // hangs off the bottom, clear of the drawing
        text(c, String(at + 1), x + w / 2, y + h - 6, { scale: 2, align: 'center', colour: inkOn(PAL.yellow) });
      }
    }
    crowd(c, 288, (id) => show.hasVoted(id));
  }

  function lookUp(c: C, title: string, sub: string, cheer: boolean): void {
    drawCharacter(c, 90, 160, { character: ctx.me.character as CharacterId, colour: ctx.me.colour, anim: cheer ? 'cheer' : 'idle', t: Math.max(0, now()), view: 'front', scale: 2 });
    text(c, title, 90, 172, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
    text(c, sub, 90, 196, { align: 'center', colour: PAL.mist });
  }

  window.__doodle = {
    phase,
    show,
    spots: () => {
      const up = (r: Rect): Rect => ({ x: r.x * 2, y: r.y * 2, w: r.w * 2, h: r.h * 2 });
      return { sheet: up(SHEET), done: up(pad.buttons.done), undo: up(pad.buttons.undo), fill: up(pad.buttons.fill), hint: up(pad.buttons.hint!), cells: cells().map((c) => ({ ...c, rect: up(c.rect) })) };
    },
    rivals: () => ctx.players.filter((p) => p.id !== me).map((p) => p.id),
  };

  return {
    update() {
      const p = phase();
      if (p.kind === 'draw' || p.kind === 'settle') pad.pump(false);
      kit.progress(Math.max(0, now()) / show.voteEnd);
      if (p.kind === 'over') kit.finish(show.score(me));
    },
    draw(c) {
      const p = phase();
      if (p.kind === 'draw') drawScreen(c, p);
      else if (p.kind === 'vote') voteScreen(c, p);
      else if (p.kind === 'settle' || p.kind === 'reveal') lookUp(c, 'PENS DOWN!', 'Look at the TV', false);
      else lookUp(c, `${show.score(me)} PTS`, 'Look at the TV', show.score(me) >= 500);
    },
    score: () => show.score(me),
  };
}
