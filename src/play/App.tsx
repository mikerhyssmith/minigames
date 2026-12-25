import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { connectRoom, roomSocketUrl, type ConnectionStatus, type RoomConnection } from '../client/connection';
import type { ClientMessage, RoomState, ServerMessage } from '../shared/protocol';
import { practiceHost } from '../client/practice';
import { RoundController } from './round';
import { cleanName, normaliseCode } from './logic';
import { createStore, keepScreenAwake } from './storage';
import { JoinForm, Message, RoomScreen } from './screens';
import { PixelText } from '../ui/pixel-text';
import { installPx } from './px';
import '@fontsource/press-start-2p/latin-400.css';

installPx();

const store = createStore(practiceHost()?.storage);

interface PlayWindow extends Window {
  __play?: { beat: string | null; playerId: string | null; lastResult: { round: number; score: number } | null };
}

function urlRoom(): string {
  try {
    return normaliseCode(new URLSearchParams(location.search).get('room') ?? '');
  } catch {
    return '';
  }
}

function setUrlRoom(code: string | null): void {
  try {
    const url = new URL(location.href);
    if (code) url.searchParams.set('room', code);
    else url.searchParams.delete('room');
    history.replaceState(null, '', url);
  } catch {
    // the address bar just keeps what it had
  }
}

const supported = (() => {
  try {
    return typeof CSS !== 'undefined' && CSS.supports('container-type: size');
  } catch {
    return false;
  }
})();

type View = 'form' | 'joining' | 'room';

export function App() {
  const [view, setView] = useState<View>('form');
  const [room, setRoom] = useState(urlRoom); // room fixed by the link, or '' to ask for one
  const [formCode, setFormCode] = useState('');
  const [formError, setFormError] = useState('');
  const [state, setState] = useState<RoomState | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [, redraw] = useState(0);
  const [pick, setPick] = useState('');

  const conn = useRef<RoomConnection | null>(null);
  const round = useRef<RoundController | null>(null);
  const awake = useRef<(() => void) | null>(null);
  const session = useRef(0);

  function stop(): void {
    session.current++;
    conn.current?.close();
    conn.current = null;
    round.current?.destroy();
    round.current = null;
    awake.current?.();
    awake.current = null;
    setState(null);
    setPlayerId(null);
  }

  function join(code: string, rawName: string): void {
    stop();
    const name = cleanName(rawName);
    const mine = session.current;
    let id: string | null = null;
    store.saveName(name);
    setFormError('');
    setView('joining');
    setStatus('connecting');

    const c = connectRoom({
      url: roomSocketUrl(code),
      hello: { type: 'hello', role: 'player', name, token: store.token(), ...(store.character() ? { character: store.character() } : {}) },
      onStatus: (s) => session.current === mine && setStatus(s),
      onMessage: (msg: ServerMessage) => {
        if (session.current !== mine) return;
        if (msg.type === 'welcome') {
          if (msg.role !== 'player' || !msg.playerId) return;
          id = msg.playerId;
          setPlayerId(id);
          store.saveRoom(code);
          setUrlRoom(code); // a reload then comes straight back here
          awake.current ??= keepScreenAwake();
          apply(msg.state);
          setView('room');
        } else if (msg.type === 'state') {
          apply(msg.state);
        } else if (msg.type === 'game') {
          round.current?.receiveGame(msg.round, msg.items, msg.replay === true);
        } else if (msg.type === 'error') {
          if (msg.code === 'room-not-found' || msg.code === 'room-full' || msg.code === 'room-closed') {
            store.clearRoom();
            stop();
            setFormCode(msg.code === 'room-closed' ? '' : code);
            setRoom('');
            setUrlRoom(null);
            setFormError(
              msg.code === 'room-not-found'
                ? "That room doesn't exist - check the code on the TV"
                : msg.code === 'room-closed'
                  ? 'That party closed because nobody was playing. Start a new one on the TV.'
                  : 'That room is full. Ask the host to start a new one.',
            );
            setView('form');
          }
        }
      },
    });
    conn.current = c;
    round.current = new RoundController({
      send: (m: ClientMessage) => c.send(m),
      serverNow: () => c.serverNow(),
      onChange: () => redraw((n) => n + 1),
    });

    function apply(next: RoomState): void {
      round.current?.update(next, id);
      setState(next);
    }
  }

  function leave(): void {
    stop();
    store.clearRoom();
    setUrlRoom(null);
    setRoom('');
    setFormCode('');
    setFormError('');
    setView('form');
  }

  useEffect(() => {
    // A reload or a phone waking up goes straight back into the same room.
    const name = store.name();
    if (supported && room && name && store.room() === room) join(room, name);
    return stop;
  }, []);

  const c = conn.current;
  // The tapped character shows at once; the server's answer (a round trip away) confirms it. If someone
  // else holds it, or the lobby is over, the server's state stands.
  const shown = useMemo(() => {
    if (!state || !pick || state.beat.kind !== 'lobby') return state;
    if (state.players.some((p) => p.id !== playerId && p.character === pick)) return state;
    return { ...state, players: state.players.map((p) => (p.id === playerId ? { ...p, character: pick } : p)) };
  }, [state, pick, playerId]);
  const me = shown?.players.find((p) => p.id === playerId);
  const w = window as PlayWindow;
  w.__play = {
    beat: state?.beat.kind ?? null,
    playerId,
    lastResult: round.current?.lastResult ?? null,
  };

  if (!supported) {
    return (
      <Message
        title="Sorry!"
        text="This phone's browser is too old to play. Try updating it, or use a different browser."
      />
    );
  }

  let body;
  if (view === 'room' && state && shown && c && round.current) {
    body = (
      <RoomScreen
        state={shown}
        me={me}
        host={state.players.find((p) => p.isHost)}
        send={(m) => c.send(m)}
        serverNow={() => c.serverNow()}
        round={round.current}
        view={round.current.view}
        onLeave={leave}
        onCharacter={(id) => {
          store.saveCharacter(id);
          setPick(id);
          c.send({ type: 'character', character: id });
        }}
      />
    );
  } else if (view === 'joining') {
    body = <Message title="Joining..." />;
  } else {
    body = (
      <JoinForm
        room={room || null}
        initialCode={formCode}
        initialName={store.name()}
        error={formError}
        onJoin={(code, name) => join(code, name)}
        onChangeRoom={() => {
          setRoom('');
          setUrlRoom(null);
        }}
      />
    );
  }

  return (
    <div class="app">
      {view !== 'form' && status !== 'open' && <div class="banner" role="status"><PixelText text="Reconnecting..." /></div>}
      {body}
    </div>
  );
}
