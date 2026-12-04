import { Quaternion, Vector3 } from 'three';
import { burpeePoseAt } from '../data/poses/burpee.js';
import { solveTwoBone } from './ik.js';
import { fatigueSlump, resetPose, rotX, uprightOf } from './pose.js';

const RAD = Math.PI / 180;
// 손바닥을 바닥에 댈 때 손을 굴리는 각도(도, 왼손 기준). 엄지는 손바닥 면보다 아래에 붙어 있어, 엄지 쪽을 들어 올려야 바닥을 안 뚫는다.
const HAND_ROLL = -22;
const SPINE_SPLIT = { spine_01: 0.3, spine_02: 0.35, spine_03: 0.35 };
const X_AXIS = new Vector3(1, 0, 0);
const Y_AXIS = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);

// 기준 몸(athlete.glb, 남성)이 서 있을 때 골반 뼈의 월드 높이(m)
const REF_PELVIS_Y = 0.9491;

// 휴식 자세에서 한 번만 재 두는 값(리그마다). 포즈는 항상 휴식에서 다시 만든다.
const restCache = new WeakMap();

function restInfo(rig) {
  let info = restCache.get(rig);
  if (info) return info;
  resetPose(rig);
  rig.bones.pelvis.parent.updateMatrixWorld(true);
  info = { pelvis: rig.bones.pelvis.getWorldPosition(new Vector3()), side: {} };
  // 표의 골반 높이(hipY)는 기준 몸(남성) 값이다. 다리가 짧은 몸은 같은 비율로 낮춰야 발이 바닥에 닿는다.
  // 기준 몸과 0.5% 안이면 정확히 1 이다(기준 몸의 포즈를 그대로 지킨다).
  const hipRatio = info.pelvis.y / REF_PELVIS_Y;
  info.hipScale = Math.abs(hipRatio - 1) < 0.005 ? 1 : hipRatio;
  for (const s of ['l', 'r']) {
    const ballPos = rig.bones[`ball_${s}`].getWorldPosition(new Vector3());
    info.side[s] = {
      // 발목에서 발볼까지의 월드 벡터(휴식)
      ballOffset: ballPos.clone().sub(rig.anklePos[s]),
      handQuat: rig.bones[`hand_${s}`].getWorldQuaternion(new Quaternion()),
    };
  }
  restCache.set(rig, info);
  return info;
}

// 팔을 끝까지 뻗는 곳 가까이에서는 손이 가는 거리를 서서히 눌러 준다.
// 목표가 닿는 거리 밖이면 IK 가 그냥 끝까지 뻗고 멈춘다. 목표가 내려오기 시작하는 순간 손은 가만히 있다가
// 갑자기 움직이고, 거의 펴진 팔꿈치는 그 순간 훅 꺾여서 프레임 하나에 5~30cm 튄다(점프 꼭대기에서 팔을 내릴 때).
// 닿는 거리의 SOFT_START 부터 눌러서 SOFT_CAP 을 넘지 못하게 하면 속도가 이어진다.
// 손바닥을 바닥에 짚은 손(handFlat)은 짚는 자리가 정해져 있으니 건드리지 않는다.
export const SOFT_START = 0.88;
export const SOFT_CAP = 0.985;

export function easeArmTarget(upper, lower, hand, target, weight) {
  if (weight <= 0) return target;
  upper.updateWorldMatrix(true, true);
  const A = upper.getWorldPosition(new Vector3());
  const full = A.distanceTo(lower.getWorldPosition(new Vector3())) + lower.getWorldPosition(new Vector3()).distanceTo(hand.getWorldPosition(new Vector3()));
  const start = full * SOFT_START;
  const span = full * SOFT_CAP - start;
  const to = target.clone().sub(A);
  const d = to.length();
  if (d <= start) return target;
  const soft = A.clone().add(to.multiplyScalar((start + span * Math.tanh((d - start) / span)) / d));
  return target.clone().lerp(soft, weight);
}

// 뼈의 월드 방향을 정한다(부모의 현재 월드 방향을 반영해 로컬 값을 구한다).
function setWorldQuat(bone, worldQ) {
  bone.parent.updateWorldMatrix(true, false);
  const parentQ = bone.parent.getWorldQuaternion(new Quaternion());
  bone.quaternion.copy(parentQ.invert().multiply(worldQ));
  bone.updateMatrixWorld(true);
}

// 버피 상태(core/burpee.js)를 캐릭터 뼈에 적용한다.
// state: { phase, progress, landing, chestDepth }. 같은 상태면 같은 자세가 나온다.
// 손은 바닥에 평평하게 짚고, 발은 IK 로 정한 자리에 둔다(플랭크에서 발끝, 서 있을 땐 발바닥).
export function applyBurpee(rig, state, opts = {}) {
  const k = opts.pose ?? burpeePoseAt(state);
  const b = rig.bones;
  const info = restInfo(rig);
  resetPose(rig);

  // 골반: 로컬 Z 가 월드 위, 로컬 Y 가 월드 뒤. 월드 높이와 앞뒤를 그대로 지정한다.
  const pr = rig.rest.get(b.pelvis).p;
  b.pelvis.position.set(
    pr.x,
    pr.y - (k.hipZ - info.pelvis.z),
    pr.z + (k.hipY * info.hipScale - info.pelvis.y),
  );
  rotX(b.pelvis, rig, k.pitch * RAD);
  // 지치면(opts.fatigue 0..1) 서 있는 동안 고개가 떨어지고 등이 둥글어진다. 손발이 바닥에 닿는 자세에서는 주지 않는다
  const slump = fatigueSlump(opts.fatigue ?? 0, uprightOf(k.pitch));
  for (const [name, share] of Object.entries(SPINE_SPLIT))
    rotX(b[name], rig, (k.spine + slump.spine) * RAD * share);
  rotX(b.neck_01, rig, (k.neck + slump.neck) * RAD);
  b.pelvis.updateMatrixWorld(true);

  // 다리: 발볼을 정한 자리에 두고, 발목은 거기서 거꾸로 구한다
  for (const s of ['l', 'r']) {
    const sx = s === 'l' ? 1 : -1;
    const toe = k.toe * RAD;
    const off = info.side[s].ballOffset.clone().applyAxisAngle(X_AXIS, toe);
    // 다리가 짧은 몸은 같은 비율로 발 자리를 당겨야 플랭크에서 다리가 끝까지 펴지지 않고 닿는다(기준 몸은 1)
    const ball = new Vector3(sx * Math.abs(rig.anklePos[s].x), k.ballY, k.ballZ * info.hipScale);
    solveTwoBone(
      b[`thigh_${s}`],
      b[`calf_${s}`],
      b[`foot_${s}`],
      ball.sub(off),
      new Vector3(sx * k.kneeOut, k.kneeUp, k.kneeFwd),
    );
    // 발은 휴식 방향에서 발끝을 toe 만큼 내린다. 발볼 뼈는 같은 각도로 되접어 발가락이 바닥에 눕는다.
    const q = new Quaternion().setFromAxisAngle(X_AXIS, toe).multiply(rig.footQuat[s]);
    setWorldQuat(b[`foot_${s}`], q);
    // 바닥에 닿은 발만 발가락을 눕힌다. 공중에서는 발가락을 발과 한 줄로 둔다(바닥에서 0.12m 위면 0).
    const grounded = 1 - Math.min(1, Math.max(0, (k.ballY - 0.02) / 0.1));
    if (b[`ball_${s}`]) rotX(b[`ball_${s}`], rig, toe * grounded);
  }

  // 팔: 손목을 정한 자리로 뻗는다
  for (const s of ['l', 'r']) {
    const sx = s === 'l' ? 1 : -1;
    const handTarget = easeArmTarget(
      b[`upperarm_${s}`],
      b[`lowerarm_${s}`],
      b[`hand_${s}`],
      new Vector3(sx * k.handX * (rig.build ?? 1), k.handY, k.handZ),
      1 - k.handFlat,
    );
    solveTwoBone(
      b[`upperarm_${s}`],
      b[`lowerarm_${s}`],
      b[`hand_${s}`],
      handTarget,
      new Vector3(sx * k.elbowOut, k.elbowUp, -k.elbowBack),
    );
    // 손바닥을 바닥에 평평하게: 휴식 때 손가락은 좌우(±X)다. 앞(+Z)으로 돌린다.
    if (k.handFlat > 0) {
      const flat = new Quaternion()
        .setFromAxisAngle(Z_AXIS, sx * HAND_ROLL * RAD)
        .multiply(new Quaternion().setFromAxisAngle(Y_AXIS, -sx * 90 * RAD))
        .multiply(info.side[s].handQuat);
      const hand = b[`hand_${s}`];
      setWorldQuat(hand, hand.getWorldQuaternion(new Quaternion()).slerp(flat, k.handFlat));
    }
    // 박수: 손가락을 위로 세우고 손바닥이 서로 마주 보게 한다
    if (k.handClap > 0) {
      const clap = new Quaternion()
        .setFromAxisAngle(Y_AXIS, Math.PI)
        .multiply(new Quaternion().setFromAxisAngle(Z_AXIS, sx * 90 * RAD))
        .multiply(info.side[s].handQuat);
      const hand = b[`hand_${s}`];
      setWorldQuat(hand, hand.getWorldQuaternion(new Quaternion()).slerp(clap, k.handClap));
    }
  }

  for (const f of rig.fingers) rotX(f, rig, k.curl * RAD);
}
