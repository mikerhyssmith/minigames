// Two mock scenes for the rig gallery (?scene=breakaway, ?scene=save): phone-sized
// canvases at 2 CSS px per art px, to judge the back and front views and the far size
// in the setting they are for. Not game code.

import { CHARACTERS } from '../../../shared/characters';
import { PAL } from '../palette';
import { drawCharacter, drawProp } from './render';

const TEAM = ['#ff5a5f', '#4d8dff', '#7ed957', '#ffd23f', '#ff914d', '#c77dff', '#00c2a8', '#ff5a8a', '#59aee0', '#e8762c', '#a8e063', '#f5a3c7'];

export function renderScene(el: HTMLElement, kind: string): void {
  const W = Math.floor(window.innerWidth / 2);
  const H = Math.floor(window.innerHeight / 2);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  cv.style.cssText = `image-rendering:pixelated;width:${W * 2}px;height:${H * 2}px;display:block`;
  // dev only: take over the whole page so the canvas is exactly phone-sized
  void el;
  document.body.style.cssText = 'margin:0;padding:0;background:#000;overflow:hidden';
  document.body.replaceChildren(cv);
  const c = cv.getContext('2d')!;
  c.fillStyle = '#2f8f4e';
  c.fillRect(0, 0, W, H);
  const t = 0;
  if (kind === 'props') {
    c.fillStyle = PAL.night;
    c.fillRect(0, 0, W, H);
    [6, 8, 10, 12].forEach((n, i) => drawProp(c, 20 + i * 24, 20, { kind: 'curlingStone', view: 'top', size: n, colour: '#ff5a5f' }));
    drawProp(c, 30, 46, { kind: 'curlingStone', colour: '#4d8dff' });
    drawProp(c, 70, 46, { kind: 'startingBlocks' });
    drawProp(c, 40, 100, { kind: 'trackBike' });
    drawProp(c, 40, 150, { kind: 'derny' });
    drawProp(c, 85, 22, { kind: 'gloves', colour: '#ff5a5f' });
    drawCharacter(c, 80, 100, { character: 'archer', colour: '#7ed957', anim: 'idle', t, view: 'back' });
    void 0;
  } else if (kind === 'slalom') {
    // a Slalom-like view: snow, gates, your skier from behind at the bottom, five ghosts down the course
    c.fillStyle = PAL.snowField;
    c.fillRect(0, 0, W, H);
    for (let y = 30; y < H; y += 60) {
      const gxs = (y * 7) % 60 + 50;
      for (const [x, col] of [[gxs, '#e8453c'], [gxs + 56, '#e8453c']] as const) {
        c.fillStyle = PAL.ink;
        c.fillRect(x - 1, y - 11, 4, 14);
        c.fillStyle = col;
        c.fillRect(x, y - 10, 2, 12);
        c.fillStyle = PAL.snow;
        c.fillRect(x, y - 10, 2, 3);
      }
    }
    c.fillStyle = PAL.snowShade;
    for (let y = 20; y < H; y += 20) c.fillRect(((y * 13) % (W - 20)) + 4, y, 10, 1);
    const lean = ['skiLeanLeft', 'skiTuck', 'skiLeanRight', 'skiTuck', 'skiLeanLeft'] as const;
    for (let i = 0; i < 5; i++) {
      const ch = CHARACTERS[(i * 2 + 3) % 12]!;
      drawCharacter(c, 40 + ((i * 53) % (W - 80)), 120 + i * 50, { character: ch.id, colour: TEAM[(i + 4) % 12]!, anim: lean[i]!, t: 0, view: 'back', ghost: true });
    }
    drawCharacter(c, W / 2, H - 40, { character: 'skier', colour: '#ff5a5f', anim: 'skiLeanRight', t: 0, view: 'back' });
  } else if (kind === 'breakaway') {
    // mown stripes and a halfway line
    for (let y = 0; y < H; y += 24) { c.fillStyle = (y / 24) % 2 ? '#2a8447' : '#34994f'; c.fillRect(0, y, W, 12); }
    c.fillStyle = '#e8f0e8';
    c.fillRect(0, 40, W, 1);
    // six ghost runners (ghost: true), the other five rivals as 3 x 3 team-colour markers
    for (let i = 0; i < 11; i++) {
      const x = 20 + ((i * 37) % (W - 40));
      const y = H - 60 - (i % 3) * 26 + (i % 2) * 8;
      if (i < 6) {
        drawCharacter(c, x, y, { character: CHARACTERS[(i + 1) % 12]!.id, colour: TEAM[(i + 3) % 12]!, anim: 'run', t: i * 90, view: 'back', ghost: true });
      } else {
        c.fillStyle = PAL.ink;
        c.fillRect(x - 2, y - 14, 5, 5);
        c.fillStyle = TEAM[(i + 3) % 12]!;
        c.fillRect(x - 1, y - 13, 3, 3);
      }
    }
    // 6 defenders facing us
    for (let i = 0; i < 6; i++) {
      drawCharacter(c, 24 + i * ((W - 48) / 5) + (i % 2) * 6, 100 + (i % 2) * 30, { character: 'npc', colour: '#222a35', anim: i % 3 === 0 ? 'defendSet' : 'run', t: i * 110, view: 'front' });
    }
    drawCharacter(c, W / 2, H - 20, { character: 'rugby', colour: '#ff5a5f', anim: 'carryRun', t, view: 'back' });
  } else {
    // penalty save: the camera is behind your keeper, who stands on the goal line inside the frame
    const gw = Math.min(150, W - 8);
    const gh = 65;
    const gx = Math.floor((W - gw) / 2);
    const line = Math.round(H * 0.8) - 30;            // the goal line, where the keeper stands
    const gy = line - gh + 6;       // the crossbar
    for (let y = 0; y < H; y += 24) { c.fillStyle = (y / 24) % 2 ? '#2a8447' : '#34994f'; c.fillRect(0, y, W, 12); }
    // the net behind the keeper: one dark tone, no pattern, so the ghosts in front of it stay readable
    c.fillStyle = '#17452a';
    c.fillRect(gx, gy, gw, line - gy + 2);
    // posts and bar: snow with an ink outline
    c.fillStyle = PAL.ink;
    c.fillRect(gx - 1, gy - 1, gw + 2, 4);
    c.fillRect(gx - 1, gy - 1, 4, line - gy + 3);
    c.fillRect(gx + gw - 3, gy - 1, 4, line - gy + 3);
    c.fillStyle = PAL.snow;
    c.fillRect(gx, gy, gw, 2);
    c.fillRect(gx, gy, 2, line - gy + 2);
    c.fillRect(gx + gw - 2, gy, 2, line - gy + 2);
    // the goal line
    c.fillStyle = PAL.snow;
    c.fillRect(0, line + 2, W, 1);
    // six ghost keepers (ghost: true) mid-dive, the other five rivals as 3 x 3 team-colour markers
    const dives = ['keeperDiveLow', 'keeperDiveMid', 'keeperDiveHigh'] as const;
    for (let i = 0; i < 6; i++) {
      const ch = CHARACTERS[(i + 2) % 12]!;
      const left = i % 2 === 0;
      drawCharacter(c, gx + 18 + Math.round((i * (gw - 36)) / 5), line - (i % 3) * 2, {
        character: ch.id, colour: TEAM[i % 12]!, anim: dives[i % 3]!, t: 250, view: 'back', facing: left ? 'right' : 'left', ghost: true,
      });
    }
    for (let i = 6; i < 11; i++) {
      const mx = gx + 12 + ((i - 6) * (gw - 24)) / 4;
      c.fillStyle = PAL.ink;
      c.fillRect(Math.round(mx) - 2, line - 14, 5, 5);
      c.fillStyle = TEAM[i % 12]!;
      c.fillRect(Math.round(mx) - 1, line - 13, 3, 3);
    }
    // your keeper, normal size, set on the line
    drawCharacter(c, W / 2, line, { character: 'footballer', colour: '#ff5a5f', anim: 'keeperSet', t, view: 'back' });
    // the taker, far, behind the spot; the ball on the spot
    const spot = gy - 34;
    c.fillStyle = PAL.snow;
    c.fillRect(W / 2 - 1, spot + 3, 3, 1);
    drawCharacter(c, W / 2 - 6, spot - 3, { character: 'npc', colour: '#222a35', anim: 'kickRunUp', t, view: 'front', size: 'far' });
    drawProp(c, W / 2, spot, { kind: 'football', size: 3, shadow: spot + 2 });
  }
  void PAL;
}
