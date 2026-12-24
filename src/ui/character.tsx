// <CharacterSprite>: a character as a canvas of art pixels for the DOM (the
// shell, the lobby, the stage). Its time comes from a passed clock, never from
// a timer of its own: the pose is a function of `now() - startAt`, so a phone
// and the stage show the same frame. It looks at the clock a few times a second
// and repaints only when the frame changes.

import { useEffect, useRef } from 'preact/hooks';
import type { CharacterId } from '../shared/characters';
import { onShellFrame } from '../client/frames';
import { drawCharacter, frameAt, resolveAnim } from '../minigames/pixel/rig/render';
import type { Anim, AnimName, PropKind, View } from '../minigames/pixel/rig/types';

export interface CharacterSpriteProps {
  character: CharacterId | 'npc';
  colour: string;
  anim?: AnimName | Anim;       // default 'idle'
  view?: View;                  // default 'side'
  startAt?: number;             // clock time the animation started (default 0)
  now?: () => number;           // the clock: serverNow() in the shell and stage (default: performance.now)
  // Whole numbers; see `unit`.
  scale?: number;               // default 4
  facing?: 'right' | 'left';
  prop?: PropKind;
  // 'px' (default): the canvas is sized in `--px` steps, 32 x scale of them (1 CSS px each where --px is
  // unset, as in the gallery). 'css': `scale` is CSS px per art px, for a caller that sizes itself (the stage).
  unit?: 'px' | 'css';
  ghost?: boolean | 'crowd';    // another player: a dithered figure (crowd: one pixel in four)
  size?: 'far' | 'normal';      // far: the 16 x 16 icon
  label?: string;               // aria-label
}

export function CharacterSprite(p: CharacterSpriteProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(p);
  live.current = p; // the effect reads the latest clock and options, so a new `now` function each render does not restart it
  const scale = Math.max(1, Math.round(p.scale ?? 4));
  const far = p.size === 'far';
  const frame = far ? 16 : 32;
  const side = frame * scale;

  useEffect(() => {
    const cv = ref.current;
    const c = cv?.getContext('2d');
    if (!cv || !c) return;
    const anim = resolveAnim(p.anim ?? 'idle', p.character, p.view ?? 'side');
    let lastKey = '';
    const paint = (): void => {
      const o = live.current;
      const t = (o.now ?? (() => performance.now()))() - (o.startAt ?? 0);
      const key = `${frameAt(anim, t)}|${scale}`;
      if (key !== lastKey) {
        lastKey = key;
        c.clearRect(0, 0, side, side);
        drawCharacter(c, side / 2, far ? side : side - scale, {
          character: o.character, colour: o.colour, anim, t, scale, facing: o.facing, prop: o.prop,
          view: o.view, ghost: o.ghost || undefined, size: o.size,
        });
      }
    };
    paint();
    return anim.frames.length > 1 ? onShellFrame(paint) : undefined;
  }, [p.character, p.colour, p.anim, p.view, p.startAt, p.facing, p.prop, p.ghost, p.size, scale, side, far]);

  const css = p.unit === 'css' ? `${side}px` : `calc(var(--px, 1px) * ${side})`;
  return (
    <canvas
      ref={ref}
      width={side}
      height={side}
      role="img"
      aria-label={p.label ?? p.character}
      style={{ width: css, height: css, imageRendering: 'pixelated' }}
    />
  );
}
