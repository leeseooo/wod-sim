import { describe, expect, it } from 'vitest';
import { sampleKeys, sampleKeysEased, smootherstep, softMax } from './curve.js';

const KEYS = [
  { p: 0, a: 0, b: 10 },
  { p: 0.3, a: 2, b: 10 },
  { p: 0.7, a: 8, b: 4 },
  { p: 1, a: 10, b: 0 },
];

describe('smootherstep', () => {
  it('처음과 끝은 0 과 1 이고 가운데는 0.5 다', () => {
    expect(smootherstep(0)).toBe(0);
    expect(smootherstep(1)).toBe(1);
    expect(smootherstep(0.5)).toBeCloseTo(0.5, 12);
  });

  it('범위 밖은 끝값으로 막는다', () => {
    expect(smootherstep(-3)).toBe(0);
    expect(smootherstep(4)).toBe(1);
  });

  it('처음과 끝에서 속도와 가속이 모두 0 이다', () => {
    const h = 1e-4;
    const v = (t) => (smootherstep(t + h) - smootherstep(t - h)) / (2 * h);
    expect(v(0.0005)).toBeLessThan(1e-4);
    expect(v(0.9995)).toBeLessThan(1e-4);
    const a = (t) => (smootherstep(t + h) - 2 * smootherstep(t) + smootherstep(t - h)) / (h * h);
    expect(Math.abs(a(0))).toBeLessThan(0.01);
    expect(Math.abs(a(1))).toBeLessThan(0.01);
  });
});

describe('sampleKeys', () => {
  it('키가 있는 자리에서는 그 값을 그대로 돌려준다', () => {
    for (const k of KEYS) {
      const s = sampleKeys(KEYS, k.p);
      expect(s.a).toBeCloseTo(k.a, 9);
      expect(s.b).toBeCloseTo(k.b, 9);
    }
  });

  it('범위 밖의 p 는 처음과 끝으로 막는다', () => {
    expect(sampleKeys(KEYS, -1).a).toBeCloseTo(0, 9);
    expect(sampleKeys(KEYS, 2).a).toBeCloseTo(10, 9);
  });
});

describe('sampleKeysEased', () => {
  it('키가 있는 자리에서는 그 값을 정확히 지난다', () => {
    for (const k of KEYS) {
      const s = sampleKeysEased(KEYS, k.p);
      expect(s.a).toBeCloseTo(k.a, 9);
      expect(s.b).toBeCloseTo(k.b, 9);
    }
  });

  it('범위 밖의 p 는 처음과 끝으로 막고 p 는 막은 값을 돌려준다', () => {
    expect(sampleKeysEased(KEYS, -1).a).toBeCloseTo(0, 9);
    expect(sampleKeysEased(KEYS, 2).a).toBeCloseTo(10, 9);
    expect(sampleKeysEased(KEYS, 2).p).toBe(1);
  });

  it('키 두 개짜리 단계는 시작에서 끝까지 곧게 가는 최소 저크 동작이다', () => {
    const two = [
      { p: 0, x: 1 },
      { p: 1, x: 5 },
    ];
    for (const p of [0.1, 0.25, 0.5, 0.8]) {
      expect(sampleKeysEased(two, p).x).toBeCloseTo(1 + 4 * smootherstep(p), 6);
    }
  });

  it('처음과 끝에서 속도와 가속이 0 이라 단계가 바뀌어도 가속이 튀지 않는다', () => {
    const h = 1e-3;
    const f = (p) => sampleKeysEased(KEYS, p).a;
    const v0 = (f(h) - f(0)) / h;
    const v1 = (f(1) - f(1 - h)) / h;
    expect(Math.abs(v0)).toBeLessThan(1e-3);
    expect(Math.abs(v1)).toBeLessThan(1e-3);
    // 아주 가까운 두 점의 값 차이는 작아야 한다(처음에 확 움직이지 않는다)
    expect(Math.abs(f(0.01) - f(0))).toBeLessThan(0.01);
    expect(Math.abs(f(1) - f(0.99))).toBeLessThan(0.01);
  });

  it('값이 키 사이 범위를 넘치지 않는다(단조인 필드)', () => {
    let last = -Infinity;
    for (let i = 0; i <= 200; i += 1) {
      const a = sampleKeysEased(KEYS, i / 200).a;
      expect(a).toBeGreaterThanOrEqual(last - 1e-9);
      expect(a).toBeGreaterThanOrEqual(-1e-9);
      expect(a).toBeLessThanOrEqual(10 + 1e-9);
      last = a;
    }
  });

  it('가운데 키에서 멈추지 않는다(키 사이 값이 키 값 위에서 속도가 이어진다)', () => {
    const h = 1e-3;
    const f = (p) => sampleKeysEased(KEYS, p).a;
    const before = (f(0.3) - f(0.3 - h)) / h;
    const after = (f(0.3 + h) - f(0.3)) / h;
    expect(before).toBeGreaterThan(0.5);
    expect(after).toBeGreaterThan(0.5);
    expect(Math.abs(before - after) / Math.max(before, after)).toBeLessThan(0.2);
  });

  it('같은 키로 여러 번 불러도 같은 값이 나온다(캐시가 값을 바꾸지 않는다)', () => {
    const first = sampleKeysEased(KEYS, 0.42).a;
    for (let i = 0; i < 3; i += 1) expect(sampleKeysEased(KEYS, 0.42).a).toBe(first);
  });

  it('키 배열을 바꾸지 않는다', () => {
    const copy = KEYS.map((k) => ({ ...k }));
    sampleKeysEased(KEYS, 0.5);
    expect(KEYS).toEqual(copy);
  });
});

describe('softMax', () => {
  it('항상 두 값 중 큰 쪽 이상이라 어느 쪽도 파고들지 않는다', () => {
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [-3, 2], [0.01, 0.012], [5, 5.001]]) {
      expect(softMax(a, b, 0.02)).toBeGreaterThanOrEqual(Math.max(a, b) - 1e-12);
    }
  });

  it('두 값이 같을 때만 round 의 절반만큼 크고 많이 벌어지면 max 와 거의 같다', () => {
    expect(softMax(1, 1, 0.02)).toBeCloseTo(1.01, 9);
    expect(softMax(1, 0, 0.02)).toBeCloseTo(1, 3);
    expect(softMax(0, 1, 0.02)).toBeCloseTo(1, 3);
  });

  it('a 와 b 를 바꿔도 같다', () => {
    expect(softMax(0.3, 0.7, 0.05)).toBe(softMax(0.7, 0.3, 0.05));
  });

  it('round 가 0 이거나 잘못된 값이면 그냥 max 다', () => {
    expect(softMax(2, 3, 0)).toBe(3);
    expect(softMax(2, 3, -1)).toBe(3);
    expect(softMax(2, 3, Number.NaN)).toBe(3);
  });

  it('두 직선이 엇갈리는 곳에서도 기울기가 한 번에 꺾이지 않는다', () => {
    // max 는 x=0 에서 기울기가 0 에서 2 로 튄다. softMax 는 한 걸음 사이 기울기 변화가 훨씬 작다.
    const f = (x, round) => softMax(0, 2 * x, round);
    const slope = (x, round) => (f(x + 1e-4, round) - f(x - 1e-4, round)) / 2e-4;
    const hard = Math.abs(slope(0.002, 0) - slope(-0.002, 0));
    const soft = Math.abs(slope(0.002, 0.02) - slope(-0.002, 0.02));
    expect(hard).toBeCloseTo(2, 3);
    expect(soft).toBeLessThan(hard / 5);
  });
});
