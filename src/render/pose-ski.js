import { Quaternion, Vector3 } from 'three';
import { GRIP, MACHINE, SKI, skiTargets } from '../data/poses/ski.js';
import { solveTwoBone } from './ik.js';
import { easeArmTarget } from './pose-burpee.js';
import { fatigueSlump, levelFoot, resetPose, rotX, uprightOf } from './pose.js';

const RAD = Math.PI / 180;
const mix = (a, b, t) => a + (b - a) * t;
// 머신 루트의 월드 앞뒤 위치. 선수는 원점에 서 있고 손잡이는 이 값 - 0.15 에 걸린다(스키에르그 GLB 는 선수가 -Z 쪽에 선다)
export const SKI_Z = 0.52;
// 상체 숙임이 척추 네 마디에 나뉘는 몫. 힙힌지가 중심이고 등은 조금만 거든다
const LEAN_SPLIT = { pelvis: 0.62, spine_01: 0.14, spine_02: 0.14, spine_03: 0.1 };
// 지치면 더해지는 등 말림을 척추 세 마디에 나누는 몫
const SLUMP_SPLIT = { spine_01: 0.3, spine_02: 0.35, spine_03: 0.35 };
// 엄지 세 마디가 굽는 각도(도)
const THUMB_CURL = [50, 50, 40];
const Y_AXIS = new Vector3(0, 1, 0);
const NEG_Z = new Vector3(0, 0, -1);

// 휴식 자세에서 한 번만 재 두는 값(리그마다). 포즈는 항상 휴식에서 다시 만든다.
const restCache = new WeakMap();

function restInfo(rig) {
  let info = restCache.get(rig);
  if (info) return info;
  const b = rig.bones;
  resetPose(rig);
  b.pelvis.parent.updateMatrixWorld(true);
  const w = (n) => b[n].getWorldPosition(new Vector3());
  const hipL = w('thigh_l');
  const hipR = w('thigh_r');
  info = {
    thigh: hipL.distanceTo(w('calf_l')),
    shin: w('calf_l').distanceTo(w('foot_l')),
    hipHalf: Math.abs(hipL.x - hipR.x) / 2,
    // 휴식 때 엉덩이가 발목보다 얼마나 앞뒤에 있는가(z)
    hipZ0: (hipL.z + hipR.z) / 2 - rig.anklePos.l.z,
  };
  restCache.set(rig, info);
  return info;
}

// 월드 이동량을 골반 부모(root) 로컬 이동량으로 바꾼다(root 가 x 축으로 -90도 돌아 있다)
function toLocalDelta(parent, delta) {
  parent.updateWorldMatrix(true, false);
  const inv = parent.getWorldQuaternion(new Quaternion()).invert();
  return delta.clone().applyQuaternion(inv);
}

// 뼈를 월드 축 axis 로 angle 만큼 돌린다(자식은 따라온다)
function rollBone(bone, axis, angle) {
  bone.updateWorldMatrix(true, false);
  const world = bone.getWorldQuaternion(new Quaternion());
  world.premultiply(new Quaternion().setFromAxisAngle(axis, angle));
  bone.parent.updateWorldMatrix(true, false);
  const parentQ = bone.parent.getWorldQuaternion(new Quaternion());
  bone.quaternion.copy(parentQ.invert().multiply(world));
  bone.updateMatrixWorld(true);
}

// 손의 월드 축: 손가락(아래팔) 방향과 손바닥이 향하는 방향(왼손은 손뼈 로컬 +X, 오른손은 -X)
function handAxes(rig, side) {
  const hand = rig.bones[`hand_${side}`];
  hand.updateWorldMatrix(true, false);
  const q = hand.getWorldQuaternion(new Quaternion());
  const sx = side === 'l' ? 1 : -1;
  return [new Vector3(0, 1, 0).applyQuaternion(q), new Vector3(sx, 0, 0).applyQuaternion(q)];
}

// 손바닥이 want 쪽을 보도록 아래팔과 손을 아래팔 축으로 비튼다(아래팔이 반, 손이 나머지)
function palmToward(rig, side, want) {
  const fore = rig.bones[`lowerarm_${side}`];
  const hand = rig.bones[`hand_${side}`];
  const err = () => {
    const [a, n] = handAxes(rig, side);
    const nn = n.clone().sub(a.clone().multiplyScalar(n.dot(a)));
    const ww = want.clone().sub(a.clone().multiplyScalar(want.dot(a)));
    return Math.atan2(a.dot(nn.clone().cross(ww)), nn.dot(ww));
  };
  rollBone(fore, handAxes(rig, side)[0], err() * 0.5);
  rollBone(hand, handAxes(rig, side)[0], err());
}

// 손이 손잡이를 쥐는 점(손바닥 가운데): 손목에서 아래팔 방향으로 fist, 손바닥 쪽으로 palm.
// 손잡이 노드의 원점이 이 점에 놓인다.
export function gripPoint(rig, side, out = new Vector3()) {
  const [a, n] = handAxes(rig, side);
  return rig.bones[`hand_${side}`]
    .getWorldPosition(out)
    .addScaledVector(a, GRIP.fist)
    .addScaledVector(n, GRIP.palm);
}

// 발을 월드 Y 축으로 돌려 발끝이 바깥을 보게 한다(levelFoot 다음에 부른다)
function toeOut(foot, rad) {
  foot.parent.updateWorldMatrix(true, false);
  const parentQ = foot.parent.getWorldQuaternion(new Quaternion());
  const world = foot.getWorldQuaternion(new Quaternion());
  const yaw = new Quaternion().setFromAxisAngle(Y_AXIS, rad);
  foot.quaternion.copy(parentQ.invert().multiply(yaw.multiply(world)));
  foot.updateMatrixWorld(true);
}

// 스키에르그 상태(core/ski.js)를 캐릭터 뼈와 머신 노드(Handle_L/R, Cable_L/R, Flywheel)에 적용한다.
// machine 은 skierg.glb 의 최상위 노드(SkiErg)이고 null 이면 선수만 그린다.
// 머신은 월드 (0, 0, SKI_Z) 에 둔다. 선수는 원점에 그대로 있고 발은 바닥에 평평하게 붙어 있다.
// 같은 상태와 opts 면 같은 자세가 나온다(opts.time 은 쓰지 않는다). opts.fatigue 는 0..1.
// 순서: 상체 숙임, 엉덩이(무릎 굽힘이 높이를 정함), 다리(발은 제자리), 팔(어깨에서 손 자리로 뻗음), 손잡이와 줄(손을 따라옴).
export function applySki(rig, machine, state, opts = {}) {
  const b = rig.bones;
  const info = restInfo(rig);
  const t = skiTargets(state);
  const pole = SKI.elbowPole;
  resetPose(rig);
  if (machine) machine.position.set(0, 0, SKI_Z);

  // 상체: 힙힌지가 숙임을 맡는다. 지치면 등이 조금 둥글어지고 고개가 떨어진다(곧게 선 정도에 비례)
  const slump = fatigueSlump(opts.fatigue ?? 0, uprightOf(t.lean));
  for (const [name, share] of Object.entries(LEAN_SPLIT)) rotX(b[name], rig, t.lean * RAD * share);
  for (const [name, share] of Object.entries(SLUMP_SPLIT))
    rotX(b[name], rig, t.lean * RAD * LEAN_SPLIT[name] + slump.spine * RAD * share);
  rotX(b.neck_01, rig, (-t.lean * SKI.neckShare + slump.neck) * RAD);
  b.pelvis.updateMatrixWorld(true);

  // 엉덩이: 발목은 제자리다. 무릎을 kneeFlex 만큼 굽히면 엉덩이와 발목 거리가 정해지고, 그 거리에서 높이가 나온다.
  const ankle = {
    l: rig.anklePos.l.clone().setX(rig.stanceX),
    r: rig.anklePos.r.clone().setX(-rig.stanceX),
  };
  const flex = t.kneeFlex * RAD;
  const dist2 = info.thigh ** 2 + info.shin ** 2 + 2 * info.thigh * info.shin * Math.cos(flex);
  const dx = rig.stanceX - info.hipHalf;
  const hipZ = ankle.l.z + info.hipZ0 - t.hipBack;
  const dz = hipZ - ankle.l.z;
  const hipWant = new Vector3(
    0,
    ankle.l.y + Math.sqrt(Math.max(0, dist2 - dx * dx - dz * dz)),
    hipZ,
  );
  const hipMid = b.thigh_l
    .getWorldPosition(new Vector3())
    .add(b.thigh_r.getWorldPosition(new Vector3()))
    .multiplyScalar(0.5);
  b.pelvis.position.add(toLocalDelta(b.pelvis.parent, hipWant.sub(hipMid)));
  b.pelvis.updateMatrixWorld(true);

  // 다리: 발은 어깨너비로 제자리, 무릎은 앞과 살짝 바깥. 발바닥은 평평하게
  for (const side of ['l', 'r']) {
    const sx = side === 'l' ? 1 : -1;
    solveTwoBone(
      b[`thigh_${side}`],
      b[`calf_${side}`],
      b[`foot_${side}`],
      ankle[side],
      new Vector3(sx * 0.2, 0, 1),
    );
    levelFoot(rig, side);
    toeOut(b[`foot_${side}`], sx * SKI.toeOut * RAD);
  }

  // 팔: 쥐는 점이 지나갈 월드 길(표)의 자리로 손목을 뻗는다. 손목과 쥐는 점 사이(아래팔 방향 fist, 손바닥 쪽 palm)는
  // 팔이 정해진 뒤에야 알 수 있어서 두 번 돌려 맞춘다. 팔 길이를 넘는 자리는 easeArmTarget 이 부드럽게 눌러
  // 팔꿈치가 훅 꺾이지 않는다. 손잡이는 실제로 쥔 점에 놓이므로 닿지 못해도 손은 손잡이를 쥔다.
  for (const side of ['l', 'r']) {
    const sx = side === 'l' ? 1 : -1;
    const want = new Vector3(
      sx * (mix(SKI.handXCatch, rig.gripX - SKI.handXFinishInset, t.u) + t.gripXAdd),
      t.gripY,
      t.gripZ,
    );
    const upper = b[`upperarm_${side}`];
    const fore = b[`lowerarm_${side}`];
    const hand = b[`hand_${side}`];
    const shoulder = upper.getWorldPosition(new Vector3());
    // 처음 추정: 쥐는 점이 손목에서 어깨 반대 방향으로 fist 만큼 앞에 있다고 본다
    const offset = want.clone().sub(shoulder).normalize().multiplyScalar(GRIP.fist);
    for (let pass = 0; pass < 3; pass += 1) {
      const target = easeArmTarget(upper, fore, hand, want.clone().sub(offset), 1);
      solveTwoBone(upper, fore, hand, target, new Vector3(sx * pole[0], pole[1], pole[2]));
      palmToward(rig, side, new Vector3(-sx, 0, 0));
      offset.copy(gripPoint(rig, side)).sub(hand.getWorldPosition(new Vector3()));
    }
  }

  // 손가락은 손잡이를 감아 쥔다. 엄지도 반대쪽에서 감싼다
  for (const f of rig.fingers) rotX(f, rig, 70 * RAD);
  for (const side of ['l', 'r']) {
    THUMB_CURL.forEach((deg, i) => {
      const bone = b[`thumb_0${i + 1}_${side}`];
      if (bone) rotX(bone, rig, deg * RAD);
    });
  }

  if (!machine) return;
  machine.updateMatrixWorld(true);
  const exitRoot = new Vector3(...MACHINE.exitL);
  for (const side of ['l', 'r']) {
    const suffix = side === 'l' ? 'L' : 'R';
    const exit = exitRoot.clone().setX(side === 'l' ? exitRoot.x : -exitRoot.x);
    const grip = machine.worldToLocal(gripPoint(rig, side));
    // 손잡이: 원점이 쥔 점이고 위(+Y)가 도르래 쪽 줄을 향한다
    const toExit = exit.clone().sub(grip);
    const len = toExit.length();
    const up = len > 1e-6 ? toExit.divideScalar(len) : Y_AXIS.clone();
    const handle = machine.getObjectByName(`Handle_${suffix}`);
    if (handle) {
      handle.position.copy(grip);
      handle.quaternion.setFromUnitVectors(Y_AXIS, up);
    }
    // 줄: 도르래 줄 나오는 곳에서 손잡이 위끝(원점 + attY)까지. 손잡이 위끝이 도르래 위로 넘어가도 길이는 0 아래로 내려가지 않는다
    const top = grip.clone().addScaledVector(up, Math.min(MACHINE.attY, len));
    const d = top.clone().sub(exit);
    const cableLen = Math.max(0.003, d.length());
    const cable = machine.getObjectByName(`Cable_${suffix}`);
    if (cable) {
      cable.quaternion.setFromUnitVectors(NEG_Z, d.lengthSq() > 1e-12 ? d.normalize() : NEG_Z);
      cable.scale.set(1, 1, cableLen);
    }
  }
  const wheel = machine.getObjectByName('Flywheel');
  if (wheel) wheel.rotation.z = -(state.distance ?? 0) * MACHINE.flywheelRadPerM;
}
