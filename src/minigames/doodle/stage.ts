// Foldover on the big screen: the folded papers while people draw (never the ink itself), the unfolding,
// the line-up to vote on, and the winner. Everything comes from the show in logic.ts and the synced
// clock, so a reloaded stage shows the same thing.
//
// The interface is drawn in art px like the rest of the stage, but the pictures at the canvas's full
// resolution: four of them side by side would be mush on the 320 px grid.

import type { MinigamePlayer, StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { ICON, PAL, bar, drawHead, inkOn, panel, rect, tag, text, textWidth } from '../pixel';
import { DRAW_MS, PAPER_H, PAPER_W, type Phase, type Picture, SECTION_NAMES, Show, UNFOLD_MS, wrap } from './logic';
import { FOLD, Gallery, PAPER } from './ink';

type C = CanvasRenderingContext2D;

interface DoodleStageDebug {
  phase(): Phase;
  standings(): { id: string; score: number }[];
  status(): string;
}
declare global {
  interface Window {
    __doodleStage?: DoodleStageDebug;
  }
}

const ease = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
const PLACES = ['1ST', '2ND', '3RD', '4TH'];

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const show = new Show(ctx.seed, ctx.players.map((p) => p.id));
  const { plan } = show;
  const gallery = new Gallery(show);
  const players = new Map(ctx.players.map((p) => [p.id, p]));
  const off = ctx.onMessage((m) => show.handle(m));

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  container.innerHTML = '';
  container.appendChild(canvas);
  const c = canvas.getContext('2d')!;
  let W = 304; // the view in art px
  let H = 140;
  let unit = 1; // device px per art px
  const measure = (): void => {
    const box = container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(box.width * dpr));
    canvas.height = Math.max(1, Math.round(box.height * dpr));
    unit = Math.max(1, Math.round(canvas.width / 304));
    W = canvas.width / unit;
    H = canvas.height / unit;
  };
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(container);


  function status(): string {
    const p = show.phaseAt(ctx.now());
    if (p.kind === 'draw') {
      const done = show.ids.filter((id) => show.isDone(p.turn, id)).length;
      return done > 0 ? `${done} of ${show.ids.length} done` : plan.turns > 1 ? `Drawing ${p.turn + 1} of ${plan.turns}` : 'Drawing';
    }
    if (p.kind === 'settle') return 'Pens down!';
    if (p.kind === 'reveal') return `Picture ${p.picture + 1} of ${plan.pictures.length}`;
    if (p.kind === 'vote') return `${show.ids.filter((id) => show.hasVoted(id)).length} of ${show.ids.length} voted`;
    return 'The results';
  }

  function head(p: MinigamePlayer, x: number, y: number): void {
    drawHead(c, x, y, { character: p.character as CharacterId, colour: p.colour });
  }

  // The time left: a bar across the top with the seconds at its end.
  function clock(p: Phase): void {
    // While drawing everyone has their own clock: this is the last one still running.
    const whole = p.kind === 'draw' ? DRAW_MS : p.end - p.start;
    const left = Math.max(0, Math.min(whole, p.end - ctx.now()));
    const secs = Math.ceil(left / 1000);
    const hot = secs <= 5;
    bar(c, 2, 2, W - 30, 5, left / Math.max(1, whole), hot ? PAL.bad : PAL.yellow);
    text(c, String(secs), W - 2, 0, { align: 'right', colour: hot ? PAL.bad : PAL.white });
  }

  const column = (i: number): { x: number; w: number } => {
    const w = Math.floor(W / plan.pictures.length);
    return { x: i * w, w };
  };

  // The papers, folded: who has which bit and how it is coming along, but not a line of it.
  function drawPapers(p: Extract<Phase, { kind: 'draw' | 'settle' }>): void {
    if (p.kind === 'draw') clock(p);
    const turn = p.kind === 'draw' ? p.turn : plan.turns;
    for (const pic of plan.pictures) {
      const { x, w } = column(pic.index);
      text(c, pic.prompt.short, x + w / 2, 13, { align: 'center', colour: PAL.yellow, shadow: true });
      const rowH = Math.min(27, Math.floor((H - 28) / pic.slots.length));
      pic.slots.forEach((slot, i) => {
        const y = 25 + i * rowH;
        const now = slot.turn === turn;
        const past = slot.turn < turn;
        const player = players.get(slot.player)!;
        rect(c, x + 3, y, w - 6, rowH - 1, now ? PAPER : past ? PAL.silver : PAL.indigo);
        for (let fx = x + 5; fx < x + w - 6; fx += 6) rect(c, fx, y + rowH - 1, 3, 1, FOLD);
        const ink = now || past ? PAL.ink : PAL.lavender;
        if (now || past) head(player, x + 7, y + 5);
        const room = Math.floor((w - 28) / 6);
        text(c, now || past ? player.name.slice(0, room) : SECTION_NAMES[slot.section]!, now || past ? x + 21 : x + w / 2, y + 3, { colour: ink, align: now || past ? 'left' : 'center' });
        if (now || past) text(c, SECTION_NAMES[slot.section]!, x + 21, y + 13, { colour: past ? PAL.charcoal : PAL.steel });
        if (past || show.isDone(slot.turn, slot.player)) text(c, ICON.tick, x + w - 13, y + 13, { colour: PAL.grassD });
        else if (now) {
          // A pencil that moves with the ink as it arrives.
          const n = show.inkOf(slot).raw.length / 3;
          const px = x + w - 16 + Math.round(3 * Math.sin(n / 2));
          const py = y + 13 + Math.round(2 * Math.cos(n / 3));
          for (let k = 0; k < 5; k++) rect(c, px + k, py + 5 - k, 2, 2, k === 0 ? PAL.ink : PAL.orange);
        }
      });
    }
  }

  // One picture unfolding from the top: close up on each section as it opens, then back to see it all.
  function drawReveal(p: Extract<Phase, { kind: 'reveal' }>): void {
    const pic = plan.pictures[p.picture]!;
    const n = pic.slots.length;
    const t = ctx.now() - p.start;
    const k = Math.min(n - 1, Math.floor(t / UNFOLD_MS));
    const count = t >= n * UNFOLD_MS ? n : k + ease((t - k * UNFOLD_MS) / 450);
    const back = ease((t - (n * UNFOLD_MS - 250)) / 600);
    const near = Math.min(130, ((H - 16) * PAPER_W) / PAPER_H);
    const far = ((H - 4) * PAPER_W) / (PAPER_H * n);
    const w = near + (far - near) * back;
    const cx = W * 0.3;
    const x = cx - w / 2;
    const rowH = (w * PAPER_H) / PAPER_W;
    const middle = (H - rowH * count) / 2;
    const y = middle + (Math.min(middle, H - 4 - rowH * count) - middle) * (1 - back); // close up, the newest section is in view
    rect(c, x - 1, y - 1, w + 2, rowH * count + 2, PAL.ink);
    gallery.draw(c, pic, x, y, w, count);
    c.fillStyle = FOLD;
    for (let i = 1; i < count; i++) for (let fx = 2; fx < w - 2; fx += 5) c.fillRect(x + fx, y + rowH * i, 2.5, 0.5);
    if (back < 1) return;

    const left = W * 0.56; // room for eleven letters at 2x
    text(c, 'IT WAS MEANT TO BE', left, 1, { colour: PAL.mist });
    const lines = wrap(pic.prompt.text, Math.floor((W - left) / 12));
    lines.forEach((l, i) => text(c, l, left, 12 + i * 17, { scale: 2, colour: PAL.yellow, shadow: true }));
    pic.slots.forEach((slot, i) => {
      const player = players.get(slot.player)!;
      const ry = 82 + i * 14;
      head(player, left + 1, ry - 1);
      text(c, SECTION_NAMES[slot.section]!, left + 16, ry, { colour: PAL.mist });
      text(c, player.name, left + 50, ry);
    });
  }

  function artists(pic: Picture, cx: number, y: number): void {
    const ids = [...new Set(pic.slots.map((s) => s.player))];
    ids.forEach((id, i) => head(players.get(id)!, Math.round(cx - (ids.length * 14) / 2 + i * 14 + 2), y));
  }

  function sheetAt(pic: Picture, top: number, bottom: number): { x: number; y: number; w: number; h: number } {
    const col = column(pic.index);
    const n = pic.slots.length;
    const w = Math.min(col.w - 6, ((bottom - top) * PAPER_W) / (PAPER_H * n));
    const h = (w * PAPER_H * n) / PAPER_W;
    return { x: col.x + (col.w - w) / 2, y: top + (bottom - top - h) / 2, w, h };
  }

  function lineUp(p: Extract<Phase, { kind: 'vote' }>): void {
    clock(p);
    const wrapped = plan.pictures.map((pic) => wrap(pic.prompt.text, Math.floor((column(pic.index).w - 1) / 6)));
    const top = 14 + 9 * Math.max(...wrapped.map((l) => l.length));
    for (const pic of plan.pictures) {
      const { x, w } = column(pic.index);
      const lines = wrapped[pic.index]!;
      lines.forEach((l, i) => text(c, l, x + w / 2, 11 + i * 9, { align: 'center', colour: PAL.yellow, shadow: true }));
      const s = sheetAt(pic, top, H - 2);
      rect(c, s.x - 1, s.y - 1, s.w + 2, s.h + 2, PAL.ink);
      gallery.draw(c, pic, s.x, s.y, s.w);
    }
  }

  function results(p: Extract<Phase, { kind: 'result' | 'over' }>): void {
    const t = ctx.now() - (p.kind === 'result' ? p.start : 0);
    const ranks = show.ranking();
    const most = Math.max(...plan.slots.map((s) => show.slotVotes(s.index)));
    for (const pic of plan.pictures) {
      const { x, w } = column(pic.index);
      const cx = x + w / 2;
      const rank = ranks.find((r) => r.picture === pic.index)!;
      const best = plan.vote === 'rank' && rank.place === 1 && rank.share > 0;
      if (best && Math.floor(t / 300) % 2 === 0) panel(c, x + 1, 0, w - 2, H, { raised: true });
      text(c, pic.prompt.short, cx, 4, { align: 'center', colour: best ? PAL.yellow : PAL.white, shadow: true });
      const s = sheetAt(pic, 26, H - 16);
      rect(c, s.x - 1, s.y - 1, s.w + 2, s.h + 2, best ? PAL.yellow : PAL.ink);
      gallery.draw(c, pic, s.x, s.y, s.w);
      if (plan.vote === 'rank') {
        const label = `${PLACES[rank.place - 1]!} ${Math.round(rank.share * 100)}%`;
        const colour = best ? PAL.yellow : PAL.lavender;
        tag(c, cx - (textWidth(label) + 4) / 2, 15, label, colour);
      } else if (plan.vote === 'part') {
        pic.slots.forEach((slot, i) => {
          const votes = show.slotVotes(slot.index);
          if (votes === 0) return;
          const label = `${ICON.heart} ${votes}  ${players.get(slot.player)!.name}`;
          const lw = textWidth(label) + 4;
          const y = s.y + (s.h * (i + 1)) / pic.slots.length - 11;
          rect(c, cx - lw / 2 - 1, y - 1, lw + 2, 11, PAL.ink);
          const colour = votes === most ? PAL.yellow : PAL.lavender;
          rect(c, cx - lw / 2, y, lw, 9, colour);
          text(c, label, cx, y + 1, { align: 'center', colour: inkOn(colour) });
        });
      }
      artists(pic, cx, H - 13);
    }
  }

  let raf = 0;
  const frame = (): void => {
    raf = requestAnimationFrame(frame);
    c.setTransform(unit, 0, 0, unit, 0, 0);
    c.clearRect(0, 0, W + 1, H + 1);
    c.imageSmoothingEnabled = false;
    const p = show.phaseAt(ctx.now());
    if (p.kind === 'draw' || p.kind === 'settle') drawPapers(p);
    else if (p.kind === 'reveal') drawReveal(p);
    else if (p.kind === 'vote') lineUp(p);
    else results(p);
  };
  frame();

  const standings = (): { id: string; score: number }[] =>
    show.ids.map((id) => ({ id, score: show.score(id) })).sort((a, b) => b.score - a.score);
  window.__doodleStage = { phase: () => show.phaseAt(ctx.now()), standings, status };

  return {
    status,
    destroy() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      off();
      window.__sportsStageLast = standings(); // the e2e test compares it with the server's results
      delete window.__doodleStage;
      container.innerHTML = '';
    },
  };
}
