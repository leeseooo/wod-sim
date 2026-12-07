// 스키에르그 상태 기계(STEP 25). DOM, 시계, Math.random 을 모른다.
// 입력: { pull: boolean, limits?: stamina.limits(st) 의 결과 }. 누르는 동안 drive, 떼면 recovery.
// noRep 은 없다. 로잉처럼 플라이휠에 한 일이 거리가 되고, 목표 거리를 채우면 끝난다.
//
// 로잉과 다른 점(선 채로 위에서 아래로 두 손잡이를 당긴다):
//   - 스트로크가 짧고 빠르다(드라이브 0.55 초, 회복 0.75 초). 박이 더 촘촘하다.
//   - 팔과 몸통(어깨, 등)이 힘의 대부분이고 다리는 조금만 굽힌다. 피로도 어깨와 등에 쌓인다(stamina.js).
//   - 플라이휠이 가볍고 한 스트로크의 일이 작아서 같은 거리를 가는 데 스트로크가 더 많다.
//
// phase: catch(팔을 머리 위로 뻗은 준비) -> drive -> finish(손이 엉덩이 옆, 누르고 있으면 유지) -> recovery -> catch
// pos: 스트로크 위치 0..1. 0 은 캐치, 1 은 피니시. drive 에서 오르고 recovery 에서 내려온다.
//   드라이브는 팔, 몸통 접기, 무릎 순서로 겹쳐 나가고 recovery 는 그 반대(무릎을 펴고 몸을 세운 뒤 팔을 올린다)다.
// 렌더가 읽는 값: phase, stage(arms|hinge|legs|null), pos, arms, hinge, knees(각 0..1), handleM
//   handleM: 손잡이가 캐치 자리에서 당겨 내려온 거리(m). 0 에서 HANDLE_TRAVEL
// 물리: 로잉과 같은 식이다. 손잡이에 한 일이 플라이휠 에너지로 들어가고 항력(dragC v^3)으로 빠진다.

import { limitsAt } from './stamina.js';

export const TUNE = {
  targetM: 200, // 목표 거리(m)
  armReach: 0.75, // TUNE: 팔을 내려 손잡이가 내려오는 거리(m)
  hingeReach: 0.3, // TUNE: 몸통을 접어 더 내려오는 거리(m)
  kneeReach: 0.12, // TUNE: 무릎을 굽혀 더 내려오는 거리(m)
  driveSec: 0.55, // TUNE: 드라이브 최소 시간(온전할 때)
  recoverSec: 0.75, // TUNE: 피니시에서 캐치까지 회복 최소 시간
  baseForce: 210, // TUNE: 드라이브 평균 힘(N). 스트로크 일은 힘 x 1.17m 로 약 246J(로잉 약 470J)
  recoverPower: 60, // TUNE: 회복 중 내는 출력(W)
  flywheelKg: 60, // TUNE: 플라이휠 등가 질량. 로잉(80)보다 가벼워 스트로크마다 속도가 더 출렁인다
  dragC: 2.8, // 항력 상수. 출력 = dragC * v^3
  strokeMin: 0.85, // TUNE: 이 이상 당겨야 스트로크 1회로 센다
  // 몸 부분별 움직임 구간(pos). 겹치게 해서 손잡이 속도가 끊기지 않게 한다
  armsRange: [0, 0.55],
  hingeRange: [0.15, 0.85],
  kneesRange: [0.3, 1],
  // 부위별 힘 가중(합 1). 어깨와 등이 크다
  weights: { lower: 0.2, back: 0.3, grip: 0.15, shoulder: 0.35 }, // TUNE
};

export const PHASES = ['catch', 'drive', 'finish', 'recovery'];

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const part = (pos, [a, b]) => smooth((pos - a) / (b - a));

// pos 에서 몸 부분별 진행(0..1)과 손잡이가 내려온 거리(m)를 구한다.
export function bodyAt(pos) {
  const arms = part(pos, TUNE.armsRange);
  const hinge = part(pos, TUNE.hingeRange);
  const knees = part(pos, TUNE.kneesRange);
  const handleM = TUNE.armReach * arms + TUNE.hingeReach * hinge + TUNE.kneeReach * knees;
  return { arms, hinge, knees, handleM };
}

function stageAt(pos) {
  if (pos <= 0) return null;
  if (pos < 0.4) return 'arms';
  if (pos < 0.75) return 'hinge';
  return 'legs';
}

export const HANDLE_TRAVEL = TUNE.armReach + TUNE.hingeReach + TUNE.kneeReach;
// 힘이 온전하고 바닥나지 않았을 때의 드라이브 평균 출력(W). 바닥난 W 의 상한과 견줄 때 쓴다
const NOMINAL_DRIVE_POWER = (TUNE.baseForce * HANDLE_TRAVEL) / TUNE.driveSec;

export function createSki({ targetM = TUNE.targetM } = {}) {
  return {
    phase: 'catch',
    stage: null,
    pos: 0,
    arms: 0,
    hinge: 0,
    knees: 0,
    handleM: 0,
    energy: 0, // 플라이휠 에너지(J)
    speed: 0, // 속도(m/s). 거리 표시용
    distance: 0, // 지나온 거리(m)
    targetM,
    t: 0, // 시작 뒤 걸린 시간(초). 이 판이 받은 dt 의 합
    strokes: 0,
    spm: 0, // 분당 스트로크
    lastDriveT: null,
    power: TUNE.recoverPower, // 이번 걸음에 내는 출력(W). 바깥 틀이 stamina.spend 에 넘긴다
    done: false,
    enteredPhase: null,
  };
}

function limitsOf(input) {
  return input.limits ?? limitsAt(input.fatigue ?? 0, 0);
}

function forceMulOf(lim) {
  let sum = 0;
  for (const [p, w] of Object.entries(TUNE.weights)) sum += w * lim.force[p];
  return sum;
}

function enter(s, id, events) {
  s.phase = id;
  s.enteredPhase = id;
  events.push('phaseEnter');
}

// 한 걸음. 돌려주는 값은 이번 걸음에 생긴 사건 목록: 'phaseEnter', 'stroke', 'done'
export function stepSki(s, input, dt) {
  const events = [];
  s.enteredPhase = null;
  if (s.done) return events;
  const pull = !!input.pull;
  const lim = limitsOf(input);
  const mul = lim.minTimeMul;
  s.t += dt;

  const ratio = Math.min(1, lim.powerCap / NOMINAL_DRIVE_POWER);
  const damp = Math.sqrt(ratio);
  const force = TUNE.baseForce * forceMulOf(lim) * damp;
  let work = 0;
  let power = TUNE.recoverPower;

  if (s.phase === 'catch') {
    if (pull) {
      enter(s, 'drive', events);
      if (s.lastDriveT !== null && s.t > s.lastDriveT) s.spm = 60 / (s.t - s.lastDriveT);
      s.lastDriveT = s.t;
    }
  } else if (s.phase === 'drive') {
    if (pull) {
      const next = Math.min(1, s.pos + (dt / (TUNE.driveSec * mul)) * damp);
      work = force * (bodyAt(next).handleM - bodyAt(s.pos).handleM);
      power = dt > 0 ? work / dt : 0;
      s.pos = next;
      if (s.pos >= 1) {
        s.strokes += 1;
        events.push('stroke');
        enter(s, 'finish', events);
      }
    } else {
      if (s.pos >= TUNE.strokeMin) {
        s.strokes += 1;
        events.push('stroke');
      }
      enter(s, 'recovery', events);
    }
  } else if (s.phase === 'finish') {
    if (!pull) enter(s, 'recovery', events);
  } else if (s.phase === 'recovery') {
    s.pos = Math.max(0, s.pos - dt / (TUNE.recoverSec * mul));
    if (s.pos <= 0) enter(s, 'catch', events);
  }

  const b = bodyAt(s.pos);
  s.arms = b.arms;
  s.hinge = b.hinge;
  s.knees = b.knees;
  s.handleM = b.handleM;
  s.stage = stageAt(s.pos);
  s.power = power;

  const drag = TUNE.dragC * s.speed ** 3 * dt;
  s.energy = Math.max(0, s.energy + work - drag);
  s.speed = Math.sqrt((2 * s.energy) / TUNE.flywheelKg);
  s.distance += s.speed * dt;

  if (s.lastDriveT !== null && s.t - s.lastDriveT > 0 && s.spm > 0) {
    s.spm = Math.min(s.spm, 60 / (s.t - s.lastDriveT));
  }

  if (s.distance >= s.targetM) {
    s.distance = s.targetM;
    s.done = true;
    events.push('done');
  }
  return events;
}
