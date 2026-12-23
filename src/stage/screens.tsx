// The stage's screens, drawn in pixel art on the 320 x 180 grid (docs/art.md).
// Everything is sized in art px (`--px` CSS px each), text is <PixelText>,
// people are <CharacterSprite> or a head icon, and everything that moves is a
// function of the synced server clock.

import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameChannel } from '../client/gamechannel';
import { GO_WORD, MINIGAMES, formatScore, goWordOf } from '../minigames/meta';
import { describeSetup } from '../minigames/setup';
import { PAL, animLength, drawHead, teamRamp } from '../minigames/pixel';
import type { SpokenLine, StageViewInstance } from '../minigames/types';
import type { Award, Beat, PlayerInfo, RoomState, Standing } from '../shared/protocol';
import { CHARACTER_PAGES, isCharacterId, type CharacterId } from '../shared/characters';
import { PLAYER_COLOURS } from '../shared/constants';
import { CharacterSprite } from '../ui/character';
import { GestureHint } from '../ui/gesture';
import { PixelText } from '../ui/pixel-text';
import {
  AWARDS_AT, AWARD_GAP_MS, COUNT_AT, COUNT_MS, FINALE_AWARDS_AT, GO_FLASH_MS, MOVE_AT, MOVE_MS, awardsShown, clamp01, goScale,
  countdownLabel, easeOutCubic, isOut, joinNames, nameMap, noteSubmissions, podiumGroups, podiumLayout, podiumTimes, qrPath, revealTimes,
  sortResults, sortStandings, timerFraction, winnerResults,
  joinUrl,
} from './helpers';
import { serverTime, useNow } from './ticker';
import { StageView, hasStageView, viewStatusText, type StageViewStatus } from './stageview';

type BeatOf<K extends Beat['kind']> = Extract<Beat, { kind: K }>;

// An emote as the app records it: how often, and the server time of the latest.
export type Emotes = Record<string, { at: number; n: number }>;

const FALLBACK: PlayerInfo = { id: '', name: '?', colour: '#8a86b8', isHost: false, connected: false, score: 0, character: 'swimmer' };

const charOf = (p: PlayerInfo): CharacterId => (isCharacterId(p.character) ? p.character : 'swimmer');
const px = (n: number): string => `calc(var(--px) * ${n})`;
const short = (s: string, n: number): string => (Array.from(s).length > n ? Array.from(s).slice(0, n).join('') : s);
const CROWN = '♛';
const STAR = '★';
const TICK = '✓';

// Greedy word wrap to at most `max` characters a line.
function wrap(str: string, max: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const word of str.split(/\s+/).filter(Boolean)) {
    if (cur && Array.from(cur).length + 1 + Array.from(word).length > max) {
      lines.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) lines.push(cur);
  return lines;
}

// A fixed-width (or growing) cell, so a PixelText inside keeps its own whole-px size.
function Cell({ w, grow, right, children }: { w?: number; grow?: boolean; right?: boolean; children: preact.ComponentChildren }) {
  return <span class={`col${grow ? ' grow' : ''}${right ? ' r' : ''}`} style={w ? `width:${px(w)}` : ''}>{children}</span>;
}

function Lines({ text, max, scale = 1, colour, class: cls }: { text: string; max: number; scale?: number; colour?: string; class?: string }) {
  return (
    <div class={cls ? `lines ${cls}` : 'lines'}>
      {wrap(text, max).map((l, i) => <PixelText key={i} text={l} scale={scale} colour={colour} shadow />)}
    </div>
  );
}

// A head icon (10 px at scale 1). `hop` bumps it for an emote, in whole px steps.
function Head({ p, scale = 1, hop, away }: { p: PlayerInfo; scale?: number; hop?: number; away?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const s = Math.max(1, Math.round(scale));
  useLayoutEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, 16 * s, 16 * s);
    drawHead(c, 3 * s, 3 * s, { character: charOf(p), colour: p.colour, scale: s });
    if (away) {
      // away: a checkerboard dither in true colours, no translucency
      c.globalCompositeOperation = 'destination-out';
      for (let y = 0; y < 16 * s; y += s) for (let x = (y / s) % 2 ? 0 : s; x < 16 * s; x += 2 * s) c.fillRect(x, y, s, s);
      c.globalCompositeOperation = 'source-over';
    }
  }, [p.character, p.colour, s, away]);
  return (
    <span class={hop ? 'head hop' : 'head'} key={hop ?? 0} style={`width:${px(10 * s)};height:${px(10 * s)}`}>
      <canvas ref={ref} width={16 * s} height={16 * s} aria-hidden="true" style={`width:${px(16 * s)};height:${px(16 * s)};left:${px(-3 * s)};top:${px(-3 * s)}`} />
    </span>
  );
}

// The player's name on their team colour with a mid underline (docs/art.md, "Name tag").
function NameTag({ name, colour, away, max = 7 }: { name: string; colour: string; away?: boolean; max?: number }) {
  const ramp = teamRamp(away ? PAL.lavender : colour);
  return (
    <span class="ntag" style={`background:${ramp.dark};box-shadow:inset 0 ${px(-1)} 0 ${ramp.mid}`}>
      <PixelText class="chip-name" text={short(name, max)} colour={PAL.white} />
    </span>
  );
}

// A figure that plays `anim`, or the wave for the length of one pass after its player's emote.
function Figure({ p, anim, startAt = 0, scale = 1, emote, ghost }: { p: PlayerInfo; anim: 'idle' | 'rest' | 'cheer' | 'slump'; startAt?: number; scale?: number; emote?: { at: number }; ghost?: boolean }) {
  const now = useNow();
  const waving = !!emote && now >= emote.at && now - emote.at < animLength('wave', charOf(p));
  return (
    <CharacterSprite
      character={charOf(p)}
      colour={p.colour}
      anim={waving ? 'wave' : anim}
      startAt={waving ? emote!.at : startAt}
      now={serverTime}
      scale={scale}
      ghost={ghost}
      label={p.name}
    />
  );
}

// Stepped pixel confetti: 2 px squares falling in whole-px steps. Positions are by index so they are stable.
function Confetti({ count, loop }: { count: number; loop?: boolean }) {
  return useMemo(() => {
    const colours = [PAL.yellow, PAL.pink, PAL.teal, PAL.blue, PAL.orange, PAL.good, PAL.white];
    const pieces = Array.from({ length: count }, (_, i) => {
      const x = (i * 37 + 11) % 316;
      const delay = (((i * 53) % 100) / 100) * 3;
      const dur = 3 + ((i * 29) % 30) / 10;
      const drift = ((i * 71) % 9) - 4;
      const big = i % 3 === 0;
      return <i key={i} style={`left:${px(x)};width:${px(big ? 3 : 2)};height:${px(big ? 3 : 2)};background:${colours[i % colours.length]};--d:${delay.toFixed(2)}s;--t:${dur.toFixed(1)}s;--s:${drift}`} />;
    });
    return <div class={loop ? 'confetti loop' : 'confetti'} aria-hidden="true">{pieces}</div>;
  }, [count, loop]);
}

// The static night sky behind everything: stars and a stadium-ground band, drawn once in px.
export function Backdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    c.fillStyle = PAL.night;
    c.fillRect(0, 0, 320, 180);
    for (let i = 0; i < 46; i++) {
      const x = (i * 97 + 13) % 320;
      const y = (i * 53 + 7) % 120;
      c.fillStyle = i % 5 === 0 ? PAL.slate : PAL.indigo;
      c.fillRect(x, y, 1, 1);
      if (i % 11 === 0) c.fillRect(x, y - 1, 1, 3), c.fillRect(x - 1, y, 3, 1);
    }
    for (let x = 0; x < 320; x += 2) {
      c.fillStyle = PAL.navy;
      c.fillRect(x, 172 + (x % 4 === 0 ? 0 : 1), 2, 8);
    }
    c.fillStyle = PAL.navy;
    c.fillRect(0, 174, 320, 6);
  }, []);
  return <canvas ref={ref} class="backdrop" width={320} height={180} aria-hidden="true" />;
}

// ---------------------------------------------------------------- title

// The front of the show: twelve characters in a line, waving in turn, over one button. Once all of them
// have waved, the other twelve take their place.
const PARADE_STEP_MS = 700;
export function Title({ label, busy, error, onStart }: { label: string; busy: boolean; error: string; onStart: () => void }) {
  const now = useNow();
  const step = Math.floor(now / PARADE_STEP_MS);
  // One more step than there are characters, so the last wave ends before the line changes.
  const turn = 13;
  const { characters } = CHARACTER_PAGES[Math.floor(step / turn) % CHARACTER_PAGES.length]!;
  return (
    <div class="screen start">
      <h1 class="game-title"><PixelText text="Pixel Party" scale={4} colour={PAL.yellow} shadow /></h1>
      <button class="start-btn" onClick={onStart} disabled={busy} autofocus>
        <PixelText text={label} scale={2} colour={busy ? PAL.mist : PAL.ink} />
      </button>
      <p class="error">{error && <PixelText text={error.slice(0, 50)} colour={PAL.bad} shadow />}</p>
      <div class="parade">
        {characters.map((c, i) => {
          // A wave runs longer than a step, so each one starts before the last has finished.
          const startedAt = (Math.floor(step / turn) * turn + i) * PARADE_STEP_MS;
          const waving = now >= startedAt && now - startedAt < animLength('wave', c.id);
          return (
            <span key={c.id}>
              <CharacterSprite character={c.id} colour={PLAYER_COLOURS[i % PLAYER_COLOURS.length]!} anim={waving ? 'wave' : 'rest'} startAt={waving ? startedAt : 0} now={serverTime} scale={1} />
            </span>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- lobby

function LobbySlot({ p, emote }: { p: PlayerInfo; emote?: { at: number } }) {
  const away = !p.connected;
  return (
    <div class={away ? 'chip away' : 'chip'} data-character={p.character}>
      <Figure p={p} anim="rest" emote={away ? undefined : emote} ghost={away} />
      <NameTag name={p.name} colour={p.colour} away={away} />
    </div>
  );
}

export function Lobby({ state, emotes, joinText }: { state: RoomState; emotes: Emotes; joinText: string }) {
  const url = joinUrl(location.origin, state.code, location.search);
  const qr = useMemo(() => qrPath(url), [url]);
  // The card is a fixed size: a longer join address (a tunnel host, a playlist) makes smaller modules, not a bigger
  // card, so the two rows of players under it always fit.
  const QR_CARD = 82;
  const host = state.players.find((p) => p.isHost && p.connected) ?? state.players.find((p) => p.isHost);
  const testing = new URLSearchParams(location.search).has('playlist'); // the setup is not what will be played
  const count = state.players.length;
  const status = count === 0 ? 'No players yet' : count === 1 ? '1 player' : `${count} players`;
  const chosen = testing || state.setup.games.length > 0;
  const waiting = count === 0 || !host ? 'Scan to join' : chosen ? `Waiting for ${short(host.name, 12)} to start` : `${short(host.name, 12)} is choosing the games`;
  return (
    <div class="screen lobby">
      <div class="lobby-top">
        <div class="qr-card" data-join-url={url} style={`width:${px(QR_CARD)};height:${px(QR_CARD)}`}>
          <svg viewBox={`0 0 ${qr.size} ${qr.size}`} shape-rendering="crispEdges" role="img" aria-label={`QR code to join room ${state.code}`}>
            <rect width={qr.size} height={qr.size} fill="#fff" />
            <path d={qr.path} fill="#15132e" />
          </svg>
        </div>
        <div class="lobby-info">
          <PixelText text="Scan the code, or go to" colour={PAL.mist} shadow />
          <PixelText class="join-host" text={joinText} colour={PAL.white} shadow />
          <PixelText text="and enter" colour={PAL.mist} shadow />
          <div class="code-row">
            <PixelText class="code" text={state.code} scale={5} colour={PAL.yellow} shadow />
            <div class="lobby-foot">
              <PixelText class="count" text={status} colour={PAL.teal} shadow />
              <Lines class="waiting" text={waiting} max={16} colour={PAL.white} />
            </div>
          </div>
          <PixelText class="lobby-setup" text={testing ? 'Test playlist' : chosen ? describeSetup(state.setup, 34) : ''} colour={PAL.yellow} shadow />
        </div>
      </div>
      <div class="chips">
        {state.players.map((p) => <LobbySlot key={p.id} p={p} emote={emotes[p.id]} />)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- intro

export function Intro({ beat }: { beat: BeatOf<'intro'> }) {
  const now = useNow();
  const meta = MINIGAMES[beat.game];
  const left = clamp01((beat.endsAt - now) / (beat.endsAt - beat.startedAt));
  const gesture = meta?.gesture;
  return (
    <div class={gesture ? 'screen intro with-hint' : 'screen intro'}>
      <div class="intro-text">
        <div class="pill"><PixelText text={`Round ${beat.round + 1} of ${beat.totalRounds}`} colour={PAL.yellow} /></div>
        <Lines class="game-title" text={meta?.title ?? beat.game} max={gesture ? 11 : 24} scale={2} colour={PAL.yellow} />
        <Lines class="instruction" text={meta?.instruction ?? ''} max={gesture ? 22 : 46} colour={PAL.white} />
        <div class="bar-track slim"><div class="bar-fill" style={`width:${px(Math.round(left * 100))}`} /></div>
      </div>
      {gesture && (
        <div class="intro-hint">
          <GestureHint gesture={gesture} now={serverTime} scale={2} />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- countdown

export function Countdown({ state, beat }: { state: RoomState; beat: BeatOf<'countdown'> }) {
  const now = useNow();
  const msLeft = beat.goAt - now;
  const label = countdownLabel(msLeft);
  const meta = MINIGAMES[beat.game];
  // Each number lands big and settles in two steps; the step comes from the clock.
  const since = label === 'Ready?' ? 999 : label === 'GO!' ? now - beat.goAt : 1000 - (((msLeft % 1000) + 1000) % 1000);
  const kick = since < 60 ? 2 : since < 120 ? 1 : 0;
  // The countdown ends on GO!, or on the game's own word (meta.goWord): white, since it is not a go.
  const goWord = goWordOf(beat.game);
  const shown = label === 'GO!' ? goWord : label;
  const scale = (label === 'Ready?' ? 6 : label === 'GO!' ? goScale(11, goWord) : 10) + kick;
  const colour = label === 'GO!' ? (goWord === GO_WORD ? PAL.good : PAL.white) : label === 'Ready?' ? PAL.white : PAL.yellow;
  const roster = state.roundPlayers.flatMap((id) => state.players.filter((p) => p.id === id));
  return (
    <div class="screen centered countdown">
      <div class="pill"><PixelText text={meta?.title ?? beat.game} colour={PAL.yellow} /></div>
      <div class={label === 'GO!' ? 'giant go' : label === 'Ready?' ? 'giant ready' : 'giant'} key={label}>
        {shown !== '' && <PixelText text={shown} scale={scale} colour={colour} shadow />}
      </div>
      <div class="heads">{roster.map((p) => <Head key={p.id} p={p} />)}</div>
    </div>
  );
}

// ---------------------------------------------------------------- live

export function Live({ state, beat, progress, channel, say }: { state: RoomState; beat: BeatOf<'live'>; progress: Record<string, number>; channel: GameChannel | null; say(line: SpokenLine): void }) {
  const now = useNow();
  const [viewStatus, setViewStatus] = useState<StageViewStatus>('loading');
  const viewInstance = useRef<StageViewInstance | null>(null); // the mounted stage view, asked for its header text
  const hasView = hasStageView(beat.game);
  const showBars = !hasView || viewStatus !== 'ready';
  const roundPlayers = useMemo(
    () => state.roundPlayers.flatMap((id) => state.players.filter((p) => p.id === id).map((p) => ({ id: p.id, name: p.name, colour: p.colour, character: p.character }))),
    [state.roundPlayers.join(), beat.round],
  );
  const players = nameMap(state.players);
  const lanes = state.roundPlayers;
  const meta = MINIGAMES[beat.game];
  // `custom` games get their own stage view; until it loads they look like a race.
  const survival = meta?.live === 'survival';
  const seenAt = useRef(new Map<string, number>()).current;
  noteSubmissions(seenAt, state.submitted, now);
  const timeUp = now >= beat.goAt + beat.durationMs;
  const isLaneOut = (id: string) => survival && isOut(seenAt.get(id), beat.goAt, beat.durationMs);
  const out = lanes.filter(isLaneOut).length;
  const done = lanes.filter((id) => state.submitted.includes(id)).length;
  const left = timerFraction(now, beat.goAt, beat.durationMs);
  const secs = Math.ceil((beat.goAt + beat.durationMs - now) / 1000);
  const stride = Math.max(11, Math.min(18, Math.floor(132 / Math.max(1, lanes.length))));
  const countText = (viewStatus === 'ready' ? viewStatusText(viewInstance.current) : '') || (survival ? `${lanes.length - out} still in` : `${done} of ${lanes.length} finished`);
  const trackW = 190;
  return (
    <div class="screen live" style={`--row:${px(stride - 1)}`}>
      {!meta?.ownHeader && (
        <div class="live-head">
          <Cell grow><PixelText class="live-title" text={meta?.title ?? beat.game} scale={2} colour={PAL.yellow} shadow /></Cell>
          <PixelText class="live-count" text={countText} colour={PAL.white} shadow />
          {!meta?.ownClock && <Cell w={20} right><PixelText class="live-time" text={secs > 0 ? String(secs) : '...'} scale={3} colour={secs <= 3 ? PAL.bad : PAL.teal} shadow /></Cell>}
        </div>
      )}
      {!meta?.ownClock && <div class="bar-track timer"><div class={left < 0.25 ? 'bar-fill hot' : 'bar-fill'} style={`width:${px(Math.round(left * 304))}`} /></div>}
      <div class="live-body">
        {hasView && (
          <StageView
            game={beat.game}
            round={beat.round}
            seed={beat.seed}
            durationMs={beat.durationMs}
            goAt={beat.goAt}
            players={roundPlayers}
            channel={channel}
            status={viewStatus}
            onStatus={setViewStatus}
            instance={viewInstance}
            say={say}
          />
        )}
        {showBars && (
          <div class="lanes">
            {lanes.length === 0 && <PixelText class="lanes-empty" text="Waiting for players..." colour={PAL.mist} />}
            {lanes.map((id) => {
              const p = players.get(id) ?? { ...FALLBACK, id };
              const finished = state.submitted.includes(id);
              const knockedOut = isLaneOut(id);
              const survived = survival && timeUp && !knockedOut;
              // A knocked-out bar stays where the last progress update left it.
              const v = finished && !knockedOut ? 1 : clamp01(progress[id] ?? 0);
              const ramp = teamRamp(knockedOut ? PAL.lavender : p.colour);
              const w = Math.max(1, Math.round(v * trackW));
              return (
                <div class={knockedOut ? 'lane out' : survived ? 'lane in' : 'lane'} key={id}>
                  <Head p={p} away={knockedOut} />
                  <Cell w={54}><PixelText class="lane-name" text={short(p.name, 9)} colour={knockedOut ? PAL.lavender : PAL.white} /></Cell>
                  <div class="lane-track" style={`width:${px(trackW)}`}>
                    <div class="lane-fill" style={`width:${px(w)};background:${ramp.mid};box-shadow:inset 0 ${px(1)} 0 ${ramp.light}`} />
                  </div>
                  {survival ? (
                    <span class={knockedOut ? 'lane-tag out' : survived ? 'lane-tag in' : 'lane-tag'}>
                      <PixelText text={knockedOut ? 'OUT' : 'IN'} colour={knockedOut ? PAL.white : survived ? PAL.ink : PAL.mist} />
                    </span>
                  ) : (
                    <span class={finished ? 'lane-tick on' : 'lane-tick'}>
                      <PixelText text={TICK} colour={PAL.ink} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {now - beat.goAt < GO_FLASH_MS && now >= beat.goAt - 100 && goWordOf(beat.game) !== '' && (
        <div class="go-flash">
          <PixelText
            text={goWordOf(beat.game)}
            scale={goScale(now - beat.goAt < 120 ? 20 : now - beat.goAt < 240 ? 16 : 14, goWordOf(beat.game))}
            colour={goWordOf(beat.game) === GO_WORD ? PAL.good : PAL.white}
            shadow
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- reveal

export function Reveal({ state, beat }: { state: RoomState; beat: BeatOf<'reveal'> }) {
  const now = useNow();
  const players = nameMap(state.players);
  const sorted = sortResults(beat.results);
  const times = revealTimes(sorted.length, beat.endsAt - beat.startedAt);
  const n = sorted.length;
  const meta = MINIGAMES[beat.game];
  const winners = winnerResults(sorted);
  const lastAt = beat.startedAt + (times[n - 1] ?? 0);
  const winnerShown = winners.length > 0 && now >= lastAt;
  const stride = Math.max(11, Math.min(24, Math.floor(136 / Math.max(1, n))));
  const big = stride >= 22;
  const ts = big ? 2 : 1;
  return (
    <div class="screen reveal" style={`--row:${px(stride - 1)};--stride:${px(stride)}`}>
      <div class="page-head">
        <Cell grow><PixelText class="head-title" text={meta?.title ?? beat.game} scale={2} colour={PAL.yellow} shadow /></Cell>
        <div class="pill"><PixelText text={`Round ${beat.round + 1} results`} colour={PAL.yellow} /></div>
      </div>
      <div class="rows">
        {sorted.map((r, i) => {
          // Row i is the (n-1-i)th to appear: last place first.
          const shown = now >= beat.startedAt + (times[n - 1 - i] ?? 0);
          const p = players.get(r.playerId) ?? { ...FALLBACK, id: r.playerId };
          const win = r.place === 1 && r.score !== null;
          return (
            <div class="slot" key={r.playerId}>
              {!shown && <PixelText class="slot-place" text={String(r.place)} scale={ts} colour={PAL.slate} />}
              {shown && (
                <div class={win ? 'row winner' : 'row'} style={`--c:${teamRamp(p.colour).mid}`}>
                  <Cell w={13 * ts}><PixelText class="place" text={String(r.place)} scale={ts} colour={PAL.yellow} shadow /></Cell>
                  <Head p={p} scale={big ? 2 : 1} />
                  {win && <PixelText class="crown" text={CROWN} scale={ts} colour={PAL.yellow} />}
                  <Cell grow><PixelText class="row-name" text={short(p.name, 12)} scale={ts} colour={PAL.white} shadow /></Cell>
                  <Cell w={60 * ts} right><PixelText class={r.score === null ? 'row-score none' : 'row-score'} text={r.score === null ? 'no score' : formatScore(beat.game, r.score)} scale={ts} colour={r.score === null ? PAL.mist : PAL.white} shadow /></Cell>
                  <Cell w={14 * ts} right><PixelText class="row-points" text={`+${r.points}`} scale={ts} colour={PAL.good} shadow /></Cell>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {winnerShown && <Confetti count={36} />}
    </div>
  );
}

// ---------------------------------------------------------------- awards

function AwardCards({ awards, shown, players, compact }: { awards: Award[]; shown: number; players: Map<string, PlayerInfo>; compact?: boolean }) {
  // The finale has room for one card: the latest award shown.
  const list = compact ? awards.slice(Math.max(0, shown - 1), shown) : awards.slice(0, shown);
  return (
    <div class={compact ? 'awards compact' : 'awards'}>
      {list.map((a) => {
        const p = players.get(a.playerId) ?? FALLBACK;
        const ramp = teamRamp(p.colour);
        return (
          <div class="award cut" key={a.id} style={`--c:${ramp.mid}`}>
            <div class="award-title"><PixelText text={`${STAR} ${a.title}`} colour={PAL.yellow} /></div>
            {compact ? (
              <div class="award-who"><Head p={p} /> <PixelText text={`${short(p.name, 10)}: ${a.detail}`} colour={PAL.white} /></div>
            ) : (
              <>
                <div class="award-who"><Head p={p} /> <PixelText text={short(p.name, 12)} colour={PAL.white} /></div>
                <Lines class="award-detail" text={a.detail} max={16} colour={PAL.mist} />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- standings

export function Standings({ state, beat, roundPoints, emotes }: { state: RoomState; beat: BeatOf<'standings'>; roundPoints: Record<string, number>; emotes: Emotes }) {
  const now = useNow();
  const t = now - beat.startedAt;
  const players = nameMap(state.players);
  const n = beat.standings.length;
  const hasPrev = beat.standings.some((s) => s.previousRank !== null);
  const startOrder = sortStandings(beat.standings, !hasPrev);
  const endOrder = sortStandings(beat.standings, true);
  const moveP = hasPrev ? easeOutCubic((t - MOVE_AT) / MOVE_MS) : 1;
  const countP = easeOutCubic((t - COUNT_AT) / COUNT_MS);
  const shown = awardsShown(beat.awards, t, AWARDS_AT, AWARD_GAP_MS);
  const stride = Math.max(11, Math.min(22, Math.floor(138 / Math.max(1, n))));
  const big = stride >= 22;
  const ts = big ? 2 : 1;
  const moved = t >= MOVE_AT;
  return (
    <div class="screen standings" style={`--row:${px(stride - 1)}`}>
      <div class="page-head">
        <Cell grow><PixelText class="head-title" text={beat.isFinal ? 'Final standings' : 'Standings'} scale={2} colour={PAL.yellow} shadow /></Cell>
        <div class="pill"><PixelText text={`Round ${beat.round + 1} of ${beat.totalRounds}`} colour={PAL.yellow} /></div>
      </div>
      <div class="split">
        <div class="board" style={`height:${px(stride * n)}`}>
          {beat.standings.map((s, i) => {
            const p = players.get(s.playerId) ?? { ...FALLBACK, id: s.playerId };
            const pts = roundPoints[s.playerId] ?? 0;
            const total = Math.round(s.score - pts * (1 - countP));
            const rank = moved || s.previousRank === null ? s.rank : s.previousRank;
            const from = startOrder.indexOf(s);
            const to = endOrder.indexOf(s);
            const y = Math.round(stride * (from + (to - from) * moveP));
            const em = emotes[s.playerId];
            const hop = em && now - em.at < 900 && now >= em.at ? em.n : 0;
            return (
              <div class={s.rank === 1 ? 'row lead' : 'row'} key={s.playerId} style={`top:${px(y)};--c:${teamRamp(p.colour).mid};opacity:${t < i * 60 ? 0 : 1}`}>
                <Cell w={13 * ts}><PixelText class="place" text={String(rank)} scale={ts} colour={PAL.yellow} shadow /></Cell>
                <Head p={p} scale={big ? 2 : 1} hop={hop} />
                <Cell grow><PixelText class="row-name" text={short(p.name, 12)} scale={ts} colour={PAL.white} shadow /></Cell>
                <Cell w={18 * ts} right><PixelText class="row-total" text={String(total)} scale={ts} colour={PAL.yellow} shadow /></Cell>
              </div>
            );
          })}
        </div>
        <AwardCards awards={beat.awards} shown={shown} players={players} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- finale

export function Finale({ state, beat, hostName, emotes }: { state: RoomState; beat: BeatOf<'finale'>; hostName: string; emotes: Emotes }) {
  const now = useNow();
  const t = now - beat.startedAt;
  const players = nameMap(state.players);
  const groups = podiumGroups(beat.standings);
  const times = podiumTimes(groups.length);
  const layout = podiumLayout(groups);
  const order = sortStandings(beat.standings, true);
  const shownAwards = awardsShown(beat.awards, t, FINALE_AWARDS_AT, AWARD_GAP_MS);
  const champs = groups.find((g) => g.rank === 1);
  const champNames = champs ? joinNames(champs.ids.map((id) => short(players.get(id)?.name ?? '?', 12))) : '';
  const titleText = champs && t >= (times[groups.length - 1] ?? 0) ? `${champNames} ${champs.ids.length > 1 ? 'are the champions!' : 'is the champion!'}` : 'And the winner is...';
  const titleScale = Array.from(titleText).length * 12 <= 300 ? 2 : 1;
  const onPodium = new Set(groups.flatMap((g) => g.ids.slice(0, 3)));
  const rest = order.filter((s) => !onPodium.has(s.playerId));
  const lastAt = beat.startedAt + (times[groups.length - 1] ?? 0);
  const allShown = t >= (times[groups.length - 1] ?? 0);
  const miniStride = order.length > 10 ? 11 : order.length > 8 ? 12 : 13;
  return (
    <div class="screen finale">
      <Confetti count={60} loop />
      <h2 class="finale-title"><PixelText text={titleText} scale={titleScale} colour={PAL.yellow} shadow /></h2>
      <div class="finale-mid">
        <div class="finale-left">
        <div class="scene">
          <div class="podium">
            {layout.map((g) => {
              const revealAt = times[groups.length - 1 - groups.indexOf(g)] ?? 0;
              const up = t >= revealAt;
              const sc = g.rank === 1 ? 2 : 1;
              return (
                <div class={`step r${g.rank}${up ? ' up' : ''}`} key={g.rank}>
                  <div class="step-who">
                    {up && g.ids.slice(0, 3).map((id) => {
                      const p = players.get(id) ?? { ...FALLBACK, id };
                      return (
                        <div class="step-person" key={id}>
                          {g.rank !== 1 && <NameTag name={p.name} colour={p.colour} max={g.ids.length > 1 ? 5 : 9} />}
                          <Figure p={p} anim={g.rank === 1 ? 'cheer' : 'idle'} startAt={beat.startedAt + revealAt} scale={sc} emote={emotes[id]} />
                        </div>
                      );
                    })}
                    {g.ids.length > 3 && <PixelText text={`+${g.ids.length - 3} more`} colour={PAL.mist} />}
                  </div>
                  <div class="step-block">
                    <PixelText text={`${g.rank === 1 ? CROWN : ''}${g.rank}  ${players.get(g.ids[0]!)?.score ?? 0} pts`} colour={g.rank === 1 ? PAL.ink : PAL.white} />
                  </div>
                </div>
              );
            })}
          </div>
          <div class="crowd">
            {allShown && rest.map((s) => {
              const p = players.get(s.playerId) ?? { ...FALLBACK, id: s.playerId };
              return (
                <div class="crowd-fig" key={s.playerId}>
                  <Figure p={p} anim={s.rank > Math.ceil(order.length / 2) ? 'slump' : 'idle'} startAt={lastAt} emote={emotes[s.playerId]} ghost={!p.connected} />
                </div>
              );
            })}
          </div>
        </div>
          <AwardCards awards={beat.awards} shown={shownAwards} players={players} compact />
        </div>
        <div class="full-list" style={`--stride:${px(miniStride)}`}>
          {order.map((s) => {
            const p = players.get(s.playerId) ?? { ...FALLBACK, id: s.playerId };
            return (
              <div class="mini" key={s.playerId} style={`--c:${teamRamp(p.colour).mid}`}>
                <Cell w={10}><PixelText class="place" text={String(s.rank)} colour={PAL.yellow} /></Cell>
                <Head p={p} />
                <Cell grow><PixelText class="row-name" text={short(p.name, 8)} colour={PAL.white} /></Cell>
                <Cell w={16} right><PixelText class="row-total" text={String(s.score)} colour={PAL.yellow} /></Cell>
              </div>
            );
          })}
        </div>
      </div>
      <PixelText class="finale-foot" text={hostName ? `${short(hostName, 14)} can start another round from their phone` : 'The host can start another round from their phone'} colour={PAL.teal} shadow />
    </div>
  );
}
