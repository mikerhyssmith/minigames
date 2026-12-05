// Two mock scenes for the rig gallery (?scene=breakaway, ?scene=save): phone-sized
// canvases at 2 CSS px per art px, to judge the back and front views and the far size
// in the setting they are for. Not game code.

import { CHARACTERS } from '../../../shared/characters';
import { ALPHA, PAL } from '../palette';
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
  if (kind === 'breakaway') {
    // mown stripes and a halfway line
    for (let y = 0; y < H; y += 24) { c.fillStyle = (y / 24) % 2 ? '#2a8447' : '#34994f'; c.fillRect(0, y, W, 12); }
    c.fillStyle = '#e8f0e8';
    c.fillRect(0, 40, W, 1);
    // 11 crowd ghosts, behind the hero, in two loose rows
    for (let i = 0; i < 11; i++) {
      const ch = CHARACTERS[(i + 1) % 12]!;
      drawCharacter(c, 20 + ((i * 37) % (W - 40)), H - 60 - (i % 3) * 26 + (i % 2) * 8, { character: ch.id, colour: TEAM[(i + 3) % 12]!, anim: 'run', t: i * 90, view: 'back', alpha: ALPHA.crowd });
    }
    // 6 defenders facing us
    for (let i = 0; i < 6; i++) {
      drawCharacter(c, 24 + i * ((W - 48) / 5) + (i % 2) * 6, 100 + (i % 2) * 30, { character: 'npc', colour: '#222a35', anim: i % 3 === 0 ? 'defendSet' : 'run', t: i * 110, view: 'front' });
    }
    drawCharacter(c, W / 2, H - 20, { character: 'rugby', colour: '#ff5a5f', anim: 'carryRun', t, view: 'back' });
  } else {
    // penalty save: goal mouth near the bottom, keeper's back to us, taker far away
    c.fillStyle = '#34994f';
    c.fillRect(0, 0, W, H / 2);
    c.fillStyle = '#e8f0e8';
    c.fillRect(W / 2 - 40, 60, 80, 1);
    c.fillRect(W / 2 - 40, 60, 1, 22);
    c.fillRect(W / 2 + 39, 60, 1, 22);
    c.fillRect(W / 2 - 40, 82, 80, 1);
    // 11 ghost keepers in the same goal
    for (let i = 0; i < 11; i++) {
      const ch = CHARACTERS[(i + 2) % 12]!;
      drawCharacter(c, W / 2 - 50 + i * 10, H - 24 - (i % 3) * 3, { character: ch.id, colour: TEAM[i % 12]!, anim: 'keeperSet', t: i * 70, view: 'back', alpha: ALPHA.crowd });
    }
    drawCharacter(c, W / 2, H - 20, { character: 'footballer', colour: '#ff5a5f', anim: 'keeperSet', t, view: 'back' });
    drawCharacter(c, W / 2, 70, { character: 'npc', colour: '#222a35', anim: 'kickRunUp', t, view: 'front', size: 'far' });
    // the ball, stepped by distance: far, mid, near
    drawProp(c, W / 2, 96, { kind: 'football', size: 3, shadow: 97 });
    drawProp(c, W / 2 - 30, 120, { kind: 'football', size: 5, shadow: 122 });
    drawProp(c, W / 2 + 30, 150, { kind: 'football', size: 7, shadow: 153 });
    drawProp(c, W / 2 + 60, 185, { kind: 'football', size: 9, shadow: 190 });
  }
  void PAL;
}
