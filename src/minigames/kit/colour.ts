// The palette of src/shared/theme.css (same hex values; a test keeps them in
// step), the theme font for canvas text, and small pure colour helpers.

export const PALETTE = {
  bg: '#15132e',
  surface: '#221f47',
  surfaceRaised: '#2f2b63',
  text: '#ffffff',
  textDim: '#b9b5e0',
  yellow: '#ffd23f',
  pink: '#ff5a8a',
  teal: '#00c2a8',
  blue: '#4d8dff',
  good: '#7ed957',
  bad: '#ff5a5f',
} as const;

// Same stack as --font in theme.css. Canvas cannot read CSS variables.
export const FONT = "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Segoe UI', system-ui, sans-serif";

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.replace(/(.)/g, '$1$1') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  const part = (v: number): string => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

// Blend a towards b: t = 0 gives a, t = 1 gives b.
export function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return toHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

export const lighten = (hex: string, t: number): string => mix(hex, '#ffffff', t);
export const darken = (hex: string, t: number): string => mix(hex, '#000000', t);

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
