// 조작 후보 A-2 봇: 렌더 없이 코어만으로 12분 WOD 를 돌려 이벤트를 얼마나 잘 처리하느냐에 따른 점수를 비교한다.
// 시드 고정, 벽시계 없음. 스페이스는 기존 페이스 봇(bots.js 의 pace)이 맡고, 이 봇은 보조 키(G, H)만 맡는다.
//
//   handle  처리 봇: 이벤트가 뜨면 0.1~0.2 초 뒤 G 를 0.12 초마다 누르고, H 는 0.95 초 꾹 누른다.
//   late    늦은 봇: 사람이 늦게 알아챈다. 반응 0.3~0.5 초, G 는 0.17 초마다, H 는 꾹 누르는 데 0.95 초.
//   ignore  무시 봇: 보조 키를 아예 누르지 않는다.
//   mash    연타 봇: 이벤트를 보지 않고 G 를 0.1 초마다 누르고, H 는 0.1 초 누르고 0.1 초 떼기를 되풀이한다.

import { createWod, startWod, stepWod, wodScore } from '../core/wod.js';
import { createBot, DT, mulberry32 } from './bots.js';

export const A2_BOT_KINDS = ['handle', 'late', 'ignore', 'mash'];
export const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const CFG = {
  handle: { react: [0.1, 0.2], tap: 0.12, hold: 0.95 },
  late: { react: [0.3, 0.5], tap: 0.17, hold: 0.95 },
};

export function createA2Bot(kind, { seed = 1 } = {}) {
  const rng = mulberry32(seed * 6151 + 29);
  const base = createBot('pace', { seed, mode: 'A2' }); // 스페이스: A 의 페이스 봇과 같다
  const cfg = CFG[kind];
  const bot = { kind, keys: [], held: [], think };
  let step = 0;
  let seen = null; // 지금 상대하는 이벤트(w.a2.ev 객체)
  let reactAt = 0;
  let nextTap = 0;
  let holdUntil = 0;

  function think(w) {
    step += 1;
    const raw = base.think(w);
    bot.keys = [];
    bot.held = [];
    const t = w.clock.t;
    if (kind === 'ignore') return raw;
    if (kind === 'mash') {
      if (step % 6 === 0) bot.keys.push('KeyG');
      if (step % 12 < 6) bot.held.push('KeyH');
      return raw;
    }
    const ev = w.a2.ev;
    if (!ev) {
      seen = null;
      return raw;
    }
    if (ev !== seen) {
      seen = ev;
      const [lo, hi] = cfg.react;
      reactAt = t + lo + rng() * (hi - lo);
      nextTap = reactAt;
      holdUntil = reactAt + cfg.hold;
    }
    if (t < reactAt - 1e-9) return raw;
    if (ev.name === 'GRIP') {
      if (t >= nextTap - 1e-9) {
        bot.keys.push('KeyG');
        nextTap += cfg.tap;
      }
    } else if (t < holdUntil) {
      bot.held.push('KeyH');
    }
    return raw;
  }
  return bot;
}

// 한 판(12분 WOD)을 돌린다
export function simulateA2({ bot: kind, seed = 1, dt = DT } = {}) {
  const w = createWod({ mode: 'A2' });
  startWod(w);
  const bot = createA2Bot(kind, { seed });
  let guard = 0;
  while (w.phase === 'run' && guard < 60 * 60 * 20) {
    stepWod(w, bot.think(w), dt, bot.keys, bot.held);
    guard += 1;
  }
  const sc = wodScore(w);
  return {
    bot: kind,
    seed,
    points: sc.points,
    text: sc.text,
    noReps: w.noRepCount,
    stats: { ...w.a2.stats },
    depletedSec: w.depletedSec,
    minW: w.minW,
  };
}

const mean = (runs, f) => runs.reduce((a, r) => a + f(r), 0) / runs.length;

// 봇마다 시드 여러 개의 평균. A 모드 페이스 봇(스페이스만)도 기준으로 함께 낸다.
export function compareA2({ seeds = SEEDS, kinds = A2_BOT_KINDS } = {}) {
  const out = {};
  for (const kind of kinds) {
    const runs = seeds.map((seed) => simulateA2({ bot: kind, seed }));
    const pts = runs.map((r) => r.points);
    out[kind] = {
      points: mean(runs, (r) => r.points),
      min: Math.min(...pts),
      max: Math.max(...pts),
      noReps: mean(runs, (r) => r.noReps),
      depletedSec: mean(runs, (r) => r.depletedSec),
      SAVE: mean(runs, (r) => r.stats.SAVE),
      SLIP: mean(runs, (r) => r.stats.SLIP),
      CALM: mean(runs, (r) => r.stats.CALM),
      GASP: mean(runs, (r) => r.stats.GASP),
      runs,
    };
  }
  return out;
}
