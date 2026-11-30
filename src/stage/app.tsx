import { useEffect, useRef, useState } from 'preact/hooks';
import { connectRoom, roomSocketUrl, type ConnectionStatus, type RoomConnection } from '../client/connection';
import type { RoomState, ServerMessage } from '../shared/protocol';
import { GameChannel } from '../client/gamechannel';
import { hasStageView, loadStageView } from './stageview';
import { createAudio } from './audio';
import { createCues } from './cues';
import { Countdown, Finale, Intro, Live, Lobby, Reveal, Standings } from './screens';
import { setClock, subscribe } from './ticker';

declare global {
  interface Window {
    __room?: string;
    __beat?: string;
  }
}

const audio = createAudio();
const cues = createCues(audio);

type Phase = 'start' | 'joining' | 'running';

function roomFromUrl(): string | null {
  const code = new URLSearchParams(location.search).get('room');
  return code ? code.toUpperCase() : null;
}

function setUrlRoom(code: string): void {
  const url = new URL(location.href);
  url.searchParams.set('room', code);
  history.replaceState(null, '', url);
}

export function App() {
  const urlRoom = useRef(roomFromUrl()).current;
  const [phase, setPhase] = useState<Phase>('start');
  const [state, setState] = useState<RoomState | null>(null);
  const [progress, setProgress] = useState<{ round: number; values: Record<string, number> }>({ round: -1, values: {} });
  const [emotes, setEmotes] = useState<Record<string, number>>({});
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(audio.muted);
  const conn = useRef<RoomConnection | null>(null);
  const generation = useRef(0);
  const stateRef = useRef<RoomState | null>(null);
  const roundPoints = useRef<Record<string, number>>({});
  const channel = useRef<GameChannel | null>(null); // the game channel of the live round, for its stage view

  useEffect(() => {
    setClock(() => conn.current?.serverNow() ?? Date.now());
    const stopCues = subscribe((now) => cues.update(stateRef.current, now));
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    const wake = (): void => {
      document.body.classList.remove('idle');
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => document.body.classList.add('idle'), 3000);
    };
    const onKey = (e: KeyboardEvent): void => {
      wake();
      if (e.key === 'm' || e.key === 'M') toggleMute();
      if (e.key === 'f' || e.key === 'F') toggleFullscreen();
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', onKey);
    return () => {
      stopCues();
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('keydown', onKey);
      clearTimeout(idleTimer);
    };
  }, []);

  function onMessage(gen: number, msg: ServerMessage): void {
    if (gen !== generation.current) return;
    if (msg.type === 'welcome' || msg.type === 'state') {
      const next = msg.state;
      if (next.beat.kind === 'reveal') {
        roundPoints.current = Object.fromEntries(next.beat.results.map((r) => [r.playerId, r.points]));
      }
      const b = next.beat;
      if ((b.kind === 'intro' || b.kind === 'countdown') && hasStageView(b.game)) void loadStageView(b.game).catch(() => {});
      if (b.kind === 'live') {
        if (channel.current?.round !== b.round) {
          channel.current?.close();
          channel.current = new GameChannel(b.round, b.goAt, () => {}); // the stage only listens
        }
      } else if (channel.current) {
        channel.current.close();
        channel.current = null;
      }
      stateRef.current = next;
      window.__room = next.code;
      window.__beat = next.beat.kind;
      setState(next);
      setPhase('running');
    } else if (msg.type === 'progress') {
      setProgress({ round: msg.round, values: msg.values });
    } else if (msg.type === 'game') {
      if (channel.current?.round === msg.round) channel.current.receive(msg.items, msg.replay === true);
    } else if (msg.type === 'emote') {
      cues.emote();
      setEmotes((e) => ({ ...e, [msg.playerId]: (e[msg.playerId] ?? 0) + 1 }));
    } else if (msg.type === 'error' && msg.code === 'room-not-found') {
      void createRoom();
    } else if (msg.type === 'error') {
      setError(msg.message);
      setPhase('start');
    }
  }

  function connect(code: string): void {
    conn.current?.close();
    const gen = ++generation.current;
    window.__room = code;
    conn.current = connectRoom({
      url: roomSocketUrl(code),
      hello: { type: 'hello', role: 'stage' },
      onMessage: (m) => onMessage(gen, m),
      onStatus: (s) => gen === generation.current && setStatus(s),
    });
  }

  async function createRoom(): Promise<void> {
    try {
      const res = await fetch('/api/rooms', { method: 'POST' });
      if (!res.ok) throw new Error(`server answered ${res.status}`);
      const { code } = (await res.json()) as { code: string };
      setUrlRoom(code);
      stateRef.current = null;
      setState(null);
      connect(code);
    } catch (err) {
      setError(`Could not create a party: ${err instanceof Error ? err.message : String(err)}`);
      setPhase('start');
    }
  }

  function start(): void {
    audio.unlock();
    setError('');
    setPhase('joining');
    if (urlRoom) connect(urlRoom);
    else void createRoom();
  }

  function toggleMute(): void {
    audio.setMuted(!audio.muted);
    setMuted(audio.muted);
  }

  function toggleFullscreen(): void {
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
    } catch {
      // fullscreen not available
    }
  }

  const joinText = location.host;
  const host = state?.players.find((p) => p.isHost && p.connected) ?? state?.players.find((p) => p.isHost);
  const beat = state?.beat;
  const key = beat ? (beat.kind === 'lobby' || beat.kind === 'finale' ? beat.kind : `${beat.kind}${beat.round}`) : 'none';

  let screen;
  if (!state || !beat || phase !== 'running') {
    screen = (
      <div class="screen centered start">
        <div class="big-icon">🎉</div>
        <h1 class="game-title">Party Minigames</h1>
        <button class="start-btn" onClick={start} disabled={phase === 'joining'}>
          {phase === 'joining' ? 'Connecting…' : urlRoom ? `Resume party ${urlRoom}` : 'Start a party'}
        </button>
        {error && <p class="error">{error}</p>}
      </div>
    );
  } else if (beat.kind === 'lobby') screen = <Lobby state={state} emotes={emotes} joinText={joinText} />;
  else if (beat.kind === 'intro') screen = <Intro beat={beat} />;
  else if (beat.kind === 'countdown') screen = <Countdown beat={beat} />;
  else if (beat.kind === 'live') screen = <Live state={state} beat={beat} progress={progress.round === beat.round ? progress.values : {}} channel={channel.current} />;
  else if (beat.kind === 'reveal') screen = <Reveal state={state} beat={beat} />;
  else if (beat.kind === 'standings') screen = <Standings state={state} beat={beat} roundPoints={roundPoints.current} />;
  else screen = <Finale state={state} beat={beat} hostName={host?.name ?? ''} />;

  const showBadge = state && beat && beat.kind !== 'lobby';
  return (
    <div class="stage">
      <div class="blob b1" />
      <div class="blob b2" />
      <div class="blob b3" />
      <div class="screen-host" key={key}>{screen}</div>
      {showBadge && (
        <div class="badge">
          <span>Join at {joinText}</span>
          <b>{state.code}</b>
        </div>
      )}
      {phase === 'running' && status === 'reconnecting' && <div class="reconnecting">reconnecting…</div>}
      <div class="controls">
        <button onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'} title="Mute (M)">{muted ? '🔇' : '🔊'}</button>
        <button onClick={toggleFullscreen} aria-label="Fullscreen" title="Fullscreen (F)">⛶</button>
      </div>
    </div>
  );
}
