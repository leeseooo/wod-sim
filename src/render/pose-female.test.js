import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bodyAt } from '../core/rowing.js';
import { BURPEE_KEYS, burpeePoseAt } from '../data/poses/burpee.js';
import {
  BAR_R,
  BAR_Z_SHIFT_FEMALE,
  DEADLIFT_KEYS,
  LEG_R,
  LEG_R_FEMALE,
  barZShiftFor,
  legRFor,
} from '../data/poses/deadlift.js';
import { ROWING } from '../data/poses/rowing.js';
import { applyBurpee } from './pose-burpee.js';
import { MACHINE_Z, applyRowing } from './pose-rowing.js';
import { applyWalk } from './pose-walk.js';
import { GRIP_X, REF_SHOULDER_W, STANCE_X, WRIST_LIFT, applyDeadlift, resetPose } from './pose.js';
import { elbowBend, makeRig, reach, segDist } from './rig-fixture.js';

// 여성 모델(athlete-female.glb)의 뼈 휴식 값으로 맨 뼈대를 세워 남성과 같은 포즈 함수를 돌린다.
// 남성 값(STANCE_X, GRIP_X, LEG_R)은 그대로 두고, 체형 값은 rig 가 몸에서 읽어 가져야 한다.
const F = makeRig('female');
const M = makeRig('male');

describe('여성 리그: 체형 값', () => {
  it('남성 리그는 기준 값 그대로다(체형 비율 정확히 1)', () => {
    expect(M.rig.build).toBe(1);
    expect(M.rig.stanceX).toBe(STANCE_X);
    expect(M.rig.gripX).toBe(GRIP_X);
    expect(M.rig.legR).toBe(LEG_R);
    expect(M.rig.barZShift).toBe(0);
  });

  it('여성 리그는 어깨 간격 비율로 발과 손 간격이 줄고, 다리 값은 여성 값이다', () => {
    const shoulderW = F.at('upperarm_l').distanceTo(F.at('upperarm_r'));
    expect(F.rig.build).toBeCloseTo(shoulderW / REF_SHOULDER_W, 6);
    expect(F.rig.build).toBeGreaterThan(0.6);
    expect(F.rig.build).toBeLessThan(0.85);
    expect(F.rig.stanceX).toBeCloseTo(STANCE_X * F.rig.build, 9);
    // 손 간격은 어깨 비율보다 조금 넓다(엉덩이 너비는 어깨만큼 줄지 않아서 허벅지에서 떼어 놓는다)
    expect(F.rig.gripX).toBeGreaterThan(GRIP_X * F.rig.build);
    expect(F.rig.gripX).toBeLessThan(GRIP_X * F.rig.build + 0.03);
    expect(F.rig.gripX).toBeGreaterThan(shoulderW / 2);
    expect(F.rig.legR).toBe(LEG_R_FEMALE);
    expect(F.rig.barZShift).toBe(BAR_Z_SHIFT_FEMALE);
  });

  it('성별 단서가 없거나 낯선 값이면 남성 값으로 돌아간다', () => {
    expect(legRFor(undefined)).toBe(LEG_R);
    expect(legRFor('other')).toBe(LEG_R);
    expect(barZShiftFor(undefined)).toBe(0);
  });

  it('여성은 팔이 더 짧다(휴식 자세에서 어깨에서 손목까지)', () => {
    expect(F.rig.armLen).toBeLessThan(M.rig.armLen);
    expect(F.rig.armLen).toBeGreaterThan(0.45);
  });
});

// ---- 데드리프트 ----
const PROGRESS = Array.from({ length: 41 }, (_, i) => i / 40);
const bar = new Object3D();
const deadlift = (progress, loadRel = 0) => {
  applyDeadlift(F.rig, bar, { progress, loadRel }, { time: 0 });
  F.scene.updateMatrixWorld(true);
};
const capsule = (pt, a, b, [ra, rb]) => {
  const ab = b.clone().sub(a);
  const t = Math.min(1, Math.max(0, pt.clone().sub(a).dot(ab) / ab.lengthSq()));
  return pt.distanceTo(a.clone().addScaledVector(ab, t)) - (ra + (rb - ra) * t);
};
const flat = (v) => new Vector3(0, v.y, v.z);

describe('여성 데드리프트', () => {
  for (const load of [0, 0.5, 1]) {
    it(`팔은 곧게 펴지고 손목이 쥐는 자리 1.5cm 안이다 (무게 ${load})`, () => {
      for (const p of PROGRESS) {
        deadlift(p, load);
        expect(elbowBend(F, 'l'), `l p=${p}`).toBeLessThanOrEqual(5);
        expect(elbowBend(F, 'r'), `r p=${p}`).toBeLessThanOrEqual(5);
        expect(reach(F, 'l'), `reach p=${p}`).toBeGreaterThan(F.rig.armLen * 0.995);
        for (const sx of [1, -1]) {
          const grip = bar.position
            .clone()
            .add(new Vector3(sx * F.rig.gripX, BAR_R + WRIST_LIFT, 0));
          const hand = F.at(sx === 1 ? 'hand_l' : 'hand_r');
          expect(hand.distanceTo(grip), `p=${p}`).toBeLessThan(0.015);
        }
      }
    });
  }

  it('발은 어깨너비(rig.stanceX)로 벌리고 좌우가 바뀌지 않는다', () => {
    for (const p of [0, 0.5, 1]) {
      deadlift(p);
      expect(F.at('foot_l').x).toBeCloseTo(F.rig.stanceX, 2);
      expect(F.at('foot_r').x).toBeCloseTo(-F.rig.stanceX, 2);
    }
  });

  it('손이 정강이와 허벅지 표면에서 2cm 이상 떨어진다', () => {
    for (const p of PROGRESS) {
      deadlift(p, 0.5);
      for (const s of ['l', 'r']) {
        const h = F.at(`hand_${s}`);
        const thigh = capsule(h, F.at(`thigh_${s}`), F.at(`calf_${s}`), F.rig.legR.thigh);
        const shin = capsule(h, F.at(`calf_${s}`), F.at(`foot_${s}`), F.rig.legR.shin);
        expect(thigh, `thigh ${s} p=${p}`).toBeGreaterThanOrEqual(0.02);
        expect(shin, `shin ${s} p=${p}`).toBeGreaterThanOrEqual(0.02);
      }
    }
  });

  it('바는 다리 표면을 파고들지 않고, 바닥값 때문에 떠 있지도 않다', () => {
    for (const p of PROGRESS) {
      deadlift(p, 0.5);
      for (const s of ['l', 'r']) {
        const c = flat(bar.position);
        const gap = Math.min(
          capsule(c, flat(F.at(`thigh_${s}`)), flat(F.at(`calf_${s}`)), F.rig.legR.thigh),
          capsule(c, flat(F.at(`calf_${s}`)), flat(F.at(`foot_${s}`)), F.rig.legR.shin),
        );
        // 바 중심에서 다리 표면까지가 바 반지름 이상(스치거나 조금 뜬다), 9cm 안(바닥값이 바를 띄우지 않는다)
        expect(gap, `뚫음 ${s} p=${p}`).toBeGreaterThanOrEqual(BAR_R - 0.002);
        expect(gap, `뜸 ${s} p=${p}`).toBeLessThan(BAR_R + 0.09);
      }
    }
  });

  it('바 앞뒤는 진행에 따라 갑자기 튀지 않는다(1% 진행에 2cm 이하)', () => {
    let prev = null;
    for (let i = 0; i <= 100; i += 1) {
      deadlift(i / 100);
      if (prev !== null) expect(Math.abs(bar.position.z - prev), `p=${i / 100}`).toBeLessThan(0.02);
      prev = bar.position.z;
    }
  });

  it('바 높이는 남성과 같은 표를 따른다(바닥 0.225, 락아웃 0.86)', () => {
    deadlift(0);
    expect(bar.position.y).toBeCloseTo(DEADLIFT_KEYS[0].barY, 3);
    deadlift(1);
    expect(bar.position.y).toBeCloseTo(DEADLIFT_KEYS.at(-1).barY, 3);
  });

  it('성별을 오가며 포즈를 바꿔도 남성 포즈는 변하지 않는다', () => {
    const snap = () => {
      applyDeadlift(M.rig, new Object3D(), { progress: 0.3, loadRel: 0.5 }, { time: 0 });
      M.scene.updateMatrixWorld(true);
      return M.at('hand_l').toArray();
    };
    const before = snap();
    deadlift(0.3);
    expect(snap()).toEqual(before);
  });
});

// ---- 버피 ----
const state = (phase, progress, extra = {}) => ({
  phase,
  progress,
  landing: false,
  chestDepth: 1,
  ...extra,
});

describe('여성 버피', () => {
  it('손은 체형 비율로 좁혀 바닥을 짚고, 엄지와 발가락이 바닥을 뚫지 않는다', () => {
    for (const [phase, extra] of [
      ['squat', {}],
      ['plank', {}],
      ['chest', {}],
      ['push', {}],
      ['push', { chestDepth: 0.4 }],
      ['tuck', {}],
    ]) {
      for (let i = 10; i <= 20; i += 1) {
        const s = state(phase, i / 20, extra);
        applyBurpee(F.rig, s);
        const k = burpeePoseAt(s);
        const tag = `${phase} ${s.progress}`;
        if (k.handFlat >= 0.99) {
          const hand = F.at('hand_l');
          expect(hand.y, tag).toBeCloseTo(k.handY, 2);
          expect(hand.x, tag).toBeCloseTo(k.handX * F.rig.build, 2);
          expect(hand.z, tag).toBeCloseTo(k.handZ, 2);
          expect(F.at('thumb_04_leaf_l').y, `${tag} 엄지`).toBeGreaterThanOrEqual(-0.01);
        }
        if (k.ballY <= 0.021)
          expect(F.at('ball_leaf_l').y, `${tag} 발가락`).toBeGreaterThanOrEqual(-0.005);
      }
    }
  });

  it('발볼이 목표 높이와 앞뒤에 닿고 다리가 늘어나지 않는다', () => {
    resetPose(F.rig);
    F.scene.updateMatrixWorld(true);
    const hipScale = F.at('pelvis').y / 0.9491;
    expect(hipScale).toBeLessThan(0.99);
    for (const phase of ['stand', 'squat', 'plank', 'chest', 'push', 'tuck', 'jump']) {
      for (let i = 0; i <= 20; i += 1) {
        const s = state(phase, i / 20);
        applyBurpee(F.rig, s);
        const k = burpeePoseAt(s);
        for (const side of ['l', 'r']) {
          const tag = `${phase} ${s.progress} ${side}`;
          const ball = F.at(`ball_${side}`);
          expect(ball.y, tag).toBeCloseTo(k.ballY, 2);
          // 다리가 짧은 몸은 발 앞뒤 자리도 골반 높이 비율만큼 당겨 놓는다(남성은 비율 1)
          expect(ball.z, tag).toBeCloseTo(k.ballZ * hipScale, 2);
          const hip = F.at(`thigh_${side}`);
          const knee = F.at(`calf_${side}`);
          const ankle = F.at(`foot_${side}`);
          expect(hip.distanceTo(ankle), tag).toBeLessThanOrEqual(
            hip.distanceTo(knee) + knee.distanceTo(ankle) + 1e-6,
          );
        }
      }
    }
  });

  it('모든 단계에서 발가락 끝이 바닥 아래로 내려가지 않는다', () => {
    for (const phase of Object.keys(BURPEE_KEYS)) {
      for (let i = 0; i <= 20; i += 1) {
        applyBurpee(F.rig, state(phase, i / 20));
        expect(F.at('ball_leaf_l').y, `${phase} ${i / 20}`).toBeGreaterThanOrEqual(-0.005);
      }
    }
  });
});

// ---- 로잉 ----
describe('여성 로잉', () => {
  const row = (pos) => {
    applyRowing(F.rig, null, { ...bodyAt(pos), phase: 'drive', pos });
    F.scene.updateMatrixWorld(true);
  };
  const POS = Array.from({ length: 41 }, (_, i) => i / 40);

  it('발목이 발판 자리에 닿는다', () => {
    for (const pos of POS) {
      row(pos);
      for (const [side, sx] of [
        ['l', 1],
        ['r', -1],
      ]) {
        const want = new Vector3(sx * ROWING.ankle.x, ROWING.ankle.y, MACHINE_Z + ROWING.ankle.z);
        expect(F.at(`foot_${side}`).distanceTo(want), `${side} pos=${pos}`).toBeLessThan(0.02);
      }
    }
  });

  it('팔 길이를 넘어 늘어나지 않고, 캐치에서는 팔이 거의 펴진다', () => {
    for (const pos of POS) {
      row(pos);
      expect(reach(F, 'l'), `pos=${pos}`).toBeLessThanOrEqual(F.rig.armLen + 1e-6);
    }
    row(0);
    expect(elbowBend(F, 'l')).toBeLessThan(15);
  });

  it('손이 허벅지와 정강이를 파고들지 않는다', () => {
    for (const pos of POS) {
      row(pos);
      for (const s of ['l', 'r']) {
        const h = F.at(`hand_${s}`);
        const thigh = capsule(h, F.at(`thigh_${s}`), F.at(`calf_${s}`), F.rig.legR.thigh);
        const shin = capsule(h, F.at(`calf_${s}`), F.at(`foot_${s}`), F.rig.legR.shin);
        expect(thigh, `thigh ${s} pos=${pos}`).toBeGreaterThanOrEqual(0.0);
        expect(shin, `shin ${s} pos=${pos}`).toBeGreaterThanOrEqual(0.0);
      }
    }
  });

  it('두 손은 손잡이 가운데에서 같은 거리에 있다(좌우 대칭)', () => {
    for (const pos of POS) {
      row(pos);
      const l = F.at('hand_l');
      const r = F.at('hand_r');
      expect(Math.abs(l.x + r.x), `pos=${pos}`).toBeLessThan(0.01);
    }
  });
});

// ---- 걷기 ----
describe('여성 걷기', () => {
  it('서 있을 때 발은 어깨너비(rig.stanceX)이고 걷는 중에도 발이 겹치지 않는다', () => {
    resetPose(F.rig);
    applyWalk(F.rig, { moving: false, speed: 0, phase: 0, time: 0 });
    F.scene.updateMatrixWorld(true);
    expect(F.at('foot_l').x).toBeCloseTo(F.rig.stanceX, 1);
    expect(F.at('foot_r').x).toBeCloseTo(-F.rig.stanceX, 1);
    for (let i = 0; i < 20; i += 1) {
      applyWalk(F.rig, { moving: true, speed: 2.8, phase: i / 20, time: 0 });
      F.scene.updateMatrixWorld(true);
      const gap = segDist(F.at('foot_l'), F.at('calf_r'), F.at('foot_r'));
      expect(gap, `phase ${i / 20}`).toBeGreaterThan(0.06);
    }
  });
});
