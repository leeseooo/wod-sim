// STEP 26 WOD 다양화: 새 8종의 정의, EMOM 규칙(성공, 미달, 휴식, 구간 경계), 라운드마다 다른 목표,
// 배속 한도, 짧은 판 보상 보정과 첫 판 예외, 훈련일지의 EMOM 기록.
import { describe, expect, it } from 'vitest';
import {
  cmdTotals,
  createWod,
  emomInfo,
  progressOf,
  runTimeScale,
  startWod,
  stepWod,
  wodScore,
  wodTimeScale,
} from './wod.js';
import {
  getWod,
  rewardLenMulOf,
  rewardPointMulOf,
  roundPointsOf,
  scaleForWod,
  targetAt,
  totalPointsOf,
  WOD_IDS,
  WODS,
} from '../data/wods.js';
import { computeReward, summarizeWod } from './economy.js';
import {
  createLog,
  entryFromWod,
  isBetter,
  parseLog,
  recordKey,
  serializeLog,
  settleOnce,
} from './training-log.js';
import { createWallet } from './economy.js';
import { createBeatBot, DT, simulateBeat } from '../sim/beat-bots.js';

const NEW_WODS = ['tap12', 'combo45', 'switch2', 'emom3', 'heavy3', 'ladder3', 'fast975', 'all6'];
// STEP 25-1 까지의 WOD 순서(W 순환 순서 보존)
const OLD_WODS = ['amrap12', 'intro5', 'fortime3', 'sprint8', 'fortime5', 'chipper', 'first1', 'mix2'];

function runWod(wodId, { bot = 'exact', timeScale = 1, until = () => false, seed = 1 } = {}) {
  const w = createWod({ wodId, timeScale });
  startWod(w);
  const b = createBeatBot(bot, { seed });
  let guard = 0;
  while (w.phase === 'run' && !until(w) && guard < 60 * 60 * 15) {
    stepWod(w, b.think(w), DT);
    guard += 1;
  }
  return w;
}

// 누르지 않고 game 초가 될 때까지 걷는다(돌려준 사건을 모아 준다)
function idleUntil(w, gameSec) {
  const events = [];
  while (w.phase === 'run' && w.clock.t < gameSec) events.push(...stepWod(w, false, DT));
  return events;
}

describe('새 WOD 8종 정의(STEP 26)', () => {
  it('예전 WOD 순서 뒤에 새 8종이 붙고 id 는 겹치지 않는다', () => {
    expect(WOD_IDS.slice(0, OLD_WODS.length)).toEqual(OLD_WODS);
    expect(WOD_IDS.slice(OLD_WODS.length)).toEqual(NEW_WODS);
    expect(new Set(WOD_IDS).size).toBe(WOD_IDS.length);
  });

  it('입문 3, 일반 3, 도전 2 이고 목적은 모두 다르다', () => {
    const tiers = NEW_WODS.map((id) => WODS[id].tier);
    expect(tiers.filter((t) => t === 'intro')).toHaveLength(3);
    expect(tiers.filter((t) => t === 'normal')).toHaveLength(3);
    expect(tiers.filter((t) => t === 'challenge')).toHaveLength(2);
    const purposes = NEW_WODS.map((id) => WODS[id].purpose);
    expect(new Set(purposes).size).toBe(NEW_WODS.length);
  });

  it('AMRAP, 포 타임, EMOM, 라운드마다 바뀌는 목표가 모두 있다', () => {
    const types = new Set(NEW_WODS.map((id) => WODS[id].type));
    expect([...types].sort()).toEqual(['amrap', 'emom', 'fortime']);
    const moves = NEW_WODS.flatMap((id) => WODS[id].movements);
    expect(moves.some((m) => Array.isArray(m.targets))).toBe(true);
    expect(moves.some((m) => m.grow > 0)).toBe(true);
  });

  it('모두 version 1, 얼려 있고 화면 글(목표, 필요한 능력)과 예상 시간, 추천 배속, 원래 길이가 있다', () => {
    for (const id of NEW_WODS) {
      const d = WODS[id];
      expect(d.version).toBe(1);
      expect(Object.isFrozen(d)).toBe(true);
      expect(Object.isFrozen(d.movements)).toBe(true);
      expect(d.goal.length).toBeGreaterThan(10);
      expect(d.needs.length).toBeGreaterThan(1);
      expect(d.playSec).toHaveLength(2);
      expect(d.playSec[0]).toBeLessThanOrEqual(d.playSec[1]);
      expect(d.recScale).toBe(1);
      expect(d.realMin).toBeGreaterThan(0);
      expect(d.maxScale).toBeGreaterThanOrEqual(1);
      expect(d.rewardSec).toBeGreaterThan(0);
      expect(d.pointsPerMin).toBeGreaterThan(0);
    }
  });

  it('예상 시간은 난이도 목표 안이다(입문 30~60초, 일반 60~180초, 도전 180~300초, 사람 봇 실측)', () => {
    const range = { intro: [30, 60], normal: [60, 180], challenge: [180, 300] };
    for (const id of NEW_WODS) {
      const [lo, hi] = range[WODS[id].tier];
      expect(WODS[id].playSec[0]).toBeGreaterThanOrEqual(lo);
      expect(WODS[id].playSec[0]).toBeLessThanOrEqual(hi);
    }
  });

  it('사람이 읽는 글에 가운뎃점과 줄표를 쓰지 않는다', () => {
    for (const id of WOD_IDS) {
      const d = WODS[id];
      for (const t of [d.name, d.goal, d.needs, d.purpose]) {
        if (!t) continue;
        expect(t).not.toMatch(/[·—]/);
      }
    }
  });
});

describe('라운드마다 다른 목표(STEP 26)', () => {
  it('targets 는 라운드 순서대로, 마지막 뒤로는 마지막 값', () => {
    const dl = WODS.heavy3.movements[0];
    expect([0, 1, 2, 5].map((r) => targetAt(dl, r))).toEqual([5, 4, 3, 3]);
  });

  it('grow 는 라운드마다 더하고, 없으면 예전처럼 target 그대로', () => {
    const wb = WODS.ladder3.movements[0];
    expect([0, 1, 3].map((r) => targetAt(wb, r))).toEqual([4, 6, 10]);
    const old = WODS.amrap12.movements[0];
    expect([0, 4].map((r) => targetAt(old, r))).toEqual([10, 10]);
  });

  it('라운드 점수와 총점이 라운드별 목표를 따른다', () => {
    expect([0, 1, 2].map((r) => roundPointsOf(WODS.heavy3, r))).toEqual([9, 7, 5]);
    expect(totalPointsOf(WODS.heavy3)).toBe(21);
    expect(totalPointsOf(WODS.fast975)).toBe(42);
    expect(totalPointsOf(WODS.all6)).toBe(66);
    expect(totalPointsOf(WODS.emom3)).toBe(30); // 구간마다 같은 양
    expect(totalPointsOf(WODS.ladder3)).toBeNull(); // AMRAP
  });

  it('heavy3 를 하면 라운드마다 목표가 5, 4, 3 으로 줄고 이동 중에는 막 끝낸 라운드의 목표를 보인다', () => {
    const w = createWod({ wodId: 'heavy3' });
    startWod(w);
    const b = createBeatBot('exact', { seed: 1 });
    const seen = [];
    let guard = 0;
    while (w.phase === 'run' && guard < 60 * 400) {
      const ev = stepWod(w, b.think(w), DT);
      if (ev.includes('switch') && !w.trans) seen.push(`${w.ex}:${progressOf(w).target}`);
      if (w.trans) expect(progressOf(w).target).toBeGreaterThan(0);
      guard += 1;
    }
    expect(seen).toEqual(['thruster:4', 'deadlift:4', 'thruster:3', 'deadlift:3', 'thruster:2']);
    expect(w.reps.deadlift).toBe(12);
    expect(w.reps.thruster).toBe(9);
    expect(wodScore(w).completed).toBe(true);
  });

  it('ladder3 는 라운드마다 월볼과 버피가 2씩 는다', () => {
    const w = runWod('ladder3', { until: (x) => x.round === 2 && x.ex === 'wallball' && !x.trans });
    expect(progressOf(w).target).toBe(8);
  });
});

describe('EMOM(1분마다, STEP 26)', () => {
  it('세 구간을 모두 끝내도 마지막 1분의 남은 시간을 쉬고 3분에 끝난다(STEP 26-1)', () => {
    const w = runWod('emom3', { until: (x) => x.emom.interval === 2 && x.emom.resting });
    // 마지막 구간을 끝낸 순간: 판은 아직 돌고, 세 구간 모두 성공이며 쉬는 중이다
    expect(w.phase).toBe('run');
    expect(w.round).toBe(3);
    expect(emomInfo(w)).toMatchObject({ interval: 3, of: 3, resting: true, misses: 0 });
    expect(w.clock.t).toBeGreaterThan(120);
    expect(w.clock.t).toBeLessThan(180);
    expect(emomInfo(w).left).toBeCloseTo(180 - w.clock.t, 6);
    const events = idleUntil(w, 999);
    expect(events.filter((e) => e === 'end')).toHaveLength(1);
    expect(w.phase).toBe('done');
    expect(w.clock.t).toBe(180);
    expect(w.result).toEqual({ completed: true, timeSec: 180 });
    const sc = wodScore(w);
    expect(sc).toMatchObject({ rounds: 3, intervals: 3, misses: 0, completed: true, text: '3/3 성공' });
    expect(sc.points).toBe(30);
    expect(w.round + w.emom.misses).toBe(3);
    // 끝난 판은 더 걸어도 아무 일도 없다(끝 사건과 정산 재료가 두 번 생기지 않는다)
    const after = JSON.stringify({ r: w.result, p: w.points, n: w.round, m: w.emom.misses });
    expect(stepWod(w, true, DT)).toEqual([]);
    expect(stepWod(w, false, 999)).toEqual([]);
    expect(JSON.stringify({ r: w.result, p: w.points, n: w.round, m: w.emom.misses })).toBe(after);
  });

  it('봇이 끝까지 돌아도 정확, 사람 봇 모두 180초에 끝나고 성공 구간과 미달 구간의 합이 3이다(STEP 26-1)', () => {
    for (const bot of ['exact', 'human', 'late', 'random', 'mash'])
      for (const seed of [1, 2, 3]) {
        const w = runWod('emom3', { bot, seed });
        expect(w.phase).toBe('done');
        expect(w.result.timeSec).toBe(180);
        expect(w.round + w.emom.misses).toBe(3);
        expect(w.result.completed).toBe(w.emom.misses === 0);
      }
  });

  it('마지막 1분을 못 끝내면 그 구간이 미달이다(STEP 26-1)', () => {
    const w = runWod('emom3', { until: (x) => x.emom.interval === 2 });
    expect(w.emom).toMatchObject({ resting: false, misses: 0 });
    expect(w.round).toBe(2);
    idleUntil(w, 999);
    expect(w.clock.t).toBe(180);
    expect(w.emom.misses).toBe(1);
    expect(w.result).toEqual({ completed: false, timeSec: 180 });
    expect(wodScore(w)).toMatchObject({ rounds: 2, misses: 1, completed: false, text: '2/3 성공' });
  });

  it('마지막 1분은 늦게 시작해도 3분 전에 끝내면 성공이고, 끝은 정확히 180초다(STEP 26-1)', () => {
    const w = runWod('emom3', { until: (x) => x.emom.interval === 2 });
    idleUntil(w, 140); // 마지막 1분의 앞 20초를 그냥 보낸다
    const b = createBeatBot('exact', { seed: 1 });
    while (w.phase === 'run' && !w.emom.resting) stepWod(w, b.think(w), DT);
    expect(w.emom.resting).toBe(true);
    expect(w.clock.t).toBeLessThan(180);
    // 180초 바로 앞까지는 쉬는 중이고 판이 돈다
    idleUntil(w, 180 - 2 * DT);
    expect(w.phase).toBe('run');
    expect(w.emom.resting).toBe(true);
    expect(emomInfo(w).left).toBeGreaterThan(0);
    idleUntil(w, 999);
    expect(w.clock.t).toBe(180);
    expect(w.result).toEqual({ completed: true, timeSec: 180 });
    expect(wodScore(w)).toMatchObject({ rounds: 3, misses: 0, text: '3/3 성공' });
  });

  it('마지막 1분을 쉬는 중이나 하는 중에 한 걸음이 끝까지 건너뛰어도 구간 수가 맞다(STEP 26-1)', () => {
    // 쉬는 중에 끝으로: 세 구간 모두 성공
    const a = runWod('emom3', { until: (x) => x.emom.interval === 2 && x.emom.resting });
    expect(stepWod(a, false, 999)).toEqual(['end']);
    expect(a.clock.t).toBe(180);
    expect(a.result.completed).toBe(true);
    expect(wodScore(a)).toMatchObject({ rounds: 3, misses: 0 });
    // 하는 중에 끝으로: 마지막 구간만 미달
    const b = runWod('emom3', { until: (x) => x.emom.interval === 2 && x.reps.deadlift >= 14 });
    expect(b.emom.resting).toBe(false);
    stepWod(b, false, 999);
    expect(b.result.completed).toBe(false);
    expect(wodScore(b)).toMatchObject({ rounds: 2, misses: 1 });
    // 둘째 구간을 쉬는 중에 끝으로: 셋째 구간은 들어가 보지도 못해서 미달
    const c = runWod('emom3', { until: (x) => x.emom.interval === 1 && x.emom.resting });
    stepWod(c, false, 999);
    expect(wodScore(c)).toMatchObject({ rounds: 2, misses: 1 });
    for (const w of [a, b, c]) expect(w.round + w.emom.misses).toBe(3);
  });

  it('거리 운동은 마지막 1분을 쉬는 동안이나 끝날 때 거리가 두 번 쌓이지 않는다(STEP 26-1)', () => {
    // emom3 의 운동을 로잉 하나로 바꾼 판: 운동이 하나라 이동 없이 제자리에서 쉬고, 끝날 때 거리 운동이 지금 운동이다
    const w = createWod({ wodId: 'emom3' });
    w.def = Object.freeze({ ...WODS.emom3, movements: Object.freeze([Object.freeze({ ex: 'rowing', target: 50 })]) });
    w.ex = 'rowing';
    startWod(w);
    const b = createBeatBot('exact', { seed: 1 });
    const atRest = [];
    let was = false;
    while (w.phase === 'run') {
      stepWod(w, b.think(w), DT);
      if (w.emom.resting && !was) atRest.push(w.rowMeters);
      was = w.emom.resting;
    }
    expect(w.round).toBe(3);
    expect(atRest).toHaveLength(3);
    for (let i = 0; i < 3; i += 1) {
      const got = atRest[i] - (atRest[i - 1] ?? 0);
      expect(got).toBeGreaterThanOrEqual(50);
      expect(got).toBeLessThan(60);
    }
    expect(w.rowMeters).toBe(atRest[2]); // 쉬다가 3분에 끝날 때 다시 더하지 않는다
    expect(summarizeWod(w).rowM).toBe(Math.floor(atRest[2]));
  });

  it('하나도 못 하면 세 구간 모두 미달이고 3분에 끝난다', () => {
    const w = createWod({ wodId: 'emom3' });
    startWod(w);
    idleUntil(w, 999);
    expect(w.phase).toBe('done');
    expect(w.clock.t).toBe(180);
    expect(w.emom.misses).toBe(3);
    expect(w.result.completed).toBe(false);
    expect(wodScore(w)).toMatchObject({ rounds: 0, points: 0, text: '0/3 성공' });
  });

  it('구간을 끝내면 다음 1분까지 쉬고, 쉬는 동안 누른 것은 세지 않는다', () => {
    const w = runWod('emom3', { until: (x) => x.emom.resting });
    expect(w.emom.interval).toBe(0);
    expect(emomInfo(w)).toMatchObject({ interval: 1, of: 3, resting: true, misses: 0 });
    const reps = { ...w.reps };
    const points = w.points;
    const t0 = w.clock.t;
    // 1초 동안 박마다 눌러 본다(이동이 끝난 뒤에도)
    for (let i = 0; i < 60 && w.clock.t < 59; i += 1) stepWod(w, i % 2 === 0, DT);
    expect(w.reps).toEqual(reps);
    expect(w.points).toBe(points);
    expect(w.emom.resting).toBe(true);
    expect(emomInfo(w).left).toBeCloseTo(60 - w.clock.t, 6);
    expect(w.clock.t).toBeGreaterThan(t0);
  });

  it('쉬는 동안에는 누르든 안 누르든 박 판정(놓침 포함)이 하나도 늘지 않는다, 마지막 1분도 같다(STEP 26-1)', () => {
    for (const interval of [0, 2]) {
      const w = runWod('emom3', { until: (x) => x.emom.interval === interval && x.emom.resting });
      const judged = cmdTotals(w);
      const reps = { ...w.reps };
      const points = w.points;
      const end = (interval + 1) * 60 - 0.5;
      for (let i = 0; w.phase === 'run' && w.clock.t < end; i += 1) stepWod(w, i % 7 < 3, DT);
      expect(w.emom.resting).toBe(true);
      expect(cmdTotals(w)).toEqual(judged);
      expect(w.reps).toEqual(reps);
      expect(w.points).toBe(points);
    }
  });

  it('구간 경계는 게임 시간 60초에서 정확히 넘어가고, 성공 뒤 새 구간은 첫 운동부터 시작한다', () => {
    const w = runWod('emom3', { until: (x) => x.emom.resting });
    let crossedAt = null;
    let prevT = w.clock.t;
    while (w.phase === 'run' && crossedAt === null) {
      prevT = w.clock.t;
      const ev = stepWod(w, false, DT);
      if (ev.includes('emomNext')) crossedAt = w.clock.t;
    }
    // 시계는 1/60초를 더해 가서 60초가 59.999999999998 처럼 찍힌다. 엔진은 1e-9 안을 경계로 본다
    expect(prevT).toBeLessThan(60 - 1e-6);
    expect(crossedAt).toBeGreaterThanOrEqual(60 - 1e-6);
    expect(crossedAt - 60).toBeLessThan(DT);
    expect(w.emom).toMatchObject({ interval: 1, resting: false, misses: 0 });
    expect(w.ex).toBe('deadlift');
    expect(progressOf(w)).toMatchObject({ done: 0, target: 6 });
    expect(w.call).toMatchObject({ kind: 'emomOk', n: 2 });
  });

  it('1분 안에 못 끝내면 미달로 세고, 하던 횟수는 버리고 다음 구간을 처음부터 한다', () => {
    const w = runWod('emom3', { until: (x) => x.reps.deadlift >= 3 });
    expect(w.emom.interval).toBe(0);
    const events = idleUntil(w, 60);
    expect(events).toContain('emomNext');
    expect(w.emom).toMatchObject({ interval: 1, resting: false, misses: 1 });
    expect(w.call).toMatchObject({ kind: 'emomMiss', n: 2 });
    expect(progressOf(w)).toMatchObject({ done: 0, target: 6 });
    // 나머지 두 구간은 해낸다
    const b = createBeatBot('exact', { seed: 1 });
    while (w.phase === 'run') stepWod(w, b.think(w), DT);
    expect(w.emom.misses).toBe(1);
    expect(w.result.completed).toBe(false);
    expect(wodScore(w)).toMatchObject({ rounds: 2, text: '2/3 성공' });
    expect(w.reps.deadlift).toBe(3 + 12); // 미달 구간에서 한 3회도 운동 횟수에는 남는다
    expect(w.result.timeSec).toBe(180); // 앞 구간 미달 뒤 마지막을 해내도 3분에 끝난다(STEP 26-1)
    expect(w.round + w.emom.misses).toBe(3);
  });

  it('한 걸음이 여러 구간을 건너뛰어도 건너뛴 구간을 미달로 센다', () => {
    const w = createWod({ wodId: 'emom3' });
    startWod(w);
    stepWod(w, false, DT);
    const ev = stepWod(w, false, 125); // 0분에서 2분 5초로
    expect(ev).toContain('emomNext');
    expect(w.emom).toMatchObject({ interval: 2, misses: 2 });
    idleUntil(w, 999);
    expect(w.emom.misses).toBe(3);
  });

  it('한 걸음이 끝까지 건너뛰어도 못 들어간 구간까지 미달로 센다', () => {
    const w = createWod({ wodId: 'emom3' });
    startWod(w);
    stepWod(w, false, DT);
    expect(stepWod(w, false, 999)).toContain('end'); // 0분에서 바로 끝으로
    expect(w.emom.misses).toBe(3);
    expect(wodScore(w)).toMatchObject({ rounds: 0, text: '0/3 성공' });
    // 첫 구간을 끝내고 쉬는 중에 끝으로 건너뛰면 첫 구간은 성공, 나머지 둘이 미달
    const r = createWod({ wodId: 'emom3' });
    startWod(r);
    const b = createBeatBot('exact', { seed: 1 });
    while (!r.emom.resting) stepWod(r, b.think(r), DT);
    stepWod(r, false, 999);
    expect(r.phase).toBe('done');
    expect(r.emom.misses).toBe(2);
    expect(wodScore(r)).toMatchObject({ rounds: 1, text: '1/3 성공' });
  });

  it('EMOM 시계는 이 구간의 남은 시간을 보이고, 끝나면 걸린 시간을 보인다', () => {
    const w = createWod({ wodId: 'emom3' });
    startWod(w);
    idleUntil(w, 75);
    expect(emomInfo(w).left).toBeCloseTo(45, 1);
    const done = runWod('emom3');
    expect(wodScore(done).timeSec).toBeNull();
    expect(done.result.timeSec).toBe(done.clock.t);
  });

  it('AMRAP 과 포 타임은 EMOM 상태가 없다(뜻이 그대로다)', () => {
    for (const id of ['amrap12', 'fortime3', 'heavy3', 'ladder3']) expect(createWod({ wodId: id }).emom).toBeNull();
    expect(emomInfo(createWod({ wodId: 'amrap12' }))).toBeNull();
  });
});

describe('배속 한도(STEP 26)', () => {
  it('고른 배속이 한도를 넘으면 한도 안의 가장 큰 배속으로 돈다', () => {
    expect(scaleForWod(WODS.tap12, 30)).toBe(5);
    expect(scaleForWod(WODS.tap12, 5)).toBe(5);
    expect(scaleForWod(WODS.fast975, 30)).toBe(10);
    expect(scaleForWod(WODS.emom3, 10)).toBe(1);
    expect(scaleForWod(WODS.amrap12, 30)).toBe(30); // 한도 없는 예전 판은 그대로
    expect(scaleForWod(WODS.first1, 30)).toBe(30);
  });

  it('wod 는 고른 배속을 그대로 기억하고 실제로 도는 배속만 줄인다', () => {
    const w = createWod({ wodId: 'tap12', timeScale: 30 });
    expect(w.timeScale).toBe(30);
    expect(runTimeScale(w)).toBe(5);
    expect(wodTimeScale(w)).toBe(5);
    startWod(w);
    stepWod(w, false, 1);
    expect(w.clock.t).toBeCloseTo(5, 6);
  });

  it('기록과 보상은 실제로 돈 배속으로 남는다', () => {
    const w = runWod('tap12', { timeScale: 30 });
    expect(summarizeWod(w).timeScale).toBe(5);
    const e = entryFromWod(w, { runId: 'r1', at: 1, totalLb: 95 });
    expect(e.timeScale).toBe(5);
    expect(recordKey(e)).toContain('|x5');
    const one = runWod('emom3', { timeScale: 30 });
    expect(entryFromWod(one, { runId: 'r2', at: 1, totalLb: 95 }).timeScale).toBeUndefined();
  });
});

describe('짧은 판 보상 보정(STEP 26)', () => {
  it('예전 정식 판에는 보정이 없다(보상 그대로)', () => {
    for (const id of ['amrap12', 'intro5', 'fortime3', 'sprint8', 'fortime5', 'chipper']) {
      expect(rewardLenMulOf(WODS[id])).toBe(1);
      expect(rewardPointMulOf(WODS[id])).toBe(1);
    }
    const w = runWod('amrap12', { bot: 'human' });
    const s = summarizeWod(w);
    expect(s.lenMul).toBeUndefined();
    expect(s.pointMul).toBeUndefined();
  });

  it('새 판과 first1, mix2 는 길이와 점수 밀도만큼 줄여 준다', () => {
    expect(rewardLenMulOf(WODS.tap12)).toBeCloseTo(35 / 720, 9);
    expect(rewardPointMulOf(WODS.tap12)).toBeCloseTo(11.6 / 18.5, 9);
    expect(rewardPointMulOf(WODS.emom3)).toBe(1); // 점수 밀도가 기준보다 낮으면 그대로
    for (const id of [...NEW_WODS, 'first1', 'mix2']) {
      expect(rewardLenMulOf(WODS[id])).toBeLessThan(1);
    }
  });

  it('first1 의 첫 판만 배율 없이 예전 공식 그대로다(첫날 온보딩 보상 보존, STEP 26-1)', () => {
    const w = runWod('first1', { bot: 'human' });
    const s = summarizeWod(w);
    expect(s.onboarding).toBe(true);
    const plain = { ...s };
    delete plain.lenMul;
    delete plain.pointMul;
    expect(computeReward({ ...s, firstRun: true })).toEqual(computeReward({ ...plain, firstRun: true }));
    // 되풀이 판은 줄인다(STEP 26 에서 승인된 first1 되풀이 축소)
    expect(computeReward(s).yen).toBeLessThan(computeReward(plain).yen);
  });

  it('mix2 와 새 8종은 첫 판에도 길이와 점수 속도 배율을 쓰고, 첫 판 보너스 3000원과 200 XP 만 따로 더한다(STEP 26-1)', () => {
    for (const id of [...NEW_WODS, 'mix2']) {
      const s = summarizeWod(runWod(id, { bot: 'human' }));
      expect(s.onboarding, id).toBeUndefined();
      const first = computeReward({ ...s, firstRun: true });
      const repeat = computeReward(s);
      const { firstRun: yenBonus, ...yenRest } = first.parts.yen;
      const { firstRun: xpBonus, ...xpRest } = first.parts.xp;
      expect(yenBonus, id).toBe(3000);
      expect(xpBonus, id).toBe(200);
      expect(yenRest, id).toEqual(repeat.parts.yen);
      expect(xpRest, id).toEqual(repeat.parts.xp);
      // 되풀이 판이 바닥(최소 보상)이어도 첫 판은 그 위에 보너스만큼만 더 받는다
      expect(first.yen, id).toBeLessThanOrEqual(repeat.yen + 3000);
      expect(first.xp, id).toBeLessThanOrEqual(repeat.xp + 200);
      expect(first.yen, id).toBeGreaterThan(3000);
    }
  });

  it('12분 정식 판의 첫 판과 되풀이 판은 예전과 같다(배율 1, 첫 판은 보너스만 더)', () => {
    for (const id of ['amrap12', 'intro5', 'fortime3', 'sprint8', 'fortime5', 'chipper']) {
      const s = summarizeWod(runWod(id, { bot: 'human' }));
      expect(s.onboarding).toBeUndefined();
      const first = computeReward({ ...s, firstRun: true });
      const repeat = computeReward(s);
      expect(first.yen - repeat.yen, id).toBe(3000);
      expect(first.xp - repeat.xp, id).toBe(200);
    }
  });

  it('되풀이 판의 실제 1분당 원은 같은 봇의 amrap12 보다 많지 않다', () => {
    const ypm = (r) => r.reward.yen / (r.real / 60);
    for (const bot of ['exact', 'human']) {
      const ref = ypm(simulateBeat({ bot, seed: 1, wodId: 'amrap12' }));
      for (const id of [...NEW_WODS, 'first1', 'mix2']) {
        expect(ypm(simulateBeat({ bot, seed: 1, wodId: id }))).toBeLessThanOrEqual(ref);
      }
    }
  });
});

describe('훈련일지의 EMOM 기록(STEP 26)', () => {
  const meta = (runId) => ({ runId, at: 1, totalLb: 95, reward: { yen: 1, xp: 1 } });

  it('EMOM 항목은 해낸 구간 수를 남기고, 많이 해낸 판이 더 나은 기록이다', () => {
    const good = entryFromWod(runWod('emom3'), meta('a'));
    const miss = entryFromWod(runWod('emom3', { bot: 'late' }), meta('b'));
    expect(good).toMatchObject({ type: 'emom', wodId: 'emom3', wodVersion: 1, rounds: 3, completed: true, timeSec: null });
    expect(miss.rounds).toBeLessThan(3);
    expect(isBetter(good, miss)).toBe(true);
    expect(isBetter(miss, good)).toBe(false);
  });

  it('EMOM 항목은 저장했다 읽어도 남는다', () => {
    const e = entryFromWod(runWod('emom3'), meta('a'));
    const log = { ...createLog(), entries: [e] };
    const back = parseLog(serializeLog(log));
    expect(back.invalid).toBe(false);
    expect(back.log.entries).toEqual([e]);
  });

  it('같은 판(runId)은 두 번 정산되지 않는다', () => {
    const w = runWod('emom3');
    const s = summarizeWod(w);
    const build = (settled) => entryFromWod(w, { ...meta('emom-run'), reward: settled.reward });
    const first = settleOnce(createWallet(), createLog(), 'emom-run', s, build);
    expect(first.ok).toBe(true);
    const again = settleOnce(first.wallet, first.log, 'emom-run', s, build);
    expect(again).toMatchObject({ ok: false, reason: 'duplicate' });
    expect(again.wallet).toBe(first.wallet);
    expect(again.log.entries).toHaveLength(1);
  });

  it('새 판 기록은 예전 판 기록과 섞이지 않는다(id 가 다르다)', () => {
    const a = entryFromWod(runWod('tap12'), meta('a'));
    const b = entryFromWod(runWod('first1'), meta('b'));
    expect(recordKey(a)).not.toBe(recordKey(b));
    expect(getWod('tap12').id).toBe('tap12');
  });
});
