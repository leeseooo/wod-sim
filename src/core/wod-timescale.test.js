import { describe, expect, it } from 'vitest';
import { createClock, tickClock } from './clock.js';
import {
  createWod,
  progressOf,
  resetWod,
  selectExercise,
  setWodDef,
  setWodTimeScale,
  startPractice,
  startWod,
  stepWod,
  wodScore,
} from './wod.js';
import { createBeatBot } from '../sim/beat-bots.js';

const DT = 1 / 60;

// 정확한 박자 봇으로 sec 실제 초를 돌린다. 판이 끝나면 멈춘다.
function runBot(w, sec, kind = 'exact', seed = 1) {
  const bot = createBeatBot(kind, { seed });
  for (let i = 0; i < Math.round(sec / DT) && w.phase !== 'done'; i += 1) stepWod(w, bot.think(w), DT);
  return bot;
}

describe('clock: 게임 시간과 실제 시간', () => {
  it('배속을 주면 t 는 배속만큼, real 은 실제 시간만큼 간다', () => {
    const c = createClock(720);
    tickClock(c, 1, 5);
    expect(c.t).toBe(5);
    expect(c.real).toBe(1);
  });

  it('배속을 안 주면 t 와 real 이 같다(기존 규칙)', () => {
    const c = createClock(720);
    tickClock(c, 2);
    expect(c.t).toBe(2);
    expect(c.real).toBe(2);
  });

  it('시간 제한에서 둘 다 멈춘다', () => {
    const c = createClock(720);
    tickClock(c, 100, 10);
    expect(c.t).toBe(720);
    expect(c.done).toBe(true);
    const real = c.real;
    tickClock(c, 5, 10);
    expect(c.real).toBe(real);
  });
});

describe('wod: timeScale 설정', () => {
  it('기본은 1 이고 모르는 값은 1 로 고친다', () => {
    expect(createWod().timeScale).toBe(1);
    expect(createWod({ timeScale: 10 }).timeScale).toBe(10);
    expect(createWod({ timeScale: 7 }).timeScale).toBe(1);
  });

  it('ready 에서는 바꾸고 run 에서는 못 바꾼다', () => {
    const w = createWod();
    expect(setWodTimeScale(w, 5)).toBe(true);
    expect(w.timeScale).toBe(5);
    startWod(w);
    expect(setWodTimeScale(w, 30)).toBe(false);
    expect(w.timeScale).toBe(5);
  });

  it('끝난 판에서도 바꾼다', () => {
    const w = createWod({ timeScale: 30 });
    startWod(w);
    runBot(w, 40);
    expect(w.phase).toBe('done');
    expect(setWodTimeScale(w, 1)).toBe(true);
  });

  it('처음부터 다시(reset)와 WOD 바꾸기도 배속을 지킨다', () => {
    const w = createWod({ timeScale: 10 });
    resetWod(w);
    expect(w.timeScale).toBe(10);
    setWodDef(w, 'amrap12');
    expect(w.timeScale).toBe(10);
  });

  it('배속을 바꾸면 로잉 코어의 목표 거리도 바뀐다', () => {
    const w = createWod();
    expect(w.row.targetM).toBe(200);
    setWodTimeScale(w, 5);
    expect(w.row.targetM).toBe(40);
    setWodTimeScale(w, 1);
    expect(w.row.targetM).toBe(200);
  });
});

describe('wod: 시간 압축 시계', () => {
  it('5 배속 한 걸음은 시계를 5 배 보내고 real 은 그대로 보낸다', () => {
    const w = createWod({ timeScale: 5 });
    startWod(w);
    stepWod(w, false, DT);
    expect(w.clock.t).toBeCloseTo(DT * 5, 12);
    expect(w.clock.real).toBeCloseTo(DT, 12);
  });

  it.each([
    [5, 144],
    [10, 72],
    [30, 24],
  ])('%i 배속 12분 판은 실제 %i 초에 끝난다', (n, realSec) => {
    const w = createWod({ timeScale: n });
    startWod(w);
    let steps = 0;
    while (w.phase !== 'done' && steps < 60 * 400) {
      stepWod(w, false, DT);
      steps += 1;
    }
    expect(w.phase).toBe('done');
    expect(steps * DT).toBeGreaterThanOrEqual(realSec - 0.1);
    expect(steps * DT).toBeLessThanOrEqual(realSec + 0.1);
  });

  it('1 배속은 기존과 똑같이 720 초다', () => {
    const w = createWod();
    startWod(w);
    let steps = 0;
    while (w.phase !== 'done' && steps < 60 * 800) {
      stepWod(w, false, DT);
      steps += 1;
    }
    expect(Math.abs(steps * DT - 720)).toBeLessThan(0.1);
  });

  it('연습은 압축하지 않는다(실제 시간 그대로)', () => {
    const w = createWod({ timeScale: 30 });
    startPractice(w, 'deadlift');
    for (let i = 0; i < 60; i += 1) stepWod(w, false, DT);
    expect(w.clock.t).toBeCloseTo(1, 9);
    expect(w.clock.real).toBeCloseTo(1, 9);
  });

  it('이동(운동 사이)은 게임 시간으로 가서 실제로는 0.8 / 배속 초다', () => {
    const w = createWod({ timeScale: 5 });
    startWod(w);
    w.trans = { left: 0.8, next: 'burpee' };
    stepWod(w, false, DT);
    expect(w.trans.left).toBeCloseTo(0.8 - DT * 5, 9);
  });
});

describe('wod: 압축 판의 렙과 피로', () => {
  function firstRep(timeScale) {
    const w = createWod({ timeScale });
    startWod(w);
    const bot = createBeatBot('exact', { seed: 1 });
    let guard = 0;
    while (w.reps.deadlift === 0 && guard < 60 * 20) {
      stepWod(w, bot.think(w), DT);
      guard += 1;
    }
    return w;
  }
  const total = (w) => Object.values(w.st.fatigue).reduce((a, b) => a + b, 0);

  it('5 배속에서 데드리프트 한 번은 5 렙, 5 점이다', () => {
    const w = firstRep(5);
    expect(w.reps.deadlift).toBe(5);
    expect(w.points).toBe(5);
    expect(progressOf(w).done).toBe(5);
    expect(progressOf(w).target).toBe(10);
  });

  it('5 배속에서 한 번의 피로는 1 배속의 약 5 배다', () => {
    const one = total(firstRep(1));
    const five = total(firstRep(5));
    expect(five).toBeGreaterThan(one * 4);
    expect(five).toBeLessThan(one * 6);
  });

  it('5 배속에서 데드리프트 2 번이면 10 렙이고 버피로 넘어간다', () => {
    const w = createWod({ timeScale: 5 });
    startWod(w);
    const bot = createBeatBot('exact', { seed: 1 });
    let guard = 0;
    while (w.ex === 'deadlift' && guard < 60 * 60) {
      stepWod(w, bot.think(w), DT);
      guard += 1;
    }
    expect(w.ex).not.toBe('deadlift');
    expect(w.reps.deadlift).toBe(10);
    expect(w.dl.reps).toBe(2); // 코어는 실제로 2 번만 했다
  });

  it('30 배속에서는 한 번이 목표 전체(10 렙)다', () => {
    const w = firstRep(30);
    expect(w.reps.deadlift).toBe(10);
    expect(w.dl.reps).toBe(1);
  });

  it('1 배속은 기존과 같다(한 번에 1 렙)', () => {
    const w = firstRep(1);
    expect(w.reps.deadlift).toBe(1);
    expect(w.points).toBe(1);
  });

  it('로잉은 실제 거리 x 비율을 점수로 센다(5 배속: 40m 가 200m)', () => {
    const w = createWod({ timeScale: 5 });
    startWod(w);
    selectExercise(w, 'rowing');
    w.row.distance = 20; // 실제로 20m 를 저었다 = 100 게임 m = 10 점
    stepWod(w, false, DT);
    expect(w.points).toBe(10);
  });

  it('진행 표시는 게임 거리로 보인다(로잉 5 배속)', () => {
    const w = createWod({ timeScale: 5 });
    startWod(w);
    selectExercise(w, 'rowing');
    w.row.distance = 20;
    expect(progressOf(w)).toMatchObject({ done: 100, target: 200, unit: 'm' });
  });

  it('압축 판 12분을 봇이 끝까지 돌리면 점수가 나고 끝난다', () => {
    const w = createWod({ timeScale: 5 });
    startWod(w);
    runBot(w, 160);
    expect(w.phase).toBe('done');
    expect(wodScore(w).points).toBeGreaterThan(40);
  });
});

describe('wod: 입력 판정과 동작은 실제 시간 그대로', () => {
  it('조작 S 의 막대는 배속과 상관없이 같은 실제 시간에 같은 만큼 찬다', () => {
    const fillAfter = (n) => {
      const w = createWod({ timeScale: n });
      startWod(w);
      for (let i = 0; i < 24; i += 1) stepWod(w, false, DT); // 0.4 초
      return w.cmd.fill;
    };
    expect(fillAfter(30)).toBeCloseTo(fillAfter(1), 9);
    expect(fillAfter(1)).toBeGreaterThan(0.2);
  });

  it('코어의 동작 속도는 배속으로 빨라지지 않는다(같은 실제 시간에 거의 같은 progress)', () => {
    // 박자를 맞춰 동작이 처음 올라가기 시작한 걸음부터 extra 걸음 뒤의 progress
    const progAfter = (n, extra) => {
      const w = createWod({ timeScale: n });
      startWod(w);
      const bot = createBeatBot('exact', { seed: 1 });
      let guard = 0;
      while (w.dl.progress === 0 && guard < 60 * 10) {
        stepWod(w, bot.think(w), DT);
        guard += 1;
      }
      for (let i = 0; i < extra; i += 1) stepWod(w, bot.think(w), DT);
      return w.dl.progress;
    };
    // 처음 올라간 걸음은 체력이 아직 닳기 전이라 똑같다
    expect(progAfter(10, 0)).toBeGreaterThan(0);
    expect(progAfter(10, 0)).toBeCloseTo(progAfter(1, 0), 9);
    // 0.5 초 뒤에는 압축 판이 체력을 더 빨리 쓴 만큼만(1~2%) 느리다. 10 배 빨라지지는 않는다
    const one = progAfter(1, 30);
    const ten = progAfter(10, 30);
    expect(ten).toBeLessThanOrEqual(one);
    expect(ten).toBeGreaterThan(one * 0.97);
  });
});
