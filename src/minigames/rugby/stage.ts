// Breakaway on the stage: the pitch side-on with every runner as their character at their distance to the try line,
// staggered in three depth rows, the leader ringed in yellow, a TRY flash with the name, and the leaderboard from the same
// ResultBook as the phones. Defenders are not drawn (each phone's defence is its own). All of it comes from the seed,
// ctx.now() and the stream, so a stage that reloads in the middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { GhostBook, ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { STAGE_WORLD, drawStageWorld, type StageFlash, type StageRunner } from './draw';
import { ATTACK_LEN, LAST_TEN_LABEL_MS, LAST_TEN_MS, liveScore, parseResult, resultSpec, shortText, totalGround, triesWord } from './logic';

declare global {
  interface Window {
    __rugbyStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

const FLASH_MS = 1500;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const book = new ResultBook(ctx.players, resultSpec);
  const ghosts = new GhostBook();
  interface Known { tries: number; rAt: number; gAt: number; gD: number; code: number; codeAt: number }
  const known = new Map<string, Known>(ctx.players.map((p) => [p.id, { tries: 0, rAt: -1, gAt: -1, gD: ATTACK_LEN, code: 0, codeAt: 0 }]));
  const flashes: Array<{ id: string; at: number }> = [];

  ctx.onMessage((m) => {
    const d = m.data;
    if (!Array.isArray(d)) return;
    const k = known.get(m.from);
    if (!k) return;
    if (d[0] === 'g' && typeof d[1] === 'number' && typeof d[2] === 'number') {
      ghosts.push(m.from, m.at, d[1], d[2], typeof d[3] === 'number' ? d[3] : undefined);
      if (m.at >= k.gAt) {
        k.gAt = m.at;
        k.gD = d[2];
        if (typeof d[3] === 'number' && d[3] !== k.code) {
          k.code = d[3];
          k.codeAt = m.at;
        }
      }
    } else if (d[0] === 'r') {
      const r = parseResult(d);
      if (!r) return;
      book.push(m);
      if (r.tries > k.tries) flashes.push({ id: m.from, at: m.at });
      if (m.at >= k.rAt) {
        k.tries = Math.max(k.tries, r.tries);
        k.rAt = m.at;
      }
    }
  });

  // A player's score as it stands: their latest result, and while they run the ground made since (from their ghost).
  const scoreOf = (id: string): { score: number | null; text: string } => {
    const k = known.get(id)!;
    const r = book.get(id);
    if (!r) return k.gAt >= 0 ? { score: liveScore(0, k.gD), text: shortText(liveScore(0, k.gD)) } : { score: null, text: '' };
    if (r.done || k.gAt <= k.rAt) return { score: r.score, text: r.text };
    const sc = liveScore(k.tries, k.gD);
    return { score: sc, text: shortText(sc) };
  };

  const rows = (): RivalRow[] =>
    ctx.players.map((p) => {
      const v = scoreOf(p.id);
      return { id: p.id, name: p.name, colour: p.colour, character: p.character, score: v.score, text: v.text };
    });

  const leader = (): RivalRow | null =>
    rows().reduce<RivalRow | null>((a, r) => (r.score !== null && (!a || r.score > (a.score ?? -1)) ? r : a), null);

  const status = (): string => {
    const l = leader();
    if (!l || l.score === null || l.score < 10000) return 'No tries yet';
    const n = Math.floor(l.score / 10000);
    return `${l.name} leads, ${n} ${triesWord(n)}`;
  };

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    header: 'TRIES  M',
    tieWithin: 'text',
    rows,
    status,
    drawWorld(c, t) {
      const lead = leader();
      const runners: StageRunner[] = ctx.players.map((player, i) => {
        const k = known.get(player.id)!;
        const g = ghosts.pose(player.id, t);
        const r = book.get(player.id);
        const sc = scoreOf(player.id).score;
        // the ghost is shown 150 ms behind; a runner we have not heard from stands at the start
        let dLine = g ? g.y : k.gD;
        let code = g?.s ?? k.code;
        if (r?.done) {
          code = r.score >= 10000 ? 7 : 8;
          dLine = g ? g.y : dLine;
        }
        return {
          player, total: totalGround(k.tries, dLine), code, poseT: Math.max(0, t - k.codeAt), leader: !!lead && lead.id === player.id && sc !== null, row: i % 3,
          tries: k.tries,
        };
      });
      const fl: StageFlash[] = [];
      for (const f of flashes) {
        const age = t - f.at;
        const who = ctx.players.find((p) => p.id === f.id);
        if (who && age >= 0 && age < FLASH_MS) fl.push({ who, age });
      }
      drawStageWorld(c, { t, runners, flashes: fl, lastTen: t >= LAST_TEN_MS && t < LAST_TEN_MS + LAST_TEN_LABEL_MS });
    },
  });

  const debug = { standings: () => view.rows().map((r) => ({ id: r.id, score: r.score })), status };
  window.__rugbyStage = debug;
  return {
    destroy() {
      if (window.__rugbyStage === debug) delete window.__rugbyStage;
      view.destroy();
    },
    status,
  };
}
