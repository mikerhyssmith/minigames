// Turns the room state and the synced clock into sound. Called once per frame;
// remembers what it already fired so each cue plays once, and skips cues that
// are already stale (e.g. after a page refresh in the middle of a beat).
import type { Audio } from './audio';
import { MINIGAMES } from '../minigames/meta';
import type { RoomState } from '../shared/protocol';
import {
  AWARDS_AT, AWARD_GAP_MS, FINALE_AWARDS_AT, MOVE_AT, MOVE_MS, countdownLabel, introSpeech, joinNames, leaderChange,
  podiumGroups, podiumTimes, revealTimes, sortResults, winnerResults, winsSpeech,
} from './helpers';

const FRESH_MS = 1500;

export function createCues(audio: Audio) {
  let beatKey = '';
  let fired = new Set<string>();
  let knownPlayers: Set<string> | null = null;
  let lastCountdown = '';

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
        beatKey = key;
        fired = new Set();
        lastCountdown = '';
        audio.cancelSpeech();
        audio.music(beat.kind === 'live' ? 'urgent' : beat.kind === 'countdown' ? 'off' : 'chill');
      }

      const ids = new Set(state.players.map((p) => p.id));
      if (knownPlayers && [...ids].some((id) => !knownPlayers!.has(id))) audio.sfx('join');
      knownPlayers = ids;

      switch (beat.kind) {
        case 'intro': {
          const meta = MINIGAMES[beat.game];
          if (meta) once('say', beat.startedAt, now, () => audio.speak(introSpeech(beat.round, meta.title, meta.instruction)), 2500);
          break;
        }
        case 'countdown': {
          const label = countdownLabel(beat.goAt - now);
          if (label !== lastCountdown) {
            lastCountdown = label;
            if (label === 'Ready?') audio.sfx('ready');
            else if (label === 'GO!') audio.sfx('go');
            else audio.sfx('beep');
          }
          break;
        }
        case 'live': {
          once('go', beat.goAt, now, () => audio.sfx('go'));
          for (const s of [3, 2, 1]) once(`t${s}`, beat.goAt + beat.durationMs - s * 1000, now, () => audio.sfx('tick'), 400);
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
            once('wins', beat.startedAt + last + 250, now, () => audio.speak(winsSpeech(names(state, winners.map((w) => w.playerId)))), 2500);
          }
          break;
        }
        case 'standings': {
          const leader = beat.isFinal ? null : leaderChange(beat.standings);
          if (leader) {
            const name = names(state, [leader.playerId])[0]!;
            once('lead', beat.startedAt + MOVE_AT + MOVE_MS, now, () => {
              audio.sfx('lead');
              audio.speak(`${name} takes the lead!`);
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
            const who = joinNames(names(state, champs.ids));
            once('champ', at, now, () => audio.speak(champs.ids.length === 1 ? `${who} is the champion!` : `${who} are the champions!`), 3000);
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
