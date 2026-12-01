import { describe, expect, it } from 'vitest';
import { bodyAt } from '../core/rowing.js';
import {
  ELBOW_BACK_KEYS,
  ELBOW_OUT_KEYS,
  ELBOW_UP_KEYS,
  HIP,
  KNEE_OUT_KEYS,
  LEAN_KEYS,
  ROWING,
  rowingTargets,
  sampleCurve,
} from '../data/poses/rowing.js';

const STEPS = 400;
const RAD = Math.PI / 180;

// pos 0..1 을 촘촘히 훑으며 코어 입력(legs, body, arms)으로 목표를 만든다
function sweep() {
  const out = [];
  for (let i = 0; i <= STEPS; i += 1) {
    const pos = i / STEPS;
    out.push({ pos, t: rowingTargets(bodyAt(pos)) });
  }
  return out;
}

// 목표를 숫자 한 줄로 편다(연속성 검사용)
const flat = (t) => [
  t.seatS,
  t.hip.y,
  t.hip.z,
  t.lean,
  t.kneeOut,
  t.elbowPole.out,
  t.elbowPole.up,
  t.elbowPole.back,
  t.handle.y,
  t.handle.z,
];

describe('로잉 포즈 표', () => {
  it('캐치에서 좌석은 1.24, 피니시에서는 0.74 이다', () => {
    expect(rowingTargets(bodyAt(0)).seatS).toBeCloseTo(1.24, 6);
    expect(rowingTargets(bodyAt(1)).seatS).toBeCloseTo(0.74, 6);
  });

  it('좌석 위치는 레일 범위 0.74 ~ 1.24 를 벗어나지 않는다', () => {
    for (const { t } of sweep()) {
      expect(t.seatS).toBeGreaterThanOrEqual(0.74 - 1e-9);
      expect(t.seatS).toBeLessThanOrEqual(1.24 + 1e-9);
    }
  });

  it('좌석은 드라이브에서 줄기만 하고 회복에서 늘기만 한다', () => {
    const rows = sweep();
    for (let i = 1; i < rows.length; i += 1) {
      expect(rows[i].t.seatS).toBeLessThanOrEqual(rows[i - 1].t.seatS + 1e-9);
    }
  });

  it('표의 값은 허용 범위 안에 있다', () => {
    for (const { t } of sweep()) {
      expect(t.hip.y).toBeGreaterThan(ROWING.seatTop);
      expect(t.hip.y).toBeLessThan(ROWING.seatTop + 0.2);
      expect(t.hip.z).toBeCloseTo(t.seatS + HIP.forward, 9);
      expect(t.handle.y).toBeGreaterThanOrEqual(0.45);
      expect(t.handle.y).toBeLessThanOrEqual(0.8);
      expect(t.handle.z).toBeGreaterThanOrEqual(0.9);
      expect(t.handle.z).toBeLessThanOrEqual(1.9);
      expect(Math.abs(t.kneeOut)).toBeLessThanOrEqual(0.5);
      for (const k of Object.values(t.elbowPole)) expect(Math.abs(k)).toBeLessThanOrEqual(1);
    }
  });

  it('몸통 각도는 앞 35도, 뒤 35도를 넘지 않는다', () => {
    for (const { t } of sweep()) {
      expect(t.lean).toBeLessThanOrEqual(35);
      expect(t.lean).toBeGreaterThanOrEqual(-35);
    }
    for (const [, deg] of LEAN_KEYS) expect(Math.abs(deg)).toBeLessThanOrEqual(35);
  });

  it('캐치는 앞으로 숙이고 피니시는 뒤로 젖힌다', () => {
    expect(rowingTargets(bodyAt(0)).lean).toBeGreaterThan(15);
    expect(rowingTargets(bodyAt(1)).lean).toBeLessThan(-10);
  });

  it('캐치 손 위치는 rowing.md 의 값과 5cm 안에서 맞다', () => {
    const h = rowingTargets(bodyAt(0)).handle;
    expect(Math.abs(h.z - 1.85)).toBeLessThan(0.05);
    expect(Math.abs(h.y - 0.5)).toBeLessThan(0.05);
  });

  it('피니시 손 위치는 rowing.md 의 값과 5cm 안에서 맞다', () => {
    const h = rowingTargets(bodyAt(1)).handle;
    expect(Math.abs(h.z - 0.95)).toBeLessThan(0.05);
    expect(Math.abs(h.y - 0.74)).toBeLessThan(0.05);
  });

  it('손잡이는 드라이브에서 플라이휠에서 멀어지기만 한다', () => {
    const rows = sweep();
    for (let i = 1; i < rows.length; i += 1) {
      expect(rows[i].t.handle.z).toBeLessThanOrEqual(rows[i - 1].t.handle.z + 1e-9);
    }
  });

  it('손잡이 이동 거리의 몫을 합치면 캐치에서 피니시까지와 같다', () => {
    const T = ROWING.handleTravel;
    const total = T.legs + T.body + T.arms;
    expect(total).toBeCloseTo(ROWING.handleCatch.z - ROWING.handleFinish.z, 6);
  });

  it('단계가 이어지는 곳에서 목표가 튀지 않는다', () => {
    const rows = sweep();
    // 한 걸음(1/400)에 움직일 수 있는 최대치. 각도는 도, 나머지는 m 나 무차원
    const cap = [0.01, 0.005, 0.01, 0.6, 0.01, 0.01, 0.04, 0.02, 0.01, 0.01];
    for (let i = 1; i < rows.length; i += 1) {
      const a = flat(rows[i - 1].t);
      const b = flat(rows[i].t);
      for (let k = 0; k < a.length; k += 1) {
        expect(Math.abs(b[k] - a[k]), `pos ${rows[i].pos} 칸 ${k}`).toBeLessThanOrEqual(cap[k]);
      }
    }
  });

  it('곡선은 키 값에서 정확히 맞고 범위 밖은 끝값으로 막는다', () => {
    for (const keys of [LEAN_KEYS, KNEE_OUT_KEYS, ELBOW_OUT_KEYS, ELBOW_UP_KEYS, ELBOW_BACK_KEYS]) {
      for (const [x, y] of keys) expect(sampleCurve(keys, x)).toBeCloseTo(y, 9);
      expect(sampleCurve(keys, -5)).toBeCloseTo(keys[0][1], 9);
      expect(sampleCurve(keys, 5)).toBeCloseTo(keys[keys.length - 1][1], 9);
    }
  });

  it('어깨에서 손잡이까지 거리가 팔 길이 안이다(순방향 계산)', () => {
    for (const { pos, t } of sweep()) {
      const lean = t.lean * RAD;
      // 엉덩이 관절에서 어깨: 위로 shoulderUp 을 몸통 각도만큼 앞으로 돌린다
      const sy = t.hip.y + ROWING.shoulderUp * Math.cos(lean);
      const sz = t.hip.z + ROWING.shoulderUp * Math.sin(lean);
      const dx = ROWING.shoulderX - 0.15;
      const d = Math.hypot(dx, t.handle.y - sy, t.handle.z - sz);
      // 몸통 드라이브 중에는 팔이 곧게 펴져 한계에 닿는다. 손목에서 주먹 중심까지 0.075 m 가 더 닿으므로 그만큼 여유를 둔다
      expect(d, `pos ${pos}`).toBeLessThanOrEqual(ROWING.armLength + 0.075);
    }
  });
});
