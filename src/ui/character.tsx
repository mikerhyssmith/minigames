// <CharacterSprite>: a character as a canvas of art pixels for the DOM (the
// shell, the lobby, the stage). Its time comes from a passed clock, never from
// a timer of its own: the pose is a function of `now() - startAt`, so a phone
// and the stage show the same frame. It repaints only when the frame changes.

import { useEffect, useRef } from 'preact/hooks';
import type { CharacterId } from '../shared/characters';
import { ALPHA } from '../minigames/pixel/palette';
import { drawCharacter, frameAt, resolveAnim } from '../minigames/pixel/rig/render';
import type { Anim, AnimName, PropKind } from '../minigames/pixel/rig/types';

export interface CharacterSpriteProps {
  character: CharacterId;
  colour: string;
  anim?: AnimName | Anim;       // default 'idle'
  startAt?: number;             // clock time the animation started (default 0)
  now?: () => number;           // the clock: serverNow() in the shell and stage (default: performance.now)
  scale?: number;               // CSS px per art px, whole numbers (default 4)
  facing?: 'right' | 'left';
  prop?: PropKind;
  ghost?: boolean;
  label?: string;               // aria-label
}

const FRAME = 32;

export function CharacterSprite(p: CharacterSpriteProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scale = Math.max(1, Math.round(p.scale ?? 4));
  const size = FRAME * scale;

  useEffect(() => {
    const cv = ref.current;
    const c = cv?.getContext('2d');
    if (!cv || !c) return;
    const anim = resolveAnim(p.anim ?? 'idle', p.character);
    const clock = p.now ?? (() => performance.now());
    let raf = 0;
    let lastKey = '';
    const paint = (): void => {
      const t = clock() - (p.startAt ?? 0);
      const key = `${frameAt(anim, t)}|${scale}`;
      if (key !== lastKey) {
        lastKey = key;
        c.clearRect(0, 0, size, size);
        drawCharacter(c, size / 2, size - scale, {
          character: p.character, colour: p.colour, anim, t, scale, facing: p.facing, prop: p.prop,
          alpha: p.ghost ? ALPHA.ghost : undefined,
        });
      }
      if (anim.frames.length > 1) raf = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(raf);
  }, [p.character, p.colour, p.anim, p.startAt, p.now, p.facing, p.prop, p.ghost, scale, size]);

  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      role="img"
      aria-label={p.label ?? p.character}
      style={{ width: `${size}px`, height: `${size}px`, imageRendering: 'pixelated' }}
    />
  );
}
