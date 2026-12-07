import { Quaternion, Vector3 } from 'three';
import {
  ELBOW_KEYS,
  FACE_CLEAR,
  FACE_GATE,
  HEAD_BACK,
  HEAD_BACK_SPAN,
  NECK_DROP,
  OVER_FWD,
  OVER_GRIP,
  OVER_REACH,
  RACK_BAR,
  TREMBLE_BAR_M,
  TREMBLE_HIP_FROM,
  TREMBLE_HZ,
  TREMBLE_M,
  elbowAt,
  gripOffset,
  squatPoseAt,
  thrusterStrain,
} from '../data/poses/thruster.js';
import { solveTwoBone } from './ik.js';
import { fatigueSlump, levelFoot, resetPose, rotX, uprightOf } from './pose.js';

export { ELBOW_KEYS };

const RAD = Math.PI / 180;
const Y_AXIS = new Vector3(0, 1, 0);
const TOE_OUT = 10; // 도, 발끝이 바깥으로(데드리프트와 같다)
// 상체 숙임은 거의 다 골반이 맡고 척추는 조금만 거든다(pose.js 의 LEAN_SPLIT 과 같다)
const LEAN_SPLIT = { pelvis: 0.95, spine_01: 0.015, spine_02: 0.015, spine_03: 0.02 };
// 지칠 때 처지는 등은 척추 세 마디가 나눠 맡는다(pose-burpee.js 와 같다)
const SLUMP_SPLIT = { spine_01: 0.3, spine_02: 0.35, spine_03: 0.35 };
const HEAD_LEVEL = 0.6; // 몸통이 숙은 만큼 목이 되펴서 시선을 앞에 두는 비율(음수 방향으로 푼다)
// 기준 몸(athlete.glb, 남성)이 서 있을 때 골반 뼈의 월드 높이(m)
const REF_PELVIS_Y = 0.9491;

// 휴식 자세에서 한 번만 재 두는 값(리그마다). 포즈는 항상 휴식에서 다시 만든다.
const restCache = new WeakMap();

function restInfo(rig) {
  let info = restCache.get(rig);
  if (info) return info;
  resetPose(rig);
  rig.bones.pelvis.parent.updateMatrixWorld(true);
  const pelvis = rig.bones.pelvis.getWorldPosition(new Vector3());
  // 표의 골반 높이는 기준 몸(남성) 값이다. 다리가 짧은 몸은 같은 비율로 낮춰야 발이 바닥에 닿는다.
  const hipRatio = pelvis.y / REF_PELVIS_Y;
  const ball = rig.bones.ball_l ?? rig.bones.foot_l;
  const midFootZ = (rig.anklePos.l.z + ball.getWorldPosition(new Vector3()).z) / 2;
  info = { hipScale: Math.abs(hipRatio - 1) < 0.005 ? 1 : hipRatio, midFootZ };
  restCache.set(rig, info);
  return info;
}

// 발 가운데(발목과 발볼의 가운데)의 앞뒤 위치(월드 z, m). 바가 이 위에 있어야 균형이 맞다.
export const midFootZ = (rig) => restInfo(rig).midFootZ;

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const clamp01 = (x) => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));

// 상체를 lean(도) 만큼 숙이고 등을 slump(도) 만큼 처지게 한다
function setTorso(rig, lean, slump) {
  const b = rig.bones;
  for (const [name, share] of Object.entries(LEAN_SPLIT)) {
    const sl = SLUMP_SPLIT[name] ?? 0;
    rotX(b[name], rig, (lean * share + slump * sl) * RAD);
  }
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
  const yaw = new Quaternion().setFromAxisAngle(Y_AXIS, rad);
  foot.quaternion.copy(parentQ.invert().multiply(yaw.multiply(world)));
  foot.updateMatrixWorld(true);
}

// 손 뼈의 손가락 방향(로컬 +Y)이 월드 방향 dir 을 향하게 돌린다
function aimHand(hand, dir) {
  hand.updateWorldMatrix(true, false);
  const q = hand.getWorldQuaternion(new Quaternion());
  const cur = new Vector3(0, 1, 0).applyQuaternion(q);
  const delta = new Quaternion().setFromUnitVectors(cur, dir.clone().normalize());
  hand.parent.updateWorldMatrix(true, false);
  const parentQ = hand.parent.getWorldQuaternion(new Quaternion());
  hand.quaternion.copy(parentQ.invert().multiply(delta.multiply(q)));
  hand.updateMatrixWorld(true);
}

// 스러스터 상태(core/thruster.js)를 캐릭터 뼈와 바에 적용한다. 바 가운데의 월드 위치(Vector3)를 돌려준다.
// state: { squat 0..1 앉은 깊이, press 0..1 팔이 민 정도, loadRel }. phase 와 progress 는 읽지 않는다.
//   (코어가 단계마다 squat 과 press 로 다 풀어 주므로 두 값만 있으면 자세가 정해진다.)
// opts.time(초)은 무거울 때 떨림에만 쓴다. 같은 상태와 시간이면 같은 자세가 나온다.
// opts.fatigue(0..1)는 지칠수록 고개가 떨어지고 등이 둥글어진다(서 있는 만큼만). 팔은 처진 어깨에서 다시 풀어 손이 바에 붙어 있다.
// opts.barLift(m)는 손맛 연출(STEP 24)의 바 출렁임이다. 바와 손목과 어깨(쇄골)를 같이 올리고 내려서 팔 모양이 그대로이고,
// 머리와 골반은 흔들리지 않는다.
// 순서: 골반과 상체와 다리와 고개를 정하고, 어깨와 쇄골에서 바 자리(랙 ~ 머리 위 사이)를 구하고, 손목을 바에 붙여 팔을 푼다.
// bar 는 barbell.glb 의 최상위 노드이고(바는 X 축으로 길다), 없으면 손만 같은 자리로 뻗는다.
export function applyThruster(rig, bar, state, opts = {}) {
  const b = rig.bones;
  const info = restInfo(rig);
  resetPose(rig);

  const squat = clamp01(state.squat);
  const press = clamp01(state.press);
  const k = squatPoseAt(squat);
  const hs = info.hipScale;
  const strain = thrusterStrain(squat, press, state.loadRel);
  const shake = Math.sin((opts.time ?? 0) * TREMBLE_HZ * Math.PI * 2) * strain;

  // 골반: 로컬 Z 가 월드 위, 로컬 Y 가 월드 뒤
  const pr = rig.rest.get(b.pelvis).p;
  b.pelvis.position.set(
    pr.x,
    pr.y + k.hipBack * hs,
    pr.z - k.hipDrop * hs + TREMBLE_M * smooth(squat / TREMBLE_HIP_FROM) * shake,
  );

  // 지치면 서 있는 만큼만 처진다(앉으면 몸통이 숙어서 줄어든다)
  const slump = fatigueSlump(opts.fatigue ?? 0, uprightOf(k.lean));
  setTorso(rig, k.lean, slump.spine);
  b.pelvis.updateMatrixWorld(true);

  // 다리: 발은 어깨너비로 제자리에 두고 무릎이 앞과 바깥으로 꺾인다
  for (const side of ['l', 'r']) {
    const sx = side === 'l' ? 1 : -1;
    const ankle = rig.anklePos[side].clone().setX(sx * rig.stanceX);
    solveTwoBone(
      b[`thigh_${side}`],
      b[`calf_${side}`],
      b[`foot_${side}`],
      ankle,
      new Vector3(sx * k.kneeOut, 0, 1),
    );
    levelFoot(rig, side);
    toeOut(b[`foot_${side}`], sx * TOE_OUT * RAD);
  }

  // 고개: 몸통이 숙은 만큼 되펴 앞을 보고, 바가 얼굴 앞을 지날 때 뒤로 젖힌다. 무거우면 살짝 숙인다.
  const headBump = press < HEAD_BACK_SPAN ? Math.sin((Math.PI * press) / HEAD_BACK_SPAN) ** 2 : 0;
  rotX(
    b.neck_01,
    rig,
    (-k.lean * HEAD_LEVEL - HEAD_BACK * headBump + NECK_DROP * strain + slump.neck) * RAD,
  );
  b.neck_01.updateMatrixWorld(true);

  // 바 자리. 랙은 쇄골 앞이고 머리 위는 어깨 바로 위에 팔을 곧게 편 자리다. 사이는 곧게 잇되 얼굴 앞은 돌아간다.
  const clavL = b.clavicle_l ?? b.upperarm_l;
  const clavR = b.clavicle_r ?? b.upperarm_r;
  const chest = clavL
    .getWorldPosition(new Vector3())
    .add(clavR.getWorldPosition(new Vector3()))
    .multiplyScalar(0.5);
  // 가슴이 서 있는 방향(yz 평면): 척추 위쪽에서 목뿌리까지
  const up = b.neck_01
    .getWorldPosition(new Vector3())
    .sub(b.spine_03.getWorldPosition(new Vector3()));
  up.x = 0;
  up.normalize();
  const fwd = new Vector3(0, -up.z, up.y);
  const rack = chest.clone().addScaledVector(up, RACK_BAR.up).addScaledVector(fwd, RACK_BAR.fwd);
  rack.x = 0;

  const shoulder = b.upperarm_l.getWorldPosition(new Vector3());
  const reachMax = rig.armLen * OVER_REACH;
  const dx = rig.gripX - shoulder.x;
  const h = Math.sqrt(Math.max(0, reachMax * reachMax - dx * dx - OVER_FWD * OVER_FWD));
  const over = new Vector3(0, shoulder.y + h - OVER_GRIP.y, shoulder.z + OVER_FWD - OVER_GRIP.z);

  const barPos = rack.clone().lerp(over, press);
  const head = b.Head.getWorldPosition(new Vector3());
  // 얼굴 앞 높이에서는 바가 얼굴보다 앞에 있어야 한다. 높이는 press 에 따라 곧게 오르므로 그 높이로 문을 연다.
  const g = FACE_GATE;
  const gate =
    smooth((barPos.y - head.y - g.inLo) / (g.inHi - g.inLo)) *
    (1 - smooth((barPos.y - head.y - g.outLo) / (g.outHi - g.outLo)));
  barPos.z += Math.max(0, head.z + FACE_CLEAR - barPos.z) * gate;

  const grip = gripOffset(press);
  const wrist = {
    l: new Vector3(barPos.x + rig.gripX, barPos.y + grip.y, barPos.z + grip.z),
    r: new Vector3(barPos.x - rig.gripX, barPos.y + grip.y, barPos.z + grip.z),
  };

  // 출렁임(STEP 24)과 떨림: 바와 손목과 쇄골을 같이 움직인다
  const lift = (opts.barLift ?? 0) + TREMBLE_BAR_M * shake;
  if (lift !== 0) {
    barPos.y += lift;
    wrist.l.y += lift;
    wrist.r.y += lift;
    for (const side of ['l', 'r']) liftY(b[`clavicle_${side}`] ?? b[`upperarm_${side}`], lift);
  }
  if (bar) bar.position.copy(barPos);

  // 팔: 손목을 바의 쥐는 자리로 뻗는다. 팔꿈치는 랙에서 앞과 위, 밀 때 아래, 머리 위에서 앞이다.
  const e = elbowAt(press);
  const toBar = new Vector3(0, -grip.y, -grip.z);
  for (const side of ['l', 'r']) {
    const sx = side === 'l' ? 1 : -1;
    solveTwoBone(
      b[`upperarm_${side}`],
      b[`lowerarm_${side}`],
      b[`hand_${side}`],
      wrist[side],
      new Vector3(sx * e.out, e.up, e.fwd),
    );
    aimHand(b[`hand_${side}`], toBar);
  }

  // 손가락은 바를 감아 쥔다
  for (const f of rig.fingers) rotX(f, rig, 70 * RAD);
  return barPos;
}
