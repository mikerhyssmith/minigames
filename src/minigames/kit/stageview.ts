// The stage view for arena games: the arena drawn from above on the left, a
// roster with IN and OUT on the right. The game supplies the board (drawBoard,
// from game time alone); everyone's position comes from the kit's ghost messages
// (['g', x, y]) and a player's fall from a normal ['out'], both interpolated a
// little in the past exactly as on the phones, so what the stage shows is
// consistent with itself. It depends on nothing but the StageContext, so a
// reloaded stage draws the same picture once the replay has arrived.

import './stageview.css';
import type { GameMessage, MinigamePlayer, StageContext, StageViewInstance } from '../types';
import { PALETTE } from './colour';
import { drawAvatar, drawText } from './draw';
import { ARENA_H, ARENA_W } from './geometry';
import { GHOST_DELAY_MS, GHOST_TAG, GhostBook } from './ghosts';
import { rgba } from './colour';

export interface ArenaRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ArenaStageOptions {
  // The part of the 360 x 640 arena to show (default all of it); the board's own bounds, with a margin.
  focus?: ArenaRect;
  avatarRadius?: number;
  // Draw the board at t ms since go (already shifted into the past with the avatars).
  drawBoard(c: CanvasRenderingContext2D, t: number): void;
  // Tag of the normal message that marks a player as out. Default 'out'.
  outTag?: string;
  // For a game with no fall: the roster just lists the players.
  roster?: boolean;
  // Players with a role instead of IN or OUT (the gunner in Crossfire): player id -> the tag's
  // label (and colour). Their row sits at the top, wears the tag, and is never marked OUT or won.
  // The avatar of such a player is drawn as usual if the game sends ghost messages for them.
  roles?: Record<string, { label: string; colour?: string }>;
}

export const OUT_SINK_MS = 450;

// What the debug handle (window.__stageView, for the e2e test) reports.
export interface StageViewDebug {
  avatars(): { id: string; x: number; y: number; out: boolean; shown: boolean }[];
  roster(): { id: string; name: string; out: boolean; role: string | null }[];
  messages(): number;
}

declare global {
  interface Window {
    __stageView?: StageViewDebug;
  }
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export function mountArenaStage(container: HTMLElement, ctx: StageContext, opts: ArenaStageOptions): StageViewInstance {
  const focus = opts.focus ?? { x: 0, y: 0, w: ARENA_W, h: ARENA_H };
  const radius = opts.avatarRadius ?? 16;
  const outTag = opts.outTag ?? 'out';
  const players = ctx.players;
  const byId = new Map(players.map((p) => [p.id, p]));
  const book = new GhostBook();
  const outs = new Map<string, number>(); // player id -> ms since go the player went out (server receive time)
  let received = 0;

  container.innerHTML = '';
  const wrap = el('div', 'as-wrap');
  wrap.style.setProperty('--ar', String(focus.w / focus.h));
  wrap.style.setProperty('--n', String(Math.max(1, players.length)));
  const box = el('div', 'as-arena');
  const canvas = el('canvas', 'as-canvas') as HTMLCanvasElement;
  box.appendChild(canvas);
  const list = el('ol', 'as-roster');
  wrap.append(box, list);
  container.appendChild(wrap);
  const g = canvas.getContext('2d')!;

  const off = ctx.onMessage((m: GameMessage) => {
    received++;
    const d = m.data;
    if (!Array.isArray(d)) return;
    if (d[0] === GHOST_TAG) {
      const [, x, y, s] = d; // a pose code (s) is for the sports stage; the arena helper ignores it
      if (typeof x === 'number' && typeof y === 'number') book.push(m.from, m.at, x, y, typeof s === 'number' ? s : undefined);
    } else if (d[0] === outTag && byId.has(m.from) && !outs.has(m.from)) {
      outs.set(m.from, m.at);
    }
  });

  // The picture is drawn this far in the past, like a ghost on a phone.
  const shown = (): number => ctx.now() - GHOST_DELAY_MS;
  const isOut = (id: string, t: number): boolean => {
    const at = outs.get(id);
    return at !== undefined && t >= at;
  };

  function resize(): void {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const avail = list.getBoundingClientRect().height || r.height;
    wrap.style.setProperty('--avail', `${Math.round(avail)}px`);
    fitNames();
  }
  // A name is shown whole if it can be: a name wider than its row's room is made smaller until it
  // fits (down to 50%), and only then cut with an ellipsis. Run after the roster is built and on resize.
  function fitNames(): void {
    for (const n of Array.from(list.querySelectorAll<HTMLElement>('.as-name'))) {
      n.style.fontSize = '';
      for (let k = 0.95; n.scrollWidth > n.clientWidth + 1 && k >= 0.5; k -= 0.05) n.style.fontSize = `${k.toFixed(2)}em`;
    }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(box);
  observer.observe(wrap);
  resize();

  function drawAvatarOf(c: CanvasRenderingContext2D, p: MinigamePlayer, x: number, y: number, alpha: number, t: number): void {
    const outAt = outs.get(p.id);
    const sink = outAt !== undefined && t >= outAt ? clamp01((t - outAt) / OUT_SINK_MS) : 0;
    if (sink >= 1) return;
    c.save();
    c.globalAlpha *= alpha * (1 - sink);
    c.fillStyle = rgba('#000000', 0.3);
    c.beginPath();
    c.ellipse(x + 2, y + radius * 0.9, radius * 0.95, radius * 0.45, 0, 0, Math.PI * 2);
    c.fill();
    drawAvatar(c, x, y - sink * 6, radius, p.colour, { scale: 1 - sink * 0.7 });
    c.restore();
    const initial = Array.from(p.name.trim())[0]?.toUpperCase();
    if (initial && sink < 0.4) {
      drawText(c, initial, x, y + radius * 0.06, { size: Math.round(radius * 1.05), colour: PALETTE.bg, alpha: alpha * (1 - sink * 2.5) });
    }
    if (sink === 0) drawText(c, p.name, x, y + radius + 11, { size: 11, colour: PALETTE.text, alpha: alpha * 0.9 });
  }

  function draw(): void {
    const t = shown();
    const k = canvas.width / focus.w;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = PALETTE.bg;
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.setTransform(k, 0, 0, k, -focus.x * k, -focus.y * k);
    g.save();
    g.beginPath();
    g.rect(focus.x, focus.y, focus.w, focus.h);
    g.clip();
    opts.drawBoard(g, t);
    // Out players first, so the living are drawn over a sinking avatar.
    const poses = players
      .map((p) => ({ p, pose: book.pose(p.id, ctx.now()) }))
      .filter((x): x is { p: MinigamePlayer; pose: NonNullable<ReturnType<GhostBook['pose']>> } => x.pose !== null);
    poses.sort((a, b) => Number(isOut(b.p.id, t)) - Number(isOut(a.p.id, t)));
    for (const { p, pose } of poses) drawAvatarOf(g, p, pose.x, pose.y, pose.alpha, t);
    g.restore();
  }

  // The roster is rebuilt only when somebody's state changes.
  let rosterKey = '';
  function updateRoster(): void {
    const t = shown();
    const timeUp = ctx.now() >= ctx.durationMs;
    const roleOf = (id: string) => opts.roles?.[id];
    const isRole = (id: string): boolean => roleOf(id) !== undefined;
    const roled = players.filter((p) => isRole(p.id));
    const out = players.filter((p) => !isRole(p.id) && isOut(p.id, t)).sort((a, b) => outs.get(b.id)! - outs.get(a.id)!);
    const live = players.filter((p) => !isRole(p.id) && !isOut(p.id, t));
    const ordered = opts.roster === false ? players : [...roled, ...live, ...out];
    const key = ordered.map((p) => `${p.id}${isRole(p.id) ? 'r' : isOut(p.id, t) ? 'o' : timeUp ? 'w' : 'i'}`).join();
    if (key === rosterKey) return;
    rosterKey = key;
    list.innerHTML = '';
    for (const p of ordered) {
      const role = roleOf(p.id);
      const o = !role && isOut(p.id, t);
      const li = el('li', role ? 'as-row role' : o ? 'as-row out' : timeUp ? 'as-row in won' : 'as-row in');
      if (role?.colour) li.style.setProperty('--role', role.colour);
      li.dataset.player = p.id;
      li.style.setProperty('--c', p.colour);
      const dot = el('span', 'as-dot');
      dot.textContent = Array.from(p.name.trim())[0]?.toUpperCase() ?? '';
      const name = el('span', 'as-name');
      name.textContent = p.name;
      li.append(dot, name);
      if (opts.roster !== false) {
        const tag = el('span', 'as-tag');
        tag.textContent = role ? role.label : o ? 'OUT' : 'IN';
        li.appendChild(tag);
      }
      list.appendChild(li);
    }
    fitNames();
  }

  let raf = 0;
  let dead = false;
  const frame = (): void => {
    if (dead) return;
    draw();
    updateRoster();
    raf = requestAnimationFrame(frame);
  };
  frame();

  window.__stageView = {
    avatars: () =>
      players.map((p) => {
        const t = shown();
        const pose = book.pose(p.id, ctx.now());
        return { id: p.id, x: pose?.x ?? NaN, y: pose?.y ?? NaN, out: isOut(p.id, t), shown: pose !== null };
      }),
    roster: () => players.map((p) => ({ id: p.id, name: p.name, out: !opts.roles?.[p.id] && isOut(p.id, shown()), role: opts.roles?.[p.id]?.label ?? null })),
    messages: () => received,
  };

  return {
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      off();
      delete window.__stageView;
      container.innerHTML = '';
    },
  };
}

function el(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}
