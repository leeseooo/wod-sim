import { describe, expect, it } from 'vitest';
import {
  createWod,
  fatigueRelOf,
  resetWod,
  sanitizeLoadRel,
  setWodLoad,
  startPractice,
  startWod,
  stepWod,
  TUNE,
  wodScore,
} from './wod.js';
import { loadRelOfTotal } from './plates-link.js';
import { fatigueLevel } from './stamina.js';
import { createBeatBot, DT, simulateBeat } from '../sim/beat-bots.js';

// 135 lb(기본), 45 lb(빈 봉), 225 lb(Rx'd)
const LIGHT = loadRelOfTotal(45);
const BASE = loadRelOfTotal(135);
const HEAVY = loadRelOfTotal(225);

describe('중량 변환', () => {
  it('총 무게가 클수록 loadRel 이 크거나 같고, 기본 135 lb 는 기존 0.5 다', () => {
    expect(LIGHT).toBe(0);
    expect(BASE).toBeCloseTo(TUNE.loadRel, 10);
    expect(HEAVY).toBe(1);
    expect(loadRelOfTotal(185)).toBeGreaterThan(loadRelOfTotal(155));
  });

  it('피로 rel 은 기본 중량에서 기존 값과 같고 무거울수록 커진다(데드리프트만)', () => {
    expect(fatigueRelOf('deadlift', BASE)).toBeCloseTo(TUNE.rel.deadlift, 10);
    expect(fatigueRelOf('deadlift', HEAVY)).toBeGreaterThan(fatigueRelOf('deadlift', BASE));
    expect(fatigueRelOf('deadlift', LIGHT)).toBeLessThan(fatigueRelOf('deadlift', BASE));
    expect(fatigueRelOf('deadlift', LIGHT)).toBeGreaterThan(0);
    expect(fatigueRelOf('burpee', HEAVY)).toBe(TUNE.rel.burpee);
    expect(fatigueRelOf('rowing', LIGHT)).toBe(TUNE.rel.rowing);
  });

  it('이상한 입력은 기본값이나 끝값으로 고친다', () => {
    for (const bad of [NaN, undefined, null, '135', {}, Infinity * 0]) {
      expect(sanitizeLoadRel(bad)).toBe(TUNE.loadRel);
    }
    expect(sanitizeLoadRel(-3)).toBe(0);
    expect(sanitizeLoadRel(9)).toBe(1);
    expect(loadRelOfTotal('x')).toBe(0);
    expect(loadRelOfTotal(NaN)).toBe(0);
    expect(createWod({ loadRel: NaN }).loadRel).toBe(TUNE.loadRel);
  });
});

describe('setWodLoad', () => {
  it('시작 대기에서는 바뀌고 코어에도 들어간다', () => {
    const w = createWod();
    expect(setWodLoad(w, HEAVY)).toBe(true);
    expect(w.loadRel).toBe(HEAVY);
    expect(w.dl.loadRel).toBe(HEAVY);
  });

  it('판이 도는 중에는 거절하고 시작한 중량이 그대로다', () => {
    const w = createWod({ loadRel: BASE });
    startWod(w);
    expect(setWodLoad(w, HEAVY)).toBe(false);
    expect(w.loadRel).toBe(BASE);
    expect(w.dl.loadRel).toBe(BASE);
  });

  it('운동이 바뀌고 한 라운드 돌아 다시 데드리프트가 되어도 같은 중량이다', () => {
    const w = createWod({ loadRel: HEAVY });
    startWod(w);
    const bot = createBeatBot('exact', { seed: 1 });
    for (let i = 0; i < 700 / DT && w.round < 1; i += 1) stepWod(w, bot.think(w), DT);
    expect(w.round).toBeGreaterThanOrEqual(1);
    expect(w.dl.loadRel).toBe(HEAVY);
  });

  it('재시작(R)과 연습에서도 중량이 이어진다', () => {
    const w = createWod({ loadRel: HEAVY });
    startWod(w);
    resetWod(w);
    expect(w.loadRel).toBe(HEAVY);
    expect(w.dl.loadRel).toBe(HEAVY);
    const p = createWod();
    setWodLoad(p, LIGHT);
    expect(startPractice(p, 'deadlift')).toBe(true);
    expect(p.dl.loadRel).toBe(LIGHT);
  });

  it('끝난 판 뒤에는 다음 판을 위해 바꿀 수 있다', () => {
    const w = createWod({ loadRel: BASE });
    startWod(w);
    w.clock.t = w.clock.timeCapSec;
    stepWod(w, false, DT);
    expect(w.phase).toBe('done');
    expect(setWodLoad(w, HEAVY)).toBe(true);
    resetWod(w);
    expect(w.dl.loadRel).toBe(HEAVY);
  });
});

describe('중량이 수행에 미치는 영향(같은 봇, 같은 시드)', () => {
  // 사람 봇은 시드마다 박이 흔들려서 시드를 여러 개 도는 것이 의미가 있다(정확한 봇은 시드와 상관없이 같다)
  const run = (loadRel, seed = 1) => simulateBeat({ bot: 'human', seed, loadRel });
  // simulateBeat 는 판 끝 피로를 돌려주지 않아서 같은 봇으로 직접 한 판을 돌려 w 를 받는다
  const play = (loadRel, seed) => {
    const w = createWod(loadRel === undefined ? {} : { loadRel });
    startWod(w);
    const bot = createBeatBot('human', { seed });
    for (let i = 0; i < 60 * 800 && w.phase === 'run'; i += 1) stepWod(w, bot.think(w), DT);
    return w;
  };

  it('기본 중량의 점수는 loadRel 을 안 넘겼을 때와 같다(기존 밸런스 유지)', () => {
    for (const seed of [1, 2, 3]) {
      const a = play(undefined, seed);
      const b = play(BASE, seed);
      expect(wodScore(b).points).toBe(wodScore(a).points);
      expect(b.st.fatigue).toEqual(a.st.fatigue);
      expect(run(BASE, seed).points).toBe(wodScore(a).points);
    }
  });

  it('무거울수록 점수는 오르지 않고, 3종 사이에 의미 있는 차이가 있다', () => {
    const seeds = [1, 2, 3, 4, 5];
    const mean = (l) => seeds.reduce((s, sd) => s + run(l, sd).points, 0) / seeds.length;
    const light = mean(LIGHT);
    const base = mean(BASE);
    const heavy = mean(HEAVY);
    expect(light).toBeGreaterThanOrEqual(base);
    expect(base).toBeGreaterThanOrEqual(heavy);
    expect(light - heavy).toBeGreaterThanOrEqual(8);
  });

  it('무거울수록 데드리프트 한 렙 시간이 길고 판 끝 피로가 더 쌓인다', () => {
    const timeOfFirstSet = (loadRel) => {
      const w = createWod({ loadRel });
      startWod(w);
      const bot = createBeatBot('exact', { seed: 1 });
      for (let i = 0; i < 300 / DT && w.reps.deadlift < TUNE.target.deadlift; i += 1) {
        stepWod(w, bot.think(w), DT);
      }
      return { t: w.clock.t, fat: fatigueLevel(w.st) };
    };
    const l = timeOfFirstSet(LIGHT);
    const b = timeOfFirstSet(BASE);
    const h = timeOfFirstSet(HEAVY);
    expect(l.t).toBeLessThan(b.t);
    expect(b.t).toBeLessThan(h.t);
    expect(l.fat).toBeLessThan(b.fat);
    expect(b.fat).toBeLessThan(h.fat);
  });
});
