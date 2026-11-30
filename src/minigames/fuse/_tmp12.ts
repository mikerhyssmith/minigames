// TEMPORARY preview harness for 12 players (not committed).
import '../../shared/theme.css';
import { PLAYER_COLOURS } from '../../shared/constants';
import { createDevRelay } from '../dev/relay';
import { mount } from './index';
import { mountStage } from './stage';
import { createRng } from '../../shared/rng';
import type { MinigamePlayer } from '../types';

const q = new URLSearchParams(location.search);
const n = Number(q.get('n') ?? 12);
const seed = Number(q.get('seed') ?? 1);
const NAMES = ['Ava', 'Benedict', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus', 'Hana', 'Isabella', 'Jo', 'Kwame', 'Liv'];
const players: MinigamePlayer[] = Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: NAMES[i]!, colour: PLAYER_COLOURS[i]! }));
const app = document.getElementById('app')!;
app.style.cssText = 'display:flex;gap:12px;align-items:flex-start;padding:8px;background:#15132e;min-height:100vh';
const phoneBox = document.createElement('div');
phoneBox.style.cssText = 'position:relative;width:300px;height:650px;border-radius:22px;overflow:hidden;box-shadow:0 0 0 5px #2f2b63;flex:none';
const stageBox = document.createElement('div');
stageBox.style.cssText = 'position:relative;width:1180px;height:530px;background:#15132e;border-radius:12px;box-shadow:0 0 0 5px #2f2b63;overflow:hidden;flex:none';
const hidden = document.createElement('div');
hidden.style.cssText = 'position:absolute;left:-9999px;width:300px;height:650px';
app.append(phoneBox, stageBox, hidden);
const relay = createDevRelay({ players, durationMs: 40000, lagMs: 80 });
const goAt = Date.now() + 500;
relay.open(goAt);
const insts = players.map((p, i) => {
  const box = i === 0 ? phoneBox : (() => { const b = document.createElement('div'); b.style.cssText = 'position:absolute;inset:0'; hidden.appendChild(b); return b; })();
  return mount(box, { seed, durationMs: 40000, me: p, players, reportProgress() {}, finish() {}, ...relay.playerContext(p.id) });
});
mountStage(stageBox, { seed, durationMs: 40000, players, ...relay.stageContext() });
setTimeout(() => insts.forEach((x) => x.start()), 500);
// Bots: send throws straight into the channel.
const rng = createRng(seed + 99);
const plan = new Map<number, { since: number; wait: number }>();
const boxes = [phoneBox, ...Array.from(hidden.children)] as (HTMLElement & { __fuse?: any })[];
setInterval(() => {
  const t = Date.now() - goAt;
  const h = boxes[0]!.__fuse;
  // Any handle will do: state is the same on every phone; use the first mounted one's.
  const s = h.state(t);
  if (!s.live) return;
  let pl = plan.get(s.heldSince);
  if (!pl) { pl = { since: s.heldSince, wait: 700 + rng.next() * 1400 }; plan.set(s.heldSince, pl); }
  if (t - s.heldSince >= pl.wait) {
    let to = rng.int(n - 1); if (to >= s.holder) to++;
    (window as any).__relay.playerContext(players[s.holder]!.id).send(['t', players[to]!.id]);
    plan.set(-1, pl);
  }
}, 40);
(window as any).__relay = relay;
(window as any).__t = () => Date.now() - goAt;
(window as any).__tl = () => boxes[0]!.__fuse.state(40000).tl;
