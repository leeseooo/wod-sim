import { describe, expect, it } from 'vitest';
import {
  createFollower,
  createTrail,
  followTo,
  pushTrail,
  resetTrail,
  snapFollower,
  SMOOTH_TIME,
  trailAt,
} from './pose-smooth.js';

const DT = 1 / 60;

// 목표가 t0 까지 a 에 있다가 그 뒤 속도 v 로 움직인다(락아웃 후 내림처럼 속도가 계단으로 바뀐다)
function run(frames, targetAt) {
  const f = createFollower();
  const out = [];
  for (let i = 0; i < frames; i += 1) out.push(followTo(f, targetAt(i * DT), i * DT));
  return out;
}

describe('followTo', () => {
  it('처음 부르면 목표 값으로 바로 맞춘다', () => {
    const f = createFollower();
    expect(followTo(f, 0.7, 5)).toBe(0.7);
  });

  it('목표가 멈춰 있으면 그 값에서 가만히 있다', () => {
    const out = run(60, () => 0.4);
    for (const v of out) expect(v).toBeCloseTo(0.4, 10);
  });

  it('목표가 일정 속도로 가면 같은 속도로 따라간다(늦기만 한다)', () => {
    const v = 0.9;
    const out = run(120, (t) => v * t * 0.5);
    const late = SMOOTH_TIME * v * 0.5;
    const last = out[out.length - 1];
    const target = v * 0.5 * (119 * DT);
    expect(target - last).toBeGreaterThan(0);
    expect(target - last).toBeCloseTo(late, 2);
  });

  it('락아웃에서 속도가 갑자기 0 이 되어도 한 프레임에 멈추지 않는다', () => {
    // 1.5 초 동안 초당 0.65 로 오르다 0.98 에서 멈춘다
    const out = run(240, (t) => Math.min(0.98, 0.65 * t));
    const stopAt = Math.ceil(0.98 / 0.65 / DT);
    const step = (i) => out[i + 1] - out[i];
    // 멈춘 직후 한 프레임에 남은 속도가 멈추기 직전의 절반 넘게 남는다
    expect(step(stopAt + 1)).toBeGreaterThan(step(stopAt - 5) * 0.5);
    // 가속(2차 차분)도 한 프레임에 목표 속도 변화 전체가 걸리지 않는다
    const accel = (i) => Math.abs(out[i + 2] - 2 * out[i + 1] + out[i]);
    let worst = 0;
    for (let i = 0; i < out.length - 2; i += 1) worst = Math.max(worst, accel(i));
    expect(worst).toBeLessThan(0.65 * DT * 0.25);
    // 끝에는 목표에 닿는다
    expect(out[out.length - 1]).toBeCloseTo(0.98, 3);
  });

  it('가속의 변화(3차 차분)가 코어가 그대로 그릴 때보다 훨씬 작다', () => {
    const target = (t) => (t < 1 ? 0.9 * t : 0.9 - 1.25 * (t - 1)); // 오르다 한 프레임 만에 내림으로 바뀐다
    const raw = [];
    const sm = run(150, target);
    for (let i = 0; i < 150; i += 1) raw.push(target(i * DT));
    const jerk = (a) => {
      let w = 0;
      for (let i = 0; i < a.length - 3; i += 1)
        w = Math.max(w, Math.abs(a[i + 3] - 3 * a[i + 2] + 3 * a[i + 1] - a[i]));
      return w;
    };
    expect(jerk(sm)).toBeLessThan(jerk(raw) * 0.3);
  });

  it('시계가 거꾸로 가면(새 판) 바로 맞춘다', () => {
    const f = createFollower();
    followTo(f, 0.9, 10);
    followTo(f, 0.9, 10 + DT);
    expect(followTo(f, 0, 0)).toBe(0);
    expect(f.v).toBe(0);
  });

  it('시계가 멈추면(일시정지) 값을 그대로 둔다', () => {
    const f = createFollower();
    followTo(f, 0, 1);
    const a = followTo(f, 0.3, 1 + DT);
    expect(followTo(f, 0.3, 1 + DT)).toBe(a);
    expect(followTo(f, 0.3, 1 + DT)).toBe(a);
  });

  it('목표가 크게 벌어지면 텔레포트로 보고 바로 맞춘다', () => {
    const f = createFollower();
    followTo(f, 0, 1);
    expect(followTo(f, 0.8, 1 + DT)).toBe(0.8);
  });

  it('snapFollower 는 값을 정하고 다음 부름에서도 그 값을 따라간다', () => {
    const f = createFollower();
    followTo(f, 0, 1);
    snapFollower(f, 0.5);
    expect(f.x).toBe(0.5);
    expect(followTo(f, 0.5, 2)).toBe(0.5);
  });

  it('프레임이 길게 늦어도 값이 넘치거나 터지지 않는다', () => {
    const f = createFollower();
    followTo(f, 0, 0);
    followTo(f, 0.3, DT);
    const v = followTo(f, 0.35, DT + 0.25);
    expect(Number.isFinite(v)).toBe(true);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(0.36);
  });
});

describe('자취(trail)', () => {
  it('두 점 사이를 곧게 잇고, 앞뒤 바깥은 끝 값을 준다', () => {
    const tr = createTrail();
    expect(trailAt(tr, 1, 0.42)).toBe(0.42);
    pushTrail(tr, 1, 0.2);
    pushTrail(tr, 1.1, 0.4);
    pushTrail(tr, 1.2, 0.3);
    expect(trailAt(tr, 1.05)).toBeCloseTo(0.3, 12);
    expect(trailAt(tr, 1.15)).toBeCloseTo(0.35, 12);
    expect(trailAt(tr, 1.1)).toBe(0.4);
    expect(trailAt(tr, 0.5)).toBe(0.2);
    expect(trailAt(tr, 2)).toBe(0.3);
  });

  it('같은 시각은 값만 바꾸고, 시계가 거꾸로 가면(새 판) 지난 자취를 버린다', () => {
    const tr = createTrail();
    pushTrail(tr, 1, 0.2);
    pushTrail(tr, 1, 0.5);
    expect(tr.t).toEqual([1]);
    expect(trailAt(tr, 0.9)).toBe(0.5);
    pushTrail(tr, 0.1, 0);
    expect(tr.t).toEqual([0.1]);
    resetTrail(tr);
    expect(trailAt(tr, 0.1, 0.7)).toBe(0.7);
  });

  it('1초보다 오래된 점은 버리되, 1초 전 값은 꺼낼 수 있게 남긴다', () => {
    const tr = createTrail();
    for (let i = 0; i <= 600; i += 1) pushTrail(tr, i / 60, i / 600);
    expect(tr.t.length).toBeLessThan(70);
    expect(trailAt(tr, 9)).toBeCloseTo(0.9, 9);
  });
});

