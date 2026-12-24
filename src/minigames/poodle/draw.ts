// A poodle as pixels: the coat is painted cell by cell into a small image, and the face goes on top.

import { PAL, makeCanvas, rect } from '../pixel';
import { type Coat, CUTS, GH, GW, type Groom } from './logic';

type C = CanvasRenderingContext2D;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const TONES = {
  keep: rgb(PAL.snow), keepD: rgb(PAL.snowShade),
  extra: rgb(PAL.lavender), extraD: rgb(PAL.slate),
  skin: rgb(PAL.piggy), skinD: rgb(PAL.piggyD), ink: rgb(PAL.ink),
};

// One player's poodle, redrawn only when it has been cut. The fur that should stay is white, the
// overgrowth is grey and tufty, a bald patch is pink; a nick in the edge (which costs nothing) is just gone.
export class Portrait {
  private canvas = makeCanvas(GW + 2, GH + 2);
  private seen = -1;
  readonly groom: Groom;
  constructor(groom: Groom) {
    this.groom = groom;
  }

  draw(c: C, x: number, y: number, k: number, colour: string): void {
    if (this.seen !== this.groom.text.length) {
      this.seen = this.groom.text.length;
      this.paint();
    }
    c.imageSmoothingEnabled = false;
    c.drawImage(this.canvas, Math.round(x - k), Math.round(y - k), (GW + 2) * k, (GH + 2) * k);
    face(c, x, y, k, this.groom.coat, colour);
  }

  private paint(): void {
    const g = this.canvas.getContext('2d')!;
    const img = g.createImageData(GW + 2, GH + 2);
    const { fur, coat } = this.groom;
    const { keep, edge } = coat;
    const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < GW && y < GH && (fur[y * GW + x] === 1 || (keep[y * GW + x] === 1 && !edge[y * GW + x]));
    for (let y = -1; y <= GH; y++) {
      for (let x = -1; x <= GW; x++) {
        let tone: [number, number, number] | null = null;
        if (solid(x, y)) {
          const i = y * GW + x;
          const curl = (x * 7 + y * 13 + ((x * y) >> 2)) % 9 < 2; // a woolly speckle, the same everywhere
          if (keep[i]) tone = fur[i] ? (curl ? TONES.keepD : TONES.keep) : (x + y) % 4 === 0 ? TONES.skinD : TONES.skin;
          else tone = curl ? TONES.extraD : TONES.extra;
        } else if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) tone = TONES.ink;
        if (!tone) continue;
        const o = ((y + 1) * (GW + 2) + x + 1) * 4;
        img.data.set([...tone, 255], o);
      }
    }
    g.putImageData(img, 0, 0);
  }
}

// Eyes, a nose and a tongue, and a collar in the player's colour.
function face(c: C, x: number, y: number, k: number, coat: Coat, colour: string): void {
  const at = (dx: number, dy: number, w: number, h: number, col: string): void => rect(c, x + (36 + dx) * k, y + (CUTS[coat.style].face + dy) * k, w * k, h * k, col);
  at(-6, -3, 3, 4, PAL.ink);
  at(3, -3, 3, 4, PAL.ink);
  at(-6, -3, 1, 1, PAL.white);
  at(3, -3, 1, 1, PAL.white);
  at(-3, 3, 6, 3, PAL.ink);
  at(-1, 6, 2, 1, PAL.ink);
  at(-1, 7, 3, 3, PAL.pink);
  at(-7, 12, 14, 2, colour);
  at(-1, 14, 2, 2, PAL.yellow);
}
