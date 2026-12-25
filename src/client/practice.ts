// The practice page (src/practice) shows the real phone page and the real stage page in frames and runs the
// room itself. The two pages reach it here: null everywhere else, so nothing changes for a party. Only a page
// of this site can be the parent: public/_headers lets no other site frame these pages.

// The parts of a WebSocket that connection.ts uses.
export interface RoomSocket {
  readyState: number;
  onopen: ((ev: Event) => unknown) | null;
  onmessage: ((ev: MessageEvent) => unknown) | null;
  onclose: ((ev: CloseEvent) => unknown) | null;
  onerror: ((ev: Event) => unknown) | null;
  send(data: string): void;
  close(): void;
}

export interface PracticeHost {
  openSocket(): RoomSocket;
  storage: Storage; // who the phone's player is, kept apart from what a real party remembers
  onStage(audio: { unlock(): void }): void; // sound needs a tap, and nobody taps the stage's frame
}

export interface PracticeWindow {
  __practiceHost?: PracticeHost;
}

export function practiceHost(): PracticeHost | null {
  try {
    if (typeof window === 'undefined' || !window.parent || window.parent === window) return null;
    return (window.parent as Window & PracticeWindow).__practiceHost ?? null;
  } catch {
    return null; // framed by another site: its window may not be read
  }
}
