// <PixelText>: the bitmap font in the DOM (docs/art.md, "Type"). It draws the
// same font as the canvas kit into a small canvas (one canvas pixel per art
// pixel) and shows it at a whole number of --px steps with nearest-neighbour
// scaling. The real text sits in a visually hidden span, so textContent,
// innerText and screen readers still see it.

import { useLayoutEffect, useRef } from 'preact/hooks';
import { PAL } from '../minigames/pixel/palette';
import { text, textWidth, textHeight } from '../minigames/pixel/text';

export interface PixelTextProps {
  text: string;
  scale?: number;       // font scale, whole numbers (1 label, 2 headline, 3 to 6 big numbers)
  colour?: string;      // a PAL colour
  shadow?: boolean;     // 1 px ink shadow below
  class?: string;
}

const HIDDEN =
  'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0';

export function PixelText(props: PixelTextProps) {
  const scale = Math.max(1, Math.round(props.scale ?? 1));
  const colour = props.colour ?? PAL.white;
  const shadow = props.shadow === true;
  const w = Math.max(1, textWidth(props.text, scale));
  const h = textHeight(scale) + (shadow ? 1 : 0);
  const ref = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext('2d');
    if (!canvas || !c) return;
    canvas.width = w;
    canvas.height = h;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, w, h);
    text(c, props.text, 0, 0, { scale, colour, shadow });
  }, [props.text, scale, colour, shadow, w, h]);

  return (
    <span
      class={props.class}
      style={`position:relative;display:inline-block;vertical-align:top;line-height:0;width:calc(var(--px, 2px) * ${w});height:calc(var(--px, 2px) * ${h})`}
    >
      <canvas
        ref={ref}
        width={w}
        height={h}
        aria-hidden="true"
        style="display:block;width:100%;height:100%;image-rendering:pixelated"
      />
      <span style={HIDDEN}>{props.text}</span>
    </span>
  );
}
