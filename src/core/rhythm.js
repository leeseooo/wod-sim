// 조작 S(core/beat.js)가 쓰는 동작 판단 도우미. DOM, 시계, Math.random 을 모른다.
//
// 운동마다 "한 동작" 단위(unit)가 있다.
//   deadlift: lift(한 번 들기). 누른 순간부터 락아웃에서 rep 가 나올 때까지 pull 을 대신 눌러 준다.
//   burpee: down(손 짚고 가슴 내리기), jump(발을 당긴 뒤 점프). 두 박이 한 번의 버피다.
//   rowing: stroke(한 번 당기기). 피니시까지 pull 을 대신 눌러 주고 떼면 회복이 이어진다.
//   skierg: pole(한 번 내려 당기기). 로잉과 같은 틀이다(STEP 25).
//   wallball: throw(앉았다 일어서며 던지기). 공을 놓으면 끝이다. 공이 날고 받는 동안은 다음 동작을 받지 않는다(STEP 25).
//   thruster: thrust(앉았다 일어서며 머리 위로 밀기). 락아웃에서 rep 가 나올 때까지 누른다(STEP 25).
// readyUnit 이 「코어가 새 동작을 받을 수 있나」, actionOver 가 「동작이 끝났나(입력을 놓을 때인가)」를 알려 준다.
// 약한 동작(weak)은 끝까지 가지 않고 일찍 놓아서 noRep 이 나게 한다(로잉은 스트로크로 세지 않는다).
// shapeLimits 가 빠르기와 힘을 limits(speedMul, minTimeMul, force)로 바꿔 코어에 넘긴다. 코어는 이 모듈을 모른다.
// STEP 21-4 이전에는 B(리듬 막대)도 이 모듈이 돌렸다. 지금은 S 가 쓰는 부분만 남았다.

import { PARTS } from './stamina.js';

export const TUNE = {
  weakAt: 0.6, // TUNE: 약한 동작이 이 진행률에서 놓는다(버피, 로잉)
  readyPos: 0.35, // TUNE: 로잉에서 회복이 이만큼 남았으면 다음 스트로크를 받는다
};

// 이 운동의 코어가 새 동작을 받을 수 있는 상태면 단위 이름을 돌려준다.
export function readyUnit(ex, c) {
  if (ex === 'deadlift') return c.phase === 'ready' && !c.needRelease ? 'lift' : null;
  if (ex === 'burpee') {
    if (c.phase === 'stand' && !c.needRelease) return 'down';
    if (c.phase === 'tuck' && c.progress >= 1 && !c.failed) return 'jump';
    return null;
  }
  if (ex === 'rowing' || ex === 'skierg') {
    if (c.done) return null;
    const unit = ex === 'rowing' ? 'stroke' : 'pole';
    if (c.phase === 'catch') return unit;
    if (c.phase === 'recovery' && c.pos <= TUNE.readyPos) return unit;
    return null;
  }
  if (ex === 'wallball') {
    if ((c.phase === 'ready' || c.phase === 'catch') && !c.needRelease) return 'throw';
    return null;
  }
  if (ex === 'thruster') return c.phase === 'rack' && !c.needRelease ? 'thrust' : null;
  return null;
}

// 힘(force)까지 q 배로 넘기는 단위. 거리(로잉, 스키)와 공 높이(월볼)는 힘이 결과를 정한다
const FORCE_UNITS = new Set(['stroke', 'pole', 'throw']);

// q 에 맞춰 코어에 줄 limits 를 만든다(속도와 힘이 q 배).
export function shapeLimits(lim, unit, q) {
  const out = { ...lim, speedMul: lim.speedMul * q, minTimeMul: lim.minTimeMul / q };
  if (FORCE_UNITS.has(unit)) {
    out.force = {};
    for (const p of PARTS) out.force[p] = lim.force[p] * q;
  }
  return out;
}

// 동작을 끝낼(코어 입력을 놓을) 때인가. 조작 S(core/beat.js)도 같은 판단을 쓴다.
export function actionOver(r, ex, c) {
  const weak = r.weak;
  if (r.unit === 'lift') {
    if (c.phase === 'lift' || c.phase === 'lockout') r.seen = true;
    if (c.phase === 'lower') return true;
    if (c.phase === 'lockout' && weak) return true; // 락아웃에서 바로 놓아 noRep
    return r.seen && c.phase === 'ready';
  }
  if (r.unit === 'down') {
    if (c.phase === 'chest') {
      r.seen = true;
      return c.progress >= (weak ? TUNE.weakAt : 1 - 1e-9);
    }
    return r.seen || c.phase === 'push' || c.phase === 'tuck';
  }
  if (r.unit === 'jump') {
    if (c.phase !== 'jump') return r.seen;
    r.seen = true;
    if (c.landing) return true;
    return weak && c.progress >= TUNE.weakAt;
  }
  if (r.unit === 'thrust') {
    if (c.phase === 'squat' || c.phase === 'drive' || c.phase === 'lockout') r.seen = true;
    if (c.phase === 'lower') return true;
    if (c.phase === 'lockout' && weak) return true; // 락아웃에서 바로 놓아 noRep
    return r.seen && c.phase === 'rack';
  }
  if (r.unit === 'throw') {
    // 공을 놓으면(flight) 끝이다. 놓기 전에는 끝까지 누른다
    if (c.phase === 'squat' || c.phase === 'drive') {
      r.seen = true;
      return weak && c.phase === 'drive' && c.progress >= TUNE.weakAt;
    }
    return r.seen;
  }
  if (r.unit === 'stroke' || r.unit === 'pole') {
    if (c.phase === 'drive') {
      r.seen = true;
      return weak && c.pos >= TUNE.weakAt;
    }
    return r.seen && c.phase !== 'drive';
  }
  return true;
}
