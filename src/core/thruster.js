// 스러스터 상태 기계(STEP 25). DOM, 시계, Math.random 을 모른다.
// 입력: { press: boolean, limits?: stamina.limits(st) 의 결과 }. 누르는 동안 앉았다가 일어서며 바벨을 머리 위로 민다.
//
// 바벨을 어깨 앞(프런트 랙)에 걸고 프런트 스쿼트로 앉았다가, 일어서는 힘을 그대로 이어 머리 위까지 밀어 올린다.
// 머리 위에서 팔을 다 펴고 잠깐 버티면(락아웃) 렙이다. 락아웃을 채우지 못하고 놓으면 노렙이다(데드리프트와 같은 규칙).
//
// phase: rack(서서 어깨 앞에 바벨) -> squat(앉기) -> drive(일어서며 밀기) -> lockout(머리 위 버티기) -> lower(어깨로 내림) -> rack
// progress: 지금 단계 안의 진행 0..1. drive 는 앞 60% 가 다리, 뒤가 팔이다(겹친다, 렌더가 legOf/pressOf 로 나눈다).
// 무게(loadRel)는 일어서는 속도를 늦춘다(데드리프트와 같은 식). 피로는 limits 의 speedMul, minTimeMul, powerCap 으로 들어온다.

export const TUNE = {
  squatSec: 0.5, // TUNE: 랙에서 바닥까지 앉는 시간
  driveSec: 0.9, // TUNE: 가벼울 때 바닥에서 머리 위 락아웃까지
  lowerSec: 0.55, // TUNE: 머리 위에서 어깨 앞으로 내리는 시간
  loadSlow: 1.1, // TUNE: loadRel 1 이면 일어서는 속도가 1/(1+loadSlow). 데드리프트(0.9)보다 무게를 더 탄다
  lockHoldSec: 0.15, // 락아웃에서 버텨야 하는 시간
  legEnd: 0.6, // drive 진행에서 다리가 다 펴지는 자리
  pressStart: 0.45, // drive 진행에서 팔이 밀기 시작하는 자리
  power: {
    rack: 100, // TUNE
    squat: 150, // TUNE
    drive: 430, // TUNE
    lockout: 260, // TUNE
    lower: 130, // TUNE
  },
};

export const PHASES = ['rack', 'squat', 'drive', 'lockout', 'lower'];

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

// drive 진행 p 에서 다리가 펴진 정도(0 앉음, 1 섬)와 팔이 민 정도(0 어깨, 1 머리 위)
export const legOf = (p) => smooth(p / TUNE.legEnd);
export const pressOf = (p) => smooth((p - TUNE.pressStart) / (1 - TUNE.pressStart));

export function createThruster({ loadRel = 0.5 } = {}) {
  return {
    phase: 'rack',
    progress: 0,
    lockT: 0,
    reps: 0,
    noReps: 0,
    needRelease: false,
    loadRel,
    squat: 0, // 앉은 깊이 0..1(렌더용)
    press: 0, // 팔이 민 정도 0..1(렌더용)
    power: TUNE.power.rack,
    enteredPhase: null,
  };
}

function enter(s, id, events) {
  s.phase = id;
  s.progress = 0;
  s.enteredPhase = id;
  events.push('phaseEnter');
}

function driveSpeed(s, lim) {
  const loadMul = 1 / (1 + TUNE.loadSlow * s.loadRel);
  const fatigueMul = lim ? lim.speedMul * Math.min(1, lim.powerCap / TUNE.power.drive) : 1;
  return (1 / TUNE.driveSec) * loadMul * fatigueMul;
}

// 한 걸음. 돌려주는 값은 이번 걸음에 생긴 사건 목록: 'phaseEnter', 'rep', 'noRep', 'rack'(어깨로 돌아옴)
export function stepThruster(s, input, dt) {
  const events = [];
  s.enteredPhase = null;
  const press = !!input.press;
  const lim = input.limits ?? null;
  const mul = lim?.minTimeMul ?? 1;

  if (s.needRelease && !press) s.needRelease = false;

  if (s.phase === 'rack') {
    if (press && !s.needRelease) enter(s, 'squat', events);
  } else if (s.phase === 'squat') {
    if (press) {
      s.progress = Math.min(1, s.progress + dt / (TUNE.squatSec * mul));
      if (s.progress >= 1) enter(s, 'drive', events);
    } else {
      // 바닥까지 가기 전에 놓으면 그냥 일어선다(렙도 노렙도 아니다)
      enter(s, 'rack', events);
    }
  } else if (s.phase === 'drive') {
    if (press) {
      s.progress = Math.min(1, s.progress + driveSpeed(s, lim) * dt);
      if (s.progress >= 1) {
        enter(s, 'lockout', events);
        s.progress = 1;
        s.lockT = 0;
      }
    } else {
      // 밀다가 놓으면 바벨을 어깨로 다시 받는다(렙 아님)
      const up = pressOf(s.progress);
      enter(s, 'lower', events);
      s.progress = 1 - up;
    }
  } else if (s.phase === 'lockout') {
    if (press) {
      s.lockT += dt;
      if (s.lockT >= TUNE.lockHoldSec) {
        s.reps += 1;
        s.needRelease = true;
        events.push('rep');
        enter(s, 'lower', events);
      }
    } else {
      // 락아웃을 채우지 못하고 놓았다
      s.noReps += 1;
      s.needRelease = true;
      events.push('noRep');
      enter(s, 'lower', events);
    }
  } else if (s.phase === 'lower') {
    s.progress = Math.min(1, s.progress + dt / TUNE.lowerSec);
    if (s.progress >= 1) {
      events.push('rack');
      enter(s, 'rack', events);
    }
  }

  // 렌더가 읽는 두 값: 앉은 깊이와 팔
  if (s.phase === 'squat') {
    s.squat = smooth(s.progress);
    s.press = 0;
  } else if (s.phase === 'drive') {
    s.squat = 1 - legOf(s.progress);
    s.press = pressOf(s.progress);
  } else if (s.phase === 'lockout') {
    s.squat = 0;
    s.press = 1;
  } else if (s.phase === 'lower') {
    s.squat = 0;
    s.press = Math.min(s.press, 1 - smooth(s.progress));
  } else {
    s.squat = 0;
    s.press = 0;
  }

  s.power = Math.min(TUNE.power[s.phase], lim?.powerCap ?? Infinity);
  return events;
}
