// Scripted players for the e2e test's canvas games. `botMain` is serialised by
// Playwright and runs INSIDE the phone page: it reads the game's debug object
// (window.__tiles, __beam, __rail, __dbg, __mazeDebug, __vaultDebug) to decide,
// and plays through pointer events dispatched at whatever element is under the
// touch point, so the game's own input code and the shell's overlays are
// exercised exactly as for a finger. In-page, because beams and stack drops need
// frame-accurate timing that a round trip from Node cannot give.
//
// Roles: 'good' plays well, 'poor' plays badly but legitimately, 'idle' does
// nothing at all. The promise resolves when the game leaves the screen.
//
// The three games that talk to each other (fuse, crossfire, power) are played as the
// seed's roles say, not as the phone's skill: with three players the seed decides who is
// the gunner and which team a player is on, and a test that gave the idle phone a role
// that must act would have nothing to check on some runs. Fuse has no such role, so it
// follows the skill (good throws at once at whoever has thrown least, poor holds the bomb
// for 2.4 s, idle never throws). Crossfire: the gunner always strikes (from 2 s, the opening grace, which c.readyAt() includes); of the two dodgers
// the first stands still and the second dodges every circle until 12 s, then stops (so the
// round ends early, with every dodger out). Power Struggle: team A taps 5 times a second,
// team B twice. The games' own debug handles (window.__fuse, __crossfire, __power) are
// read; what happened is left in window.__e2e (fuseLog) for the test to compare.
//
// It must stay self-contained (no imports, no outer variables). The touch helpers it uses are
// installed in every phone page by scripts/e2e.mjs (addInitScript(installTouch)).

// Runs in every phone page before its scripts: window.__e2eTouch, the helpers every scripted
// player shares (botMain and the per-game players in scripts/e2e-players/). Coordinates are the
// arena's logical units (360 x 640); events go to whatever element is under the touch point.
// Self-contained, like botMain.
export function installTouch() {
  const canvas = () => document.querySelector('.game-box canvas');
  const countdown = () => document.querySelector('.countdown .count');
  const owner = new Map(); // pointer id -> the element that got its pointerdown
  function client(x, y) {
    const r = canvas().getBoundingClientRect();
    const s = Math.min(r.width / 360, r.height / 640);
    return { x: r.left + (r.width - 360 * s) / 2 + x * s, y: r.top + (r.height - 640 * s) / 2 + y * s };
  }
  function fire(type, id, x, y) {
    if (!canvas()) return;
    const c = client(x, y);
    let el;
    if (type === 'pointerdown') {
      el = document.elementFromPoint(c.x, c.y);
      if (el) owner.set(id, el);
    } else {
      el = owner.get(id);
    }
    if (!el) return;
    el.dispatchEvent(
      new PointerEvent(type, {
        pointerId: id, pointerType: 'touch', isPrimary: id === 1, bubbles: true, cancelable: true,
        clientX: c.x, clientY: c.y, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      }),
    );
    if (type === 'pointerup') owner.delete(id);
  }
  window.__e2eTouch = {
    canvas,
    client,
    down: (id, x, y) => fire('pointerdown', id, x, y),
    move: (id, x, y) => fire('pointermove', id, x, y),
    up: (id, x, y) => fire('pointerup', id, x, y),
    // "GO!" (or the game's own word, meta.goWord) shows for a moment after go; before it the label
    // is Get ready / 3 / 2 / 1.
    started: () => !countdown() || !/^(\d|get ready)$/i.test(countdown().textContent.trim()),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    gone: () => !canvas(), // the game left the screen
  };
}

export function botMain({ game, role }) {
  return new Promise((resolve) => {
    window.__e2e.snapshot = null; // the bots of some games set this: what to record when the result goes out
    // ---- touches (shared with the per-game players: installTouch, below)
    const { canvas, started, down, move, up } = window.__e2eTouch;

    // ---- games
    const bots = {
      // Last Tile: drag to move. Good heads for a tile that never drops, along tiles that will
      // still be there when it arrives; poor walks to a tile that drops about 12 s in and stays.
      tiles() {
        const GX = 12, GY = 100, P = 68, COLS = 5, ROWS = 7;
        const centre = (t) => ({ x: GX + (t % COLS) * P + 32, y: GY + Math.floor(t / COLS) * P + 32 });
        const tileAt = (x, y) => {
          const c = Math.floor((x - GX + 2) / P);
          const r = Math.floor((y - GY + 2) / P);
          return c < 0 || c >= COLS || r < 0 || r >= ROWS ? -1 : r * COLS + c;
        };
        const neighbours = (t) => {
          const out = [];
          if (t % COLS > 0) out.push(t - 1);
          if (t % COLS < COLS - 1) out.push(t + 1);
          if (t >= COLS) out.push(t - COLS);
          if (t < COLS * (ROWS - 1)) out.push(t + COLS);
          return out;
        };
        let fx = 180, fy = 320, held = false, last = performance.now(), poorTile = null;

        function goalFor(me, board, t) {
          const start = tileAt(me.x, me.y);
          if (start < 0) return null;
          if (role === 'poor') {
            if (poorTile === null) {
              let best = null;
              board.dropAt.forEach((d, i) => {
                if (Number.isFinite(d) && (best === null || Math.abs(d - 12000) < Math.abs(board.dropAt[best] - 12000))) best = i;
              });
              poorTile = best;
            }
            return centre(poorTile);
          }
          const prev = new Map([[start, null]]);
          const dist = new Map([[start, 0]]);
          const queue = [start];
          let goal = -1;
          while (queue.length) {
            const cur = queue.shift();
            if (board.dropAt[cur] === Infinity) {
              goal = cur;
              break;
            }
            for (const n of neighbours(cur)) {
              if (dist.has(n)) continue;
              const d = dist.get(cur) + 1;
              if (board.dropAt[n] <= t + d * 270 + 500) continue; // gone, or going, by the time we get there
              dist.set(n, d);
              prev.set(n, cur);
              queue.push(n);
            }
          }
          if (goal < 0) {
            // Nowhere safe to run to: go to the tile that lasts longest.
            let best = start;
            for (const n of dist.keys()) if (board.dropAt[n] > board.dropAt[best]) best = n;
            goal = best;
          }
          let cur = goal;
          if (cur === start) return centre(start);
          while (prev.get(cur) !== start) cur = prev.get(cur);
          return centre(cur);
        }

        return (now) => {
          const T = window.__tiles;
          if (!T || role === 'idle' || T.outAt() !== null) return;
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          const goal = goalFor(T.me, T.board, T.t());
          if (!held) {
            down(1, fx, fy);
            held = true;
          }
          if (!goal) return;
          const nx = goal.x - T.me.x - T.me.pendingX;
          const ny = goal.y - T.me.y - T.me.pendingY;
          const d = Math.hypot(nx, ny);
          if (d < 1) return;
          const k = Math.min(d, 300 * dt) / d;
          let tx = fx + nx * k;
          let ty = fy + ny * k;
          if (tx < 30 || tx > 330 || ty < 110 || ty > 600) {
            up(1, fx, fy); // lift and put the finger back in the middle
            fx = 180;
            fy = 320;
            down(1, fx, fy);
            tx = fx + nx * k;
            ty = fy + ny * k;
          }
          fx = tx;
          fy = ty;
          move(1, fx, fy);
        };
      },

      // Beam Jump: good jumps every low beam and ducks every high one; poor only ever jumps.
      beam() {
        let events = null;
        let next = 0;
        return () => {
          const B = window.__beam;
          if (!B || role === 'idle') return;
          if (!events) {
            events = [];
            for (const b of B.beams) {
              if (b.kind === 'low') {
                events.push({ at: b.arrive - 275, f: () => down(2, 90, 560) });
                events.push({ at: b.arrive - 215, f: () => up(2, 90, 560) });
              } else if (role === 'good') {
                events.push({ at: b.arrive - 220, f: () => down(1, 270, 560) });
                events.push({ at: b.arrive + 220, f: () => up(1, 270, 560) });
              }
            }
            events.sort((a, b) => a.at - b.at);
          }
          const t = B.t();
          while (next < events.length && events[next].at <= t) events[next++].f();
        };
      },

      // Rail Rush: good looks four rows ahead and takes the route with the fewest switches;
      // poor looks at the next row only, and leaves every fourth switch until it is too late.
      rail() {
        const open = (row, l) => (row.open & (1 << l)) !== 0;
        function plan(rows, r, lane, depth) {
          if (depth === 0 || r >= rows.length) return { cost: 0, first: lane };
          let best = null;
          for (const l of [lane, lane - 1, lane + 1]) {
            if (l < 0 || l > 2 || !open(rows[r], l)) continue;
            const sub = plan(rows, r + 1, l, depth - 1);
            const cost = (l !== lane ? 1 : 0) + sub.cost;
            if (!best || cost < best.cost) best = { cost, first: l };
          }
          return best ?? { cost: 99, first: lane };
        }
        let decidedRow = -1;
        let switches = 0;
        return () => {
          const R = window.__rail;
          if (!R || role === 'idle') return;
          const race = R.race;
          if (race.queue.length > 0 || race.checked >= R.rows.length) return;
          const want = plan(R.rows, race.checked, race.lane, role === 'good' ? 4 : 1).first;
          if (want === race.lane) return;
          if (role === 'poor') {
            if (decidedRow !== race.checked) {
              decidedRow = race.checked;
              switches++;
            }
            // 0.3 rows is a comfortable moment; 0.03 rows is about 10 ms before the barrier: too late.
            if (race.checked + 1 - race.d > (switches % 4 === 0 ? 0.03 : 0.3)) return;
          }
          const x = want < race.lane ? 90 : 270;
          down(1, x, 300);
          up(1, x, 300);
        };
      },

      // Slide: good searches the pull that stops nearest the bullseye, poor is a little short and wide.
      slide() {
        let shotDone = -1;
        let drag = null;
        return (now) => {
          const D = window.__dbg;
          if (!D || role === 'idle') return;
          const s = D.state;
          if (drag) {
            const k = Math.min(1, (now - drag.t0) / 300);
            move(1, 180 + drag.x * k, 250 + drag.y * k);
            if (now - drag.t0 > 450) {
              up(1, 180 + drag.x, 250 + drag.y);
              drag = null;
            }
            return;
          }
          if (s.done || s.phase !== 'aim' || s.pulling || s.shot <= shotDone || s.phaseMs < 300) return;
          shotDone = s.shot;
          const target = s.targets[s.shot];
          const th0 = Math.atan2(target.y - 540, target.x - 180);
          let best = null;
          for (let da = -0.25; da <= 0.25; da += 0.01) {
            for (let len = 14; len <= 130; len += 2) {
              const th = th0 + da;
              const pull = { x: -Math.cos(th) * len, y: -Math.sin(th) * len };
              const pr = D.predict(pull, D.STEP_MS);
              if (pr.lost) continue;
              const e = Math.hypot(pr.stop.x - target.x, pr.stop.y - target.y);
              if (!best || e < best.e) best = { e, pull };
            }
          }
          let { x, y } = best ? best.pull : { x: 0, y: 90 };
          if (role === 'poor') {
            const a = 0.04;
            [x, y] = [(x * Math.cos(a) - y * Math.sin(a)) * 0.9, (x * Math.sin(a) + y * Math.cos(a)) * 0.9];
          }
          down(1, 180, 250);
          drag = { t0: now, x, y };
        };
      },

      // Stack: good drops each block exactly on the tower, poor drops 30 u off every time.
      stack() {
        return () => {
          const D = window.__dbg;
          if (!D || role === 'idle') return;
          const s = D.state;
          if (s.over || s.pressed) return;
          const top = s.tower[s.tower.length - 1];
          const now = D.now();
          const find = (want) => {
            for (let t = now + 4; t < now + 3000; t++) {
              if (Math.abs(D.movingAt(s, t).left - want) <= 0.6) return t;
            }
            return null;
          };
          const offset = role === 'good' ? 0 : 30 * (s.tower.length % 2 ? 1 : -1);
          const hit = find(top.left + offset) ?? find(top.left - offset);
          if (hit === null || hit - now > 25 || hit > 29990) return;
          // The last few ms: wait for the exact moment (never longer than 40 ms of wall time).
          const giveUp = performance.now() + 40;
          while (D.now() < hit && performance.now() < giveUp) { /* spin */ }
          down(1, 180, 320);
          up(1, 180, 320);
        };
      },

      // Blind Maze: good walks the route from memory; poor walks into a wall every third move.
      maze() {
        const BIT = { up: 1, right: 2, down: 4, left: 8 };
        const PAD = { up: [180, 506], left: [86, 578], down: [180, 578], right: [274, 578] };
        let lastPress = -1e9;
        let n = 0;
        return (now) => {
          const D = window.__mazeDebug;
          if (!D || role === 'idle') return;
          const s = D.state;
          const t = D.time();
          if (t < 5100 || t < s.stunUntil + 30 || s.finishedAt !== null || now - lastPress < 130) return;
          let dir = D.route()[0];
          if (role === 'poor' && n % 3 === 2) {
            dir = ['up', 'right', 'down', 'left'].find((d) => !(s.maze.open[s.cell] & BIT[d])) ?? dir;
          }
          n++;
          lastPress = now;
          down(1, PAD[dir][0], PAD[dir][1]);
          up(1, PAD[dir][0], PAD[dir][1]);
        };
      },

      // Crack the Vault: good turns the dial the required way to each number; poor opens two and gives up.
      vault() {
        const TICKS = 40;
        const R = 110;
        let leg = null; // { open, need, done, angle }
        let held = false;
        let last = performance.now();
        return (now) => {
          const D = window.__vaultDebug;
          if (!D || role === 'idle') return;
          const s = D.state;
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          if (s.finishedAt !== null || (role === 'poor' && s.open >= 2)) {
            if (held) {
              up(1, D.centre.x + Math.cos(leg.angle) * R, D.centre.y + Math.sin(leg.angle) * R);
              held = false;
            }
            return;
          }
          const turn = s.combo.turns[s.open];
          if (!leg || leg.open !== s.open) {
            const target = s.combo.targets[s.open];
            const d = turn === 'right' ? target - s.pos : s.pos - target;
            leg = { open: s.open, need: ((d % TICKS) + TICKS) % TICKS, done: 0, angle: leg ? leg.angle : -Math.PI / 2 };
          }
          const at = (a) => [D.centre.x + Math.cos(a) * R, D.centre.y + Math.sin(a) * R];
          if (!held) {
            down(1, ...at(leg.angle));
            held = true;
          }
          const step = Math.min(leg.need - leg.done, 7 * dt * (TICKS / (2 * Math.PI))); // ticks
          if (step <= 0) return;
          leg.done += step;
          leg.angle += (turn === 'right' ? 1 : -1) * (step * 2 * Math.PI) / TICKS;
          move(1, ...at(leg.angle));
        };
      },

      // Fuse: whoever holds the bomb throws it once it can be thrown. Good throws at 0.7 s to the
      // rival who has thrown the fewest times (the one who never throws gets the bomb), poor holds
      // it 2.4 s and throws to the first rival, idle never throws. Every change of the live
      // bomb (appear, throw, explosion) is logged for the test to compare across phones.
      fuse() {
        const log = (window.__e2e.fuseLog = []);
        const thrown = {};
        let logKey = '';
        let lastThrowKey = '';
        let lastSendT = -1e9;
        return () => {
          const F = window.__fuse;
          if (!F) return;
          const t = F.t();
          const s = F.state();
          const key = `${s.bomb}:${s.live ? 1 : 0}:${s.holder}:${s.hits.join('.')}`;
          if (key !== logKey) {
            logKey = key;
            log.push({ key, t: Math.round(t), bomb: s.bomb, live: s.live, holder: s.holder, hits: s.hits.slice() });
          }
          if (s.lastThrow) {
            const k = `${s.lastThrow.from}@${s.lastThrow.at}`;
            if (k !== lastThrowKey) {
              lastThrowKey = k;
              thrown[s.lastThrow.from] = (thrown[s.lastThrow.from] ?? 0) + 1;
            }
          }
          if (role === 'idle' || !s.live || s.holder !== F.me) return;
          if (t - s.heldSince < (role === 'good' ? 700 : 2400) || t - lastSendT < 500) return;
          const rivals = F.points.map((_, i) => i).filter((i) => i !== F.me);
          rivals.sort((a, b) => (role === 'good' ? (thrown[a] ?? 0) - (thrown[b] ?? 0) || a - b : a - b));
          lastSendT = t;
          const p = F.points[rivals[0]];
          down(1, p.x, p.y);
          up(1, p.x, p.y);
        };
      },

      // Crossfire, by the seed's role. The gunner strikes the next dodger's ghost whenever the cooldown
      // is over. Of the dodgers the first never moves, the second runs from every circle (the way
      // out that keeps farthest from all of them) and gives up at 12 s.
      crossfire() {
        window.__e2e.snapshot = () => {
          const c = Object.values(window.__crossfire ?? {})[0];
          return c ? { role: c.role, outAt: c.outAt() } : null;
        };
        const C = () => Object.values(window.__crossfire ?? {})[0];
        const myId = () => Object.keys(window.__crossfire ?? {})[0];
        let fx = 180, fy = 320, held = false, last = performance.now(), lastTap = -1e9, next = 0;
        const X0 = 34, X1 = 326, Y0 = 122, Y1 = 514; // where a dodger's centre may be
        const clampTo = (x, y) => ({ x: Math.min(X1, Math.max(X0, x)), y: Math.min(Y1, Math.max(Y0, y)) });
        return (now) => {
          const c = C();
          if (!c) return;
          const t = c.t();
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          if (c.role === 'gunner') {
            if (t < c.readyAt() + 40 || now - lastTap < 150) return;
            const targets = c.ghosts().filter((g) => !c.round.out.has(g.player.id) && g.alpha > 0.5);
            if (!targets.length) return;
            const g = targets[next++ % targets.length];
            lastTap = now;
            down(1, g.x, g.y);
            up(1, g.x, g.y);
            return;
          }
          const index = c.round.dodgerIds.indexOf(myId());
          if (index === 0 || t > 12000 || c.outAt() !== null || !c.me) return; // still, tired or out
          const me = c.me;
          const threats = c.round.strikes.filter((s) => t < s.detonateAt + 60 && Math.hypot(me.x - s.x, me.y - s.y) < 75 + 30);
          if (!threats.length) return;
          const live = c.round.strikes.filter((s) => t < s.detonateAt + 60);
          let best = null;
          for (let k = 0; k < 24; k++) {
            const a = (k / 24) * Math.PI * 2;
            const p = clampTo(me.x + Math.cos(a) * 170, me.y + Math.sin(a) * 170);
            const away = Math.min(...live.map((s) => Math.hypot(p.x - s.x, p.y - s.y)));
            if (!best || away > best.away) best = { away, a };
          }
          if (!held) {
            down(1, fx, fy);
            held = true;
          }
          const step = 220 * dt;
          let tx = fx + Math.cos(best.a) * step;
          let ty = fy + Math.sin(best.a) * step;
          if (tx < 30 || tx > 330 || ty < 110 || ty > 600) {
            up(1, fx, fy); // lift and put the finger back in the middle
            fx = 180;
            fy = 320;
            down(1, fx, fy);
            tx = fx + Math.cos(best.a) * step;
            ty = fy + Math.sin(best.a) * step;
          }
          fx = tx;
          fy = ty;
          move(1, fx, fy);
        };
      },

      // Power Struggle, by the seed's team: team A taps 5 times a second, team B 2 times.
      power() {
        // The game leaves the screen within moments of an early result, so what it says is
        // recorded as the result goes out.
        window.__e2e.snapshot = () => {
          const P = window.__power;
          return P ? { team: P.team(), winner: P.result()?.winner ?? null, teams: P.state().teams } : null;
        };
        let acc = 0;
        let last = performance.now();
        let i = 0;
        return (now) => {
          const P = window.__power;
          if (!P) return;
          acc += (P.team() === 'a' ? 5 : 2) * Math.min(100, now - last) / 1000;
          last = now;
          while (acc >= 1) {
            acc -= 1;
            const x = 100 + (i++ % 2) * 160;
            down(1, x, 480);
            up(1, x, 480);
          }
        };
      },

      // Overcharge: good lets go 3 points short of the blow limit, poor always banks at 30 (under the lowest limit).
      charge() {
        let holding = false;
        return () => {
          const D = window.__dbg;
          if (!D || role === 'idle') return;
          const s = D.state;
          if (s.done) return;
          if (!holding && s.phase === 'wait') {
            down(1, 180, 320);
            holding = true;
          } else if (holding && s.phase === 'charge') {
            const releaseAt = role === 'good' ? s.limits[s.attempt] - 3 : 30;
            if (s.meter >= releaseAt) {
              up(1, 180, 320);
              holding = false;
            }
          } else if (holding && s.phase === 'result') {
            holding = false; // the game banked or blew by itself
          }
        };
      },
    };

    const play = bots[game];
    if (!play) {
      resolve({ error: `no bot for ${game}` });
      return;
    }
    let frameFn;
    try {
      frameFn = play();
    } catch (e) {
      resolve({ error: String(e?.stack ?? e) });
      return;
    }
    const frame = (now) => {
      if (!canvas()) {
        resolve({ ended: true });
        return;
      }
      if (started()) {
        try {
          frameFn(now);
        } catch (e) {
          resolve({ error: String(e?.stack ?? e) });
          return;
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
