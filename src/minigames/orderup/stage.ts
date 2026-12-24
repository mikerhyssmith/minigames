// Order Up on the big screen: everybody at the counter with the burger they are building, and a customer
// hopping off with each one served. The orders themselves are not shown: that is what the players remember.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { CHARACTER_IDS } from '../../shared/characters';
import { PAL, drawCharacter, drawHead, rect, text } from '../pixel';
import { kitchen } from '../cooking/kitchen';
import { SHOW_W, TIMED_H, label, leader, mountShow } from '../animals/show';
import { BURGER, KINDS, type Kind, makeOrders } from './logic';
import { blob, burger, cross, layer, round } from './draw';

type C = CanvasRenderingContext2D;

const AWAY_MS = 900;
const SLIP_MS = 600;

interface Plate { served: number; layers: number; dropAt: number; servedAt: number; wrongAt: number; wrong: Kind }
// The café's awning along the top of the wall.
function awning(c: C): void {
  for (let x = 0, i = 0; x < SHOW_W; x += 19, i++) {
    const colour = i % 2 ? PAL.snow : PAL.bad;
    round(c, x, -6, 19, 22, 1, PAL.ink, 9);
    round(c, x + 1, -6, 17, 21, 1, colour, 8);
  }
  rect(c, 0, 0, SHOW_W, 3, PAL.woodD);
}

const fresh = (): Plate => ({ served: 0, layers: 0, dropAt: -1e4, servedAt: -1e4, wrongAt: -1e4, wrong: 'patty' });

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const orders = makeOrders(ctx.seed);
  const plates = new Map<string, Plate>(ctx.players.map((p) => [p.id, fresh()]));
  ctx.onMessage((m) => {
    const p = plates.get(m.from);
    if (!p || !Array.isArray(m.data)) return;
    const [tag, a, b] = m.data as [string, number, number];
    if (tag === 'x' && KINDS[a]) {
      p.wrongAt = m.at;
      p.wrong = KINDS[a];
    } else if (tag === 'b') {
      if (a > p.served) p.servedAt = m.at;
      else if (b > p.layers) p.dropAt = m.at;
      p.served = a;
      p.layers = b;
    }
  });
  const score = (id: string): number => {
    const p = plates.get(id);
    return p ? p.served * BURGER + p.layers : 0;
  };

  // One player's place: their character behind the counter at `top`, the plate beside them.
  function station(c: C, i: number, x: number, width: number, top: number, t: number): void {
    const who = ctx.players[i]!;
    const p = plates.get(who.id)!;
    const n = ctx.players.length;
    const big = n <= 6;
    const k = n <= 3 ? 2 : 1;
    const look = { character: who.character as CharacterId, colour: who.colour };
    const w = n <= 3 ? 56 : n === 4 ? 40 : big ? 30 : 26;
    const pitch = n <= 3 ? 8 : big ? 6 : 4;
    const cook = x + Math.round(width * (n <= 3 ? 0.22 : 0.24));
    const at = x + Math.round(width * (n <= 3 ? 0.68 : 0.7));
    const base = top + 4;
    const cheer = t - p.servedAt < 700;
    const sad = t - p.wrongAt < 800;
    // Behind the counter: nothing of them below its edge.
    c.save();
    c.beginPath();
    c.rect(x, 0, width, top);
    c.clip();
    drawCharacter(c, cook, top + (k === 2 ? 10 : 7), { ...look, view: 'front', scale: k, anim: cheer ? 'cheer' : sad ? 'slump' : 'idle', t });
    c.restore();
    blob(c, at - Math.floor(w / 2) - 4, base - 3, w + 8, 7, 3, PAL.white);
    const on = orders[p.served % orders.length]!.slice(0, p.layers);
    burger(c, at, base, on, w, pitch, false, Math.round(10 * Math.max(0, 1 - (t - p.dropAt) / 100)));
    const slip = (t - p.wrongAt) / SLIP_MS;
    if (slip >= 0 && slip < 1) {
      layer(c, p.wrong, at + Math.round(w * slip), base - pitch * (on.length + 2) + Math.round(34 * slip * slip), w - 2, pitch + 1);
      cross(c, at, base - pitch * (on.length + 1) - 6, big ? 6 : 4);
    }
    // The customer goes off with it, hopping.
    const gone = (t - p.servedAt) / AWAY_MS;
    if (gone >= 0 && gone < 1) {
      const cx = at + Math.round((x + width - 8 - at) * gone);
      const y = base - 6 - Math.round(Math.abs(Math.sin(gone * Math.PI * 3)) * 7);
      const hold = big ? 24 : 18;
      drawHead(c, cx - 5 * k, y - 8 * k, { character: CHARACTER_IDS[(ctx.seed + p.served * 7 + i) % CHARACTER_IDS.length]!, colour: PAL.teal, scale: k });
      burger(c, cx, y - 8 * k - 3, orders[(p.served - 1) % orders.length]!, hold, 2, true);
    }
  }

  return mountShow(container, ctx, {
    h: TIMED_H,
    debug: '__orderupStage',
    score,
    status: () => leader(ctx.players, score) || 'Order up!',
    draw(c, t) {
      const n = ctx.players.length;
      const rows = n > 6 ? 2 : 1;
      const perRow = Math.ceil(n / rows);
      const width = Math.floor(SHOW_W / Math.max(2, perRow));
      const rowH = TIMED_H / rows;
      const top = rows === 2 ? 46 : 96;
      for (let row = 0; row < rows; row++) {
        c.save();
        c.translate(0, row * rowH);
        kitchen(c, SHOW_W, rowH, top);
        if (rows === 1) awning(c);
        const here = Math.min(perRow, n - row * perRow);
        const left = Math.floor((SHOW_W - here * width) / 2);
        for (let j = 0; j < here; j++) {
          const i = row * perRow + j;
          const who = ctx.players[i]!;
          const x = left + j * width;
          station(c, i, x, width, top, t);
          // The name under the counter, and how many they have served.
          const count = String(plates.get(who.id)!.served);
          if (rows === 1) {
            label(c, who, x + width / 2, top + 7, width - 2);
            text(c, count, x + width / 2, top + 18, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
          } else {
            label(c, who, x + (width - 14) / 2, top + 9, width - 14);
            text(c, count, x + width - 2, top + 9, { scale: 1, align: 'right', colour: PAL.yellow, shadow: true });
          }
        }
        c.restore();
      }
    },
  });
}
