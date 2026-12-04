import { describe, expect, it } from 'vitest';
import { simulateBeat } from './beat-bots.js';

// 시간 압축(STEP 21-2): 같은 12분 WOD 를 배속으로 돌린다. 게임 시계는 720초까지 가고, 실제로 흐른 시간은 배속만큼 짧다.
// 기준선 v1.2: 배속 1 은 지금까지와 한 점도 다르지 않다.
// 조작이 S 하나로 줄면서(STEP 21-4) 옛 A, C2 봇 테스트는 같은 뜻의 S 봇 테스트로 옮겼다(exact 는 옛 pace, mash 는 옛 spam).

describe('봇 시간 압축: 조작 S', () => {
  it('배속을 안 주면 1 이고, 실제 시간과 게임 시간이 같다', () => {
    const r = simulateBeat({ bot: 'exact', seed: 1 });
    expect(r.timeScale).toBe(1);
    expect(r.real).toBeCloseTo(r.t, 1); // 시계는 상한에서 멈추고 실제 시간은 마지막 한 걸음을 더 센다
  });

  it('배속 1 을 직접 줘도 안 줬을 때와 한 점도 다르지 않다', () => {
    const a = simulateBeat({ bot: 'human', seed: 2 });
    const b = simulateBeat({ bot: 'human', seed: 2, timeScale: 1 });
    expect(b.points).toBe(a.points);
    expect(b.timeScale).toBe(1);
  });

  it('5배속은 게임 시계가 720초, 실제로는 144초 걸린다', () => {
    const r = simulateBeat({ bot: 'exact', seed: 1, timeScale: 5 });
    expect(r.timeScale).toBe(5);
    expect(r.t).toBeCloseTo(720, 0);
    expect(r.real).toBeGreaterThan(143);
    expect(r.real).toBeLessThan(148);
    expect(r.points).toBeGreaterThan(0);
  });

  it('10배속은 실제로 72초쯤 걸린다', () => {
    const r = simulateBeat({ bot: 'exact', seed: 1, timeScale: 10 });
    expect(r.timeScale).toBe(10);
    expect(r.real).toBeGreaterThan(71);
    expect(r.real).toBeLessThan(75);
    expect(r.points).toBeGreaterThan(0);
  });

  it('배속이 클수록 실제 시간당 점수(실제 1분에 얼마나 버나)가 오른다', () => {
    const perMin = (ts) => {
      const r = simulateBeat({ bot: 'exact', seed: 1, timeScale: ts });
      return r.points / (r.real / 60);
    };
    expect(perMin(5)).toBeGreaterThan(perMin(1));
    expect(perMin(10)).toBeGreaterThan(perMin(5));
  });

  it('배속이 있어도 연타 봇은 정확한 봇보다 못하다', () => {
    for (const ts of [5, 10, 30]) {
      expect(simulateBeat({ bot: 'mash', seed: 1, timeScale: ts }).points).toBeLessThanOrEqual(
        simulateBeat({ bot: 'exact', seed: 1, timeScale: ts }).points,
      );
    }
  });

  it('보상을 계산할 수 있게 결과에 라운드 수가 있다', () => {
    expect(Number.isInteger(simulateBeat({ bot: 'exact', seed: 1 }).rounds)).toBe(true);
  });
});
