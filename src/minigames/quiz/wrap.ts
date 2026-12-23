// Fitting a question into a box of the 6 x 9 font. No DOM.
export function wrap(str: string, max: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const word of str.split(' ').filter(Boolean)) {
    if (cur && cur.length + 1 + word.length > max) {
      lines.push(cur);
      cur = '';
    }
    cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) lines.push(cur);
  return lines;
}

// The largest scale (from `max` down to 1) at which the text fits w x h art px, and its lines.
export function fit(str: string, w: number, h: number, max = 2): { scale: number; lines: string[] } {
  for (let scale = max; scale > 1; scale--) {
    const across = Math.floor((w + scale) / (6 * scale));
    const lines = wrap(str, across);
    if (lines.length * 9 * scale <= h && lines.every((l) => l.length <= across)) return { scale, lines };
  }
  return { scale: 1, lines: wrap(str, Math.floor((w + 1) / 6)) };
}
