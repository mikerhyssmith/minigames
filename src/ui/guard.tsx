// Keeps a crash from leaving a blank screen in the middle of a party: the page loads itself again, which puts
// a phone back in its seat, and if that does not help it says so.
import { Component, type ComponentChildren } from 'preact';

const KEY = 'pixelparty.crashed';
const AGAIN_MS = 30_000;

function crashedJustNow(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY));
    sessionStorage.setItem(KEY, String(Date.now()));
    return Date.now() - last < AGAIN_MS;
  } catch {
    return true; // cannot tell, so do not risk going round for ever
  }
}

export class Guard extends Component<{ children: ComponentChildren }, { down: boolean }> {
  state = { down: false };

  componentDidCatch(err: unknown): void {
    console.error(err);
    if (crashedJustNow()) this.setState({ down: true });
    else location.reload();
  }

  render() {
    if (!this.state.down) return this.props.children;
    return (
      <div role="alert" style="position:fixed;inset:0;display:grid;place-content:center;gap:16px;text-align:center;padding:24px">
        <p>Something went wrong.</p>
        <button type="button" style="font:inherit;padding:12px 24px" onClick={() => location.reload()}>Try again</button>
      </div>
    );
  }
}
