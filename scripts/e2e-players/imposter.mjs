// imposter: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// All three phones answer and vote through the page itself. Everyone who is not the imposter votes for
// the imposter, so the team wins every round, and the round must end long before its clock.

export const game = { ms: 212000, dir: 'higher', mid: 2500, marker: ['__imposter', null] };

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return ['Busted', 'Fooled', 'Nice catch', 'Got away'][score];
}

// Runs INSIDE the phone page (serialised by Playwright: self-contained, no imports).
export async function play({ role }) {
  const T = window.__e2eTouch;
  const wait = async (what, ready, ms = 60000) => {
    const deadline = Date.now() + ms;
    while (!ready()) {
      if (Date.now() > deadline) throw new Error(`imposter: timed out waiting for ${what}`);
      await T.sleep(50);
    }
  };
  try {
    await wait('the game', () => window.__imposter);
    const dbg = window.__imposter;
    await wait('the question', () => dbg.scene() === 'answer');
    await T.sleep({ good: 1500, poor: 2500, idle: 3500 }[role]);
    const { kind, imposter, ids } = dbg.state().setup;
    if (kind === 'who') document.querySelector('.im-pick').click();
    else {
      document.querySelector('.im-field').value = kind === 'number' ? '7' : 'Cheese';
      document.querySelector('.im-go').click();
    }
    await wait('the suspects', () => dbg.scene() === 'vote');
    if (document.querySelector(`.im-pick[data-player="${dbg.me}"]`)) return { error: 'imposter: a player can vote for themselves' };
    await T.sleep({ good: 1500, poor: 2500, idle: 3500 }[role]);
    const suspect = dbg.me === imposter ? ids.find((id) => id !== dbg.me) : imposter;
    document.querySelector(`.im-pick[data-player="${suspect}"]`).click();
    await wait('the unmasking', () => dbg.scene() === 'unmasked');
    const want = dbg.me === imposter ? 'Busted!' : 'You got them!';
    const shown = document.querySelector('.im-root').textContent.replace(/\s+/g, '');
    if (!shown.includes(want.replace(/\s+/g, ''))) return { error: `imposter: expected "${want}", the phone says ${shown}` };
  } catch (err) {
    return { error: String(err.message ?? err) };
  }
}
