// Power Struggle on the phone: mash the pad, watch the meter. The rules are in
// logic.ts (a reducer over the game-channel stream, shared with the stage); this
// file is input, the count messages and drawing on top of the kit.

import { formatScore } from '../meta';
import type { MinigameContext, MinigameInstance } from '../types';
import {
  FONT, PALETTE, drawAvatar, drawHud, drawText, fillBackground, fillRoundRect, fitSize, lighten, roundRectPath, darken, mountGame, rgba,
  type Frame,
} from '../kit';
import { TEAM_COLOUR, TEAM_NAME, drawMeter, drawTeamTag } from './draw';
import {
  COUNT_TAG, SEND_EVERY_MS, applyMessage, finalWinner, initPower, powerScore, stepMarker, tapsFromStream, teamShare,
  type Marker, type PowerState, type Team,
} from './logic';

declare global {
  interface Window {
    // Debug handle for scripted play: the stream's state, my local count and the marker.
    __power?: { state(): PowerState; taps(): number; shown(): number; team(): Team; result(): { winner: Team | null; score: number } | null };
  }
}

// Layout in the 360 x 640 arena.
const PILL_Y = 42;
const PILL_H = 28;
const AV_Y = 92;
const AV_R = 11;
const AV_STEP = 26;
const METER = { x0: 46, x1: 314, cy: 152, h: 40, knobR: 24 };
const ROSTER_Y = 208;
const ROSTER_STEP = 15;
const COUNT_Y = 322;
const PAD = { x: 16, y: 352, w: 328, h: 274, r: 32 };
const PAD_TOP_HIT = PAD.y - 14; // a press this far down or lower counts (thumbs miss edges)
const FINAL_SEND_LEAD_MS = 50;  // the closing count goes just before time-up so its echo is still inside the round
const KICK_MS = 160;

interface Ripple { x: number; y: number; t: number }

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const instance = mountGame(container, ctx, (kit) => {
    const me = ctx.me;
    let state: PowerState = initPower(ctx.seed, ctx.players.map((p) => p.id));
    const myTeam: Team = state.teamOf[me.id] ?? 'a';
    const byId = new Map(ctx.players.map((p) => [p.id, p]));

    let taps = 0;                 // shown at once; the meter only moves when the echo comes back
    let sentCount = 0;
    let nextSendAt = SEND_EVERY_MS;
    let lastPressT = -1e9;
    const ripples: Ripple[] = [];
    const counted = new Set<number>();
    let held = 0;
    const marker: Marker = { pos: 0, vel: 0 };
    let markerT = 0;
    let result: { winner: Team | null; score: number } | null = null;

    const sendCount = (): void => {
      if (taps === sentCount) return;
      sentCount = taps;
      kit.send([COUNT_TAG, taps]);
    };

    // The stream is the truth. When it says the meter has reached an end, every
    // phone gets there on the same message and finishes with its own score.
    kit.onMessage((m) => {
      const next = applyMessage(state, m, ctx.durationMs);
      if (next === state) return;
      state = next;
      const resumed = tapsFromStream(state, me.id, taps); // a reload brings my old count back in the replay
      if (resumed > taps) taps = sentCount = resumed;
      if (state.winner && !result && kit.phase === 'playing') {
        result = { winner: state.winner, score: powerScore(state, me.id) };
        kit.finish(result.score);
      }
    });

    kit.input({
      maxPointers: 2, // two thumbs
      hold(down, at, id, t) {
        if (!down) {
          if (counted.delete(id)) held = Math.max(0, held - 1);
          return;
        }
        if (at.y < PAD_TOP_HIT) return;
        counted.add(id);
        held++;
        taps++;
        lastPressT = t;
        ripples.push({ x: Math.min(PAD.x + PAD.w, Math.max(PAD.x, at.x)), y: Math.min(PAD.y + PAD.h, Math.max(PAD.y, at.y)), t });
        if (ripples.length > 10) ripples.shift();
      },
    });

    window.__power = {
      state: () => state, taps: () => taps, shown: () => marker.pos, team: () => myTeam, result: () => result,
    };

    const resolve = (): { winner: Team | null; score: number } =>
      result ?? { winner: finalWinner(state), score: powerScore(state, me.id) };

    return {
      update(_dt, t) {
        kit.progress(teamShare(state, me.id));
        if (t >= nextSendAt) {
          nextSendAt += SEND_EVERY_MS;
          sendCount();
        }
        if (t >= ctx.durationMs - FINAL_SEND_LEAD_MS) sendCount();
      },

      draw(c, f: Frame) {
        // The marker eases towards the meter on game time, and keeps going through the afterglow.
        const now = f.t + f.overMs;
        while (markerT + 1000 / 60 <= now) {
          stepMarker(marker, state.meter, 1000 / 60);
          markerT += 1000 / 60;
        }
        const over = f.phase === 'over';
        const res = over ? resolve() : null;
        const winner = res ? res.winner : null;

        fillBackground(c);
        drawHud(c, 'POWER STRUGGLE', f.phase === 'playing' || over ? `${Math.max(0, Math.ceil((ctx.durationMs - f.t) / 1000))}s` : '');

        // Team tags: mine is solid and says so.
        for (const team of ['a', 'b'] as Team[]) {
          const mine = team === myTeam;
          drawTeamTag(c, team, team === 'a' ? 16 : 188, PILL_Y, 156, PILL_H, {
            mine, size: 15, label: mine ? `${TEAM_NAME[team]} (YOU)` : TEAM_NAME[team],
          });
          state.teams[team].forEach((id, i) => {
            const p = byId.get(id);
            if (!p) return;
            const x = team === 'a' ? 28 + i * AV_STEP : 332 - i * AV_STEP;
            drawAvatar(c, x, AV_Y, AV_R, p.colour, { alpha: team === myTeam ? 1 : 0.85 });
            drawText(c, Array.from(p.name.trim())[0]?.toUpperCase() ?? '', x, AV_Y + 1, { size: 12, colour: PALETTE.bg });
          });
        }

        const kick = Math.max(0, 1 - (f.t - lastPressT) / KICK_MS);
        drawMeter(c, {
          ...METER, pos: marker.pos, mine: myTeam,
          lose: over && winner ? (winner === 'a' ? 'b' : 'a') : null,
          win: winner, winGlow: over && winner ? Math.max(0, 1 - f.overMs / 500) : 0,
          kick: Math.min(1, kick) * 0.6,
        });

        // Who is on which team (bigger when there is room).
        const maxTeam = Math.max(state.teams.a.length, state.teams.b.length);
        const rosterSize = maxTeam <= 3 ? 17 : 13;
        const rosterStep = maxTeam <= 3 ? 24 : ROSTER_STEP;
        for (const team of ['a', 'b'] as Team[]) {
          state.teams[team].forEach((id, i) => {
            const p = byId.get(id);
            if (!p) return;
            const isMe = id === me.id;
            const y = ROSTER_Y + 4 + i * rosterStep;
            const left = team === 'a';
            const x = left ? 18 : 342;
            const label = isMe ? `${p.name} (you)` : p.name;
            c.save();
            c.fillStyle = p.colour;
            c.beginPath();
            c.arc(left ? x + 5 : x - 5, y, rosterSize > 14 ? 5 : 4, 0, Math.PI * 2);
            c.fill();
            c.restore();
            drawText(c, label, left ? x + 16 : x - 16, y + 1, {
              size: rosterSize, align: left ? 'left' : 'right', colour: isMe ? PALETTE.text : PALETTE.textDim, weight: isMe ? 900 : 700,
            });
          });
        }

        // My taps, counted the instant I press.
        drawText(c, String(taps), 180, COUNT_Y, { size: 46, colour: PALETTE.text });
        drawText(c, taps === 1 ? 'TAP' : 'TAPS', 180 + 14 + 13 * String(taps).length, COUNT_Y + 8, {
          size: 14, colour: PALETTE.textDim, align: 'left',
        });

        // The pad: it sinks and brightens on every press, ripples spread from the thumb.
        const colour = TEAM_COLOUR[myTeam];
        const press = Math.min(1, Math.max(0, 1 - (f.t - lastPressT) / 130)) * (f.phase === 'playing' ? 1 : 0);
        const down = held > 0 && f.phase === 'playing' ? 1 : 0;
        const sink = Math.max(press, down * 0.7);
        const dy = 7 * (1 - sink);
        const s = 1 - 0.022 * sink;
        c.save();
        c.translate(PAD.x + PAD.w / 2, PAD.y + PAD.h / 2);
        c.scale(s, s);
        c.translate(-(PAD.x + PAD.w / 2), -(PAD.y + PAD.h / 2));
        fillRoundRect(c, PAD.x, PAD.y + 7, PAD.w, PAD.h, PAD.r, darken(colour, 0.62)); // the pad's foot
        c.translate(0, 7 - dy);
        const face = lighten(darken(colour, 0.12), sink * 0.3);
        fillRoundRect(c, PAD.x, PAD.y, PAD.w, PAD.h, PAD.r, face);
        fillRoundRect(c, PAD.x + 10, PAD.y + 10, PAD.w - 20, PAD.h - 20, PAD.r - 8, rgba('#000000', 0.1));
        fillRoundRect(c, PAD.x + 14, PAD.y + 12, PAD.w - 28, 18, 9, rgba('#ffffff', 0.16 + 0.12 * sink));
        c.save();
        roundRectPath(c, PAD.x, PAD.y, PAD.w, PAD.h, PAD.r);
        c.clip();
        for (const r of ripples) {
          const age = f.t - r.t;
          if (age < 0 || age > 420) continue;
          const k = age / 420;
          c.strokeStyle = rgba('#ffffff', 0.55 * (1 - k));
          c.lineWidth = 5 * (1 - k) + 1;
          c.beginPath();
          c.arc(r.x, r.y - 0, 12 + 90 * k, 0, Math.PI * 2);
          c.stroke();
        }
        c.restore();
        const label = f.phase === 'ready' ? 'GET READY' : 'TAP!';
        drawText(c, label, PAD.x + PAD.w / 2, PAD.y + PAD.h / 2, {
          size: f.phase === 'ready' ? 40 : 84, colour: '#ffffff', alpha: f.phase === 'ready' ? 0.85 : 0.2 + 0.25 * sink,
        });
        if (f.phase === 'playing' && f.t < 3500) {
          drawText(c, 'Tap with both thumbs', PAD.x + PAD.w / 2, PAD.y + PAD.h - 30, {
            size: 17, colour: '#ffffff', alpha: 0.75 * Math.min(1, (3500 - f.t) / 600),
          });
        }
        c.restore();

        if (over && res) drawResult(c, f, res, myTeam, taps, state);
      },

      score() {
        sendCount(); // once more at the end; the reducer ignores it if it lands after time-up
        result = result ?? { winner: finalWinner(state), score: powerScore(state, me.id) };
        return result.score;
      },
    };
  });

  return {
    start: () => instance.start(),
    end: () => instance.end(),
    destroy() {
      delete window.__power;
      instance.destroy();
    },
  };
}

function drawResult(
  c: CanvasRenderingContext2D, f: Frame, res: { winner: Team | null; score: number }, myTeam: Team, _taps: number, _s: PowerState,
): void {
  const a = Math.min(1, f.overMs / 160);
  const pop = 1 + Math.max(0, 1 - f.overMs / 220) * 0.3;
  const won = res.winner === myTeam;
  const tint = res.winner ? TEAM_COLOUR[res.winner] : PALETTE.textDim;
  c.fillStyle = rgba(tint, 0.3 * (1 - Math.min(1, f.overMs / 900) * 0.5) * a);
  c.fillRect(0, 0, 360, 640);
  c.save();
  c.globalAlpha = a;
  fillRoundRect(c, 24, 256, 312, 190, 28, rgba(PALETTE.bg, 0.92));
  c.restore();
  // The panel is 312 wide. Fonts differ from phone to phone, so the headline is fitted to it (not
  // measured on this machine and trusted), and the pop at the start never carries it past the edge.
  const head = res.winner ? `${TEAM_NAME[res.winner]} WINS` : 'DRAW';
  const headSize = fitSize(c, head, 46, 284);
  c.save();
  c.font = `800 ${headSize}px ${FONT}`;
  const headW = c.measureText(head).width;
  c.restore();
  const popK = Math.min(pop, 304 / Math.max(1, headW));
  c.save();
  c.globalAlpha = a;
  c.translate(180, 318);
  c.scale(popK, popK);
  drawText(c, head, 3, 4, { size: headSize, colour: rgba('#000000', 0.4) });
  drawText(c, head, 0, 0, { size: headSize, colour: tint });
  c.restore();
  const verdict = res.winner ? (won ? 'YOU WON!' : 'You lost') : 'Nobody wins a draw';
  drawText(c, verdict, 180, 376, {
    size: fitSize(c, verdict, 26, 284), colour: won ? PALETTE.good : res.winner ? PALETTE.bad : PALETTE.text, alpha: a,
  });
  const line = formatScore('power', res.score);
  drawText(c, line, 180, 418, { size: fitSize(c, line, 20, 284), colour: PALETTE.text, alpha: a * 0.9 });
}
