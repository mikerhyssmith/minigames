import { it } from 'vitest';
import { createState, step, addDrag } from '../../src/minigames/rugby/logic';
function lone(speed: number, dx0: number, react: number, size: number, startAtMs: number | null = null): boolean {
  const s = createState(1);
  s.defenders = [];
  for (let i = 0; i < 40; i++) step(s);
  s.defenders = [{ id: 99, x: s.x + dx0, y: s.y + 500, a: 0, speed, fixed: false, committed: false, commitAt: null, passed: false, born: 0, lungeAt: null }];
  const d = s.defenders[0]!;
  d.a = Math.atan2(s.x - d.x, d.y - s.y);
  let swiped = false;
  for (let i = 0; i < 600; i++) {
    if (!swiped) {
      const go = startAtMs !== null ? s.t >= startAtMs : d.committed && s.t >= d.commitAt! + react;
      if (go) { swiped = true; (s as any).__rest = size; }
    }
    const rest = (s as any).__rest ?? 0;
    if (Math.abs(rest) > 0.01) { const m = rest / 2; addDrag(s, Math.abs(rest) < 1 ? rest : m); (s as any).__rest -= Math.abs(rest) < 1 ? rest : m; }
    const ev = step(s);
    if (ev.some((e) => e.kind === 'tackle')) return false;
    if (d.passed || d.y < s.y - 30) return true;
  }
  return true;
}
it('matrix', () => {
  for (const speed of [150, 180, 210]) for (const react of [0, 100, 200, 300]) {
    const row: string[] = [];
    for (const size of [30, 45, 60, 80, 100]) {
      let ok = 0, n = 0;
      for (const dx0 of [-40, -10, 0, 10, 40, 80]) { n++; if (lone(speed, dx0, react, size * (dx0 > 0 ? -1 : 1))) ok++; }
      row.push(`${size}:${ok}/${n}`);
    }
    console.log('speed', speed, 'react', react, row.join(' '));
  }
});
