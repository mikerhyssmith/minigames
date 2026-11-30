// Power Struggle drawing shared by the phone and the stage: the team colours and
// the meter itself, a rope-striped track with a knob that rides on it.

import { PALETTE, darken, drawText, lighten, rgba, roundRectPath } from '../kit';
import { TEAM_LABEL, type Team } from './logic';

// Fixed for every phone and the stage, and separate from the players' own colours.
export const TEAM_COLOUR: Record<Team, string> = { a: PALETTE.teal, b: PALETTE.pink };
export const TEAM_NAME: Record<Team, string> = { a: TEAM_LABEL.a.toUpperCase(), b: TEAM_LABEL.b.toUpperCase() };

export interface MeterOpts {
  x0: number;          // track left
  x1: number;          // track right
  cy: number;          // track centre y
  h: number;           // track height
  knobR: number;
  pos: number;         // marker, -1 (team B's end) to 1 (team A's end)
  mine?: Team | null;  // my side gets a bright underline
  lose?: Team | null;  // the side that lost is dimmed
  win?: Team | null;
  winGlow?: number;    // 0..1 pulse on the winning end
  kick?: number;       // 0..1: the knob swells for a moment after a tap
}

export function meterX(o: Pick<MeterOpts, 'x0' | 'x1'>, pos: number): number {
  return o.x0 + ((pos + 1) / 2) * (o.x1 - o.x0);
}

export function drawMeter(c: CanvasRenderingContext2D, o: MeterOpts): void {
  const { x0, x1, cy, h, knobR } = o;
  const top = cy - h / 2;
  const kx = meterX(o, o.pos);
  const r = h / 2;

  // The groove the rope runs in.
  c.save();
  roundRectPath(c, x0 - r, top, x1 - x0 + 2 * r, h, r);
  c.fillStyle = '#0d0b22';
  c.fill();
  c.clip();

  const stripe = (xa: number, xb: number, colour: string, dir: number): void => {
    if (xb <= xa) return;
    const g = c.createLinearGradient(0, top, 0, top + h);
    g.addColorStop(0, lighten(colour, 0.25));
    g.addColorStop(0.5, colour);
    g.addColorStop(1, darken(colour, 0.3));
    c.fillStyle = g;
    c.fillRect(xa, top, xb - xa, h);
    // Rope strands: diagonal stripes that slide with the knob, so the rope reads as pulled.
    c.save();
    c.beginPath();
    c.rect(xa, top, xb - xa, h);
    c.clip();
    c.strokeStyle = rgba('#000000', 0.16);
    c.lineWidth = Math.max(2, h * 0.09);
    const pitch = h * 0.5;
    const shift = ((((o.pos * 1.5 * (x1 - x0)) / 2) * dir) % pitch + pitch) % pitch;
    for (let x = xa - h - pitch + shift; x < xb + h; x += pitch) {
      c.beginPath();
      c.moveTo(x, top + h);
      c.lineTo(x + h * 0.6, top);
      c.stroke();
    }
    c.restore();
  };
  stripe(x0 - r, kx, TEAM_COLOUR.a, 1);
  stripe(kx, x1 + r, TEAM_COLOUR.b, 1);

  // Dim the side that lost; pulse the end of the one that won.
  if (o.lose) {
    c.fillStyle = rgba(PALETTE.bg, 0.62);
    if (o.lose === 'a') c.fillRect(x0 - r, top, kx - (x0 - r), h);
    else c.fillRect(kx, top, x1 + r - kx, h);
  }
  if (o.win && (o.winGlow ?? 0) > 0) {
    c.fillStyle = rgba('#ffffff', 0.45 * (o.winGlow ?? 0));
    c.fillRect(x0 - r, top, x1 - x0 + 2 * r, h);
  }

  // Centre line, and the two ends where a team wins.
  c.fillStyle = rgba('#ffffff', 0.5);
  c.fillRect((x0 + x1) / 2 - 1.5, top, 3, h);
  c.restore();

  c.save();
  roundRectPath(c, x0 - r, top, x1 - x0 + 2 * r, h, r);
  c.lineWidth = Math.max(2, h * 0.07);
  c.strokeStyle = PALETTE.surfaceRaised;
  c.stroke();
  c.restore();

  // My side: a bright underline in my team's colour under my half of the track.
  if (o.mine) {
    const ux0 = o.mine === 'a' ? x0 - r : (x0 + x1) / 2;
    const ux1 = o.mine === 'a' ? (x0 + x1) / 2 : x1 + r;
    const t = Math.max(3, h * 0.09);
    c.fillStyle = TEAM_COLOUR[o.mine];
    c.fillRect(ux0, top + h + t * 1.2, ux1 - ux0, t);
  }

  // The knob.
  const lead: Team | null = o.pos > 0.02 ? 'a' : o.pos < -0.02 ? 'b' : null;
  const kr = knobR * (1 + 0.16 * (o.kick ?? 0));
  c.save();
  c.fillStyle = rgba('#000000', 0.35);
  c.beginPath();
  c.ellipse(kx + 1, cy + kr * 0.8, kr * 0.95, kr * 0.4, 0, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.arc(kx, cy, kr, 0, Math.PI * 2);
  c.fillStyle = lead ? TEAM_COLOUR[lead] : PALETTE.surfaceRaised;
  c.fill();
  c.beginPath();
  c.arc(kx, cy, kr * 0.86, 0, Math.PI * 2);
  c.fillStyle = '#ffffff';
  c.fill();
  c.beginPath();
  c.arc(kx, cy, kr * 0.62, 0, Math.PI * 2);
  c.fillStyle = lead ? darken(TEAM_COLOUR[lead], 0.15) : PALETTE.bg;
  c.fill();
  // A grip of three bars, so the knob reads as something being hauled.
  c.fillStyle = '#ffffff';
  for (const dx of [-1, 0, 1]) c.fillRect(kx + dx * kr * 0.2 - kr * 0.05, cy - kr * 0.3, kr * 0.1, kr * 0.6);
  c.restore();
}

// "TEAL", "PINK": the team's name on a pill in its colour.
export function drawTeamTag(
  c: CanvasRenderingContext2D, team: Team, x: number, y: number, w: number, h: number,
  opts: { mine: boolean; size: number; label?: string },
): void {
  const colour = TEAM_COLOUR[team];
  c.save();
  roundRectPath(c, x, y, w, h, h / 2);
  if (opts.mine) {
    c.fillStyle = colour;
    c.fill();
  } else {
    c.fillStyle = rgba(colour, 0.14);
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = rgba(colour, 0.65);
    c.stroke();
  }
  c.restore();
  drawText(c, opts.label ?? TEAM_NAME[team], x + w / 2, y + h / 2 + 1, {
    size: opts.size, colour: opts.mine ? PALETTE.bg : colour,
  });
}
