# Sound: music, the announcer, effects

All of it plays on the stage. Phones are silent (they vibrate). The code is in
`src/stage`: `audio.ts` (the faders and the effects), `music.ts` and `tunes.ts`,
`voice.ts` and `speech.ts`, and `cues.ts`, which decides what plays when.

## Music

A small chip synth plays tunes written as data in `tunes.ts`: a melody bar by
bar, a chord for each bar, and sixteen-step patterns for bass, chords and drums.
Nothing is downloaded, and a new tune is one more entry.

| Tune | When |
|---|---|
| `lobby` | the lobby |
| `show` | between games: intro, results, standings |
| `dash`, `hopscotch`, `nightrun` | during a game, in turn by round; 18 % faster for the last ten seconds |
| `calm` | during the quiz and drawing games and Imposter, where people read and talk |
| `finale` | the finale |

The countdown has no music. The music drops while the announcer talks.

`test/stage/tunes.test.ts` checks every tune: full bars, a melody that lands on
the chord on beats one and three, and a sensible range. It cannot tell whether a
tune is any good: play it to somebody.

## The announcer

The voice is Kokoro-82M, an open neural voice (Apache-2.0), **recorded in
advance**: every line is a small mp3 in `public/voice`, listed with its length in
`src/stage/voice-manifest.json`. Nothing is synthesised during a party, so it
sounds the same on every TV, needs no account or key, and sends nobody's name
anywhere.

- **What can be said** is in the code: `speech.ts` (rounds, winners, the
  champion), each game's `rules` or `instruction` in `meta.ts`, and `spoken.ts` in
  the quiz and Imposter folders. `scripts/voice/lines.ts` gathers it all.
- **Names** are clips too, from about 1,350 common ones in
  `scripts/voice/names.txt`. A line puts the name last, after a beat ("And the
  winner is... Sarah!"), so the join does not show. A name that is not on the list
  gets a line without it ("We have a winner!"); the name is on the screen. A name
  the voice gets wrong can be spelt as it sounds: `Siobhan = Shivawn`.
  Words the voice misreads in a line ("Henry VIII") are put right in `sayAs` (`build.mjs`).
- **An unrecorded line** is read by the browser's own voice. That is for a game
  being built: the tests fail until everything is recorded.

### After changing any words

```
npm run voice
```

Adding a game, a question or a name, or rewording one, means running this and
committing `public/voice` and the manifest. It records only what changed. It needs
Python 3.10 or newer and `ffmpeg`, and the first run downloads about 90 MB into
`.voice` (not committed).

`npm run voice -- --voice bm_george` records everything again in another voice,
which takes about half an hour; to keep it, change `VOICE` in
`scripts/voice/build.mjs`. British voices: `bf_emma` (in use), `bf_isabella`,
`bf_alice`, `bf_lily`, `bm_george`, `bm_fable`, `bm_lewis`, `bm_daniel`.
American: `af_heart`, `af_bella`, `am_michael`, `am_fenrir`, `am_puck` and others.

**Google's voices** (`npm run voice -- --voice en-GB-Chirp3-HD-Leda`; `scripts/voice/google.mjs`). The owner called the
Kokoro voice awful twice, and chose a commercial one (2026-12-24). It needs a Google Cloud key with the Text-to-Speech
API on: in `GOOGLE_TTS_KEY`, or in a cloud session saved under the environment's Network secrets for
`texttospeech.googleapis.com`, header `X-Goog-Api-Key`. Only the recording needs it; the clips are plain mp3s.
Written and tried against a stand-in server only: until the key is there, the voice is still `bf_emma`.

The intro of a game lasts as long as its recording needs (`introMs` in
`src/minigames/setup.ts`); a test compares the two.
