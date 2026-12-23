// The character gallery (docs/art.md, "Checking your work"): every character in
// every pose and animation, every keyframe laid out, plus a live row. Called by
// dev-gallery.html; also takes ?scale=, ?char=, ?silhouette=1 and ?only=anim.

import { h, render } from 'preact';
import { CHARACTERS, type CharacterId } from '../../../shared/characters';
import { CharacterSprite } from '../../../ui/character';
import { PAL } from '../palette';
import { CHARACTER_DEFS } from '../characters';
import { renderScene } from './scenes';
import { animLength, drawCharacter, resolveAnim } from './render';
import type { Anim, AnimName, PropKind } from './types';

// One team colour per character, so the gallery shows the palette swap too.
const TEAM_COLOURS = ['#ff5a5f', '#4d8dff', '#7ed957', '#ffd23f', '#ff914d', '#c77dff', '#00c2a8', '#ff5a8a', '#59aee0', '#e8762c', '#a8e063', '#f5a3c7'];

const ANIM_NAMES: AnimName[] = [
  'idle', 'run', 'cheer', 'slump', 'fall', 'catch', 'carry', 'pass', 'sprintSet', 'sprintStart', 'throw', 'pitch',
  'batSwing', 'kick', 'serve', 'dribble', 'jumpShot', 'bowDraw', 'bowHold', 'bowRelease', 'skiTuck', 'skiLeanLeft',
  'skiLeanRight', 'pedal', 'curlDeliver', 'sweep', 'swim', 'skate', 'wave', 'rest',
];

// What the gallery hands everyone in poses that use the game's tool (a game passes `prop` the same way).
const TOOL: Partial<Record<AnimName, PropKind>> = {
  catch: 'rugbyBall', carry: 'rugbyBall', pass: 'rugbyBall', throw: 'baseball', pitch: 'baseball', batSwing: 'bat',
  serve: 'racket', dribble: 'basketball', jumpShot: 'basketball',
};

const CELL = 40; // art px per cell: the 32 x 32 frame with a little spill

interface Live {
  c: CanvasRenderingContext2D;
  character: CharacterId;
  colour: string;
  anim: Anim;
  scale: number;
  silhouette: boolean;
  prop?: PropKind;
}

function cell(scale: number): { cv: HTMLCanvasElement; c: CanvasRenderingContext2D } {
  const cv = document.createElement('canvas');
  cv.width = CELL * scale;
  cv.height = CELL * scale;
  cv.style.imageRendering = 'pixelated';
  cv.style.width = `${CELL * scale}px`;
  cv.style.height = `${CELL * scale}px`;
  const c = cv.getContext('2d')!;
  return { cv, c };
}

function paintCell(c: CanvasRenderingContext2D, scale: number, silhouette: boolean): void {
  c.fillStyle = silhouette ? '#ffffff' : PAL.night;
  c.fillRect(0, 0, CELL * scale, CELL * scale);
  // the 32 x 32 frame and its ground line
  c.fillStyle = silhouette ? '#dddddd' : PAL.navy;
  c.fillRect(4 * scale, 4 * scale, 32 * scale, scale);
  c.fillRect(4 * scale, 35 * scale, 32 * scale, scale);
  c.fillRect(4 * scale, 4 * scale, scale, 32 * scale);
  c.fillRect(35 * scale, 4 * scale, scale, 32 * scale);
  c.fillStyle = silhouette ? '#bbbbbb' : PAL.indigo;
  c.fillRect(4 * scale, 34 * scale, 32 * scale, scale);
}

function drawAt(c: CanvasRenderingContext2D, o: Live, t: number): void {
  paintCell(c, o.scale, o.silhouette);
  drawCharacter(c, 20 * o.scale, 35 * o.scale, {
    character: o.character, colour: o.colour, anim: o.anim, t, scale: o.scale, silhouette: o.silhouette, prop: o.prop,
  });
}

export function renderCharacterGallery(el: HTMLElement): void {
  const q = new URLSearchParams(location.search);
  const sc = q.get('scene');
  if (sc) { renderScene(el, sc); return; }
  let scale = Math.max(1, Math.min(8, Number(q.get('scale')) || 2));
  let silhouette = q.get('silhouette') === '1';
  let only = q.get('only') ?? '';
  let who = q.get('char') ?? 'all';
  const lives: Live[] = [];
  let raf = 0;

  const tick = (): void => {
    const now = performance.now();
    for (const l of lives) {
      const len = animLength(l.anim) + 500;
      drawAt(l.c, l, l.anim.loop ? now : now % len);
    }
    raf = requestAnimationFrame(tick);
  };

  const build = (): void => {
    cancelAnimationFrame(raf);
    lives.length = 0;
    el.replaceChildren();
    el.style.cssText = `background:${PAL.ink};color:${PAL.mist};font:12px monospace;padding:8px`;
    const bar = document.createElement('div');
    bar.style.marginBottom = '8px';
    bar.innerHTML = `scale <select id="g-scale">${[1, 2, 3, 4, 6].map((s) => `<option${s === scale ? ' selected' : ''}>${s}</option>`).join('')}</select>
      <label><input type="checkbox" id="g-sil"${silhouette ? ' checked' : ''}> ink only</label>
      character <select id="g-who"><option>all</option>${CHARACTERS.map((c) => `<option${c.id === who ? ' selected' : ''}>${c.id}</option>`).join('')}</select>
      anim <select id="g-only"><option value="">all</option>${ANIM_NAMES.map((a) => `<option${a === only ? ' selected' : ''}>${a}</option>`).join('')}</select>`;
    el.append(bar);
    (bar.querySelector('#g-scale') as HTMLSelectElement).onchange = (e) => { scale = Number((e.target as HTMLSelectElement).value); build(); };
    (bar.querySelector('#g-sil') as HTMLInputElement).onchange = (e) => { silhouette = (e.target as HTMLInputElement).checked; build(); };
    (bar.querySelector('#g-who') as HTMLSelectElement).onchange = (e) => { who = (e.target as HTMLSelectElement).value; build(); };
    (bar.querySelector('#g-only') as HTMLSelectElement).onchange = (e) => { only = (e.target as HTMLSelectElement).value; build(); };

    // the DOM component, once: every character as a <CharacterSprite> on the shared clock
    const dom = document.createElement('div');
    dom.id = 'g-sprites';
    dom.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px';
    render(h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px' }, CHARACTERS.map((ch, i) => h(CharacterSprite, { key: ch.id, character: ch.id, colour: TEAM_COLOURS[i % TEAM_COLOURS.length]!, anim: 'wave', scale: 2, now: () => performance.now() }))), dom);
    el.append(dom);

    CHARACTERS.forEach((ch, i) => {
      if (who !== 'all' && who !== ch.id) return;
      const colour = TEAM_COLOURS[i % TEAM_COLOURS.length]!;
      const sec = document.createElement('section');
      const registered = CHARACTER_DEFS[ch.id] !== undefined;
      sec.innerHTML = `<h3 style="color:${PAL.yellow};margin:12px 0 4px">${ch.id} (${ch.sport})${registered ? '' : ' - no data yet, showing the test dummy'}</h3>`;
      for (const name of ANIM_NAMES) {
        if (only && only !== name) continue;
        const anim = resolveAnim(name, ch.id);
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:flex-end;gap:2px;margin:2px 0';
        const label = document.createElement('div');
        label.style.cssText = 'width:96px;flex:none';
        label.textContent = `${name} ${animLength(anim)}ms`;
        row.append(label);
        // the live animation first, then every keyframe
        const live = cell(scale);
        row.append(live.cv);
        lives.push({ c: live.c, character: ch.id, colour, anim, scale, silhouette, prop: TOOL[name] });
        let at = 0;
        anim.frames.forEach((_f, fi) => {
          const { cv, c } = cell(scale);
          drawAt(c, { c, character: ch.id, colour, anim, scale, silhouette, prop: TOOL[name] }, at);
          row.append(cv);
          at += anim.ms[fi] ?? 0;
        });
        sec.append(row);
      }
      el.append(sec);
    });
    raf = requestAnimationFrame(tick);
  };
  build();
}

