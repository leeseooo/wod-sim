// 사람 동작(PoseBuf)을 선수 몸 뼈대(UE 65개 뼈, T 포즈)에 옮긴다.
//
// 동작 함수는 "모든 뼈 축이 세계와 나란한 서 있는 기준 자세"에서 뼈마다 돌린 값(Euler delta)을 낸다.
// 이 몸의 뼈는 축이 뼈 방향을 따라 누워 있고 팔은 벌어진 T 포즈라서, 기준 자세의 세계 회전 Rref 를 먼저 정한다.
//   Rref(뼈) = 덮어쓴 값 ?? Rref(부모) * 휴식 로컬 회전
//   로컬 회전 = inv(Rref(부모)) * delta * Rref(뼈)
//   로컬 위치 = 휴식 위치 + inv(Rref(부모)) * 이동량
// 덮어쓰는 뼈: 위팔(팔을 내린다), 허벅지와 종아리(곧게 세운다). 발은 휴식 때 평평하게 서 있어 그대로 둔다.
import { Euler, Quaternion, Vector3 } from 'three';

const RAD = Math.PI / 180;
const DOWN = new Vector3(0, -1, 0);

// 동작 함수의 뼈 이름 -> [[GLB 뼈, 회전 몫], ...]. 몫이 둘이면 회전을 나눠 준다(척추).
export const BONE_MAP = {
  pelvis: [['pelvis', 1]],
  spine: [
    ['spine_01', 0.5],
    ['spine_02', 0.5],
  ],
  chest: [['spine_03', 1]],
  neck: [['neck_01', 1]],
  head: [['Head', 1]],
  clavicleL: [['clavicle_l', 1]],
  clavicleR: [['clavicle_r', 1]],
  shoulderL: [['upperarm_l', 1]],
  shoulderR: [['upperarm_r', 1]],
  elbowL: [['lowerarm_l', 1]],
  elbowR: [['lowerarm_r', 1]],
  wristL: [['hand_l', 1]],
  wristR: [['hand_r', 1]],
  hipL: [['thigh_l', 1]],
  hipR: [['thigh_r', 1]],
  kneeL: [['calf_l', 1]],
  kneeR: [['calf_r', 1]],
  ankleL: [['foot_l', 1]],
  ankleR: [['foot_r', 1]],
  ballL: [['ball_l', 1]],
  ballR: [['ball_r', 1]],
};

const FINGERS = ['index', 'middle', 'ring', 'pinky'];

// 몸을 만들 때 있어야 하는 뼈
export const REQUIRED_BONES = [
  'root',
  ...Object.values(BONE_MAP).flatMap((list) => list.map(([n]) => n)),
];

// bones: 이름 -> THREE.Bone (휴식 자세 그대로, 부모와 이어져 있어야 한다)
// opt.armOut: 팔이 몸에서 벌어진 각도(도)
// opt.height: 키(m)
export function createRetarget(bones, opt = {}) {
  for (const n of REQUIRED_BONES) {
    if (!bones[n]) throw new Error(`[wod-sim] 뼈를 못 찾음: ${n}`);
  }
  const armOut = (opt.armOut ?? 6) * RAD;
  bones.root.updateWorldMatrix(true, true);
  const worldQ = (b) => b.getWorldQuaternion(new Quaternion());
  const worldP = (b) => b.getWorldPosition(new Vector3());
  const dir = (a, b) => worldP(b).sub(worldP(a)).normalize();
  const swingTo = (from, to, bone) => new Quaternion().setFromUnitVectors(from, to).multiply(worldQ(bone));

  // 기준 자세에서 뼈를 덮어 쓰는 값
  const override = new Map();
  for (const [s, side] of [
    ['l', 1],
    ['r', -1],
  ]) {
    const neutralArm = new Vector3(side * Math.sin(armOut), -Math.cos(armOut), 0);
    override.set(`upperarm_${s}`, swingTo(dir(bones[`upperarm_${s}`], bones[`lowerarm_${s}`]), neutralArm, bones[`upperarm_${s}`]));
    override.set(`thigh_${s}`, swingTo(dir(bones[`thigh_${s}`], bones[`calf_${s}`]), DOWN, bones[`thigh_${s}`]));
    override.set(`calf_${s}`, swingTo(dir(bones[`calf_${s}`], bones[`foot_${s}`]), DOWN, bones[`calf_${s}`]));
    override.set(`foot_${s}`, worldQ(bones[`foot_${s}`]));
  }

  // 위에서 아래로 Rref 를 채운다
  const rest = new Map();
  const ref = new Map();
  (function walk(b, parentRef) {
    rest.set(b, { q: b.quaternion.clone(), p: b.position.clone() });
    const r = override.get(b.name) ?? (parentRef ? parentRef.clone().multiply(b.quaternion) : worldQ(b));
    ref.set(b, r);
    for (const c of b.children) if (c.isBone) walk(c, r);
  })(bones.root, null);
  // 부모 기준 회전의 역. 맨 위 뼈(root)는 뼈가 아닌 부모 노드(아마추어)의 세계 회전을 기준으로 삼는다
  const invParent = new Map();
  for (const b of ref.keys()) {
    const pr = b.parent?.isBone ? ref.get(b.parent) : b.parent ? b.parent.getWorldQuaternion(new Quaternion()) : new Quaternion();
    invParent.set(b, pr.clone().invert());
  }

  // 치수: 허벅지와 종아리를 곧게 편 길이로 잰다. 골반은 곧게 편 다리 위 높이로 올려 둔다(발은 휴식 때 높이 그대로).
  const hip = worldP(bones.thigh_l);
  const knee = worldP(bones.calf_l);
  const ankle = worldP(bones.foot_l);
  const thigh = hip.distanceTo(knee);
  const shin = knee.distanceTo(ankle);
  const ankleY = ankle.y;
  const hipY = ankleY + thigh + shin;
  const lift = hipY - hip.y;
  const height = opt.height ?? hipY / 0.52;
  const ball = worldP(bones.ball_l);
  const d = {
    H: height,
    hipY,
    ankleY,
    thigh,
    shin,
    legLen: thigh + shin,
    lift,
    ballLen: ball.z - ankle.z,
    ballDrop: ankle.y - ball.y,
  };

  // 손가락: 동작 함수의 fingers{L,R}.x 를 손바닥 쪽(몸 안쪽)으로 말리는 각도로 쓴다
  const fingerBones = { L: [], R: [] };
  for (const [side, s] of [
    ['L', 'l'],
    ['R', 'r'],
  ]) {
    for (const f of FINGERS)
      for (const k of ['01', '02', '03']) {
        const b = bones[`${f}_${k}_${s}`];
        if (b) fingerBones[side].push(b);
      }
  }

  const euler = new Euler();
  const q = new Quaternion();
  const v = new Vector3();

  function setRot(b, x, y, z) {
    euler.set(x, y, z, 'XYZ');
    q.setFromEuler(euler);
    b.quaternion.copy(invParent.get(b)).multiply(q).multiply(ref.get(b));
  }

  function setPos(b, p) {
    const r = rest.get(b);
    if (p) {
      v.set(p[0], p[1], p[2]).applyQuaternion(invParent.get(b));
      b.position.copy(r.p).add(v);
    } else b.position.copy(r.p);
  }

  // 동작 버퍼를 뼈에 쓴다
  function apply(buf) {
    for (const [name, list] of Object.entries(BONE_MAP)) {
      const r = buf.rot.get(name);
      const p = buf.pos.get(name);
      for (const [boneName, share] of list) {
        const b = bones[boneName];
        if (r) setRot(b, r[0] * share, r[1] * share, r[2] * share);
        else b.quaternion.copy(invParent.get(b)).multiply(ref.get(b));
        if (boneName === 'pelvis') {
          const lifted = p ? [p[0], p[1] + d.lift, p[2]] : [0, d.lift, 0];
          setPos(b, lifted);
        } else if (p && share === 1) setPos(b, p);
        else setPos(b, null);
      }
    }
    // 손가락 말기. 왼손은 몸 안쪽이 -X, 오른손은 +X
    for (const [side, sign] of [
      ['L', 1],
      ['R', -1],
    ]) {
      const c = buf.rot.get(`fingers${side}`)?.[0] ?? 0;
      for (const b of fingerBones[side]) setRot(b, 0, 0, sign * c);
    }
  }

  // 휴식 로컬 값으로 되돌린다(그냥 T 포즈)
  function reset() {
    for (const [b, r] of rest) {
      b.quaternion.copy(r.q);
      b.position.copy(r.p);
    }
  }

  return { d, apply, reset, rest, ref, override };
}
