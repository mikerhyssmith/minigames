import { useMemo, useRef, useState } from 'preact/hooks';
import type { GameChannel } from '../client/gamechannel';
import { MINIGAMES, formatScore } from '../minigames/meta';
import type { StageViewInstance } from '../minigames/types';
import type { Award, Beat, PlayerInfo, RoomState, Standing } from '../shared/protocol';
import {
  AWARDS_AT, AWARD_GAP_MS, COUNT_AT, COUNT_MS, FINALE_AWARDS_AT, GO_FLASH_MS, MOVE_AT, awardsShown, clamp01,
  countdownLabel, easeOutCubic, isOut, joinNames, nameMap, noteSubmissions, podiumGroups, podiumLayout, podiumTimes, qrPath, revealTimes,
  rowSize, sortResults, sortStandings, timerFraction, winnerResults,
  joinUrl,
} from './helpers';
import { useNow } from './ticker';
import { StageView, hasStageView, viewStatusText, type StageViewStatus } from './stageview';

type BeatOf<K extends Beat['kind']> = Extract<Beat, { kind: K }>;

const FALLBACK: PlayerInfo = { id: '', name: '?', colour: '#8a86b8', isHost: false, connected: false, score: 0, character: 'swimmer' };

function Avatar({ p, wave }: { p: PlayerInfo; wave?: number }) {
  return (
    <span class={wave ? 'av wave' : 'av'} key={wave ?? 0} style={`background:${p.colour}`}>
      {Array.from(p.name)[0]?.toUpperCase() ?? '?'}
    </span>
  );
}

// Pieces are positioned by index so the layout is stable across renders.
function Confetti({ count, loop }: { count: number; loop?: boolean }) {
  return useMemo(() => {
    const colours = ['#ffd23f', '#ff5a8a', '#00c2a8', '#4d8dff', '#b46bff', '#7ed957'];
    const pieces = Array.from({ length: count }, (_, i) => {
      const x = (i * 37 + 11) % 100;
      const delay = ((i * 53) % 100) / 100 * 3;
      const dur = 3 + ((i * 29) % 30) / 10;
      const spin = ((i * 71) % 7) - 3;
      return (
        <i
          key={i}
          style={`left:${x}%;background:${colours[i % colours.length]};--d:${delay.toFixed(2)}s;--t:${dur.toFixed(1)}s;--s:${spin}`}
        />
      );
    });
    return <div class={loop ? 'confetti loop' : 'confetti'} aria-hidden="true">{pieces}</div>;
  }, [count, loop]);
}

// ---------------------------------------------------------------- lobby

export function Lobby({ state, emotes, joinText }: { state: RoomState; emotes: Record<string, number>; joinText: string }) {
  const url = joinUrl(location.origin, state.code, location.search);
  const qr = useMemo(() => qrPath(url), [url]);
  const host = state.players.find((p) => p.isHost && p.connected) ?? state.players.find((p) => p.isHost);
  const count = state.players.length;
  return (
    <div class="screen lobby">
      <div class="qr-card" data-join-url={url}>
        <svg viewBox={`0 0 ${qr.size} ${qr.size}`} shape-rendering="crispEdges" role="img" aria-label={`QR code to join room ${state.code}`}>
          <rect width={qr.size} height={qr.size} fill="#fff" />
          <path d={qr.path} fill="#15132e" />
        </svg>
      </div>
      <div class="lobby-info" style={`--code:${count > 8 ? 10 : 12}`}>
        <div class="kicker">Scan the code, or go to</div>
        <div class="join-host">{joinText}</div>
        <div class="kicker">and enter</div>
        <div class="code">{state.code}</div>
        <div class="chips" style={`--chip:${count <= 4 ? 2.3 : count <= 8 ? 2 : 1.6}`}>
          {state.players.map((p) => (
            <div class={p.connected ? 'chip' : 'chip away'} key={p.id}>
              <Avatar p={p} wave={emotes[p.id]} />
              <span class="chip-name">{p.name}</span>
            </div>
          ))}
        </div>
        <div class="lobby-foot">
          <span class="count">{count === 0 ? 'No players yet' : count === 1 ? '1 player' : `${count} players`}</span>
          <span class="waiting">{count === 0 || !host ? 'Scan to join' : `Waiting for ${host.name} to start`}</span>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- intro

export function Intro({ beat }: { beat: BeatOf<'intro'> }) {
  const now = useNow();
  const meta = MINIGAMES[beat.game];
  const left = clamp01((beat.endsAt - now) / (beat.endsAt - beat.startedAt));
  return (
    <div class="screen centered intro">
      <div class="pill">Round {beat.round + 1} of {beat.totalRounds}</div>
      <div class="big-icon">{meta?.icon ?? '🎮'}</div>
      <h1 class="game-title">{meta?.title ?? beat.game}</h1>
      <p class="instruction">{meta?.instruction ?? ''}</p>
      <div class="bar-track slim"><div class="bar-fill" style={`transform:scaleX(${left})`} /></div>
    </div>
  );
}

// ---------------------------------------------------------------- countdown

export function Countdown({ beat }: { beat: BeatOf<'countdown'> }) {
  const now = useNow();
  const label = countdownLabel(beat.goAt - now);
  const meta = MINIGAMES[beat.game];
  return (
    <div class="screen centered countdown">
      <div class="pill">{meta?.icon} {meta?.title}</div>
      <div class={label === 'GO!' ? 'giant go' : label === 'Ready?' ? 'giant ready' : 'giant'} key={label}>{label}</div>
    </div>
  );
}

// ---------------------------------------------------------------- live

export function Live({ state, beat, progress, channel }: { state: RoomState; beat: BeatOf<'live'>; progress: Record<string, number>; channel: GameChannel | null }) {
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
  // `custom` games get their own stage view later; until then they look like a race.
  const survival = meta?.live === 'survival';
  const seenAt = useRef(new Map<string, number>()).current;
  noteSubmissions(seenAt, state.submitted, now);
  const timeUp = now >= beat.goAt + beat.durationMs;
  const isLaneOut = (id: string) => survival && isOut(seenAt.get(id), beat.goAt, beat.durationMs);
  const out = lanes.filter(isLaneOut).length;
  const done = lanes.filter((id) => state.submitted.includes(id)).length;
  const left = timerFraction(now, beat.goAt, beat.durationMs);
  const secs = Math.ceil((beat.goAt + beat.durationMs - now) / 1000);
  return (
    <div class="screen live" style={`--row:calc(var(--u) * ${rowSize(lanes.length, 35, 3.0, 6.5)})`}>
      <div class="live-head">
        <div class="live-title"><span class="live-icon">{meta?.icon}</span> {meta?.title}</div>
        <div class="live-count">{(viewStatus === 'ready' ? viewStatusText(viewInstance.current) : '') || (survival ? `${lanes.length - out} still in` : `${done} of ${lanes.length} finished`)}</div>
        <div class={secs <= 3 ? 'live-time hot' : 'live-time'}>{secs > 0 ? secs : '…'}</div>
      </div>
      <div class="bar-track timer"><div class={left < 0.25 ? 'bar-fill hot' : 'bar-fill'} style={`transform:scaleX(${left})`} /></div>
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
        />
      )}
      {showBars && <div class="lanes">
        {lanes.length === 0 && <div class="lanes-empty">Waiting for players…</div>}
        {lanes.map((id) => {
          const p = players.get(id) ?? { ...FALLBACK, id };
          const finished = state.submitted.includes(id);
          const knockedOut = isLaneOut(id);
          const survived = survival && timeUp && !knockedOut;
          // A knocked-out bar stays where the last progress update left it.
          const v = finished && !knockedOut ? 1 : clamp01(progress[id] ?? 0);
          return (
            <div class={knockedOut ? 'lane out' : survived ? 'lane in' : 'lane'} key={id}>
              <div class="lane-name">{p.name}</div>
              <div class="lane-track">
                <div class="lane-fill" style={`background:${p.colour};transform:scaleX(${Math.max(0.02, v)})`} />
              </div>
              {survival ? (
                <div class={knockedOut ? 'lane-tag out' : survived ? 'lane-tag in' : 'lane-tag'}>{knockedOut ? 'OUT' : 'IN'}</div>
              ) : (
                <div class={finished ? 'lane-tick on' : 'lane-tick'}>✓</div>
              )}
            </div>
          );
        })}
      </div>}
      </div>
      {now - beat.goAt < GO_FLASH_MS && now >= beat.goAt - 100 && <div class="go-flash">GO!</div>}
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
  return (
    <div class="screen reveal" style={`--row:calc(var(--u) * ${rowSize(n)})`}>
      <div class="head">
        <h2>{meta?.icon} {meta?.title}</h2>
        <div class="pill">Round {beat.round + 1} results</div>
      </div>
      <div class="rows">
        {sorted.map((r, i) => {
          // Row i is the (n-1-i)th to appear: last place first.
          const shown = now >= beat.startedAt + (times[n - 1 - i] ?? 0);
          const p = players.get(r.playerId) ?? { ...FALLBACK, id: r.playerId };
          const win = r.place === 1 && r.score !== null;
          return (
            <div class="slot" key={r.playerId}>
              <span class="slot-place">{r.place}</span>
              {shown && (
                <div class={win ? 'row winner' : 'row'} style={`--c:${p.colour}`}>
                  <span class="place">{r.place}</span>
                  <Avatar p={p} />
                  <span class="row-name">{win && '👑 '}{p.name}</span>
                  <span class={r.score === null ? 'row-score none' : 'row-score'}>{r.score === null ? 'no score' : formatScore(beat.game, r.score)}</span>
                  <span class="row-points">+{r.points}</span>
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
  return (
    <div class={compact ? 'awards compact' : 'awards'}>
      {awards.slice(0, shown).map((a) => {
        const p = players.get(a.playerId) ?? FALLBACK;
        return (
          <div class="award" key={a.id} style={`--c:${p.colour}`}>
            <div class="award-title">🏅 {a.title}</div>
            <div class="award-who"><Avatar p={p} /> <span>{p.name}</span></div>
            <div class="award-detail">{a.detail}</div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- standings

export function Standings({ state, beat, roundPoints }: { state: RoomState; beat: BeatOf<'standings'>; roundPoints: Record<string, number> }) {
  const now = useNow();
  const t = now - beat.startedAt;
  const players = nameMap(state.players);
  const n = beat.standings.length;
  const moved = t >= MOVE_AT;
  const hasPrev = beat.standings.some((s) => s.previousRank !== null);
  const startOrder = sortStandings(beat.standings, !hasPrev);
  const endOrder = sortStandings(beat.standings, true);
  const posOf = (s: Standing): number => (moved || !hasPrev ? endOrder : startOrder).indexOf(s);
  const countP = easeOutCubic((t - COUNT_AT) / COUNT_MS);
  const shown = awardsShown(beat.awards, t, AWARDS_AT, AWARD_GAP_MS);
  return (
    <div class="screen standings" style={`--row:calc(var(--u) * ${rowSize(n, 32, 3.0, 6)})`}>
      <div class="head">
        <h2>{beat.isFinal ? 'Final standings' : 'Standings'}</h2>
        <div class="pill">Round {beat.round + 1} of {beat.totalRounds}</div>
      </div>
      <div class="split">
        <div class="board" style={`height:calc(var(--row) * ${n})`}>
          {beat.standings.map((s, i) => {
            const p = players.get(s.playerId) ?? { ...FALLBACK, id: s.playerId };
            const pts = roundPoints[s.playerId] ?? 0;
            const total = Math.round(s.score - pts * (1 - countP));
            const rank = moved || s.previousRank === null ? s.rank : s.previousRank;
            return (
              <div class={s.rank === 1 ? 'row lead' : 'row'} key={s.playerId} style={`--i:${posOf(s)};--c:${p.colour};--delay:${i * 60}ms`}>
                <span class="place">{rank}</span>
                <Avatar p={p} />
                <span class="row-name">{p.name}</span>
                <span class="row-total">{total}</span>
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

export function Finale({ state, beat, hostName }: { state: RoomState; beat: BeatOf<'finale'>; hostName: string }) {
  const now = useNow();
  const t = now - beat.startedAt;
  const players = nameMap(state.players);
  const groups = podiumGroups(beat.standings);
  const times = podiumTimes(groups.length);
  const layout = podiumLayout(groups);
  const order = sortStandings(beat.standings, true);
  const shownAwards = awardsShown(beat.awards, t, FINALE_AWARDS_AT, AWARD_GAP_MS);
  const champs = groups.find((g) => g.rank === 1);
  const champNames = champs ? joinNames(champs.ids.map((id) => players.get(id)?.name ?? '?')) : '';
  const rowH = rowSize(order.length > 6 ? Math.ceil(order.length / 2) : order.length, 19, 2.2, 3.6);
  return (
    <div class="screen finale" style={`--mini:calc(var(--u) * ${rowH})`}>
      <Confetti count={60} loop />
      <h2 class="finale-title" style={`--t:${champNames.length > 22 ? 3.6 : 5.4}`}>{champs && t >= (times[groups.length - 1] ?? 0) ? `${champNames} ${champs.ids.length > 1 ? 'are the champions!' : 'is the champion!'}` : 'And the winner is…'}</h2>
      <div class="finale-mid">
        <div class="podium">
          {layout.map((g) => {
            const revealAt = times[groups.length - 1 - groups.indexOf(g)] ?? 0;
            const up = t >= revealAt;
            return (
              <div class={`step r${g.rank}${up ? ' up' : ''}`} key={g.rank}>
                <div class={g.ids.length > 1 ? "step-who multi" : "step-who"}>
                  {g.ids.slice(0, 3).map((id) => {
                    const p = players.get(id) ?? { ...FALLBACK, id };
                    return (
                      <div class="step-person" key={id}>
                        <Avatar p={p} />
                        <span>{p.name}</span>
                      </div>
                    );
                  })}
                  {g.ids.length > 3 && <div class="step-more">+{g.ids.length - 3} more</div>}
                </div>
                <div class="step-block">
                  <span>{g.rank === 1 ? '👑' : ''}{g.rank}</span>
                  <small>{players.get(g.ids[0]!)?.score ?? 0} pts</small>
                </div>
              </div>
            );
          })}
        </div>
        <div class={order.length > 6 ? 'full-list two' : 'full-list'}>
          {order.map((s) => {
            const p = players.get(s.playerId) ?? { ...FALLBACK, id: s.playerId };
            return (
              <div class="mini" key={s.playerId}>
                <span class="place">{s.rank}</span>
                <Avatar p={p} />
                <span class="row-name">{p.name}</span>
                <span class="row-total">{s.score}</span>
              </div>
            );
          })}
        </div>
      </div>
      <AwardCards awards={beat.awards} shown={shownAwards} players={players} compact />
      <div class="finale-foot">{hostName ? `${hostName} can start another round from their phone` : 'The host can start another round from their phone'}</div>
    </div>
  );
}
