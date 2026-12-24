// imposter: the e2e test's entry for this game (scripts/e2e.mjs loads every file in this folder).
// All three phones give a clue and vote through the page itself. Everyone who is not the imposter votes for
// the imposter, so they are caught every time, and then steals the word or not (by the round's secret word),
// so the round must end long before its clock.

export const game = { ms: 183000, dir: 'higher', mid: 2500, marker: ['__imposter', null] };

// Mirrors formatScore in src/minigames/meta.ts.
export function scoreText(score) {
  return ['Busted', 'Fooled', 'So close', 'Nice catch', 'Stole it', 'Got away'][score];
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
  const said = () => document.querySelector('.im-root').textContent.replace(/\s+/g, '').toLowerCase();
  try {
    await wait('the game', () => window.__imposter);
    const dbg = window.__imposter;
    await wait('the card', () => dbg.scene() === 'clue');
    const { imposter, ids, card, secret } = dbg.state().setup;
    const isImposter = dbg.me === imposter;
    if (isImposter !== said().includes('theimposter')) return { error: `imposter: the wrong banner, ${said()}` };
    if (document.querySelectorAll('.im-word.lit').length !== (isImposter ? 0 : 1)) return { error: 'imposter: the secret word is lit on the wrong phone' };
    await T.sleep({ good: 1500, poor: 2500, idle: 3500 }[role]);
    const field = document.querySelector('.im-field');
    field.value = secret; // refused: it is on the card
    document.querySelector('.im-go').click();
    if (dbg.scene() !== 'clue' || !said().includes('tooclose')) return { error: 'imposter: the secret word was taken as a clue' };
    field.value = 'Lovely';
    document.querySelector('.im-go').click();
    await wait('the suspects', () => dbg.scene() === 'vote');
    if (document.querySelector(`.im-pick[data-player="${dbg.me}"]`)) return { error: 'imposter: a player can vote for themselves' };
    await T.sleep({ good: 1500, poor: 2500, idle: 3500 }[role]);
    const suspect = isImposter ? ids.find((id) => id !== dbg.me) : imposter;
    document.querySelector(`.im-pick[data-player="${suspect}"]`).click();
    const steals = secret.length % 2 === 0;
    if (isImposter) {
      await wait('the words', () => dbg.scene() === 'steal');
      await T.sleep(1500);
      const word = steals ? secret : card.words.find((w) => w !== secret);
      document.querySelector(`.im-word[data-word="${word}"]`).click();
    }
    await wait('the secret word', () => dbg.scene() === 'reveal');
    const want = isImposter ? (steals ? 'You stole it!' : 'Busted!') : steals ? 'They stole it!' : 'You got them!';
    if (!said().includes(want.replace(/\s+/g, '').toLowerCase()) || !said().includes(secret.toLowerCase())) return { error: `imposter: expected "${want}" and ${secret}, the phone says ${said()}` };
  } catch (err) {
    return { error: String(err.message ?? err) };
  }
}
