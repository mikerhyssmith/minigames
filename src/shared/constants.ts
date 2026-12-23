export const ROOM_CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
export const ROOM_CODE_LENGTH = 4;
export const MAX_PLAYERS = 12;
export const MAX_NAME_LENGTH = 12;
export const PARTY_LENGTH = 5;         // games per party
export const MAX_PLAYLIST_LENGTH = 12;  // longest party: an explicit playlist, or the rounds of a setup
export const ROUND_CHOICES = [3, 5, 8, 12]; // the party lengths the host's menu offers; PARTY_LENGTH is one of them

export const INTRO_MS = 6000;
export const COUNTDOWN_MS = 4000;       // 3, 2, 1, go
export const RESULT_GRACE_MS = 1500;    // wait after time-up for late results
export const ROUND_END_HOLD_MS = 2600;  // after the last result: phones show the finish and the Done card before the reveal
export const REVEAL_BASE_MS = 3000;
export const REVEAL_PER_PLAYER_MS = 1500;
export const REVEAL_MAX_MS = 14000;
export const STANDINGS_MS = 8000;
export const PROGRESS_BROADCAST_MS = 200;
export const ROOM_IDLE_CLOSE_MS = 30 * 60_000; // a lobby or finale nobody touches for this long is closed
export const EMOTE_MIN_INTERVAL_MS = 300;

// The game channel (docs/minigames.md, "The game channel").
export const GAME_MAX_BYTES = 200;      // serialised size of one message's data
export const GAME_RATE_PER_S = 15;      // per player: refill rate and bucket size of the token bucket
export const GAME_FLUSH_MS = 50;        // volatile messages wait at most this long for a batch; normal ones go at once
export const GAME_LOG_MAX = 4000;       // normal messages kept per round for late joiners and reloads

// Game channel messages from the server itself, for games with `presence` in their meta.
export const AWAY_TAG = '@away';
export const BACK_TAG = '@back';

// Index 0 = first place. Anyone further down who submitted a result gets 1.
export const PLACEMENT_POINTS = [10, 7, 5, 3, 2];
export const PARTICIPATION_POINTS = 1;

export const PLAYER_COLOURS = [
  '#ff5a5f', '#ffb400', '#00c2a8', '#4d8dff', '#b46bff', '#ff7ac3',
  '#7ed957', '#ff914d', '#38d6ff', '#c9b458', '#9aa5ff', '#f25f9c',
];

export function revealDurationMs(playerCount: number): number {
  return Math.min(REVEAL_MAX_MS, REVEAL_BASE_MS + REVEAL_PER_PLAYER_MS * playerCount);
}
