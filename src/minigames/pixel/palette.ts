// The pixel palette (docs/art.md, "Palette"). Every pixel a game, the shell or
// the stage draws is one of these, or one of the three shades of a player's
// team ramp (teamRamp). No other colours, no gradients, no alpha blending
// except the fixed alphas in ALPHA.

export const PAL = {
  // UI and night sky (the first five are the theme's existing colours)
  ink: '#0d0b1e',        // outlines, text shadow, the darkest pixel anywhere
  night: '#15132e',      // page and arena background (theme --bg)
  navy: '#221f47',       // panels (theme --surface)
  indigo: '#2f2b63',     // raised panels, panel bevel (theme --surface-raised)
  slate: '#4a4680',      // panel highlight, disabled
  lavender: '#8a86b8',   // away players, faint lines
  mist: '#b9b5e0',       // dim text (theme --text-dim)
  white: '#ffffff',      // text, highlights

  // accents (theme)
  yellow: '#ffd23f',
  gold: '#c98f1a',
  pink: '#ff5a8a',
  teal: '#00c2a8',
  blue: '#4d8dff',
  good: '#7ed957',
  bad: '#ff5a5f',
  orange: '#ff914d',

  // skin, two shades each (light, shadow)
  skin1: '#f6d2b0', skin1d: '#d9a882',
  skin2: '#e0a77a', skin2d: '#b97d55',
  skin3: '#a8693f', skin3d: '#7f4c2c',
  skin4: '#6b3f24', skin4d: '#4a2a17',

  // hair
  hairBlack: '#1c1622',
  hairBrown: '#5a3a22',
  hairBlond: '#e8c15a',
  hairRed: '#b8482a',

  // animals: the pig, and the inside of ears
  piggy: '#f7a8b8', piggyD: '#d97f95',

  // kit neutrals
  snow: '#eef2f7',
  silver: '#9aa3b5',
  steel: '#5c6478',
  charcoal: '#30333f',

  // materials and venues
  wood: '#c98a4b', woodD: '#8a5a2e',
  leather: '#8a4b2a',
  ballOrange: '#e8762c',
  ice: '#d8f1fb', iceD: '#a9d6ea',
  snowField: '#f4f8fc', snowShade: '#c9d8ea',
  water: '#3aa0e0', waterD: '#1f6fb0',
  grass: '#3fae4a', grassD: '#2b8a39',
  track: '#c4553a', trackD: '#9c3f2a',
  dirt: '#b98552', dirtD: '#8e6238',
  road: '#5b5f6e', roadD: '#45485a',
  sky: '#7cc8f2', skyD: '#59aee0',
} as const;

export type PalName = keyof typeof PAL;

// The only translucency allowed: ghosts of other players (crowd: more than six on screen) and the shadow under a figure.
export const ALPHA = { ghost: 0.5, crowd: 0.3, shadow: 0.35 } as const;

export interface TeamRamp {
  light: string;
  mid: string;
  dark: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  const part = (i: number): string => Math.round(x[i]! + (y[i]! - x[i]!) * t).toString(16).padStart(2, '0');
  return `#${part(0)}${part(1)}${part(2)}`;
}

// A player's colour as three flat shades. The same colour always gives the
// same ramp, on every phone and on the stage.
export function teamRamp(colour: string): TeamRamp {
  return { light: mixHex(colour, PAL.white, 0.35), mid: colour.toLowerCase(), dark: mixHex(colour, PAL.ink, 0.4) };
}
