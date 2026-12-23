// Sneak Peek on the big screen: who is still drawing, then each drawing uncovered a little at a time while
// the phones race to name it, and all of them on the wall at the end. Everything comes from the show in
// logic.ts and the synced clock, so a reloaded stage shows the same thing.

import type { MinigamePlayer, StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { ICON, PAL, bar, drawHead, rect, text } from '../pixel';
import { InkLayer, PAPER } from '../doodle/ink';
import { NO_GUIDE } from '../doodle/raster';
import { DRAW_MS, PAPER_H, PAPER_W, type Phase, Show, type Slot } from './logic';
import { type Box, Reveal } from './reveals';

type C = CanvasRenderingContext2D;

interface SneakStageDebug {
  phase(): Phase;
  standings(): { id: string; score: number }[];
  status(): string;
  show: Show;
}
declare global {
  interface Window {
    __sneakStage?: SneakStageDebug;
  }
}

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const show = new Show(ctx.seed, ctx.players.map((p) => p.id));
  const players = new Map(ctx.players.map((p) => [p.id, p]));
  const off = ctx.onMessage((m) => show.handle(m));
  const reveals = new Map<number, Reveal>(); // made once the ink is settled

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  container.innerHTML = '';
  container.appendChild(canvas);
  const c: C = canvas.getContext('2d')!;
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

  function revealOf(slot: Slot): Reveal {
    let r = reveals.get(slot.index);
    if (!r) {
      const layer = new InkLayer(NO_GUIDE);
      layer.sync(show.inkOf(slot));
      reveals.set(slot.index, (r = new Reveal(slot.style, layer, ctx.seed + slot.index * 7919)));
    }
    return r;
  }

  function status(): string {
    const p = show.phaseAt(ctx.now());
    if (p.kind === 'draw') {
      const done = show.ids.filter((id) => show.isDone(p.turn, id)).length;
      return done > 0 ? `${done} of ${show.ids.length} done` : 'Drawing';
    }
    if (p.kind === 'settle') return 'Pens down!';
    if (p.kind === 'guess' || p.kind === 'answer') {
      const shown = show.shown();
      return `Drawing ${shown.findIndex((s) => s.index === p.slot) + 1} of ${shown.length}`;
    }
    return 'The gallery';
  }

  function head(p: MinigamePlayer, x: number, y: number): void {
    drawHead(c, x, y, { character: p.character as CharacterId, colour: p.colour });
  }

  // Everyone's sheet, face down: a question mark, and a pencil that moves with their ink.
  function drawing(p: Extract<Phase, { kind: 'draw' | 'settle' }>): void {
    const turn = p.kind === 'draw' ? p.turn : show.turns - 1;
    if (p.kind === 'draw') {
      const left = Math.max(0, Math.min(DRAW_MS, p.end - ctx.now()));
      const secs = Math.ceil(left / 1000);
      bar(c, 2, 2, W - 30, 5, left / DRAW_MS, secs <= 5 ? PAL.bad : PAL.yellow);
      text(c, String(secs), W - 2, 0, { align: 'right', colour: secs <= 5 ? PAL.bad : PAL.white });
    }
    const n = show.ids.length;
    const cols = n <= 6 ? n : Math.ceil(n / 2);
    const rows = Math.ceil(n / cols);
    const cw = W / cols;
    const rh = (H - 12) / rows;
    show.ids.forEach((id, i) => {
      const player = players.get(id)!;
      const cx = cw * ((i % cols) + 0.5);
      const h = Math.min(rh - 20, 62);
      const w = Math.min(cw - 6, h * 1.1);
      const y = 12 + Math.floor(i / cols) * rh + (rh - h - 14) / 2;
      const done = p.kind === 'settle' || show.isDone(turn, id);
      rect(c, Math.round(cx - w / 2), Math.round(y), Math.round(w), Math.round(h), done ? PAL.silver : PAPER);
      text(c, done ? ICON.tick : '?', cx, y + h / 2 - 7, { scale: 2, align: 'center', colour: done ? PAL.grassD : PAL.lavender });
      if (!done) {
        const k = show.ink(turn, id).raw.length / 3;
        const px = Math.round(cx + w / 2 - 12 + 3 * Math.sin(k / 2));
        const py = Math.round(y + h - 12 + 2 * Math.cos(k / 3));
        for (let j = 0; j < 5; j++) rect(c, px + j, py + 5 - j, 2, 2, j === 0 ? PAL.ink : PAL.orange);
      }
      const name = player.name.slice(0, Math.max(3, Math.floor((cw - 16) / 6)));
      const nx = Math.round(cx - (name.length * 6 + 13) / 2);
      head(player, nx, Math.round(y + h + 2));
      text(c, name, nx + 13, Math.round(y + h + 5));
    });
  }

  // One drawing, coming out from under its cover, and the race to name it beside it.
  function guessing(p: Extract<Phase, { kind: 'guess' | 'answer' }>): void {
    const slot = show.slots[p.slot]!;
    const out = p.kind === 'answer';
    const h = H - 6;
    const b: Box = { x: 4, y: 3, w: (h * PAPER_W) / PAPER_H, h };
    rect(c, b.x - 2, b.y - 2, b.w + 4, b.h + 4, out ? PAL.yellow : PAL.ink);
    // All there a little before time is up: the last second is for the slow.
    const f = p.kind === 'guess' ? (ctx.now() - p.start) / (show.revealMs * 0.9) : 1;
    revealOf(slot).draw(c, b, f);

    const x = b.x + b.w + 10;
    const wide = W - x - 2;
    const artist = players.get(slot.player)!;
    text(c, out ? slot.word.toUpperCase() : 'WHAT IS IT?', x, 2, { scale: 2, colour: out ? PAL.yellow : PAL.white, shadow: true });
    head(artist, x, 21);
    text(c, `by ${artist.name}`, x + 14, 24, { colour: PAL.mist });
    if (out && show.artistPoints(slot) > 0) text(c, `+${show.artistPoints(slot)}`, W - 2, 24, { align: 'right', colour: PAL.good });
    if (p.kind === 'guess') bar(c, x, 37, wide, 5, (p.full - ctx.now()) / (p.full - p.start), PAL.yellow);

    // Who has answered, quickest first, then who is still thinking.
    const got = show.guessesAt(slot.index);
    const rest = show.ids.filter((id) => id !== slot.player && !got.has(id));
    const list = [...got.keys(), ...rest];
    const two = list.length > 6;
    const colW = two ? wide / 2 : wide;
    const rowH = Math.min(15, (H - 47) / Math.ceil(list.length / (two ? 2 : 1)));
    list.forEach((id, i) => {
      const player = players.get(id)!;
      const g = got.get(id);
      const lx = Math.round(x + (two ? (i % 2) * colW : 0));
      const ly = Math.round(47 + (two ? Math.floor(i / 2) : i) * rowH);
      head(player, lx, ly);
      const mark = !g ? '' : g.right ? (two ? ICON.tick : `+${g.points}`) : ICON.cross;
      const room = Math.floor((colW - 22 - Math.max(1, mark.length) * 6) / 6);
      text(c, player.name.slice(0, room), lx + 14, ly + 2, { colour: g ? PAL.white : PAL.lavender });
      text(c, mark, lx + colW - 7, ly + 2, { align: 'right', colour: !g ? PAL.lavender : g.right ? PAL.good : PAL.bad });
    });
  }

  // All of them on the wall. The one the room got best has the gold frame.
  function gallery(): void {
    const shown = show.shown();
    const n = shown.length;
    if (n === 0) return;
    const cols = n <= 4 ? n : n <= 8 ? 4 : n <= 10 ? 5 : 4;
    const rows = Math.ceil(n / cols);
    const cw = W / cols;
    const rh = H / rows;
    const best = Math.max(1, ...shown.map((s) => show.artistPoints(s)));
    shown.forEach((slot, i) => {
      const inRow = Math.min(cols, n - Math.floor(i / cols) * cols);
      const cx = W / 2 + ((i % cols) - (inRow - 1) / 2) * cw;
      const h = Math.min(rh - 17, ((cw - 8) * PAPER_H) / PAPER_W);
      const w = (h * PAPER_W) / PAPER_H;
      const y = Math.floor(i / cols) * rh + (rh - h - 13) / 2;
      const top = show.artistPoints(slot) === best;
      c.fillStyle = top ? PAL.yellow : PAL.ink;
      c.fillRect(cx - w / 2 - 1.5, y - 1.5, w + 3, h + 3);
      revealOf(slot).plain(c, { x: cx - w / 2, y, w, h });
      const nx = Math.round(cx - (slot.word.length * 6 + 12) / 2);
      head(players.get(slot.player)!, nx, Math.round(y + h + 1));
      text(c, slot.word, nx + 13, Math.round(y + h + 4), { colour: top ? PAL.yellow : PAL.white });
    });
  }

  let raf = 0;
  const frame = (): void => {
    raf = requestAnimationFrame(frame);
    c.setTransform(unit, 0, 0, unit, 0, 0);
    c.clearRect(0, 0, W + 1, H + 1);
    c.imageSmoothingEnabled = false;
    const p = show.phaseAt(ctx.now());
    if (p.kind === 'draw' || p.kind === 'settle') drawing(p);
    else if (p.kind === 'guess' || p.kind === 'answer') guessing(p);
    else gallery();
  };
  frame();

  const standings = (): { id: string; score: number }[] =>
    show.ids.map((id) => ({ id, score: show.score(id) })).sort((a, b) => b.score - a.score);
  window.__sneakStage = { phase: () => show.phaseAt(ctx.now()), standings, status, show };

  return {
    status,
    destroy() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      off();
      window.__sportsStageLast = standings(); // the e2e test compares it with the server's results
      delete window.__sneakStage;
      container.innerHTML = '';
    },
  };
}
