// The e2e test's checks for the three games that talk to each other (Fuse, Crossfire, Power
// Struggle). They sit in their own file because they run the games' own rules, from
// src/minigames/<id>/logic.ts (scripts/game-logic.mjs), over the stream the server relayed
// (recorded by the test's spare stage socket), and compare what every phone and the stage
// said with that.
//
// The scripted players are in e2e-bots.mjs (they behave by the seed's roles, not by the
// phone: see the comment there). What is checked, per game:
//
//   fuse      the bomb's holder at every appearance and the victim of every explosion agree on
//             every phone, on the stage and with the rules over the stream; 5 hits in total;
//             each phone's score is the rules' score for that player; the idle player takes
//             more hits than the others; the header counts the bombs down; the stage keeps its
//             picture across a reload in the middle of the round.
//   crossfire the gunner is the same on every phone, in the rules and on the stage's roster
//             (exactly one GUNNER tag); the idle dodger goes out and the stage shows it OUT; a
//             dodger's score is the ms in its out message or the whole round; the gunner's score
//             is the round minus the mean of the dodgers'; strikes keep the cooldown, none counts
//             before 2 s, and every fall is at a detonation; with every dodger out the round ends early; the header
//             counts the dodgers in; the roster survives a reload.
//   power     the teams are the same on every phone, the stage and the rules; the round ends
//             early on a clear mismatch; winners score 1000 and more, losers less, each exactly
//             the rules' score; the stage's winner is the phones'; the header ends on
//             "<Team> wins!"; the stage's picture matches the stream after a reload.

const hitsSum = (hits) => hits.reduce((a, b) => a + b, 0);
const uniq = (list) => [...new Set(list)];

export function createWave2(h) {
  const { check, log, sleep, logic } = h;
  const { fuse, crossfire, power } = logic;

  // The stream of the round as the server relayed it, with `at` in ms since go: what the phones got.
  const streamOf = (rc) => (rc.probe.stream[rc.round] ?? []).map((it) => ({ from: it.from, at: it.at - rc.goAt, data: it.data }));
  const nameOf = (rc, id) => rc.phones.find((p) => p.id === id)?.name ?? id;

  // ---------------------------------------------------------------- the stage's recorder

  // A loop inside the stage page for the whole round: the header text each time it changes,
  // and the games' own state as the stage's view holds it. (Phones are recorded by their bots.)
  async function installStageRecorder(stage, game) {
    await stage.evaluate((g) => {
      const rec = (window.__e2e.stageRec = { game: g, header: [], log: [], winner: null, status: [] });
      let lastHeader = null;
      let lastKey = '';
      const loop = () => {
        if (window.__e2e.stageRec !== rec) return;
        const text = document.querySelector('.live-count')?.textContent ?? null;
        if (text !== null && text !== lastHeader) {
          lastHeader = text;
          rec.header.push(text);
        }
        if (g === 'fuse' && window.__fuseStage) {
          const s = window.__fuseStage.state();
          const key = `${s.bomb}:${s.live ? 1 : 0}:${s.holder}:${s.hits.join('.')}`;
          if (key !== lastKey) {
            lastKey = key;
            rec.log.push({ key, t: Math.round(window.__fuseStage.t()), bomb: s.bomb, live: s.live, holder: s.holder, hits: s.hits.slice() });
          }
        }
        if (g === 'power' && window.__powerStage) {
          const s = window.__powerStage.state();
          if (s.winner && !rec.winner) rec.winner = s.winner;
          // The view's own status(), every frame: an early win is on the header for a moment only
          // (the round ends and the reveal takes over), too short for the header's text to be caught.
          const st = window.__powerStage.status();
          if (rec.status[rec.status.length - 1] !== st) rec.status.push(st);
        }
        requestAnimationFrame(loop);
      };
      loop();
    }, game);
  }

  // Reloads the stage page in the middle of the round and brings it back to the live screen with
  // the game's view. What the recorder had seen until then is kept in rc.stagePre.
  async function reloadStage(rc, readySelector) {
    const { stage } = rc;
    rc.stagePre = await stage.evaluate(() => window.__e2e.stageRec);
    const saved = await stage.evaluate(() => window.__e2e.goSeen.slice());
    await stage.reload();
    await stage.click('.start-btn');
    await stage.waitForSelector(readySelector, { timeout: 10000 }).catch(() => {});
    await stage.evaluate((g) => window.__e2e.goSeen.push(...g), saved);
    await installStageRecorder(stage, rc.game);
  }

  const stageRecs = async (rc) => {
    const post = await rc.stage.evaluate(() => window.__e2e.stageRec ?? null).catch(() => null);
    return [rc.stagePre, post].filter(Boolean);
  };

  // The header texts that came from the view (not the race count shown while it loads).
  const headerTexts = (recs, pattern) => recs.map((r) => r.header.filter((t) => pattern.test(t)));

  // ---------------------------------------------------------------- facts read when a phone's result is in

  // What the phone's game said about itself at the moment its result went out (the bot of the game
  // records it: a game that ends the round early leaves the screen within moments of its result).
  const facts = (page, round) => page.evaluate((r) => window.__e2e.sent.find((m) => m.round === r)?.facts ?? null, round).catch(() => null);

  // ---------------------------------------------------------------- while the round runs

  async function live(rc) {
    const sleepUntil = (ms) => sleep(Math.max(0, rc.goAt + ms - Date.now()));
    if (rc.game === 'fuse') {
      await sleepUntil(1800);
      const reads = await Promise.all(rc.phones.map((ph) => ph.page.evaluate(() => ({ me: window.__fuse?.me, n: window.__fuse?.points.length }))));
      reads.forEach((r, i) => check(r.n === 3 && r.me === rc.ids.indexOf(rc.phones[i].id), `fuse: ${rc.phones[i].name} thinks it is player ${r.me} of ${r.n}, the round has ${rc.ids.indexOf(rc.phones[i].id)} of 3`));
      // Reload the stage shortly after the third bomb appears: nothing starts or ends for a few seconds.
      const tl = fuse.buildTimeline(rc.seed);
      await sleepUntil(tl.appearAt[2] + 400);
      await reloadStage(rc, '.live .stage-view.ready');
      await sleep(1500);
      await agreeNow(rc);
      return;
    }
    if (rc.game === 'crossfire') {
      await sleepUntil(1800);
      await crossfireRoles(rc);
      await sleepUntil(6500);
      const before = await rosterOf(rc);
      await reloadStage(rc, '.live .as-wrap');
      await sleep(1500);
      const after = await rosterOf(rc);
      rc.rosterBefore = before;
      rc.rosterAfter = after;
      const outAts = await Promise.all(rc.phones.map((ph) => ph.page.evaluate(() => Object.values(window.__crossfire ?? {})[0]?.outAt() ?? null)));
      checkRoster(rc, after, 'after the stage reload', outAts);
      return;
    }
    if (rc.game === 'power') {
      await sleepUntil(1500);
      await powerTeams(rc);
      await sleepUntil(2000);
      await reloadStage(rc, '.live .stage-view.ready');
      await sleep(1800);
      await powerStageMatchesStream(rc);
    }
  }

  // Fuse: the stage and every phone show the same bomb state, now (the reload has just happened).
  async function agreeNow(rc) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const read = () => Promise.all(rc.phones.map((ph) => ph.page.evaluate(() => { const s = window.__fuse?.state(); return s ? { bomb: s.bomb, live: s.live, holder: s.holder, hits: s.hits.join('.') } : null; })));
      const a = await read();
      const stageState = await rc.stage.evaluate(() => { const s = window.__fuseStage?.state(); return s ? { bomb: s.bomb, live: s.live, holder: s.holder, hits: s.hits.join('.') } : null; });
      const b = await read();
      if (!stageState) {
        if (attempt === 5) check(false, 'fuse: the stage has no Fuse view after the reload in the middle of the round');
        await sleep(500);
        continue;
      }
      // Only judge a moment when the phones themselves agree with each other (no throw in between).
      const phonesAgree = a.every((x, i) => JSON.stringify(x) === JSON.stringify(b[i])) && a.every((x) => JSON.stringify(x) === JSON.stringify(a[0]));
      if (!phonesAgree) {
        await sleep(300);
        continue;
      }
      check(JSON.stringify(stageState) === JSON.stringify(a[0]), `fuse: after the reload the stage shows ${JSON.stringify(stageState)} but the phones show ${JSON.stringify(a[0])}`);
      log(`  fuse stage after the reload: bomb ${stageState.bomb}, holder ${stageState.holder}, hits ${stageState.hits}`);
      return;
    }
    check(false, 'fuse: the phones never agreed with each other long enough to compare with the stage');
  }

  async function crossfireRoles(rc) {
    const want = crossfire.assignRoles(rc.seed, rc.ids.map((id) => ({ id })));
    rc.roles = want;
    const reads = await Promise.all(
      rc.phones.map((ph) =>
        ph.page.evaluate(() =>
          Object.entries(window.__crossfire ?? {}).map(([id, c]) => ({ id, role: c.role, gunnerId: c.round.gunnerId, dodgers: c.round.dodgerIds.slice() })),
        ),
      ),
    );
    reads.forEach((r, i) => {
      const ph = rc.phones[i];
      if (!check(r.length === 1 && r[0].id === ph.id, `crossfire: ${ph.name} should have one game of its own, has ${JSON.stringify(r)}`)) return;
      check(r[0].gunnerId === want.gunnerId, `crossfire: ${ph.name} thinks ${nameOf(rc, r[0].gunnerId)} is the gunner, the rules say ${nameOf(rc, want.gunnerId)}`);
      check(r[0].role === (ph.id === want.gunnerId ? 'gunner' : 'dodger'), `crossfire: ${ph.name} plays as ${r[0].role}`);
      check(JSON.stringify(r[0].dodgers) === JSON.stringify(want.dodgerIds), `crossfire: ${ph.name}'s dodgers ${r[0].dodgers} differ from the rules' ${want.dodgerIds}`);
    });
    check(reads.filter((r) => r[0]?.role === 'gunner').length === 1, 'crossfire: exactly one phone should be the gunner');
    await rc.stage.waitForFunction(() => document.querySelectorAll('.live .as-row').length === 3, null, { timeout: 5000 }).catch(() => {});
    checkRoster(rc, await rosterOf(rc), 'early', null);
    log(`  crossfire: ${nameOf(rc, want.gunnerId)} is the gunner; dodgers ${want.dodgerIds.map((id) => nameOf(rc, id)).join(', ')}`);
  }

  const rosterOf = (rc) =>
    rc.stage
      .$$eval('.live .as-row', (rows) =>
        rows.map((r) => ({ id: r.dataset.player, name: r.querySelector('.as-name')?.textContent ?? '', role: r.classList.contains('role'), out: r.classList.contains('out'), tag: r.querySelector('.as-tag')?.textContent ?? null })),
      )
      .catch(() => []);

  // Exactly one GUNNER tag, on the gunner's row, never marked out; the other two rows are IN or OUT.
  // `outAts`, when given, are the phones' own knowledge of who has gone out (null = still in).
  function checkRoster(rc, rows, when, outAts) {
    const tagged = rows.filter((r) => r.tag === 'GUNNER');
    check(rows.length === 3, `crossfire: the stage roster ${when} has ${rows.length} rows`);
    check(tagged.length === 1 && tagged[0].id === rc.roles.gunnerId && tagged[0].role && !tagged[0].out, `crossfire: the stage roster ${when} should tag the gunner (${nameOf(rc, rc.roles.gunnerId)}) once and nobody else: ${JSON.stringify(rows)}`);
    check(rows.filter((r) => r.role).length === 1, `crossfire: ${rows.filter((r) => r.role).length} rows of the stage roster ${when} carry a role`);
    for (const r of rows) if (!r.role) check(r.tag === 'IN' || r.tag === 'OUT', `crossfire: ${r.name} is tagged ${JSON.stringify(r.tag)} on the stage ${when}`);
    if (outAts) {
      rc.phones.forEach((ph, i) => {
        if (ph.id === rc.roles.gunnerId) return;
        const row = rows.find((r) => r.id === ph.id);
        if (outAts[i] !== null && rc.goAt + outAts[i] + 1500 < Date.now()) check(row?.out, `crossfire: ${ph.name} went out at ${outAts[i]} ms but the stage roster ${when} says IN`);
        if (outAts[i] === null) check(row && !row.out, `crossfire: ${ph.name} is still in but the stage roster ${when} says OUT`);
      });
    }
  }

  async function powerTeams(rc) {
    const want = power.splitTeams(rc.seed, rc.ids);
    rc.teams = want;
    const reads = await Promise.all(rc.phones.map((ph) => ph.page.evaluate(() => ({ team: window.__power?.team(), teams: window.__power?.state().teams }))));
    reads.forEach((r, i) => {
      const ph = rc.phones[i];
      const mine = want.a.includes(ph.id) ? 'a' : 'b';
      check(r.team === mine, `power: ${ph.name} thinks it is on team ${r.team}, the rules say ${mine}`);
      check(JSON.stringify(r.teams) === JSON.stringify(want), `power: ${ph.name}'s teams ${JSON.stringify(r.teams)} differ from the rules' ${JSON.stringify(want)}`);
    });
    const stageTeams = await rc.stage.evaluate(() => window.__powerStage?.state().teams ?? null);
    check(JSON.stringify(stageTeams) === JSON.stringify(want), `power: the stage's teams ${JSON.stringify(stageTeams)} differ from the rules' ${JSON.stringify(want)}`);
    log(`  power: team A (${want.a.map((id) => nameOf(rc, id)).join(', ')}) against team B (${want.b.map((id) => nameOf(rc, id)).join(', ')})`);
  }

  // After the reload the stage's counts must lie between what the stream gave a moment before and a moment after.
  async function powerStageMatchesStream(rc) {
    const counts = (n) => {
      let st = power.initPower(rc.seed, rc.ids);
      for (const m of streamOf(rc).slice(0, n)) st = power.applyMessage(st, m, rc.ms);
      return st;
    };
    const n1 = (rc.probe.stream[rc.round] ?? []).length;
    const stage = await rc.stage.evaluate(() => (window.__powerStage ? { counts: window.__powerStage.state().counts, winner: window.__powerStage.state().winner } : null));
    const n2 = (rc.probe.stream[rc.round] ?? []).length;
    if (!check(!!stage, 'power: the stage shows no Power Struggle view after the reload in the middle of the round')) return;
    const lo = counts(n1).counts;
    const hi = counts(n2).counts;
    for (const id of rc.ids) {
      check(stage.counts[id] >= lo[id] && stage.counts[id] <= hi[id], `power: after the reload the stage counts ${stage.counts[id]} taps for ${nameOf(rc, id)}, the stream says ${lo[id]} to ${hi[id]}`);
    }
    log(`  power stage after the reload: counts ${rc.ids.map((id) => `${nameOf(rc, id)} ${stage.counts[id]}`).join(', ')}`);
  }

  // ---------------------------------------------------------------- after the round

  async function after(rc, rows, reveal) {
    const stream = streamOf(rc);
    check(stream.length > 0, `${rc.game}: the server relayed no game messages`);
    if (rc.game === 'fuse') await afterFuse(rc, rows, stream);
    else if (rc.game === 'crossfire') await afterCrossfire(rc, rows, reveal, stream);
    else if (rc.game === 'power') await afterPower(rc, rows, reveal, stream);
  }

  // What happened to the bomb, from a log of states: who held it when each one appeared and who took each hit.
  function milestones(entries) {
    const appear = [];
    const victims = [];
    let prev = null;
    for (const e of entries) {
      if (e.live && appear[e.bomb] === undefined) appear[e.bomb] = e.holder;
      if (prev) for (let i = 0; i < e.hits.length; i++) for (let k = prev.hits[i]; k < e.hits[i]; k++) victims.push(i);
      prev = e;
    }
    return { appear, victims };
  }

  async function afterFuse(rc, rows, stream) {
    const D = rc.ms;
    const final = fuse.replay(rc.seed, rc.ids, stream, D);
    const tl = fuse.buildTimeline(rc.seed);
    const expectedAppear = tl.appearAt.map((at) => fuse.replay(rc.seed, rc.ids, stream.filter((m) => m.at <= at + 100), at + 100).holder);
    const expectedVictims = final.explosions.map((e) => e.victim);
    check(hitsSum(final.hits) === 5, `fuse: the rules count ${hitsSum(final.hits)} hits in all, expected 5 (${final.hits})`);
    check(final.explosions.length === 5, `fuse: ${final.explosions.length} explosions in the stream, expected 5`);

    // Every phone's own log, and the stage's (before and after its reload).
    const phoneLogs = await Promise.all(rc.phones.map((ph) => ph.page.evaluate(() => window.__e2e.fuseLog ?? [])));
    phoneLogs.forEach((entries, i) => {
      const m = milestones(entries);
      check(JSON.stringify(m.appear) === JSON.stringify(expectedAppear), `fuse: ${rc.phones[i].name} saw the bombs appear with holders ${JSON.stringify(m.appear)}, the rules over the stream say ${JSON.stringify(expectedAppear)}`);
      check(JSON.stringify(m.victims) === JSON.stringify(expectedVictims), `fuse: ${rc.phones[i].name} saw the explosions hit players ${JSON.stringify(m.victims)}, the rules say ${JSON.stringify(expectedVictims)}`);
    });
    const recs = await stageRecs(rc);
    const stageLog = recs.flatMap((r) => r.log);
    const sm = milestones(stageLog);
    let seen = 0;
    sm.appear.forEach((holder, i) => {
      if (holder === undefined) return;
      seen++;
      check(holder === expectedAppear[i], `fuse: the stage showed bomb ${i + 1} appear with player ${holder}, the phones and the rules say ${expectedAppear[i]}`);
    });
    check(seen >= 4, `fuse: the stage logged only ${seen} of 5 bombs appearing`);
    // A reload may swallow a throw or an explosion; what the stage did see must be in the right order and right.
    check(sm.victims.length >= 4 && sm.victims.every((v, i) => v === expectedVictims[expectedVictims.length - sm.victims.length + i] || v === expectedVictims[i]), `fuse: the stage saw the explosions hit players ${JSON.stringify(sm.victims)}, the rules say ${JSON.stringify(expectedVictims)}`);
    log(`  fuse: bombs started with ${JSON.stringify(expectedAppear.map((i) => rc.phones[i].name))}; hits ${rc.phones.map((ph, i) => `${ph.name} ${final.hits[i]}`).join(', ')}; ${final.throws} throws, ${final.ignored} ignored`);

    // Scores, and the idle player's hits.
    rc.phones.forEach((ph, i) => {
      const want = fuse.scoreOf(final, i, D);
      check(rows[ph.name].score === want, `fuse: ${ph.name} scored ${rows[ph.name].score}, the rules over the stream give ${want}`);
    });
    const idle = rc.phones.findIndex((ph) => ph.skill === 'clumsy');
    rc.phones.forEach((ph, i) => {
      if (i !== idle) check(final.hits[idle] > final.hits[i], `fuse: the idle player took ${final.hits[idle]} hits, ${ph.name} took ${final.hits[i]}`);
    });
    check(final.throws >= 3, `fuse: only ${final.throws} throws in the whole round`);

    // The header counted the bombs down.
    const texts = headerTexts(recs, /^\d bombs? left$/);
    const numbers = uniq(texts.flat().map((t) => Number(t[0])));
    check(numbers.length >= 4, `fuse: the stage header showed bomb counts ${JSON.stringify(texts)}; expected at least four different ones`);
    for (const seg of texts) {
      const n = seg.map((t) => Number(t[0]));
      check(n.every((v, i) => i === 0 || v <= n[i - 1]), `fuse: the bomb count in the header went up: ${JSON.stringify(seg)}`);
    }
    check(recs.some((r) => r.header.includes('5 bombs left') || r.header.includes('4 bombs left')), 'fuse: the header never counted the first bombs');
    log(`  fuse header: ${texts.map((s) => s.join(' > ')).join(' | ')}`);
  }

  async function afterCrossfire(rc, rows, reveal, stream) {
    const D = rc.ms;
    const r = crossfire.replay(rc.seed, rc.ids.map((id) => ({ id })), stream, D);
    check(r.gunnerId === rc.roles.gunnerId, `crossfire: the stream's gunner ${r.gunnerId} differs from ${rc.roles.gunnerId}`);
    const byId = (id) => rows[nameOf(rc, id)];
    const dodgerScores = r.dodgerIds.map((id) => byId(id).score);
    // A dodger scores the ms in its out message, or the whole round.
    for (const id of r.dodgerIds) {
      const want = r.out.has(id) ? r.out.get(id) : D;
      check(byId(id).score === want, `crossfire: dodger ${nameOf(rc, id)} scored ${byId(id).score}, its out message says ${r.out.has(id) ? r.out.get(id) : 'none (so the whole round, ' + D + ')'}`);
    }
    // The gunner scores the round minus the mean of the dodgers' scores.
    const mean = dodgerScores.reduce((a, b) => a + b, 0) / dodgerScores.length;
    check(byId(r.gunnerId).score === Math.round(D - mean), `crossfire: the gunner scored ${byId(r.gunnerId).score}, ${D} minus the dodgers' mean ${mean} is ${Math.round(D - mean)}`);
    // The scripted dodgers: the first never moves and is out at once, the second runs and is caught later.
    const [still, runner] = r.dodgerIds;
    check(r.out.has(still) && r.out.get(still) < 6000, `crossfire: the dodger who stands still (${nameOf(rc, still)}) should be out early, out message ${r.out.get(still)}`);
    check(r.out.has(runner), `crossfire: the runner (${nameOf(rc, runner)}) never went out although it stops at 12 s`);
    if (r.out.has(runner) && r.out.has(still)) check(r.out.get(runner) > r.out.get(still), `crossfire: the runner (${r.out.get(runner)} ms) should outlast the dodger who stands still (${r.out.get(still)} ms)`);
    // Strikes keep the cooldown, and every fall happens at a detonation.
    const cd = crossfire.cooldownMs(r.dodgerIds.length);
    r.strikes.forEach((s, i) => {
      if (i > 0) check(s.at - r.strikes[i - 1].at >= cd, `crossfire: strikes ${i} and ${i + 1} are ${s.at - r.strikes[i - 1].at} ms apart, the cooldown is ${cd}`);
    });
    // The opening GRACE_MS is strike-free: the gunner's phone sent nothing before it and nobody fell before the first detonation.
    const early = stream.filter((m) => m.from === r.gunnerId && Array.isArray(m.data) && m.data[0] === crossfire.STRIKE_TAG && m.at < crossfire.GRACE_MS);
    check(early.length === 0, `crossfire: the gunner's phone sent ${early.length} strike(s) in the first ${crossfire.GRACE_MS} ms (at ${early.map((m) => m.at)})`);
    check(r.strikes.length === 0 || r.strikes[0].at >= crossfire.GRACE_MS, `crossfire: the first counted strike is at ${r.strikes[0]?.at}, before ${crossfire.GRACE_MS} ms`);
    for (const [id, ms] of r.out) check(ms >= crossfire.GRACE_MS + crossfire.WARN_MS - 20, `crossfire: ${nameOf(rc, id)} went out at ${ms} ms, before the first strike could go off (${crossfire.GRACE_MS + crossfire.WARN_MS} ms)`);
    check(r.strikes.length >= 3, `crossfire: only ${r.strikes.length} strikes were counted`);
    for (const [id, ms] of r.out) check(r.strikes.some((s) => ms >= s.detonateAt - 20 && ms <= s.detonateAt + 600), `crossfire: ${nameOf(rc, id)} went out at ${ms} ms but no strike detonated then (${r.strikes.map((s) => s.detonateAt)})`);
    // Every dodger out: the round ends early, with the gunner finishing at once.
    const allOut = r.dodgerIds.every((id) => r.out.has(id));
    check(allOut, 'crossfire: the scripted round should end with every dodger out');
    if (allOut) {
      const lastOut = Math.max(...r.out.values());
      check(reveal.startedAt < rc.goAt + D - 3000, `crossfire: every dodger was out at ${lastOut} ms but the reveal began ${Math.round(rc.goAt + D - reveal.startedAt)} ms before time-up only`);
      const gunnerPh = rc.phones.find((ph) => ph.id === r.gunnerId);
      check(gunnerPh.sentAt - rc.goAt <= lastOut + 1500, `crossfire: the gunner's result came ${Math.round(gunnerPh.sentAt - rc.goAt - lastOut)} ms after the last dodger went out`);
    }
    // What each phone knew about itself.
    rc.phones.forEach((ph) => {
      const f = ph.facts;
      if (!f) return;
      check(f.role === (ph.id === r.gunnerId ? 'gunner' : 'dodger'), `crossfire: ${ph.name} ended as ${f.role}`);
      if (ph.id !== r.gunnerId) check(f.outAt === (r.out.get(ph.id) ?? null), `crossfire: ${ph.name} says it went out at ${f.outAt}, its message says ${r.out.get(ph.id)}`);
    });
    log(`  crossfire: ${r.strikes.length} strikes (cooldown ${cd} ms); ${[...r.out].map(([id, ms]) => `${nameOf(rc, id)} out at ${(ms / 1000).toFixed(1)}s`).join(', ')}; round ended ${Math.round(rc.goAt + D - reveal.startedAt)} ms before its deadline`);
    // The header counted the dodgers in, and the stage showed the fall.
    const recs = await stageRecs(rc);
    const texts = recs.flatMap((rec) => rec.header);
    check(texts.includes('2 dodgers in'), `crossfire: the header never said "2 dodgers in" (${JSON.stringify(texts)})`);
    check(texts.includes('1 dodger in'), `crossfire: the header never said "1 dodger in" (${JSON.stringify(texts)})`);
    const roster = rc.rosterAfter ?? [];
    const stillRow = roster.find((x) => x.id === still);
    check(!!stillRow?.out, `crossfire: the stage roster (read after its reload) should show the dodger who stood still as OUT: ${JSON.stringify(roster)}`);
    log(`  crossfire header: ${texts.join(' > ')}`);
  }

  async function afterPower(rc, rows, reveal, stream) {
    const D = rc.ms;
    let st = power.initPower(rc.seed, rc.ids);
    for (const m of stream) st = power.applyMessage(st, m, D);
    check(JSON.stringify(st.teams) === JSON.stringify(rc.teams), `power: the stream's teams ${JSON.stringify(st.teams)} differ from the seed's ${JSON.stringify(rc.teams)}`);
    check(st.winner === 'a', `power: team A taps 5 a second against 2 and should win outright, winner ${st.winner}`);
    check(st.decidedAt !== null && st.decidedAt < D - 3000, `power: the meter should reach an end well before time-up, decided at ${st.decidedAt}`);
    check(reveal.startedAt < rc.goAt + D - 3000, `power: the round should end early; the reveal began ${Math.round(rc.goAt + D - reveal.startedAt)} ms before time-up`);
    const winners = st.winner ? st.teams[st.winner] : [];
    for (const ph of rc.phones) {
      const row = rows[ph.name];
      const won = winners.includes(ph.id);
      check(row.score === power.powerScore(st, ph.id), `power: ${ph.name} scored ${row.score}, the rules over the stream give ${power.powerScore(st, ph.id)}`);
      check(won ? row.score >= 1000 : row.score < 1000, `power: ${ph.name} ${won ? 'won' : 'lost'} but scored ${row.score}`);
      const text = expectText(row.score);
      check(text.startsWith(won ? 'Won,' : 'Lost,'), `power: ${ph.name}'s score text is ${JSON.stringify(text)}`);
      check(ph.facts?.winner === st.winner, `power: ${ph.name}'s phone thinks ${ph.facts?.winner} won, the stream says ${st.winner}`);
    }
    // The stage's winner, in its view and in its header.
    const recs = await stageRecs(rc);
    const stageWinner = recs.map((r) => r.winner).filter(Boolean).pop() ?? null;
    check(stageWinner === st.winner, `power: the stage saw ${stageWinner} win, the phones and the stream say ${st.winner}`);
    const label = st.winner === 'a' ? 'Teal' : 'Pink';
    const texts = recs.flatMap((r) => r.header);
    const statuses = recs.flatMap((r) => r.status);
    check(statuses[statuses.length - 1] === `${label} wins!`, `power: the stage view's status() should end on "${label} wins!": ${JSON.stringify(statuses)}`);
    const leads = texts.filter((t) => /^(Teal|Pink) \+\d+$/.test(t));
    check(leads.length >= 2, `power: the stage header showed the lead only ${leads.length} times: ${JSON.stringify(texts)}`);
    log(`  power: ${label} won at ${st.decidedAt} ms; taps ${rc.ids.map((id) => `${nameOf(rc, id)} ${st.counts[id]}`).join(', ')}; header ${texts.join(' > ')}; status() ends on ${statuses[statuses.length - 1]}`);
  }

  // Mirrors formatScore for Power Struggle ("Won, 84 taps", "Draw, 84 taps").
  const expectText = (score) => `${score >= 1000 ? 'Won' : score >= 500 ? 'Draw' : 'Lost'}, ${(() => { const t = score >= 1000 ? score - 1000 : score >= 500 ? score - 500 : score; return t === 1 ? '1 tap' : `${t} taps`; })()}`;

  return { installStageRecorder, live, after, facts };
}
