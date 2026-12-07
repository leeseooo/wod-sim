import { Quaternion, Vector3 } from 'three';
import { BAR_R, DEADLIFT_KEYS, barZShiftFor, legRFor, sampleKeys } from '../data/poses/deadlift.js';
import { softMax } from '../data/poses/curve.js';
import { solveTwoBone } from './ik.js';

const RAD = Math.PI / 180;
// 상체 숙임은 거의 다 골반(힙힌지)이 맡는다. 척추는 휴식(서 있기) 곡선을 지키고 조금만 거든다(등은 중립).
const LEAN_SPLIT = { pelvis: 0.95, spine_01: 0.015, spine_02: 0.015, spine_03: 0.02 };
// 발목 가운데에서 한쪽 발목까지(m): 두 발목 간격 0.41 은 어깨 관절 간격(0.424)의 97%다(발은 어깨너비)
export const STANCE_X = 0.205;
// 위 값들의 기준 몸(남성 모델)의 어깨 관절 간격(m). 다른 체형은 이 비율로 발과 손 간격을 줄이거나 늘린다.
export const REF_SHOULDER_W = 0.424;
const TOE_OUT = 10; // 도, 발끝이 바깥으로
// 바 가운데에서 쥐는 자리까지 거리(m): 두 손 간격 0.48 은 어깨너비(0.424)보다 조금 넓어 다리 바로 바깥을 쥔다.
// 바 GLB 의 Grip 노드(0.27)와 다르다. 쥐는 자리는 바 위 어디든 되고(0.18~0.52 가 거친 면), 손목은 쥔 바보다 WRIST_LIFT 위에 온다.
export const GRIP_X = 0.24;
export const WRIST_LIFT = 0.06;
// 어깨가 좁은 몸은 어깨를 따라 손 간격만 줄이면 손이 허벅지에 붙는다(엉덩이 너비는 어깨만큼 줄지 않는다).
// 줄어든 비율(1 - build)에 이 값(m)을 곱해 손 간격을 더 넓힌다. 기준 몸은 build 가 1 이라 더해지지 않는다.
const GRIP_NARROW_EXTRA = 0.06;
// 팔은 곧게 편다: 어깨와 손목 거리를 팔 길이보다 이만큼 짧게 맞춘다(IK 가 접지 않고 거의 펴는 한계)
const ARM_SLACK = 0;
// barZShift 가 줄어드는 진행 구간
const SHIFT_FADE = [0.75, 0.97];
const BAR_Z_ROUND = 0.016; // m, 바 앞뒤 위치가 다리 앞면에서 표 값으로 넘어가는 모서리를 둥글게 하는 폭
const LEG_ROUND = 0.006; // m, 허벅지에서 정강이로 바가 닿는 면이 바뀌는 모서리를 둥글게 하는 폭
// 무게감: strain(0~1)에 곱해서 자세를 바꾼다. 등은 말지 않고 엉덩이와 떨림으로 보여 준다.
const HIP_SHOOT = 0.1; // m, 엉덩이가 먼저 솟는 높이
const NECK_DROP = 6; // 도, 고개가 살짝 숙는 각도(중립에서 약간)
const TREMBLE_HZ = 17;
const TREMBLE_M = 0.006; // m, 엉덩이 떨림
const TREMBLE_BAR_M = 0.004; // m, 바 떨림
const TREMBLE_DEG = 2.5; // 도
const LEAN_MIN = -20; // 도, 상체 숙임을 찾는 범위
const LEAN_MAX = 100;
const LEAN_STEP = 5;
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
  // 팔 길이(어깨 - 팔꿈치 - 손목): 포즈가 달라도 변하지 않는다
  const armLen =
    bones.upperarm_l
      .getWorldPosition(new Vector3())
      .distanceTo(bones.lowerarm_l.getWorldPosition(new Vector3())) +
    bones.lowerarm_l
      .getWorldPosition(new Vector3())
      .distanceTo(bones.hand_l.getWorldPosition(new Vector3()));
  // 체형 비율: 어깨 간격이 기준 몸과 1% 안이면 정확히 1(기준 몸의 값을 그대로 지킨다)
  const shoulderW = bones.upperarm_l
    .getWorldPosition(new Vector3())
    .distanceTo(bones.upperarm_r.getWorldPosition(new Vector3()));
  const ratio = shoulderW / REF_SHOULDER_W;
  const build = Math.abs(ratio - 1) < 0.01 ? 1 : ratio;
  return {
    bones,
    fingers,
    rest,
    anklePos,
    footQuat,
    armLen,
    build,
    legR: legRFor(athleteScene.userData?.modelSex),
    barZShift: barZShiftFor(athleteScene.userData?.modelSex),
    stanceX: STANCE_X * build,
    gripX: GRIP_X * build + (1 - build) * GRIP_NARROW_EXTRA,
  };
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

// 피로(0..1)에 따른 처짐(도). 지치면 고개가 떨어지고 등이 조금 둥글어진다(양수가 앞으로 숙이는 쪽).
// upright(0..1)는 몸이 곧게 서 있는 정도다. 손발이 바닥에 묶이는 자세에서는 0 이라 접촉이 어긋나지 않는다.
export const SLUMP_NECK = 9;
export const SLUMP_SPINE = 5;
export function fatigueSlump(level, upright = 1) {
  const f = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
  const u = Math.min(1, Math.max(0, Number.isFinite(upright) ? upright : 0));
  return { neck: SLUMP_NECK * f * u, spine: SLUMP_SPINE * f * u };
}

// 골반이 앞으로 숙은 각도(도)에서 곧게 선 정도(0..1). 0 도면 1, 40 도 이상이면 0 이다.
export function uprightOf(pitchDeg) {
  const x = Math.min(1, Math.max(0, 1 - pitchDeg / 40));
  return x * x * (3 - 2 * x);
}

// 상체를 lean(도) 만큼 숙인다. 골반이 거의 다 맡고 척추는 조금만 거든다.
function setTorso(rig, lean) {
  const b = rig.bones;
  for (const [name, share] of Object.entries(LEAN_SPLIT)) rotX(b[name], rig, lean * RAD * share);
}

// 어깨 위치를 월드에서 얻는다(척추에서 어깨까지만 갱신한다)
const shoulderOf = (rig, out) => {
  const u = rig.bones.upperarm_l;
  u.updateWorldMatrix(true, false);
  return out.setFromMatrixPosition(u.matrixWorld);
};

// 어깨와 손목 거리가 팔 길이가 되는 상체 숙임(도)을 찾는다. 팔을 곧게 펴려면 어깨가 바에서 팔 길이만큼 떨어져야 하고,
// 그 거리는 상체를 얼마나 숙였는가에 달려 있다. 해가 둘이면 guess 에 가까운 쪽을 고른다.
// 닿지 못하면 거리가 가장 가까운 숙임을 돌려준다.
function solveLean(rig, wrist, guess) {
  const want = rig.armLen - ARM_SLACK;
  const tmp = new Vector3();
  const gap = (deg) => {
    setTorso(rig, deg);
    return shoulderOf(rig, tmp).distanceTo(wrist) - want;
  };
  const roots = [];
  let closest = guess;
  let closestAbs = Infinity;
  let prevDeg = LEAN_MIN;
  let prevGap = gap(prevDeg);
  for (let deg = LEAN_MIN + LEAN_STEP; deg <= LEAN_MAX + 1e-9; deg += LEAN_STEP) {
    const g = gap(deg);
    if (Math.abs(g) < closestAbs) {
      closestAbs = Math.abs(g);
      closest = deg;
    }
    if (prevGap * g <= 0) {
      // 부호가 바뀐 구간에서 이분법
      let lo = prevDeg;
      let hi = deg;
      let glo = prevGap;
      for (let n = 0; n < 14; n += 1) {
        const mid = (lo + hi) / 2;
        const gm = gap(mid);
        if (glo * gm <= 0) hi = mid;
        else {
          lo = mid;
          glo = gm;
        }
      }
      roots.push((lo + hi) / 2);
    }
    prevDeg = deg;
    prevGap = g;
  }
  if (!roots.length) return closest;
  return roots.reduce((a, c) => (Math.abs(c - guess) < Math.abs(a - guess) ? c : a));
}

// 다리 선분(허벅지, 정강이)의 앞면에 바 중심이 닿는 z(월드, m)를 높이 y 에서 구한다. gap 은 띄울 거리.
// 바는 몸에 스치며 올라가므로 높이마다 다리 앞면이 바의 앞뒤 위치를 정한다.
function legFrontZ(rig, y, gap) {
  const hip = rig.bones.thigh_l.getWorldPosition(new Vector3());
  const knee = rig.bones.calf_l.getWorldPosition(new Vector3());
  const ankle = rig.bones.foot_l.getWorldPosition(new Vector3());
  const want = BAR_R + gap;
  // 높이 y, 앞뒤 z 의 점이 선분 ab(굵기 ra 에서 rb 로 변한다)에서 want 만큼 떨어졌는지의 여유(m)
  const room = (z, a, b, ra, rb) => {
    const abY = b.y - a.y;
    const abZ = b.z - a.z;
    const t = Math.min(
      1,
      Math.max(0, ((y - a.y) * abY + (z - a.z) * abZ) / (abY * abY + abZ * abZ)),
    );
    const d = Math.hypot(y - (a.y + abY * t), z - (a.z + abZ * t));
    return d - (ra + (rb - ra) * t) - want;
  };
  let front = -Infinity;
  const caps = [
    [hip, knee, ...rig.legR.thigh],
    [knee, ankle, ...rig.legR.shin],
  ];
  for (const [a, b, ra, rb] of caps) {
    const top = Math.max(a.z, b.z) + 0.3;
    const bottom = Math.min(a.z, b.z) - 0.2;
    // 앞에서 뒤로 걸어 오다 처음 파고드는 곳 바로 앞이 접점이다
    for (let z = top; z >= bottom; z -= 0.005) {
      if (room(z, a, b, ra, rb) < 0) {
        let lo = z;
        let hi = z + 0.005;
        for (let n = 0; n < 12; n += 1) {
          const mid = (lo + hi) / 2;
          if (room(mid, a, b, ra, rb) < 0) lo = mid;
          else hi = mid;
        }
        front = Number.isFinite(front) ? softMax(front, hi, LEG_ROUND) : hi;
        break;
      }
    }
  }
  return front;
}

// 표가 가정한 바 중심 높이(450 mm 원판 반지름)와 바닥에 놓인 바 중심 높이의 차이만큼을 progress 0 에서 빼고, 0.4 에서 0 이 되게 줄인다.
export const REST_Y_TABLE = 0.225;
export const REST_FADE_P = 0.4;
export function restDrop(restY, progress) {
  if (typeof restY !== 'number' || !Number.isFinite(restY)) return 0;
  const drop = Math.max(0, REST_Y_TABLE - restY);
  const x = Math.min(1, Math.max(0, progress / REST_FADE_P));
  return drop * (1 - x * x * (3 - 2 * x));
}

// 데드리프트 상태(progress)를 캐릭터 뼈와 바에 적용한다. 바 위치도 여기서 정한다.
// bar 는 barbell.glb 의 최상위 노드이고, 없으면 손만 같은 자리로 뻗는다.
// opts.time(초)은 떨림에만 쓴다. 같은 상태와 시간이면 같은 자세가 나온다.
// opts.restY(m)는 바 중심이 바닥에 놓일 때의 높이(가장 큰 원판 반지름)다. 표는 450 mm 원판(0.225)에 맞춰져 있어서,
// 원판이 작으면 바가 그만큼 낮게 놓인다. 낮아진 만큼을 바닥에서 떼는 구간(progress 0.4 까지)에 부드럽게 줄여 넣는다.
// opts.barLift(m)는 손맛 연출(STEP 24)의 바 출렁임이다. 상체 숙임은 출렁이기 전 바로 풀고, 바와 손목과 어깨(쇄골)만 같이
// 올리고 내린다. 팔 모양이 그대로라 손이 바에서 떨어지지 않고, 머리와 골반은 흔들리지 않는다(락아웃 근처에서는 바 1 cm 에
// 상체 숙임이 크게 바뀌어서, 바 높이에 그냥 더하면 머리가 같이 출렁인다).
// 순서: 발과 골반과 다리를 정하고, 바를 표의 높이에서 다리 앞면에 스치게 놓고, 팔이 곧게 펴지도록 상체 숙임을 풀어서 구한다.
// 그래서 팔꿈치는 어느 시점에도 접히지 않고, 바는 정강이와 허벅지를 따라 오른다. 돌려주는 값은 구한 상체 숙임(도).
export function applyDeadlift(rig, bar, state, opts = {}) {
  const k = sampleKeys(opts.keys ?? DEADLIFT_KEYS, state.progress);
  const b = rig.bones;
  const strain = strainOf(state.progress, state.loadRel ?? 0);
  const shake = Math.sin((opts.time ?? 0) * TREMBLE_HZ * Math.PI * 2) * strain;
  resetPose(rig);

  // 골반: 로컬 Z 가 월드 위, 로컬 Y 가 월드 뒤
  const pr = rig.rest.get(b.pelvis).p;
  // 무거우면 엉덩이가 먼저 솟고, 버티는 구간에서 떨린다. 다리가 거의 펴진 뒤에는 솟지 않는다(펴진 다리는 조금만 올려도 무릎이 크게 움직여 발이 끌려 오고 꿈틀댄다)
  const room = Math.min(1, k.hipDrop / 0.2);
  const shoot = HIP_SHOOT * strain * room * room * (3 - 2 * room);
  b.pelvis.position.set(pr.x, pr.y + k.hipBack, pr.z - k.hipDrop + shoot + TREMBLE_M * shake);

  // 발은 어깨너비로 벌린다
  const ankle = {
    l: rig.anklePos.l.clone().setX(rig.stanceX),
    r: rig.anklePos.r.clone().setX(-rig.stanceX),
  };
  // 다리: 발은 제자리에 두고 무릎이 앞과 바깥으로 꺾인다. 발끝은 약간 바깥을 본다.
  const placeLegs = () => {
    for (const side of ['l', 'r']) {
      const out = (side === 'l' ? 1 : -1) * k.kneeOut;
      solveTwoBone(
        b[`thigh_${side}`],
        b[`calf_${side}`],
        b[`foot_${side}`],
        ankle[side],
        new Vector3(out, 0, 1),
      );
      levelFoot(rig, side);
      toeOut(b[`foot_${side}`], side === 'l' ? TOE_OUT * RAD : -TOE_OUT * RAD);
    }
  };

  // 바 높이는 표가 정하고 앞뒤는 다리 앞면이 정한다. 상체 숙임은 팔이 곧게 펴지는 값을 푼다.
  // 골반이 숙으면 고관절 자리가 조금 움직여 다리가 변하므로 두 번 돌려 맞춘다.
  const midX = (ankle.l.x + ankle.r.x) / 2;
  const barY = k.barY - restDrop(opts.restY, state.progress) + TREMBLE_BAR_M * shake;
  const barPos = new Vector3(midX, barY, 0);
  // 락아웃에 다가갈수록 바닥값 이동을 0 으로 풀어, 바가 엉덩이가 나오는 만큼 서서히 앞으로 나오게 한다
  const x = Math.min(
    1,
    Math.max(0, (state.progress - SHIFT_FADE[0]) / (SHIFT_FADE[1] - SHIFT_FADE[0])),
  );
  const shiftLeft = 1 - x * x * (3 - 2 * x);
  const wrist = { l: new Vector3(), r: new Vector3() };
  let leanDeg = k.lean;
  for (let pass = 0; pass < 2; pass += 1) {
    setTorso(rig, leanDeg);
    b.pelvis.updateMatrixWorld(true);
    placeLegs();
    // 다리 앞면과 표 값 중 큰 쪽을 따르되 둘이 바뀌는 곳은 둥글게 이어서, 바 앞뒤 속도가 꺾이지 않게 한다
    barPos.z = softMax(legFrontZ(rig, barY, k.barGap), k.barZ + rig.barZShift * shiftLeft, BAR_Z_ROUND);
    wrist.l.set(barPos.x + rig.gripX, barPos.y + WRIST_LIFT, barPos.z);
    wrist.r.set(barPos.x - rig.gripX, barPos.y + WRIST_LIFT, barPos.z);
    leanDeg = solveLean(rig, wrist.l, leanDeg);
  }
  setTorso(rig, leanDeg);
  // 고개는 중립에서 약간만: 몸통이 눕는 만큼 목이 펴져 시선이 앞을 본다
  rotX(
    b.neck_01,
    rig,
    -leanDeg * RAD * 0.45 + NECK_DROP * RAD * strain + TREMBLE_DEG * RAD * shake,
  );
  b.pelvis.updateMatrixWorld(true);
  placeLegs();
  const lift = opts.barLift ?? 0;
  if (lift !== 0) {
    barPos.y += lift;
    wrist.l.y += lift;
    wrist.r.y += lift;
    for (const side of ['l', 'r']) liftY(b[`clavicle_${side}`] ?? b[`upperarm_${side}`], lift);
  }
  if (bar) bar.position.copy(barPos);

  // 팔: 손목을 바의 손잡이 자리로 뻗는다. 팔꿈치는 뒤로 향한다.
  // 캐릭터의 왼쪽은 월드 +X 다(바 GLB 의 Grip_L 은 -X 라서 이름이 아니라 좌우 위치로 잡는다).
  for (const side of ['l', 'r']) {
    const sx = side === 'l' ? 1 : -1;
    solveTwoBone(
      b[`upperarm_${side}`],
      b[`lowerarm_${side}`],
      b[`hand_${side}`],
      wrist[side],
      new Vector3(sx * 0.4, 0, -1),
    );
  }

  // 손가락은 바를 감아 쥔다
  for (const f of rig.fingers) rotX(f, rig, 70 * RAD);
  return leanDeg;
}

// 뼈를 월드에서 위로 dy(m) 옮긴다(부모의 회전과 크기를 거쳐 로컬 위치로 바꾼다)
function liftY(bone, dy) {
  const p = bone.getWorldPosition(new Vector3());
  p.y += dy;
  bone.position.copy(bone.parent.worldToLocal(p));
  bone.updateMatrixWorld(true);
}

// 발을 월드 Y 축으로 돌려 발끝이 바깥을 보게 한다(levelFoot 다음에 부른다)
function toeOut(foot, rad) {
  foot.parent.updateWorldMatrix(true, false);
  const parentQ = foot.parent.getWorldQuaternion(new Quaternion());
  const world = foot.getWorldQuaternion(new Quaternion());
  const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rad);
  foot.quaternion.copy(parentQ.invert().multiply(yaw.multiply(world)));
  foot.updateMatrixWorld(true);
}
