// Dev-only page: /dev-gallery.html[?zoom=N]. The pixel kit on show: palette,
// type, UI pieces and (when the rig exists) every character in every pose.
// Each section is a 180 px wide art canvas shown at a whole number of CSS px
// per art px (zoom, default: as many as fit the window, at most 4).

import { h, render } from 'preact';
import '../../shared/theme.css';
import { PixelText } from '../../ui/pixel-text';
import { GestureHint } from '../../ui/gesture';
import {
  ICON, PAL, bar, button, circle, createPixelCanvas, dither, drawSprite, line, nameTag, panel, rect, sprite,
  teamRamp, text, tag, textWidth, GESTURES, type PalName,
} from '../pixel';

const params = new URLSearchParams(location.search);
const requested = Number(params.get('zoom'));
const zoom = Number.isFinite(requested) && requested >= 1
  ? Math.round(requested)
  : Math.max(1, Math.min(4, Math.floor(Math.min(window.innerWidth, 800) / 180)));

document.body.style.cssText = `margin:0;background:${PAL.night};color:${PAL.white};padding:0 0 ${8 * zoom}px`;
const root = document.getElementById('gallery')!;
root.style.cssText = `--px:${zoom}px;width:${180 * zoom}px;margin:0 auto;display:flex;flex-direction:column;gap:${4 * zoom}px`;

function heading(label: string): void {
  const el = document.createElement('div');
  el.style.cssText = `padding-top:${4 * zoom}px`;
  root.appendChild(el);
  render(h(PixelText, { text: label, scale: 2, colour: PAL.yellow, shadow: true }), el);
}

function section(label: string, height: number, draw: (c: CanvasRenderingContext2D) => void): void {
  heading(label);
  const box = document.createElement('div');
  box.style.cssText = `position:relative;width:${180 * zoom}px;height:${height * zoom}px`;
  box.dataset.section = label;
  root.appendChild(box);
  const pc = createPixelCanvas(box, 180, height, () => paint());
  const paint = (): void => {
    pc.c.clearRect(0, 0, 180, height);
    rect(pc.c, 0, 0, 180, height, PAL.night);
    draw(pc.c);
    pc.present();
  };
  paint();
}

// ---------------------------------------------------------------- palette
const names = Object.keys(PAL) as PalName[];
section('Palette', Math.ceil(names.length / 2) * 10 + 44, (c) => {
  names.forEach((name, i) => {
    const x = (i % 2) * 90;
    const y = Math.floor(i / 2) * 10;
    rect(c, x + 1, y + 1, 9, 9, PAL.ink);
    rect(c, x + 2, y + 2, 7, 7, PAL[name]);
    text(c, name, x + 13, y + 1, { colour: PAL.mist });
  });
  const base = Math.ceil(names.length / 2) * 10 + 4;
  text(c, 'Team ramps', 2, base, { colour: PAL.white });
  ['#ff5a8a', '#4d8dff', '#00c2a8', '#ffd23f', '#b06cff', '#ff914d'].forEach((colour, i) => {
    const r = teamRamp(colour);
    const x = 2 + i * 29;
    rect(c, x, base + 11, 27, 7, r.light);
    rect(c, x, base + 18, 27, 7, r.mid);
    rect(c, x, base + 25, 27, 7, r.dark);
  });
});

// ---------------------------------------------------------------- type
const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const lower = 'abcdefghijklmnopqrstuvwxyz';
section('Type', 250, (c) => {
  text(c, upper.slice(0, 15), 2, 2);
  text(c, upper.slice(15), 2, 12);
  text(c, lower.slice(0, 15), 2, 22);
  text(c, lower.slice(15), 2, 32);
  text(c, '0123456789 .,!?:\'-+/%#()=', 2, 42);
  const icons = [ICON.arrow, ICON.tick, ICON.cross, ICON.star, ICON.crown, ICON.heart, ICON.timer];
  text(c, icons.join(' '), 2, 52, { colour: PAL.yellow });
  text(c, 'Quick wizards jump, vexing fog', 2, 66);
  text(c, '30 characters across a phone', 2, 76, { colour: PAL.mist });
  rect(c, 0, 87, textWidth('x'.repeat(30)) + 2, 1, PAL.slate);
  text(c, 'Headline 2x', 2, 92, { scale: 2, colour: PAL.yellow, shadow: true });
  text(c, 'Gunner Ava', 2, 112, { scale: 2, shadow: true });
  text(c, `${ICON.timer}12`, 2, 134, { scale: 3, colour: PAL.good, shadow: true });
  text(c, '3', 2, 164, { scale: 6, shadow: true });
  text(c, 'GO!', 178, 164, { scale: 6, align: 'right', colour: PAL.yellow, shadow: true });
  text(c, 'KQZP', 90, 222, { scale: 4, align: 'center', colour: PAL.teal, shadow: true });
});

// ---------------------------------------------------------------- UI
const heartIcon = sprite({
  rows: ['.AA.AA.', 'ABAAAAA', 'AAAAAAA', '.AAAAA.', '..CAC..', '...C...'],
  keys: { A: 'teamMid', B: 'white', C: 'teamDark' },
});
section('UI', 300, (c) => {
  panel(c, 2, 2, 84, 40);
  text(c, 'Panel', 8, 8);
  text(c, 'navy', 8, 18, { colour: PAL.mist });
  panel(c, 94, 2, 84, 40, { raised: true });
  text(c, 'Raised', 100, 8);
  button(c, 2, 50, 84, 20, 'Start', { main: true });
  button(c, 94, 50, 84, 20, 'Back');
  button(c, 2, 78, 84, 20, 'Pressed', { main: true, pressed: true });
  button(c, 94, 78, 84, 20, 'Pressed', { pressed: true });
  const colours = ['#ff5a8a', '#4d8dff', '#00c2a8', '#ffd23f'];
  [0, 0.25, 0.5, 0.8].forEach((f, i) => bar(c, 2, 108 + i * 8, 120, 7, f, colours[i]!));
  text(c, 'bars', 128, 109, { colour: PAL.mist });
  tag(c, 2, 142, 'OUT', PAL.bad);
  tag(c, 26, 142, 'IN', PAL.navy);
  tag(c, 44, 142, 'HOST', PAL.teal);
  tag(c, 76, 142, 'GUNNER', PAL.yellow);
  nameTag(c, 30, 160, 'Ava', '#ff5a8a');
  nameTag(c, 90, 160, 'Cleo', '#4d8dff');
  nameTag(c, 150, 160, 'Hana', '#ffd23f');
  [0, 1, 2].forEach((i) => drawSprite(c, heartIcon, 6 + i * 12, 182, { ramp: teamRamp(colours[i]!) }));
  drawSprite(c, heartIcon, 50, 182, { ramp: teamRamp(colours[0]!), flip: true });
  drawSprite(c, heartIcon, 64, 182, { ramp: teamRamp(colours[1]!), alpha: 0.5 });
  text(c, 'ramp swap, flip, ghost', 2, 192, { colour: PAL.mist });
  dither(c, 2, 206, 56, 16, PAL.water, PAL.waterD);
  dither(c, 62, 206, 56, 16, PAL.track, PAL.trackD);
  dither(c, 122, 207, 56, 15, PAL.grass, PAL.grassD);
  circle(c, 14, 242, 2, PAL.yellow);
  circle(c, 36, 242, 5, PAL.pink);
  circle(c, 66, 242, 8, PAL.teal, false);
  circle(c, 96, 242, 10, PAL.blue);
  line(c, 116, 232, 176, 252, PAL.white);
  line(c, 116, 252, 176, 232, PAL.orange);
  line(c, 116, 242, 176, 242, PAL.good);
  rect(c, 2, 266, 176, 28, PAL.grass);
  text(c, 'on scenery', 90, 274, { align: 'center', shadow: true });
});

// ---------------------------------------------------------------- gestures
// All eight, animated on the page clock (?freeze=MS stops it), as <GestureHint>:
// at 1x (180 px wide, with captions) and at 2x (the stage size; clipped to the page width, no caption).
const CAPTIONS: Record<string, string> = {
  'pull-release': 'PULL BACK, LET GO', 'hold-sides': 'HOLD A SIDE', drag: 'DRAG ACROSS', 'tap-spot': 'TAP HERE',
  'hold-drag-release': 'HOLD, DRAG, LET GO', 'tap-timing': 'TAP ON GREEN', 'hold-modulate': 'HOLD AND NUDGE', 'tap-rhythm': 'TAP TWICE',
};
const frozen = params.has('freeze') ? Number(params.get('freeze')) : null;
const clock = (): number => (frozen !== null && Number.isFinite(frozen) ? frozen : performance.now());
function gestureSection(label: string, scale: number): void {
  heading(label);
  const box = document.createElement('div');
  box.dataset.section = label;
  box.style.cssText = `display:flex;flex-direction:column;gap:${2 * zoom}px;width:${180 * zoom}px`;
  root.appendChild(box);
  for (const g of GESTURES) {
    const cell = document.createElement('div');
    cell.dataset.gesture = g;
    // The 2x canvas is twice as wide as the page: show its middle.
    cell.style.cssText = scale === 1 ? '' : `width:${180 * zoom}px;overflow:hidden`;
    const inner = document.createElement('div');
    inner.style.cssText = scale === 1 ? '' : `margin-left:${-90 * zoom * (scale - 1)}px`;
    cell.appendChild(inner);
    box.appendChild(cell);
    render(h(GestureHint, { gesture: g, caption: scale === 1 ? CAPTIONS[g] : undefined, now: clock, scale }), inner);
  }
}
gestureSection('Gestures 1x', 1);
gestureSection('Gestures 2x', 2);

// ---------------------------------------------------------------- characters (builder B)
heading('Characters');
const charBox = document.createElement('div');
charBox.style.cssText = `width:${180 * zoom}px;min-height:${12 * zoom}px`;
root.appendChild(charBox);
const rigGallery = import.meta.glob<{ renderCharacterGallery?: (el: HTMLElement) => void }>('../pixel/rig/gallery.ts');
const load = Object.values(rigGallery)[0];
if (load) {
  void load().then((m) => m.renderCharacterGallery?.(charBox));
} else {
  render(h(PixelText, { text: 'rig not built yet', colour: PAL.mist }), charBox);
}
