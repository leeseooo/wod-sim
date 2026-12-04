import { describe, expect, it } from 'vitest';
import { TIME_SCALES } from '../data/timescale.js';
import {
  nextTimeScale,
  repPlan,
  repWeightAt,
  rewardMulOf,
  rowPlan,
  sanitizeTimeScale,
  timeScaleLabel,
} from './timescale.js';

describe('timescale: 배속 값', () => {
  it('배속은 1, 5, 10, 30 이다', () => {
    expect([...TIME_SCALES]).toEqual([1, 5, 10, 30]);
  });

  it('모르는 값은 1(실시간)로 고친다', () => {
    expect(sanitizeTimeScale(10)).toBe(10);
    for (const bad of [0, 2, -5, 1e9, '5', null, undefined, NaN]) expect(sanitizeTimeScale(bad)).toBe(1);
  });

  it('다음 배속은 1, 5, 10, 30 을 돌아 1 로 온다', () => {
    expect(nextTimeScale(1)).toBe(5);
    expect(nextTimeScale(5)).toBe(10);
    expect(nextTimeScale(10)).toBe(30);
    expect(nextTimeScale(30)).toBe(1);
    expect(nextTimeScale('x')).toBe(5);
  });

  it('이름 글', () => {
    expect(timeScaleLabel(1)).toBe('실시간');
    expect(timeScaleLabel(5)).toBe('5배속');
    expect(timeScaleLabel(30)).toBe('30배속');
  });
});

describe('timescale: 횟수 운동의 묶음(repPlan)', () => {
  it('1 배속은 한 번이 한 번이다', () => {
    expect(repPlan(10, 1)).toEqual({ k: 1, phys: 10, last: 1 });
  });

  it('5 배속에서 10 렙은 5 렙짜리 2 번이다', () => {
    expect(repPlan(10, 5)).toEqual({ k: 5, phys: 2, last: 5 });
  });

  it('나누어떨어지지 않으면 마지막이 나머지를 진다', () => {
    expect(repPlan(12, 5)).toEqual({ k: 5, phys: 3, last: 2 });
  });

  it('목표보다 큰 배속은 한 번이 목표 전체다(30 배속, 10 렙)', () => {
    expect(repPlan(10, 30)).toEqual({ k: 10, phys: 1, last: 10 });
  });

  it('묶음의 합은 언제나 목표와 같다', () => {
    for (const target of [1, 3, 7, 10, 15, 21, 50]) {
      for (const scale of TIME_SCALES) {
        const p = repPlan(target, scale);
        let sum = 0;
        for (let n = 1; n <= p.phys; n += 1) sum += repWeightAt(p, n);
        expect(sum).toBe(target);
      }
    }
  });

  it('repWeightAt 은 마지막 번만 나머지를 준다', () => {
    const p = repPlan(12, 5);
    expect([1, 2, 3].map((n) => repWeightAt(p, n))).toEqual([5, 5, 2]);
  });
});

describe('timescale: 로잉 묶음(rowPlan)', () => {
  it('1 배속은 200m 를 그대로 젓는다', () => {
    expect(rowPlan(200, 1)).toEqual({ physM: 200, ratio: 1 });
  });

  it('5 배속은 40m, 한 걸음이 5m 가 된다', () => {
    expect(rowPlan(200, 5)).toEqual({ physM: 40, ratio: 5 });
  });

  it('30 배속은 바닥(10m)에서 멈춘다. 스트로크가 한두 번은 있어야 한다', () => {
    const p = rowPlan(200, 30);
    expect(p.physM).toBe(10);
    expect(p.ratio).toBe(20);
  });

  it('목표 자체가 바닥보다 짧으면 그 목표를 그대로 젓는다', () => {
    expect(rowPlan(8, 30)).toEqual({ physM: 8, ratio: 1 });
  });

  it('실제 거리 x 비율은 언제나 목표다', () => {
    for (const scale of TIME_SCALES) {
      const p = rowPlan(200, scale);
      expect(p.physM * p.ratio).toBeCloseTo(200, 9);
    }
  });
});

describe('timescale: 보상 배율', () => {
  it('실시간은 1, 압축은 1 보다 작고 배속이 빠를수록 작다', () => {
    expect(rewardMulOf(1)).toBe(1);
    expect(rewardMulOf(5)).toBeLessThan(1);
    expect(rewardMulOf(10)).toBeLessThan(rewardMulOf(5));
    expect(rewardMulOf(30)).toBeLessThan(rewardMulOf(10));
    expect(rewardMulOf(30)).toBeGreaterThan(0);
  });

  it('모르는 값은 1 이다', () => {
    expect(rewardMulOf(undefined)).toBe(1);
    expect(rewardMulOf(7)).toBe(1);
  });
});
