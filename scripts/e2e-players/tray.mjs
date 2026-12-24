// tray (Full Tray): the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// 'good' watches the pile and slides under it at once; 'poor' does it late and gently; 'idle' never touches.

export const game = {
  ms: 35000,
  dir: 'higher',
  mid: 14000,
  order: [['good'], ['poor'], ['idle']],
  sports: { debug: '__tray', stage: '__trayStage' },
};

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return `${score} ${score === 1 ? 'plate' : 'plates'}`;
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const deadline = Date.now() + 60000;
  while (!T.started()) await T.sleep(50);
  while (!window.__tray) {
    if (Date.now() > deadline) return { error: 'tray: no debug object' };
    await T.sleep(50);
  }
  if (role !== 'idle') {
    const [delay, gain] = role === 'good' ? [120, 200] : [380, 90];
    const seen = [];
    let finger = 180;
    let last = performance.now();
    T.down(1, finger, 540);
    while (!T.gone() && window.__tray && Date.now() < deadline) {
      await T.sleep(16);
      if (!window.__tray) break; // the round is over and the game gone
      const now = performance.now();
      const dt = Math.min(100, now - last) / 1000;
      last = now;
      seen.push([now, window.__tray.angle()]);
      while (seen.length > 1 && seen[1][0] <= now - delay) seen.shift();
      const lean = seen[0][0] <= now - delay ? seen[0][1] : 0;
      if (Math.abs(lean) <= 0.08) continue;
      // Lift and put the finger back before it runs off the screen.
      if (finger < 40 || finger > 320) {
        T.up(1, finger, 540);
        finger = 180;
        T.down(1, finger, 540);
      }
      finger += lean * gain * dt * 2; // logical units are half an art px
      T.move(1, finger, 540);
    }
    T.up(1, finger, 540);
  }
  while (!T.gone() && Date.now() < deadline) await T.sleep(250);
}
