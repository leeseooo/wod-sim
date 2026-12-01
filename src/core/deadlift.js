// 데드리프트 상태 기계. DOM, 시계, Math.random 을 모른다.
// 입력: { pull: boolean, fatigue: 0..1 }. 포즈는 phase 와 progress 만 읽는다.
//
// phase: ready(바닥) -> lift(들어 올리는 중) -> lockout(락아웃 유지) -> lower(내림) -> ready
// progress: 0 은 바벨이 바닥, 1 은 완전 락아웃.

export const TUNE = {
  riseSec: 1.1, // 가벼울 때 바닥에서 락아웃까지
  fallSec: 0.8, // 내려오는 시간
  loadSlow: 0.9, // loadRel 1 이면 오르는 속도가 1/(1+loadSlow)
  fatigueSlow: 0.4, // fatigue 1 이면 속도가 이만큼 줄어든다
  lockAt: 0.98, // 이 이상이면 락아웃 구간
  lockHoldSec: 0.15, // 락아웃에서 버텨야 하는 시간
  touchAt: 0.02, // 이 이하면 바닥에 닿은 것
};

export function createDeadlift({ loadRel = 0.5 } = {}) {
  return {
    phase: 'ready',
    progress: 0,
    lockT: 0,
    reps: 0,
    noReps: 0,
    needRelease: false,
    loadRel,
    speed: 0, // 마지막 걸음의 progress 변화 속도(초당). 포즈와 소리가 읽는다
  };
}

function riseSpeed(s, fatigue) {
  const loadMul = 1 / (1 + TUNE.loadSlow * s.loadRel);
  const fatigueMul = 1 - TUNE.fatigueSlow * Math.min(1, Math.max(0, fatigue));
  return (1 / TUNE.riseSec) * loadMul * fatigueMul;
}

// 한 걸음. 돌려주는 값은 이번 걸음에 생긴 사건 목록: 'lift', 'rep', 'noRep', 'touch'
export function stepDeadlift(s, input, dt) {
  const events = [];
  const pull = !!input.pull;
  const before = s.progress;

  if (s.needRelease && !pull) s.needRelease = false;

  if (s.phase === 'ready' || s.phase === 'lift') {
    if (pull && !s.needRelease) {
      s.progress += riseSpeed(s, input.fatigue ?? 0) * dt;
      if (s.phase === 'ready' && s.progress > TUNE.touchAt) {
        s.phase = 'lift';
        events.push('lift');
      }
    } else {
      s.progress -= dt / TUNE.fallSec;
    }
    s.progress = Math.min(1, Math.max(0, s.progress));
    if (s.progress >= TUNE.lockAt) {
      s.phase = 'lockout';
      s.lockT = 0;
    } else if (s.progress <= TUNE.touchAt) {
      s.phase = 'ready';
    }
  } else if (s.phase === 'lockout') {
    if (pull) {
      s.lockT += dt;
      if (s.lockT >= TUNE.lockHoldSec) {
        s.reps += 1;
        s.phase = 'lower';
        s.needRelease = true;
        events.push('rep');
      }
    } else {
      // 락아웃을 채우지 못하고 놓았다
      s.noReps += 1;
      s.phase = 'lift';
      s.needRelease = true;
      events.push('noRep');
    }
  } else if (s.phase === 'lower') {
    s.progress = Math.max(0, s.progress - dt / TUNE.fallSec);
    if (s.progress <= TUNE.touchAt) {
      s.progress = 0;
      s.phase = 'ready';
      events.push('touch');
    }
  }

  s.speed = dt > 0 ? (s.progress - before) / dt : 0;
  return events;
}
