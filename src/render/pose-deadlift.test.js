import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DEADLIFT_KEYS } from '../data/poses/deadlift.js';
import { applyDeadlift, resetPose } from './pose.js';
import {
  ARM_LENGTH,
  BAR_R,
  THIGH_R,
  elbowBend,
  makeRig,
  reach,
  segDist,
  spineFlexion,
  trunkLean,
} from './rig-fixture.js';

// 맨 뼈대에서 진짜 applyDeadlift 를 순방향으로 계산해 자세를 잰다.
const PROGRESS = Array.from({ length: 21 }, (_, i) => i / 20);
const LOADS = [0, 0.5, 1];
const GRIP_X = 0.27; // 바 GLB 의 Grip 노드 x
const WRIST_LIFT = 0.06; // 손목이 바 중심보다 높은 만큼

const m = makeRig();
const bar = new Object3D();

// 서 있는 휴식 자세의 등 굽힘과 숙임. 뺄셈의 기준이다.
resetPose(m.rig);
m.scene.updateMatrixWorld(true);
const rest = { flex: spineFlexion(m), lean: trunkLean(m) };

function pose(progress, loadRel) {
  const lean = applyDeadlift(m.rig, bar, { progress, loadRel }, { time: 0 });
  m.scene.updateMatrixWorld(true);
  return lean;
}

// 높이 y, 앞뒤 z 평면(바는 x 로 길어서 옆에서 본 2차원)에서 점과 선분 사이 거리
const flat = (v) => new Vector3(0, v.y, v.z);
const dist2D = (p, a, b) => segDist(flat(p), flat(a), flat(b));

describe('데드리프트: 곧은 팔', () => {
  for (const load of LOADS) {
    it(`모든 진행에서 팔꿈치 굽힘이 5도 이하다 (무게 ${load})`, () => {
      for (const p of PROGRESS) {
        pose(p, load);
        expect(elbowBend(m, 'l'), `l p=${p}`).toBeLessThanOrEqual(5);
        expect(elbowBend(m, 'r'), `r p=${p}`).toBeLessThanOrEqual(5);
      }
    });

    it(`어깨에서 손목까지가 팔 길이와 같다 (무게 ${load})`, () => {
      for (const p of PROGRESS) {
        pose(p, load);
        expect(reach(m, 'l'), `p=${p}`).toBeGreaterThan(ARM_LENGTH * 0.995);
      }
    });
  }
});

describe('데드리프트: 손이 바를 쥔다', () => {
  for (const load of LOADS) {
    it(`손목이 바 손잡이 자리 1.5cm 안이다 (무게 ${load})`, () => {
      for (const p of PROGRESS) {
        pose(p, load);
        const grip = (sx) =>
          bar.position.clone().add(new Vector3(sx * GRIP_X, BAR_R + WRIST_LIFT, 0));
        expect(m.at('hand_l').distanceTo(grip(1)), `l p=${p}`).toBeLessThan(0.015);
        expect(m.at('hand_r').distanceTo(grip(-1)), `r p=${p}`).toBeLessThan(0.015);
      }
    });
  }
});

describe('데드리프트: 중립 등', () => {
  for (const load of LOADS) {
    it(`등 말림이 4도 이하다 (무게 ${load})`, () => {
      for (const p of PROGRESS) {
        pose(p, load);
        const flex = spineFlexion(m) - rest.flex;
        expect(Math.abs(flex), `p=${p}`).toBeLessThanOrEqual(4);
      }
    });
  }

  it('락아웃의 상체 숙임은 ±5도 안이다', () => {
    for (const load of LOADS) {
      pose(1, load);
      expect(Math.abs(trunkLean(m) - rest.lean)).toBeLessThanOrEqual(5);
    }
  });

  it('시작에서는 상체가 크게 숙고, 정강이는 거의 수직이다', () => {
    pose(0, 0);
    expect(trunkLean(m) - rest.lean).toBeGreaterThan(40);
    const knee = m.at('calf_l');
    const ankle = m.at('foot_l');
    const shin = Math.atan2(knee.z - ankle.z, knee.y - ankle.y) * (180 / Math.PI);
    expect(Math.abs(shin)).toBeLessThan(15);
  });
});

describe('데드리프트: 바 경로', () => {
  it('바는 바닥(0.225)에서 시작하고 한 번도 내려가지 않는다', () => {
    pose(0, 0);
    expect(bar.position.y).toBeCloseTo(0.225, 6);
    let prev = -Infinity;
    for (const p of PROGRESS) {
      pose(p, 0);
      expect(bar.position.y, `p=${p}`).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = bar.position.y;
    }
  });

  it('바는 올라가는 동안 뒤로 물러나지 않는다 (키 사이 보간은 몸에 스쳐 오르는 3cm 안)', () => {
    let prev = -Infinity;
    for (const p of PROGRESS) {
      pose(p, 0.5);
      expect(bar.position.z, `p=${p}`).toBeGreaterThanOrEqual(prev - 0.005);
      prev = bar.position.z;
    }
  });

  it('바는 정강이와 허벅지를 뚫지 않는다', () => {
    for (const load of LOADS) {
      for (const p of PROGRESS) {
        pose(p, load);
        const hip = m.at('thigh_l');
        const knee = m.at('calf_l');
        const ankle = m.at('foot_l');
        const bp = bar.position;
        // 반지름은 가장 가는 값(무릎 쪽)으로 보수적으로 잡는다
        expect(dist2D(bp, knee, ankle), `shin p=${p}`).toBeGreaterThanOrEqual(0.04 + BAR_R - 0.005);
        expect(dist2D(bp, hip, knee), `thigh p=${p}`).toBeGreaterThanOrEqual(0.085 + BAR_R - 0.005);
      }
    }
  });

  it('락아웃에서 바가 허벅지 중심선보다 허벅지 반지름 + 바 반지름 이상 떨어져 있다', () => {
    for (const load of LOADS) {
      pose(1, load);
      const d = dist2D(bar.position, m.at('thigh_l'), m.at('calf_l'));
      expect(d).toBeGreaterThanOrEqual(THIGH_R + BAR_R);
    }
  });

  it('락아웃에서 바가 허벅지 앞에 붙어 있다 (5cm 안)', () => {
    pose(1, 0);
    const d = dist2D(bar.position, m.at('thigh_l'), m.at('calf_l'));
    expect(d).toBeLessThan(THIGH_R + BAR_R + 0.05);
  });
});

describe('데드리프트: 발과 손 너비', () => {
  it('발 간격은 어깨너비의 80~100%다', () => {
    pose(0, 0);
    const feet = Math.abs(m.at('foot_l').x - m.at('foot_r').x);
    const shoulders = Math.abs(m.at('upperarm_l').x - m.at('upperarm_r').x);
    expect(feet / shoulders).toBeGreaterThan(0.8);
    expect(feet / shoulders).toBeLessThan(1);
  });

  it('손은 어깨보다 바깥, 다리 바깥쪽을 쥔다', () => {
    for (const p of PROGRESS) {
      pose(p, 0);
      expect(Math.abs(m.at('hand_l').x)).toBeGreaterThan(Math.abs(m.at('foot_l').x));
      expect(Math.abs(m.at('hand_l').x)).toBeGreaterThan(Math.abs(m.at('upperarm_l').x));
    }
  });

  it('발 간격은 진행 내내 같다', () => {
    pose(0, 0);
    const a = m.at('foot_l').x;
    pose(0.6, 1);
    expect(m.at('foot_l').x).toBeCloseTo(a, 3);
  });
});

describe('데드리프트: 되돌려 내리기와 키', () => {
  it('같은 진행과 시간이면 같은 자세다 (무작위, 시계 없음)', () => {
    pose(0.5, 1);
    const a = m.at('hand_l').clone();
    pose(0.5, 1);
    expect(m.at('hand_l').distanceTo(a)).toBeLessThan(1e-9);
  });

  it('구한 상체 숙임은 키의 예상값에서 25도 넘게 벗어나지 않는다', () => {
    for (const k of DEADLIFT_KEYS) {
      const lean = pose(k.p, 0);
      expect(Math.abs(lean - k.lean), `p=${k.p}`).toBeLessThan(25);
    }
  });
});
