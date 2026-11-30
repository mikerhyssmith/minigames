// Fuse on the stage: the ring of players large, the bomb flying between them,
// the glow in the last 1.5 s of a fuse, the blast and the hit pip landing on the
// player, and how many bombs are left. It reads only the seed, the players, the
// clock and the stream (the same reducer as the phones), so a reloaded stage
// draws the same picture once the replay has arrived.

import type { StageContext, StageViewInstance } from '../types';
import { PALETTE, drawText, rgba } from '../kit';
import {
  BLAST_MS, bombAnchor, bombPose, clamp01, drawBlast, drawBomb, drawPips, drawPlayer, ellipsePerimeter, pipLanding, pulseOf,
  ringPoints, shortName, type Pt, type Ring,
} from './draw';
import {
  BOMB_COUNT, advance, applyMessage, bombsLeft, bombsText, createFuse, glowOf, holdSoFar, type FuseState,
} from './logic';

declare global {
  interface Window {
    // Debug handle for scripted checks: the rules' state as the stage draws it.
    __fuseStage?: { state(): FuseState; t(): number };
  }
}

const STAGE_FLIGHT_MS = 320; // a little slower than on the phones, so a room can follow it

export interface StageLayout {
  u: number;          // size unit: 1 at a 1180 x 530 view
  ring: Ring;
  points: Pt[];
  R: number;          // avatar radius
  nameSize: number;
  midY: number;       // the middle of the free space between the avatars at the top and bottom of the ring
  half: number;       // half the height of that space
}

// Where everyone sits for a view of w x h pixels. Two players face each other
// left and right; otherwise the first is at the top and the rest follow clockwise.
export function stageLayout(n: number, w: number, h: number): StageLayout {
  const u = Math.min(w / 1180, h / 530);
  const rxMax = w * 0.41;
  let R = Math.min((n <= 3 ? 54 : 60) * u, 0.3 * (ellipsePerimeter(rxMax, h * 0.33) / Math.max(1, n)));
  R = Math.max(20 * u, R);
  const nameSize = Math.max(16 * u, Math.min(30 * u, R * 0.55));
  // The name block (name and held time) sits outside the ring, above or below the avatar.
  const block = nameSize * (n <= 6 ? 2.3 : 1.6);
  const ry = Math.max(40, h / 2 - R - block - 10 * u);
  const ring: Ring = { cx: w / 2, cy: h / 2, rx: rxMax, ry };
  const points = ringPoints(n, n === 2 ? Math.PI : -Math.PI / 2, ring);
  // Free space for the "bombs left" readout: between the avatars near the vertical axis.
  let top = 8 * u;
  let bottom = h - 8 * u;
  for (const p of points) {
    if (Math.abs(p.x - ring.cx) > ring.rx * 0.4) continue;
    if (p.y < ring.cy) top = Math.max(top, p.y + R + 8 * u);
    else if (p.y > ring.cy) bottom = Math.min(bottom, p.y - R - 8 * u);
  }
  return { u, ring, points, R, nameSize, midY: (top + bottom) / 2, half: Math.max(20, (bottom - top) / 2) };
}

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const players = ctx.players;
  const n = players.length;
  const ids = players.map((p) => p.id);
  let committed: FuseState = createFuse(ctx.seed, ids);

  container.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  container.appendChild(canvas);
  const g = canvas.getContext('2d')!;
  let W = 1;
  let H = 1;
  let dpr = 1;
  let layout = stageLayout(n, 1180, 530);

  const off = ctx.onMessage((m) => {
    committed = applyMessage(committed, m);
  });

  function resize(): void {
    const r = container.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    const pw = Math.round(W * dpr);
    const ph = Math.round(H * dpr);
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    layout = stageLayout(n, W, H);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  function draw(): void {
    const t = ctx.now();
    const s = advance(committed, t);
    const { u, ring, points, R, nameSize, midY, half } = layout;
    const glow = glowOf(s, t);
    const pulse = pulseOf(glow);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);

    // The track, with a soft glow in the middle that warms as the fuse runs down.
    g.beginPath();
    g.ellipse(ring.cx, ring.cy, ring.rx, ring.ry, 0, 0, Math.PI * 2);
    g.strokeStyle = rgba(PALETTE.surfaceRaised, 0.8);
    g.lineWidth = 6 * u;
    g.stroke();
    if (glow > 0) {
      const grad = g.createRadialGradient(ring.cx, ring.cy, 0, ring.cx, ring.cy, ring.rx);
      grad.addColorStop(0, rgba(PALETTE.bad, 0.2 * glow * (0.6 + 0.4 * pulse)));
      grad.addColorStop(1, rgba(PALETTE.bad, 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
    }

    // The middle: bombs left, big.
    const left = bombsLeft(s);
    const lastBlast = s.explosions[s.explosions.length - 1];
    const popK = lastBlast ? clamp01((t - lastBlast.at) / 400) : 1;
    const k = Math.max(0.4, Math.min(1, half / (92 * u)));
    const cy = midY;
    const hot = lastBlast && t - lastBlast.at < 1400 && t >= lastBlast.at;
    drawText(g, hot ? `${shortName(players[lastBlast!.victim]!.name, 10)} is hit!` : 'BOMBS LEFT', ring.cx, cy - 74 * u * k, {
      size: (hot ? 26 : 20) * u * k, colour: hot ? PALETTE.bad : PALETTE.textDim,
    });
    g.save();
    g.translate(ring.cx, cy - 2 * u * k);
    const sc = 1 + 0.25 * Math.sin(Math.PI * popK) * (1 - popK);
    g.scale(sc, sc);
    drawText(g, String(left), 0, 0, { size: 110 * u * k, colour: left === 0 ? PALETTE.textDim : PALETTE.yellow });
    g.restore();
    const iconR = 10 * u * k;
    for (let b = 0; b < BOMB_COUNT; b++) {
      const x = ring.cx + (b - (BOMB_COUNT - 1) / 2) * iconR * 3;
      const y = cy + 72 * u * k;
      const gone = b < s.explosions.length;
      if (gone) {
        g.beginPath();
        g.arc(x, y, iconR * 0.8, 0, Math.PI * 2);
        g.strokeStyle = rgba('#ffffff', 0.25);
        g.lineWidth = 3 * u;
        g.stroke();
      } else {
        g.beginPath();
        g.arc(x, y, iconR, 0, Math.PI * 2);
        g.fillStyle = s.live && b === s.bomb ? PALETTE.yellow : PALETTE.textDim;
        g.fill();
      }
    }

    // Players.
    for (let i = 0; i < n; i++) {
      const p = players[i]!;
      const pt = points[i]!;
      const hurtK = lastBlast && lastBlast.victim === i ? clamp01((t - lastBlast.at) / 600) : 1;
      const holder = s.live && s.holder === i;
      if (holder) {
        g.beginPath();
        g.arc(pt.x, pt.y, R + 10 * u + pulse * 6 * u, 0, Math.PI * 2);
        g.strokeStyle = glow > 0 ? PALETTE.bad : PALETTE.yellow;
        g.lineWidth = 6 * u;
        g.stroke();
      }
      const shake = lastBlast && lastBlast.victim === i && t - lastBlast.at < 300 ? Math.sin(t / 20) * 5 * u * (1 - (t - lastBlast.at) / 300) : 0;
      drawPlayer(g, p, pt.x + shake, pt.y, R, { hurt: 1 - hurtK });
      // Names go outside the ring: above the avatars in the top half, below the rest.
      const above = pt.y < ring.cy - 4 * u;
      const dir = above ? -1 : 1;
      const nameY = pt.y + dir * (R + nameSize * 0.85);
      drawText(g, shortName(p.name, n > 6 ? 9 : 14), pt.x, nameY, {
        size: nameSize, colour: holder ? PALETTE.text : PALETTE.textDim,
      });
      if (n <= 6) {
        drawText(g, `held ${(holdSoFar(s, i, t) / 1000).toFixed(1)}s`, pt.x, nameY + dir * nameSize * 1.0, {
          size: nameSize * 0.62, colour: PALETTE.textDim, alpha: 0.75,
        });
      }
      // Hit pips: beside the avatar, on its outer side.
      const side = pt.x < ring.cx - 30 * u ? -1 : 1;
      const pipSize = Math.max(5 * u, R * 0.15);
      drawPips(g, pt.x + side * (R + pipSize * 3.2), pt.y, s.hits[i]!, pipSize, {
        vertical: true,
        landing: (k) => pipLanding(s, i, k, t),
      });
    }

    // The bomb: beside its holder (toward the middle), flying between players.
    const bombR = R * 0.62;
    const anchor = (i: number): Pt => bombAnchor(points[i]!, ring, R, bombR, 0.4);
    const pose = bombPose(s, t, anchor, STAGE_FLIGHT_MS, 90 * u);
    if (pose) drawBomb(g, pose.x, pose.y, bombR * pose.scale, { glow, t });
    for (const e of s.explosions.slice(-2)) {
      const k = (t - e.at) / BLAST_MS;
      const v = points[e.victim]!;
      if (k > 0 && k < 1) drawBlast(g, v.x, v.y, R, k, ctx.seed * 31 + e.bomb);
    }
    if (lastBlast && t - lastBlast.at < 160) {
      g.fillStyle = rgba('#ffffff', 0.16 * (1 - (t - lastBlast.at) / 160));
      g.fillRect(0, 0, W, H);
    }
  }

  window.__fuseStage = { state: () => advance(committed, ctx.now()), t: () => ctx.now() };

  let raf = 0;
  let dead = false;
  const frame = (): void => {
    if (dead) return;
    draw();
    raf = requestAnimationFrame(frame);
  };
  frame();

  return {
    // The header's count, from the same state as the picture.
    status: () => bombsText(advance(committed, ctx.now())),
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      off();
      delete window.__fuseStage;
      container.innerHTML = '';
    },
  };
}
