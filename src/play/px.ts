// --px for the phone shell: CSS px per art px (docs/art.md, "Scaling"). The
// largest whole number of device pixels per art px that fits 180 art px across
// (choosePixelScale), divided by the device pixel ratio. Set on <html> and
// updated on resize, so every size in play.css is a multiple of var(--px).

import { useEffect, useState } from 'preact/hooks';
import { choosePixelScale } from '../minigames/pixel';

export const SHELL_W = 180; // art px across
const SHELL_H = 320;        // the shell must also fit this many art px down

export interface PxInfo {
  px: number;     // CSS px per art px
  artW: number;   // viewport width in art px
  artH: number;   // viewport height in art px
}

export function measurePx(): PxInfo {
  const w = window.innerWidth || SHELL_W;
  const h = window.innerHeight || SHELL_H;
  const dpr = window.devicePixelRatio || 1;
  const lay = choosePixelScale(w * dpr, h * dpr, SHELL_W, SHELL_H);
  const px = Math.round((lay.scale / dpr) * 1000) / 1000;
  return { px, artW: w / px, artH: h / px };
}

const listeners = new Set<(i: PxInfo) => void>();
let current: PxInfo | null = null;

function apply(): void {
  current = measurePx();
  document.documentElement.style.setProperty('--px', `${current.px}px`);
  for (const l of listeners) l(current);
}

let installed = false;
export function installPx(): void {
  if (installed) return;
  installed = true;
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', apply);
}

export function usePx(): PxInfo {
  installPx();
  const [info, setInfo] = useState<PxInfo>(current ?? measurePx());
  useEffect(() => {
    listeners.add(setInfo);
    setInfo(current ?? measurePx());
    return () => { listeners.delete(setInfo); };
  }, []);
  return info;
}
