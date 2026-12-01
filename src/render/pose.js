import { Quaternion, Vector3 } from 'three';
import { DEADLIFT_KEYS, sampleKeys } from '../data/poses/deadlift.js';
import { solveTwoBone } from './ik.js';

const RAD = Math.PI / 180;
const LEAN_SPLIT = { pelvis: 0.3, spine_01: 0.25, spine_02: 0.25, spine_03: 0.2 };
// 바 가운데에서 손잡이까지 거리(m), 손목은 쥔 바보다 이만큼 위에 온다
const GRIP_X = 0.27;
const WRIST_LIFT = 0.06;
// 무게감: strain(0~1)에 곱해서 자세를 바꾼다
const HIP_SHOOT = 0.08; // m, 엉덩이가 먼저 솟는 높이
const LEAN_EXTRA = 12; // 도, 상체가 더 눕는 각도
const ROUND_DEG = { spine_02: 8, spine_03: 16 }; // 도, 등 윗부분 말림
const NECK_DROP = 12; // 도, 고개가 떨어지는 각도
const TREMBLE_HZ = 17;
const TREMBLE_M = 0.004; // m
const TREMBLE_DEG = 1.5; // 도
const FINGER = /(index|middle|ring|pinky)/i;

// 캐릭터 GLB 에서 뼈를 찾고, 휴식(T포즈) 값을 복사해 둔다. 포즈는 항상 휴식에서 다시 만든다.
export function createRig(athleteScene) {
  athleteScene.updateMatrixWorld(true);
  const bones = {};
  const fingers = [];
  athleteScene.traverse((o) => {
    if (!o.isBone) return;
    bones[o.name] = o;
    if (FINGER.test(o.name)) fingers.push(o);
  });
  const need = [
    'pelvis',
    'spine_01',
    'spine_02',
    'spine_03',
    'neck_01',
    'thigh_l',
    'calf_l',
    'foot_l',
    'thigh_r',
    'calf_r',
    'foot_r',
    'upperarm_l',
    'lowerarm_l',
    'hand_l',
    'upperarm_r',
    'lowerarm_r',
    'hand_r',
  ];
  for (const n of need) {
    if (!bones[n]) throw new Error(`[wod-sim] 뼈를 못 찾음: ${n}`);
  }
  const rest = new Map();
  for (const b of Object.values(bones))
    rest.set(b, { q: b.quaternion.clone(), p: b.position.clone() });
  const anklePos = {
    l: bones.foot_l.getWorldPosition(new Vector3()),
    r: bones.foot_r.getWorldPosition(new Vector3()),
  };
  const footQuat = {
    l: bones.foot_l.getWorldQuaternion(new Quaternion()),
    r: bones.foot_r.getWorldQuaternion(new Quaternion()),
  };
  return { bones, fingers, rest, anklePos, footQuat };
}

export function resetPose(rig) {
  for (const [b, r] of rig.rest) {
    b.quaternion.copy(r.q);
    b.position.copy(r.p);
  }
}

export function rotX(bone, rig, rad) {
  const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), rad);
  bone.quaternion.copy(rig.rest.get(bone).q).multiply(q);
}

// 발목 뼈를 휴식 때의 월드 방향으로 되돌려 발바닥이 바닥에 평평하게 둔다.
export function levelFoot(rig, side) {
  const foot = rig.bones[`foot_${side}`];
  foot.parent.updateWorldMatrix(true, false);
  const parentQ = foot.parent.getWorldQuaternion(new Quaternion());
  foot.quaternion.copy(parentQ.invert().multiply(rig.footQuat[side]));
  foot.updateMatrixWorld(true);
}

// 힘든 정도: 무게(0~1)에 버티는 구간(바닥에서 떼어 무릎을 지날 때까지)을 곱한 값
export function strainOf(progress, loadRel) {
  const x = Math.min(1, Math.max(0, (progress - 0.03) / 0.9));
  return Math.pow(loadRel, 1.4) * Math.sin(Math.PI * x);
}

// 데드리프트 상태(progress)를 캐릭터 뼈와 바에 적용한다. 바 위치도 여기서 정한다.
// bar 는 barbell.glb 의 최상위 노드이고, 없으면 손만 같은 자리로 뻗는다.
// opts.time(초)은 떨림에만 쓴다. 같은 상태와 시간이면 같은 자세가 나온다.
export function applyDeadlift(rig, bar, state, opts = {}) {
  const k = sampleKeys(opts.keys ?? DEADLIFT_KEYS, state.progress);
  const b = rig.bones;
  const strain = strainOf(state.progress, state.loadRel ?? 0);
  const shake = Math.sin((opts.time ?? 0) * TREMBLE_HZ * Math.PI * 2) * strain;
  resetPose(rig);

  // 골반: 로컬 Z 가 월드 위, 로컬 Y 가 월드 뒤
  const pr = rig.rest.get(b.pelvis).p;
  // 무거우면 엉덩이가 먼저 솟고(hipDrop 이 줄고 상체가 더 눕는다), 버티는 구간에서 떨린다
  b.pelvis.position.set(
    pr.x,
    pr.y + k.hipBack,
    pr.z - k.hipDrop + HIP_SHOOT * strain + TREMBLE_M * shake,
  );

  // 상체 숙이기를 척추 네 마디에 나눠 준다
  const lean = (k.lean + LEAN_EXTRA * strain) * RAD;
  for (const [name, share] of Object.entries(LEAN_SPLIT)) rotX(b[name], rig, lean * share);
  // 등 윗부분이 말리고 고개가 떨어진다
  rotX(b.spine_02, rig, lean * LEAN_SPLIT.spine_02 + ROUND_DEG.spine_02 * RAD * strain);
  rotX(b.spine_03, rig, lean * LEAN_SPLIT.spine_03 + ROUND_DEG.spine_03 * RAD * strain);
  rotX(b.neck_01, rig, -lean * 0.5 + NECK_DROP * RAD * strain + TREMBLE_DEG * RAD * shake);
  b.pelvis.updateMatrixWorld(true);

  // 다리: 발은 제자리에 두고 무릎이 앞과 바깥으로 꺾인다
  for (const side of ['l', 'r']) {
    const out = (side === 'l' ? 1 : -1) * k.kneeOut;
    solveTwoBone(
      b[`thigh_${side}`],
      b[`calf_${side}`],
      b[`foot_${side}`],
      rig.anklePos[side],
      new Vector3(out, 0, 1),
    );
    levelFoot(rig, side);
  }

  // 바: 발목 위치를 기준으로 높이와 앞뒤를 정한다
  const mid = rig.anklePos.l.clone().add(rig.anklePos.r).multiplyScalar(0.5);
  const barPos = new Vector3(mid.x, k.barY, mid.z + k.barZ);
  if (bar) bar.position.copy(barPos);

  // 팔: 손목을 바의 손잡이 자리로 뻗는다. 팔꿈치는 뒤로 향한다.
  // 캐릭터의 왼쪽은 월드 +X 다(바 GLB 의 Grip_L 은 -X 라서 이름이 아니라 좌우 위치로 잡는다).
  for (const side of ['l', 'r']) {
    const sx = side === 'l' ? 1 : -1;
    const target = new Vector3(barPos.x + sx * GRIP_X, barPos.y + WRIST_LIFT, barPos.z);
    solveTwoBone(
      b[`upperarm_${side}`],
      b[`lowerarm_${side}`],
      b[`hand_${side}`],
      target,
      new Vector3(sx * 0.4, 0, -1),
    );
  }

  // 손가락은 바를 감아 쥔다
  for (const f of rig.fingers) rotX(f, rig, 70 * RAD);
}
