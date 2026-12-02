// 조작 후보 A-1(페이스 다이얼) 봇: 렌더 없이 코어만으로 12분을 돌려 강도 전략을 비교한다. 시드 고정, 벽시계 없음.
// 스페이스는 기존 A 봇(bots.js)이 누르고, 이 봇은 거기에 방향키로 강도를 맞추는 일만 얹는다.
//
//   fixed0  항상 편하게: 시작하자마자 한 칸 내리고 그 뒤로 그 칸을 지킨다.
//   fixed1  항상 가운데(밀어붙이기): 키를 한 번도 누르지 않는다.
//   fixed2  항상 전력: 한 칸 올리고, 체력이 바닥나 떨어지면 회복(바닥 해제) 즉시 다시 올린다.
//   adaptive 적응형: 체력 비율을 보고 올리고 내린다(문턱에 여유 폭을 둔다).
// 사람처럼 키는 한 번 누르면 KEY_GAP_SEC 동안 다시 누르지 않는다.

import { createWod, startWod, stepWod, wodScore } from '../core/wod.js';
import { TUNE as STAMINA } from '../core/stamina.js';
import { createBot, DT, mulberry32 } from './bots.js';

export const A1_BOT_KINDS = ['fixed0', 'fixed1', 'fixed2', 'adaptive'];
export const A1_BASES = ['rush', 'pace'];
const KEY_GAP_SEC = 0.25;

// 적응형 문턱(체력 비율). 비율이 hi 를 넘으면 전력, lo 아래면 편하게, 사이는 가운데. margin 은 문턱을 넘나드는 떨림을 막는 여유.
export const ADAPTIVE = { hi: 0.8, lo: 0.1, margin: 0.05 };

export function createA1Bot(kind, { seed = 1, base = 'rush', adaptive = ADAPTIVE } = {}) {
  const inner = createBot(base, { seed, mode: 'A1' });
  const rng = mulberry32(seed * 31337 + 5);
  let nextKeyAt = 0;
  let target = 1;
  const bot = {
    kind,
    keys: [],
    // 한 걸음. 돌려주는 값은 스페이스(raw). 이번 걸음에 누를 방향키는 bot.keys 에 있다.
    think(w) {
      const raw = inner.think(w);
      bot.keys = [];
      const t = w.clock.t;
      const level = w.a1.level;
      const ratio = w.st.W / STAMINA.wMax;
      if (kind === 'fixed0') target = 0;
      else if (kind === 'fixed1') target = 1;
      else if (kind === 'fixed2') target = 2;
      else {
        // 적응형: 올리는 문턱은 margin 만큼 높게, 내리는 문턱은 margin 만큼 낮게 둔다(현재 칸 기준 히스테리시스)
        const up = (level >= 1 ? adaptive.hi : adaptive.lo) + adaptive.margin;
        const down = (level >= 2 ? adaptive.hi : adaptive.lo) - adaptive.margin;
        target = ratio > up ? level + 1 : ratio < down ? level - 1 : level;
        target = Math.max(0, Math.min(2, target));
      }
      if (t >= nextKeyAt && target !== level && !(target > level && w.st.depleted)) {
        bot.keys = [target > level ? 'ArrowUp' : 'ArrowDown'];
        nextKeyAt = t + KEY_GAP_SEC * (0.8 + 0.4 * rng());
      }
      return raw;
    },
  };
  return bot;
}

// 한 판(12분 WOD)을 끝까지 돌린다. 돌려주는 값은 점수와 지표.
export function simulateA1({ bot: kind, seed = 1, base = 'rush', dt = DT, adaptive } = {}) {
  const w = createWod({ mode: 'A1' });
  startWod(w);
  const bot = createA1Bot(kind, { seed, base, adaptive });
  const secAt = [0, 0, 0]; // 단계별로 머문 시간
  let guard = 0;
  while (w.phase === 'run' && guard < 60 * 60 * 20) {
    const raw = bot.think(w);
    secAt[w.a1.level] += dt;
    stepWod(w, raw, dt, bot.keys);
    guard += 1;
  }
  const sc = wodScore(w);
  return {
    bot: kind,
    base,
    seed,
    points: sc.points,
    text: sc.text,
    noReps: w.noRepCount,
    minW: w.minW,
    depletedSec: w.depletedSec,
    secAt,
  };
}

export const A1_SEEDS = [1, 2, 3, 4, 5];

// 봇마다 시드 여러 개의 평균. { [base]: { [bot]: { mean, min, max, noReps, depletedSec, secAt } } }
export function compareA1({
  seeds = A1_SEEDS,
  kinds = A1_BOT_KINDS,
  bases = A1_BASES,
  adaptive,
} = {}) {
  const out = {};
  for (const base of bases) {
    out[base] = {};
    for (const kind of kinds) {
      const runs = seeds.map((seed) => simulateA1({ bot: kind, seed, base, adaptive }));
      const avg = (f) => runs.reduce((a, r) => a + f(r), 0) / runs.length;
      const pts = runs.map((r) => r.points);
      out[base][kind] = {
        mean: avg((r) => r.points),
        min: Math.min(...pts),
        max: Math.max(...pts),
        noReps: avg((r) => r.noReps),
        depletedSec: avg((r) => r.depletedSec),
        secAt: [0, 1, 2].map((i) => avg((r) => r.secAt[i])),
        runs,
      };
    }
  }
  return out;
}

// 기준 A 의 같은 시드 점수(비교용): bots.js 의 rush, pace
export function referenceA({ seeds = A1_SEEDS } = {}) {
  const out = {};
  for (const kind of A1_BASES) {
    const pts = seeds.map((seed) => {
      const w = createWod({ mode: 'A' });
      startWod(w);
      const bot = createBot(kind, { seed, mode: 'A' });
      let guard = 0;
      while (w.phase === 'run' && guard < 60 * 60 * 20) {
        stepWod(w, bot.think(w), DT);
        guard += 1;
      }
      return wodScore(w).points;
    });
    out[kind] = pts.reduce((a, b) => a + b, 0) / pts.length;
  }
  return out;
}
