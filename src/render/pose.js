import { Quaternion, Vector3 } from 'three';
import { DEADLIFT_KEYS, sampleKeys } from '../data/poses/deadlift.js';
import { solveTwoBone } from './ik.js';

const RAD = Math.PI / 180;
const LEAN_SPLIT = { pelvis: 0.3, spine_01: 0.25, spine_02: 0.25, spine_03: 0.2 };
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

function resetPose(rig) {
  for (const [b, r] of rig.rest) {
    b.quaternion.copy(r.q);
    b.position.copy(r.p);
  }
}

function rotX(bone, rig, rad) {
  const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), rad);
  bone.quaternion.copy(rig.rest.get(bone).q).multiply(q);
}

// 발목 뼈를 휴식 때의 월드 방향으로 되돌려 발바닥이 바닥에 평평하게 둔다.
function levelFoot(rig, side) {
  const foot = rig.bones[`foot_${side}`];
  foot.parent.updateWorldMatrix(true, false);
  const parentQ = foot.parent.getWorldQuaternion(new Quaternion());
  foot.quaternion.copy(parentQ.invert().multiply(rig.footQuat[side]));
  foot.updateMatrixWorld(true);
}

// 데드리프트 상태(progress)를 캐릭터 뼈와 바에 적용한다. 바 위치도 여기서 정한다.
// bar 는 barbell.glb 의 최상위 노드이고, 없으면 손만 같은 자리로 뻗는다.
export function applyDeadlift(rig, bar, state, keys = DEADLIFT_KEYS) {
  const k = sampleKeys(keys, state.progress);
  const b = rig.bones;
  resetPose(rig);

  // 골반: 로컬 Z 가 월드 위, 로컬 Y 가 월드 뒤
  const pr = rig.rest.get(b.pelvis).p;
  b.pelvis.position.set(pr.x, pr.y + k.hipBack, pr.z - k.hipDrop);

  // 상체 숙이기를 척추 네 마디에 나눠 준다
  const lean = k.lean * RAD;
  for (const [name, share] of Object.entries(LEAN_SPLIT)) rotX(b[name], rig, lean * share);
  rotX(b.neck_01, rig, -lean * 0.5);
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
  const grip = bar?.getObjectByName?.('Grip_L') ? null : 0.27;
  for (const side of ['l', 'r']) {
    const sx = side === 'l' ? 1 : -1;
    let target;
    const gripNode = bar?.getObjectByName?.(`Grip_${side.toUpperCase()}`);
    if (gripNode) {
      bar.updateMatrixWorld(true);
      target = gripNode.getWorldPosition(new Vector3());
    } else {
      target = new Vector3(barPos.x + sx * (grip ?? 0.27), barPos.y, barPos.z);
    }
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
