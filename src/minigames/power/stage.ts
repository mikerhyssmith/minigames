// Power Struggle on the stage: the meter huge across the screen, both teams on
// their sides with every player's live tap count, and a flash to the winning
// side the moment it is decided. It reads only the seed, the players, the clock
// and the stream, through the same reducer as the phones, so a reloaded stage
// draws the same picture once the replay has arrived.

import type { StageContext, StageViewInstance } from '../types';
import { PALETTE, FONT, drawAvatar, drawText, fillRoundRect, rgba } from '../kit';
import { TEAM_COLOUR, TEAM_NAME, drawMeter } from './draw';
import { applyMessage, finalWinner, initPower, leadSize, leader, powerStatus, stepMarker, teamMean, type Marker, type PowerState, type Team } from './logic';

declare global {
  interface Window {
    __powerStage?: { state(): PowerState; shown(): number; status(): string };
  }
}

const W = 1280;
const H = 600;
const METER = { x0: 110, x1: 1170, cy: 218, h: 92, knobR: 62 };
const ROWS_Y = 322;
const COL_W = 540;
const COL_X: Record<Team, number> = { a: 60, b: W - 60 - COL_W };

function textWidth(c: CanvasRenderingContext2D, text: string, size: number, weight = 800): number {
  c.save();
  c.font = `${weight} ${size}px ${FONT}`;
  const w = c.measureText(text).width;
  c.restore();
  return w;
}

function fit(c: CanvasRenderingContext2D, text: string, size: number, maxW: number): string {
  if (textWidth(c, text, size) <= maxW) return text;
  let t = Array.from(text);
  while (t.length > 1 && textWidth(c, t.join('') + '…', size) > maxW) t = t.slice(0, -1);
  return t.join('') + '…';
}

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  container.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;position:absolute;inset:0;width:100%;height:100%';
  container.appendChild(canvas);
  const g = canvas.getContext('2d')!;
  const ids = ctx.players.map((p) => p.id);
  const byId = new Map(ctx.players.map((p) => [p.id, p]));
  let state: PowerState = initPower(ctx.seed, ids);
  const marker: Marker = { pos: 0, vel: 0 };
  let lastWall = performance.now();
  const born = lastWall;
  let lastMessageWall = 0;

  const off = ctx.onMessage((m) => {
    const next = applyMessage(state, m, ctx.durationMs);
    if (next !== state) {
      state = next;
      lastMessageWall = performance.now();
    }
  });

  function resize(): void {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function draw(): void {
    const wall = performance.now();
    const dt = Math.min(100, wall - lastWall);
    lastWall = wall;
    // A reloaded stage snaps to where the meter is instead of crawling there.
    if (wall - born < 400) {
      marker.pos = state.meter;
      marker.vel = 0;
    } else {
      stepMarker(marker, state.meter, dt);
    }

    const now = ctx.now();
    const timeUp = now >= ctx.durationMs;
    const decided = state.winner !== null && state.decidedAt !== null;
    const winner: Team | null = decided ? state.winner : timeUp ? finalWinner(state) : null;
    const over = decided || timeUp;
    const age = decided ? Math.max(0, now - (state.decidedAt as number)) : timeUp ? Math.max(0, now - ctx.durationMs) : 0;

    const k = Math.min(canvas.width / W, canvas.height / H);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = PALETTE.bg;
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.setTransform(k, 0, 0, k, (canvas.width - W * k) / 2, (canvas.height - H * k) / 2);

    // Wash of the winning colour over the winner's half.
    if (over && winner) {
      const pulse = 0.5 + 0.5 * Math.cos(Math.min(age, 3000) / 180);
      const a = Math.min(1, age / 150) * (0.3 + 0.18 * pulse);
      const gr = g.createLinearGradient(winner === 'a' ? 0 : W, 0, W / 2, 0);
      gr.addColorStop(0, rgba(TEAM_COLOUR[winner], a));
      gr.addColorStop(1, rgba(TEAM_COLOUR[winner], 0));
      g.fillStyle = gr;
      g.fillRect(winner === 'a' ? 0 : W / 2, 0, W / 2, H);
    }

    const meanA = teamMean(state, 'a');
    const meanB = teamMean(state, 'b');

    // Team titles, with the team's average tap count.
    for (const team of ['a', 'b'] as Team[]) {
      const left = team === 'a';
      const x = left ? 60 : W - 60;
      const dim = over && winner && winner !== team ? 0.45 : 1;
      drawText(g, TEAM_NAME[team], x, 44, { size: 56, colour: TEAM_COLOUR[team], align: left ? 'left' : 'right', alpha: dim });
      const tw = textWidth(g, TEAM_NAME[team], 56);
      drawText(g, `avg ${(left ? meanA : meanB).toFixed(0)}`, left ? x + tw + 18 : x - tw - 18, 52, {
        size: 24, colour: PALETTE.textDim, align: left ? 'left' : 'right', alpha: dim,
      });
      // Avatars on their side of the meter.
      state.teams[team].forEach((id, i) => {
        const p = byId.get(id);
        if (!p) return;
        const ax = left ? 60 + 26 + i * 62 : W - 60 - 26 - i * 62;
        g.save();
        g.globalAlpha *= dim;
        drawAvatar(g, ax, 112, 25, p.colour);
        g.restore();
        drawText(g, Array.from(p.name.trim())[0]?.toUpperCase() ?? '', ax, 113, { size: 26, colour: PALETTE.bg, alpha: dim });
      });
    }

    // Centre: the lead, or the verdict.
    if (over) {
      const head = winner ? `${TEAM_NAME[winner]} WINS!` : 'DRAW';
      const colour = winner ? TEAM_COLOUR[winner] : PALETTE.text;
      const pop = 1 + Math.max(0, 1 - age / 260) * 0.45;
      g.save();
      g.translate(W / 2, 54);
      g.scale(pop, pop);
      drawText(g, head, 3, 4, { size: 76, colour: rgba('#000000', 0.45) });
      drawText(g, head, 0, 0, { size: 76, colour });
      g.restore();
    } else {
      const who = leader(state);
      const text = who ? `${TEAM_NAME[who]} +${leadSize(state)}` : 'LEVEL';
      drawText(g, text, W / 2, 54, { size: 44, colour: who ? TEAM_COLOUR[who] : PALETTE.textDim });
    }

    const sinceMsg = lastMessageWall ? wall - lastMessageWall : 1e9;
    drawMeter(g, {
      ...METER, pos: marker.pos,
      lose: over && winner ? (winner === 'a' ? 'b' : 'a') : null,
      win: winner, winGlow: over && winner ? Math.max(0, 1 - age / 600) : 0,
      kick: Math.max(0, 1 - sinceMsg / 140) * 0.5,
    });

    // Rows: every player with their live tap count.
    const maxN = Math.max(state.teams.a.length, state.teams.b.length, 1);
    const rh = Math.min(maxN <= 2 ? 112 : maxN <= 3 ? 88 : 72, Math.floor((H - ROWS_Y - 12) / maxN));
    for (const team of ['a', 'b'] as Team[]) {
      const colour = TEAM_COLOUR[team];
      const dim = over && winner && winner !== team ? 0.4 : 1;
      state.teams[team].forEach((id, i) => {
        const p = byId.get(id);
        if (!p) return;
        const x = COL_X[team];
        const y = ROWS_Y + i * rh;
        const h = rh - 8;
        g.save();
        g.globalAlpha *= dim;
        fillRoundRect(g, x, y, COL_W, h, h * 0.3, PALETTE.surfaceRaised);
        fillRoundRect(g, x, y, 10, h, 5, colour);
        const r = h * 0.36;
        drawAvatar(g, x + 28 + r, y + h / 2, r, p.colour);
        drawText(g, Array.from(p.name.trim())[0]?.toUpperCase() ?? '', x + 28 + r, y + h / 2 + 1, { size: Math.round(r * 1.05), colour: PALETTE.bg });
        const ns = Math.round(h * 0.5);
        drawText(g, fit(g, p.name, ns, COL_W - 28 - r * 2 - 40 - 150), x + 28 + r * 2 + 18, y + h / 2 + 1, {
          size: ns, align: 'left', colour: PALETTE.text,
        });
        drawText(g, String(state.counts[id] ?? 0), x + COL_W - 22, y + h / 2 + 1, {
          size: Math.round(h * 0.68), align: 'right', colour,
        });
        g.restore();
      });
    }
  }

  let raf = 0;
  let dead = false;
  const frame = (): void => {
    if (dead) return;
    draw();
    raf = requestAnimationFrame(frame);
  };
  frame();

  const status = (): string => powerStatus(state, ctx.now(), ctx.durationMs);
  window.__powerStage = { state: () => state, shown: () => marker.pos, status };

  return {
    // The header's text: the lead, "Level", or the verdict.
    status,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      off();
      delete window.__powerStage;
      container.innerHTML = '';
    },
  };
}
