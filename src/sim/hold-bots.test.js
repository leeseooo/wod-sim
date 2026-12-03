import { describe, expect, it } from 'vitest';
import { compareHold, createHoldBot, practiceHold, simulateHold } from './hold-bots.js';

const SEEDS = [1, 2, 3];

describe('hold-bots: 시드 고정', () => {
  it('같은 봇과 시드는 같은 점수를 낸다', () => {
    expect(simulateHold({ bot: 'human', seed: 2 }).points).toBe(simulateHold({ bot: 'human', seed: 2 }).points);
  });

  it('새로 누른 키(keys)는 지난 걸음에 없던 것만 담는다', () => {
    const bot = createHoldBot('mash', { seed: 1 });
    const w = { mode: 'C2', ex: 'deadlift', phase: 'run', trans: null, clock: { t: 0 }, cmd: {} };
    const pressed = [];
    for (let i = 0; i < 12; i += 1) {
      bot.think(w);
      pressed.push(bot.keys.length);
      expect(bot.held.length).toBeGreaterThanOrEqual(bot.keys.length);
    }
    expect(pressed.filter((n) => n > 0).length).toBe(3); // 4 걸음마다 한 번 톡
  });
});

describe('hold-bots: 12분 WOD 기준선 v1', () => {
  const r = compareHold({ seeds: SEEDS });

  it('정확한 봇은 세 운동을 다 돌고 판정은 모두 PERFECT 다', () => {
    expect(r.exact.reps.deadlift).toBeGreaterThan(0);
    expect(r.exact.reps.burpee).toBeGreaterThan(0);
    expect(r.exact.reps.rowM).toBeGreaterThan(0);
    expect(r.exact.form).toBe(100);
    expect(r.exact.noReps).toBe(0);
  });

  it('사람 봇은 정확한 봇의 95% 이상을 낸다', () => {
    expect(r.human.points).toBeGreaterThanOrEqual(r.exact.points * 0.95);
  });

  it('늘 늦는 봇은 정확한 봇보다 낮되 완주는 한다', () => {
    expect(r.late.points).toBeLessThan(r.exact.points);
    expect(r.late.points).toBeGreaterThanOrEqual(r.exact.points * 0.8);
    expect(r.late.form).toBeLessThan(r.human.form);
  });

  it('연타 봇과 무작위 봇은 점수를 못 낸다(정확한 봇의 절반 이하)', () => {
    expect(r.mash.points).toBeLessThanOrEqual(r.exact.points * 0.5);
    expect(r.random.points).toBeLessThanOrEqual(r.exact.points * 0.5);
  });
});

describe('hold-bots: 연습 한 운동씩', () => {
  for (const ex of ['deadlift', 'burpee', 'rowing']) {
    it(`${ex}: 정확한 봇은 렙을 쌓고 연타 봇은 못 쌓는다`, () => {
      const exact = practiceHold({ bot: 'exact', ex, sec: 40 });
      const mash = practiceHold({ bot: 'mash', ex, sec: 40 });
      expect(exact.reps).toBeGreaterThan(0);
      expect(mash.reps).toBe(0);
    });
  }
});
