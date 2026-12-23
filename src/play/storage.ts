import { makeToken, cleanName, normaliseCode } from './logic';

// localStorage can throw (private windows, blocked site data), so every access
// is guarded and the values also live in memory for the life of the page.
const KEYS = { token: 'pixelparty.token', name: 'pixelparty.name', room: 'pixelparty.room', character: 'pixelparty.character' } as const;

function defaultBacking(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export interface PlayerStore {
  token(): string;
  name(): string;
  room(): string;
  character(): string;
  saveName(name: string): void;
  saveRoom(code: string): void;
  saveCharacter(id: string): void;
  clearRoom(): void;
}

// The token is the only thing that proves a phone owns its seat, so it comes from the platform's
// cryptographic generator, not Math.random (whose output can be predicted from earlier output).
function secureRandom(): number {
  try {
    return crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
  } catch {
    return Math.random();
  }
}

export function createStore(backing: Storage | null = defaultBacking(), random: () => number = secureRandom): PlayerStore {
  const memory = new Map<string, string>();

  function read(key: string): string {
    try {
      const v = backing?.getItem(key);
      if (typeof v === 'string') {
        memory.set(key, v);
        return v;
      }
    } catch {
      // fall through to memory
    }
    return memory.get(key) ?? '';
  }

  function write(key: string, value: string): void {
    memory.set(key, value);
    try {
      backing?.setItem(key, value);
    } catch {
      // memory copy is enough
    }
  }

  function remove(key: string): void {
    memory.delete(key);
    try {
      backing?.removeItem(key);
    } catch {
      // nothing to do
    }
  }

  return {
    token() {
      const existing = read(KEYS.token);
      if (existing.length >= 16) return existing;
      const fresh = makeToken(random);
      write(KEYS.token, fresh);
      return fresh;
    },
    name: () => cleanName(read(KEYS.name)),
    room: () => normaliseCode(read(KEYS.room)),
    character: () => read(KEYS.character),
    saveCharacter: (id) => write(KEYS.character, id),
    saveName: (name) => write(KEYS.name, cleanName(name)),
    saveRoom: (code) => write(KEYS.room, normaliseCode(code)),
    clearRoom: () => remove(KEYS.room),
  };
}

// Keeps the screen on while playing. Browsers drop the lock when the page is
// hidden, so it is requested again when the page becomes visible.
export function keepScreenAwake(): () => void {
  let lock: { release(): Promise<void> } | null = null;
  let stopped = false;

  async function acquire(): Promise<void> {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
      if (!wl || stopped || document.visibilityState !== 'visible') return;
      lock = await wl.request('screen');
    } catch {
      // denied or unsupported: the phone may dim, nothing else breaks
    }
  }

  const onVisible = (): void => void acquire();
  document.addEventListener('visibilitychange', onVisible);
  void acquire();

  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onVisible);
    void lock?.release().catch(() => {});
    lock = null;
  };
}
