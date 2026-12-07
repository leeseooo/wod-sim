import { Matrix4, Quaternion, Vector3 } from 'three';
import { flightSecOf, fallSecOf, TUNE, wallballView } from '../core/wallball.js';
import {
  BODY,
  CATCH_GRIP,
  CATCH_OFF,
  DIP,
  DRIVE_END,
  FALL_END,
  HOLD_GRIP,
  HOLD_OFF,
  PASS_BUMP,
  PUSH_GRIP,
  RELEASE_OFF,
  depthAt,
  dipAt,
  driveEase,
  fallFrac,
  flightFrac,
  hermite,
  smoother,
  smoothFrac,
} from '../data/poses/wallball.js';
import { easeArmTarget } from './pose-burpee.js';
import { solveTwoBone } from './ik.js';
import { fatigueSlump, levelFoot, resetPose, rotX, uprightOf } from './pose.js';

const RAD = Math.PI / 180;
const Y_AXIS = new Vector3(0, 1, 0);

// 표적 기둥 뿌리의 월드 z. 표적 판은 기둥 앞면(선수 쪽)에 있고, 원반 앞면은 뿌리에서 0.0675 m 앞이다.
export const WALLBALL_Z = 0.85;
// 표적 가운데 높이(m)
export const TARGET_H = { male: 3.05, female: 2.74 };
// 메디신 볼 반지름(m)
export const BALL_R = 0.178;
// 표적 원반 앞면의 월드 z(공이 이보다 BALL_R 뒤에서 닿는다)
export const TARGET_FACE_Z = WALLBALL_Z - 0.0675;
// 손바닥 점: 손목 뼈에서 손가락 쪽으로 PALM_L, 손바닥 면 쪽으로 PALM_D(m). 손의 월드 방향을 따라간다.
export const PALM_L = 0.075;
export const PALM_D = 0.03;

// 기준 몸(athlete.glb, 남성)이 서 있을 때 골반 뼈의 월드 높이(m)
const REF_PELVIS_Y = 0.9491;

// 휴식 자세에서 한 번만 재 두는 값(리그마다)
const restCache = new WeakMap();

function restInfo(rig) {
  let info = restCache.get(rig);
  if (info) return info;
  resetPose(rig);
  const b = rig.bones;
  b.pelvis.parent.updateMatrixWorld(true);
  const pelvis = b.pelvis.getWorldPosition(new Vector3());
  const hipRatio = pelvis.y / REF_PELVIS_Y;
  const hipScale = Math.abs(hipRatio - 1) < 0.005 ? 1 : hipRatio;
  // 서 있을 때 다리를 topStraight 까지만 펴도록 골반을 낮춘다(발목은 어깨너비 자리에 둔다)
  const hip = b.thigh_l.getWorldPosition(new Vector3());
  const knee = b.calf_l.getWorldPosition(new Vector3());
  const ankle = b.foot_l.getWorldPosition(new Vector3());
  const legLen = hip.distanceTo(knee) + knee.distanceTo(ankle);
  const target = new Vector3(rig.stanceX, rig.anklePos.l.y, rig.anklePos.l.z);
  const topDrop = Math.max(0, hip.distanceTo(target) - BODY.topStraight * legLen);
  info = { pelvis, hipScale, topDrop, side: {} };
  for (const s of ['l', 'r']) {
    const hand = b[`hand_${s}`];
    const q = hand.getWorldQuaternion(new Quaternion());
    // 휴식에서 손가락은 로컬 +Y, 손바닥은 월드 아래(-Y)를 본다. 손바닥 방향을 로컬 축으로 바꿔 둔다.
    const fl = new Vector3(0, 1, 0);
    const fRest = fl.clone().applyQuaternion(q);
    const down = new Vector3(0, -1, 0);
    down.addScaledVector(fRest, -down.dot(fRest)).normalize();
    const pnl = down.applyQuaternion(q.clone().invert()).normalize();
    const tl = new Vector3().crossVectors(fl, pnl);
    info.side[s] = {
      fl,
      pnl,
      localBasis: new Matrix4().makeBasis(fl, pnl, tl),
      palmLocal: fl.clone().multiplyScalar(PALM_L).addScaledVector(pnl, PALM_D),
    };
  }
  restCache.set(rig, info);
  return info;
}

// 손바닥 점의 월드 위치(손 뼈의 지금 방향에서 잰다). 손바닥은 이 점에서 공 표면에 닿는다.
export function palmPoint(rig, side) {
  const info = restInfo(rig);
  const hand = rig.bones[`hand_${side}`];
  hand.updateWorldMatrix(true, false);
  const q = hand.getWorldQuaternion(new Quaternion());
  return info.side[side].palmLocal
    .clone()
    .applyQuaternion(q)
    .add(hand.getWorldPosition(new Vector3()));
}

// 뼈의 월드 방향을 정한다(부모의 현재 월드 방향을 반영해 로컬 값을 구한다).
function setWorldQuat(bone, worldQ) {
  bone.parent.updateWorldMatrix(true, false);
  const parentQ = bone.parent.getWorldQuaternion(new Quaternion());
  bone.quaternion.copy(parentQ.invert().multiply(worldQ));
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

const v3 = (a) => new Vector3(a[0], a[1], a[2]);
const mix = (a, b, t) => a + (b - a) * t;

// 몸(골반, 척추, 목, 다리)을 앉은 정도 d(0..1)로 만든다. 팔은 건드리지 않는다.
// 돌려주는 값: 어깨 가운데 S 와 상체 숙임 합계(rad, 공이 따라 돈다)
function poseBody(rig, info, d, fatigue) {
  const b = rig.bones;
  resetPose(rig);
  const topY = info.pelvis.y - info.topDrop;
  const hipY = mix(topY, BODY.bottomHipY * info.hipScale, d);
  const hipZ = mix(info.pelvis.z, BODY.bottomHipZ, d);
  const lean = BODY.bottomLean * d;
  const pr = rig.rest.get(b.pelvis).p;
  // 골반: 로컬 Z 가 월드 위, 로컬 Y 가 월드 뒤
  b.pelvis.position.set(pr.x, pr.y - (hipZ - info.pelvis.z), pr.z + (hipY - info.pelvis.y));
  const slump = fatigueSlump(fatigue, uprightOf(lean));
  for (const [name, share] of Object.entries(BODY.split)) {
    const extra = name === 'pelvis' ? 0 : slump.spine * share;
    rotX(b[name], rig, (lean * share + extra) * RAD);
  }
  // 앉으면 상체가 숙는 만큼 목을 들어 앞을 본다
  rotX(b.neck_01, rig, (-lean * 0.45 + slump.neck) * RAD);
  b.pelvis.updateMatrixWorld(true);

  // 다리: 발은 어깨너비로 제자리, 무릎은 앞과 바깥으로 꺾인다. 발끝은 약간 바깥을 본다.
  for (const s of ['l', 'r']) {
    const sx = s === 'l' ? 1 : -1;
    const target = new Vector3(sx * rig.stanceX, rig.anklePos[s].y, rig.anklePos[s].z);
    solveTwoBone(
      b[`thigh_${s}`],
      b[`calf_${s}`],
      b[`foot_${s}`],
      target,
      new Vector3(sx * BODY.kneeOut * d, 0, 1),
    );
    levelFoot(rig, s);
    toeOut(b[`foot_${s}`], sx * BODY.toeOut * RAD);
  }

  const S = b.upperarm_l
    .getWorldPosition(new Vector3())
    .add(b.upperarm_r.getWorldPosition(new Vector3()))
    .multiplyScalar(0.5);
  return { S, tilt: (lean + slump.spine) * RAD };
}

// 어깨 기준 위치 off 를 상체 숙임만큼 돌려 월드 위치로 만든다
function torsoPoint(S, tilt, off) {
  const o = v3(off);
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  return new Vector3(S.x + o.x, S.y + o.y * c - o.z * s, S.z + o.y * s + o.z * c);
}

// 손바닥이 공에 닿는 방향 두 값 사이를 섞는다
function mixGrip(a, b, t) {
  return { c: a.c.map((x, i) => mix(x, b.c[i], t)), f: a.f.map((x, i) => mix(x, b.f[i], t)) };
}

// 손이 공(가운데 H)을 잡는 자세로 팔을 뻗고 손 방향을 맞춘다
function placeArms(rig, info, H, grip, bendOut) {
  const b = rig.bones;
  for (const s of ['l', 'r']) {
    const sx = s === 'l' ? 1 : -1;
    const side = info.side[s];
    const c = new Vector3(sx * grip.c[0], grip.c[1], grip.c[2]).normalize();
    const n = c.clone().negate();
    const f0 = new Vector3(0, grip.f[1], grip.f[2]);
    const f = f0.addScaledVector(n, -f0.dot(n)).normalize();
    const t = new Vector3().crossVectors(f, n);
    const rot = new Matrix4().makeBasis(f, n, t).multiply(side.localBasis.clone().transpose());
    const q = new Quaternion().setFromRotationMatrix(rot);
    const palm = H.clone().addScaledVector(c, BALL_R);
    const wrist = palm.sub(side.palmLocal.clone().applyQuaternion(q));
    const target = easeArmTarget(
      b[`upperarm_${s}`],
      b[`lowerarm_${s}`],
      b[`hand_${s}`],
      wrist,
      1,
    );
    solveTwoBone(
      b[`upperarm_${s}`],
      b[`lowerarm_${s}`],
      b[`hand_${s}`],
      target,
      new Vector3(sx * bendOut, -1, -0.35),
    );
    setWorldQuat(b[`hand_${s}`], q);
  }
  // 손가락은 공을 감싼다
  for (const fing of rig.fingers) rotX(fing, rig, 30 * RAD);
}

// 월볼 상태(core/wallball.js)를 캐릭터 뼈와 공에 적용한다. 돌려주는 값은 공의 월드 위치(Vector3).
// state: { phase, progress, apex, catchP }. opts: { time, fatigue, targetH }. 같은 상태와 옵션이면 같은 자세가 나온다.
// gear 는 wallball.glb 의 최상위 노드('WallBall', 안에 'Ball' 메시)이고 없으면 몸과 공 위치만 정한다.
// 공은 gear 의 부모 기준 로컬 좌표로 옮긴다(최상위 노드는 월드 (0, 0, WALLBALL_Z) 에 놓는다).
export function applyWallball(rig, gear, state, opts = {}) {
  const info = restInfo(rig);
  const fatigue = opts.fatigue ?? 0;
  const targetH = opts.targetH ?? TARGET_H.male;
  // 코어가 단계 경계에서 버린 시간(lag)만큼 앞당긴 단계와 진행(STEP 27). lag 이 없으면 코어 값 그대로다
  const view = wallballView({ ...state, phase: state.phase ?? 'ready' });
  const phase = view.phase;
  const p = view.progress;
  const apex = Math.min(1.2, Math.max(0.3, state.apex > 0 ? state.apex : 1));

  // 기준점: 서 있는 몸에서 재는 가슴 자리, 놓는 자리, 받는 자리, 표적에서 가장 높은 자리
  const top = poseBody(rig, info, 0, fatigue);
  const hold = torsoPoint(top.S, top.tilt, HOLD_OFF);
  const release = torsoPoint(top.S, top.tilt, RELEASE_OFF);
  const catchAt = torsoPoint(top.S, top.tilt, CATCH_OFF);
  const peak = new Vector3(0, apex * targetH, TARGET_FACE_Z - BALL_R);
  const fallSec = fallSecOf(apex);
  const fallDist = peak.y - catchAt.y;
  // 손이 공을 놓을 때 올라가는 속도(m/s). 일어서며 공이 가속하는 곡선의 끝 속도에서 구한다
  const driveSpeed = (DRIVE_END * v3(RELEASE_OFF).distanceTo(v3(HOLD_OFF))) / TUNE.driveSec;

  // 받는 동작: 받는 자리에서 가슴으로 가져오는 공의 길(받기 진행도 q). 받기 단계와, 받다 만 채 앉을 때 쓴다
  const catchBall = (q) => {
    const vy = (-FALL_END * fallDist) / fallSec; // m/s, 받는 순간 공의 속도(아래)
    const dy = hold.y - catchAt.y;
    const m0y = Math.max(vy * TUNE.catchSec, 2.9 * dy);
    return new Vector3(
      mix(catchAt.x, hold.x, smoothFrac(q)),
      hermite(catchAt.y, hold.y, m0y, 0, q),
      mix(catchAt.z, hold.z, smoothFrac(q)),
    );
  };
  const catchGrip = (q) => mixGrip(CATCH_GRIP, HOLD_GRIP, smoother(q));

  // 받다 만 채 앉기로 넘어갔으면(catchP < 1) 남은 받는 동작을 겹친다. 받는 무릎 굽힘은 앉은 정도에 더하고,
  // 공은 받는 길에서 그 굽힘의 가슴 자리를 뺀 만큼 비켜 둔다. 넘어가는 프레임에 받기 자세와 똑같고 catchP 가 1 이면 0 이다.
  const cp = Math.min(1, Math.max(0, state.catchP ?? 1));
  const carry = cp < 1 && (phase === 'ready' || phase === 'squat' || phase === 'drive');
  let rest = null;
  if (carry) {
    const dipBody = poseBody(rig, info, depthAt('catch', cp), fatigue);
    rest = catchBall(cp).sub(torsoPoint(dipBody.S, dipBody.tilt, HOLD_OFF));
  }

  // 몸: 이 단계의 앉은 정도
  const d = Math.min(1, depthAt(phase, p) + (carry ? depthAt('catch', cp) : 0));
  const body = poseBody(rig, info, d, fatigue);

  let ball;
  let hand; // 손이 잡으려는 공 자리(공이 손을 떠나면 공과 다르다)
  const holdGrip = carry ? catchGrip(cp) : HOLD_GRIP;
  let grip = holdGrip;
  let bend = 0.45;

  if (phase === 'ready' || phase === 'squat') {
    ball = torsoPoint(body.S, body.tilt, HOLD_OFF);
    hand = ball;
  } else if (phase === 'drive') {
    const e = driveEase(p);
    const off = [
      mix(HOLD_OFF[0], RELEASE_OFF[0], e),
      mix(HOLD_OFF[1], RELEASE_OFF[1], e),
      mix(HOLD_OFF[2], RELEASE_OFF[2], e) + PASS_BUMP * Math.sin(Math.PI * e) ** 2,
    ];
    ball = torsoPoint(body.S, body.tilt, off);
    hand = ball;
    grip = mixGrip(holdGrip, PUSH_GRIP, e);
  } else if (phase === 'flight') {
    // 공은 놓는 순간 손과 같은 속도로 시작해 가속했다가 표적 높이에서 멈춘다
    const flightSec = flightSecOf(apex);
    const rise = peak.y - release.y;
    const k = Math.min(2.5, Math.max(0.2, (driveSpeed * flightSec) / rise));
    ball = release.clone().lerp(peak, flightFrac(p, k));
    // 손은 같은 속도로 따라 올라가다 멈추고, 얼굴 앞 받을 자리로 내려온다
    const handTop = catchAt.clone().add(new Vector3(0, DIP, 0));
    const lift = driveSpeed * flightSec;
    hand = new Vector3(
      hermite(release.x, handTop.x, 0, 0, p),
      hermite(release.y, handTop.y, lift, 0, p),
      hermite(release.z, handTop.z, 0, 0, p),
    );
    grip = mixGrip(PUSH_GRIP, CATCH_GRIP, smoother(p));
  } else if (phase === 'fall') {
    ball = new Vector3(
      mix(peak.x, catchAt.x, smoothFrac(p)),
      mix(peak.y, catchAt.y, fallFrac(p)),
      mix(peak.z, catchAt.z, smoothFrac(p)),
    );
    hand = catchAt.clone().add(new Vector3(0, dipAt(p, fallDist), 0));
    grip = CATCH_GRIP;
  } else {
    // catch: 떨어지던 속도로 받아서 가슴으로 가져온다
    ball = catchBall(p);
    hand = ball;
    grip = catchGrip(p);
  }
  if (rest) ball.add(rest); // hand 는 ball 과 같은 점이다

  placeArms(rig, info, hand, grip, bend);

  if (gear) {
    const node = gear.getObjectByName('Ball');
    if (node) {
      node.parent.updateWorldMatrix(true, false);
      node.position.copy(node.parent.worldToLocal(ball.clone()));
    }
  }
  return ball;
}
