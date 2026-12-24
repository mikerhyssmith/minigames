// Turns the room state and the synced clock into sound. Called once per frame;
// remembers what it already fired so each cue plays once, and skips cues that
// are already stale (e.g. after a page refresh in the middle of a beat).
import type { Audio } from './audio';
import { MINIGAMES, goWordOf, packOf } from '../minigames/meta';
import type { Beat, RoomState } from '../shared/protocol';
import {
  AWARDS_AT, AWARD_GAP_MS, FINALE_AWARDS_AT, MOVE_AT, MOVE_MS, countdownLabel, isOut, leaderChange, noteSubmissions, podiumGroups, podiumTimes, revealTimes,
  sortResults, winnerResults,
} from './helpers';
import { championSpeech, introSpeech, knockoutSpeech, lastStandingSpeech, leadSpeech, winsSpeech } from './speech';
import { PLAY_TUNES, type TuneId } from './tunes';

const FRESH_MS = 1500;

// A quiz, a drawing and an argument are minutes of people reading and talking: nothing urgent under them. The
// other games take the fast tunes in turn.
const CALM_PACKS = ['quiz', 'drawing', 'imposter'];
// Chop Chop is chopped to this tune: its beat is the tune's (chop/logic.ts), so it plays that one in every round and never speeds up.
const OWN_TUNE: Readonly<Record<string, TuneId>> = { chop: 'dash' };
export function tuneFor(beat: Beat): TuneId | null {
  switch (beat.kind) {
    case 'lobby': return 'lobby';
    case 'countdown': return null;
    case 'live': return OWN_TUNE[beat.game] ?? (CALM_PACKS.includes(packOf(beat.game)) ? 'calm' : PLAY_TUNES[beat.round % PLAY_TUNES.length]!);
    case 'finale': return 'finale';
    default: return 'show';
  }
}

const HURRY_MS = 10_000; // the last seconds of a round, when the tune speeds up

export function createCues(audio: Audio) {
  let beatKey = '';
  let fired = new Set<string>();
  let knownPlayers: Set<string> | null = null;
  let lastCountdown = '';
  let seenSubmitted = new Map<string, number>(); // survival rounds: when each result was first seen

  function once(key: string, ts: number, now: number, fn: () => void, maxAge = FRESH_MS): void {
    if (now < ts || fired.has(key)) return;
    fired.add(key);
    if (now - ts <= maxAge) fn();
  }

  function names(state: RoomState, ids: string[]): string[] {
    return ids.map((id) => state.players.find((p) => p.id === id)?.name ?? 'Someone');
  }

  return {
    emote(): void {
      audio.sfx('emote');
    },

    update(state: RoomState | null, now: number): void {
      if (!state) return;
      const beat = state.beat;
      const key = beat.kind === 'lobby' || beat.kind === 'finale' ? beat.kind : `${beat.kind}:${beat.round}`;
      if (key !== beatKey) {
        const was = beatKey;
        beatKey = key;
        fired = new Set();
        lastCountdown = '';
        seenSubmitted = new Map();
        // The rules may run on under "Ready?": better than cutting them off mid-sentence.
        if (!(beat.kind === 'countdown' && was === `intro:${beat.round}`)) audio.cancelSpeech();
        audio.music(tuneFor(beat));
        if (beat.kind === 'intro') audio.prepare(state.players.map((p) => ({ say: [{ name: p.name }] })));
      }

      const ids = new Set(state.players.map((p) => p.id));
      if (knownPlayers && [...ids].some((id) => !knownPlayers!.has(id))) audio.sfx('join');
      knownPlayers = ids;

      switch (beat.kind) {
        case 'intro': {
          const meta = MINIGAMES[beat.game];
          if (meta) once('say', beat.startedAt, now, () => audio.speak(introSpeech(beat.round, beat.totalRounds, beat.game)), 2500);
          break;
        }
        case 'countdown': {
          const label = countdownLabel(beat.goAt - now);
          if (label !== lastCountdown) {
            lastCountdown = label;
            if (label === 'Ready?') audio.sfx('ready');
            // A game with its own word in place of GO! (meta.goWord) has not started yet: a beep, not the go sound.
            else if (label === 'GO!') audio.sfx(goWordOf(beat.game) === 'GO!' ? 'go' : 'beep');
            else audio.sfx('beep');
          }
          break;
        }
        case 'live': {
          once('go', beat.goAt, now, () => audio.sfx('go'));
          if (!MINIGAMES[beat.game]?.ownClock) {
            const end = beat.goAt + beat.durationMs;
            if (beat.durationMs >= 2 * HURRY_MS && !OWN_TUNE[beat.game]) once('hurry', end - HURRY_MS, now, () => audio.hurry(true), HURRY_MS);
            for (const s of [3, 2, 1]) once(`t${s}`, end - s * 1000, now, () => audio.sfx('tick'), 400);
          }
          if (MINIGAMES[beat.game]?.live === 'survival') {
            noteSubmissions(seenSubmitted, state.submitted, now);
            const out = state.roundPlayers.filter((id) => isOut(seenSubmitted.get(id), beat.goAt, beat.durationMs));
            const standing = state.roundPlayers.filter((id) => !out.includes(id));
            const only = standing.length === 1 && state.roundPlayers.length > 1 ? standing[0] : undefined;
            if (only) once('last', now, now, () => audio.speak(lastStandingSpeech(names(state, [only])[0]!, beat.round)));
            else if (out.length === 1 && out[0]) once('first-out', now, now, () => audio.speak(knockoutSpeech(names(state, out)[0]!, beat.round)));
          }
          break;
        }
        case 'reveal': {
          const sorted = sortResults(beat.results);
          const order = [...sorted].reverse();
          const times = revealTimes(order.length, beat.endsAt - beat.startedAt);
          order.forEach((r, i) => {
            const at = beat.startedAt + times[i]!;
            const isWinner = i === order.length - 1 && r.place === 1 && r.score !== null;
            once(`row${i}`, at, now, () => audio.sfx(isWinner ? 'winner' : 'row'));
          });
          const winners = winnerResults(sorted);
          const last = times[order.length - 1];
          if (winners.length > 0 && last !== undefined) {
            once('wins', beat.startedAt + last + 250, now, () => audio.speak(winsSpeech(names(state, winners.map((w) => w.playerId)), beat.round)), 2500);
          }
          break;
        }
        case 'standings': {
          const leader = beat.isFinal ? null : leaderChange(beat.standings);
          if (leader) {
            const name = names(state, [leader.playerId])[0]!;
            once('lead', beat.startedAt + MOVE_AT + MOVE_MS, now, () => {
              audio.sfx('lead');
              audio.speak(leadSpeech(name, beat.round));
            }, 2500);
          }
          beat.awards.forEach((_, i) => once(`award${i}`, beat.startedAt + AWARDS_AT + i * AWARD_GAP_MS, now, () => audio.sfx('award')));
          break;
        }
        case 'finale': {
          const groups = podiumGroups(beat.standings);
          const times = podiumTimes(groups.length);
          const lowFirst = [...groups].reverse();
          lowFirst.forEach((g, i) => {
            const at = beat.startedAt + times[i]!;
            once(`pod${i}`, at, now, () => audio.sfx(g.rank === 1 ? 'fanfare' : 'row'), 2500);
          });
          const champs = groups.find((g) => g.rank === 1);
          if (champs) {
            const at = beat.startedAt + times[groups.length - 1]! + 400;
            once('champ', at, now, () => audio.speak(championSpeech(names(state, champs.ids))), 3000);
          }
          beat.awards.forEach((_, i) => once(`award${i}`, beat.startedAt + FINALE_AWARDS_AT + i * AWARD_GAP_MS, now, () => audio.sfx('award'), 2500));
          break;
        }
        default:
          break;
      }
    },
  };
}
