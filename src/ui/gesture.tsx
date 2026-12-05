// <GestureHint>: the demonstrating hand in the DOM, for the phone shell and
// the stage. It draws drawGestureHint into a small canvas (one canvas pixel per
// art pixel), redrawn every display frame from the clock it is given, and shows
// it at a whole number of --px steps with nearest-neighbour scaling.

import { useEffect, useRef } from 'preact/hooks';
import { drawGestureHint, HINT_EXTENT, type GestureId } from '../minigames/pixel/hand';

export interface GestureHintProps {
  gesture: GestureId;
  caption?: string;     // two to four words
  now: () => number;    // game time in ms (serverNow() on the shell and stage)
  scale?: number;       // whole number of --px per art px: 1 on the phone, 2 on the stage
  class?: string;
}

// The art canvas: wide enough for a four-word caption at 1x.
export const HINT_W = 180;
export const HINT_H = HINT_EXTENT.up + HINT_EXTENT.down + 16;
const ORIGIN_X = HINT_W / 2;
const ORIGIN_Y = HINT_EXTENT.up;

export function GestureHint(props: GestureHintProps) {
  const scale = Math.max(1, Math.round(props.scale ?? 1));
  const ref = useRef<HTMLCanvasElement>(null);
  const clock = useRef(props.now);
  clock.current = props.now;

  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext('2d');
    if (!canvas || !c) return;
    c.imageSmoothingEnabled = false;
    let raf = 0;
    const frame = (): void => {
      c.clearRect(0, 0, HINT_W, HINT_H);
      drawGestureHint(c, props.gesture, ORIGIN_X, ORIGIN_Y, clock.current(), props.caption);
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [props.gesture, props.caption]);

  return (
    <span
      class={props.class}
      role="img"
      aria-label={props.caption ?? props.gesture}
      style={`display:inline-block;vertical-align:top;line-height:0;width:calc(var(--px, 2px) * ${HINT_W * scale});height:calc(var(--px, 2px) * ${HINT_H * scale})`}
    >
      <canvas
        ref={ref}
        width={HINT_W}
        height={HINT_H}
        style="display:block;width:100%;height:100%;image-rendering:pixelated"
      />
    </span>
  );
}
