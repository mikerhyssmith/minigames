// <GestureHint>: the demonstrating hand in the DOM, for the phone shell and
// the stage. It draws drawGestureHint into a small canvas (one canvas pixel per
// art pixel), redrawn every display frame from the clock it is given, and shows
// it at a whole number of --px steps with nearest-neighbour scaling.

import { useEffect, useRef } from 'preact/hooks';
import { DEFAULT_HINT_SCALE, drawGestureHint, hintHeight, HINT_EXTENT, type GestureId } from '../minigames/pixel/hand';

export interface GestureHintProps {
  gesture: GestureId;
  caption?: string;     // two to four words
  now: () => number;    // game time in ms (serverNow() on the shell and stage)
  scale?: number;       // whole number: the hand's size in art px per hand px (default 2; 1 is too small)
  zoom?: number;        // whole number of --px per canvas pixel (default 1; the stage may pass more)
  class?: string;
}

// The art canvas is the phone grid wide, so a four-word caption fits at 1x.
export const HINT_W = 180;

export function GestureHint(props: GestureHintProps) {
  const scale = Math.max(1, Math.round(props.scale ?? DEFAULT_HINT_SCALE));
  const zoom = Math.max(1, Math.round(props.zoom ?? 1));
  const height = hintHeight(scale);
  const originY = HINT_EXTENT.up * scale;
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
      c.clearRect(0, 0, HINT_W, height);
      drawGestureHint(c, props.gesture, HINT_W / 2, originY, clock.current(), props.caption, scale);
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [props.gesture, props.caption, scale, height, originY]);

  return (
    <span
      class={props.class}
      role="img"
      aria-label={props.caption ?? props.gesture}
      style={`display:inline-block;vertical-align:top;line-height:0;width:calc(var(--px, 2px) * ${HINT_W * zoom});height:calc(var(--px, 2px) * ${height * zoom})`}
    >
      <canvas
        ref={ref}
        width={HINT_W}
        height={height}
        style="display:block;width:100%;height:100%;image-rendering:pixelated"
      />
    </span>
  );
}
