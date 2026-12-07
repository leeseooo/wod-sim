// 월볼 상태 기계(STEP 25). DOM, 시계, Math.random 을 모른다.
// 입력: { press: boolean, limits?: stamina.limits(st) 의 결과 }. 누르는 동안 앉았다가 일어서며 던진다.
//
// 공(메디신 볼)을 가슴에 안고 스쿼트로 앉았다가, 일어서는 힘으로 벽의 표적까지 던지고, 떨어지는 공을 받는다.
// 렙은 공이 표적에 닿아야 센다. 던지는 힘(reach)이 모자라면 공이 표적 아래에서 꺾여 내려오고 노렙이다.
//
// phase: ready(서서 공을 가슴에) -> squat(앉기) -> drive(일어서며 밀기) -> flight(공이 오름) -> fall(공이 떨어짐)
//        -> catch(받기) -> ready
// progress: 지금 단계 안의 진행 0..1. 렌더와 박 진행률(data/beats.js 의 track)이 읽는다.
// reach: 마지막 던지기의 힘. 1 이면 공이 표적 가운데에 닿는다. 1 보다 작으면 노렙이다.
// apex: 공이 가장 높이 오른 자리(표적 높이를 1 로 둔 비율). min(reach, 1 + TUNE.over).
// hit: 마지막 던지기가 표적에 닿았나.
//
// 힘: reach = (부위 힘의 가중 합) / TUNE.need. 조작 S 는 박 품질 q 를 limits.force 에 곱해 넘긴다(rhythm.shapeLimits).
//   온전하면 늦게 쳐도(0.85) 닿는다. 완벽하게 치면(1.12) 가장 지쳐도(부위 힘 0.5) 닿는다.
//   많이 지쳤는데 던지는 박을 늦게 치거나 놓치면 모자란다. 그래서 노렙은 「지침 + 늦은 박」 에서만 나온다.
// 바닥난 W(powerCap)는 동작을 느리게 할 뿐 reach 는 줄이지 않는다.

import { limitsAt } from './stamina.js';

export const TUNE = {
  squatSec: 0.45, // TUNE: 앉는 데 드는 최소 시간
  driveSec: 0.55, // TUNE: 바닥에서 일어서며 공을 놓을 때까지
  flightSec: 0.44, // TUNE: 놓은 공이 표적 높이까지 오르는 시간(약 0.95m, 자유 낙하 식)
  fallSec: 0.55, // TUNE: 표적에서 받는 손까지 떨어지는 시간(약 1.65m)
  catchSec: 0.18, // TUNE: 받아서 가슴에 붙이는 시간
  catchDrop: 0.75, // 받는 손이 놓는 자리보다 아래인 정도(표적 높이 대비). 떨어지는 시간을 정할 때만 쓴다
  need: 0.55, // TUNE: reach 1(표적)에 드는 힘. 낮을수록 노렙이 드물다
  over: 0.08, // 힘이 남으면 표적 가운데보다 이만큼 위에 닿는다(표적 높이 비율)
  // 부위별 힘 가중(합 1). 다리가 공을 띄우고 어깨가 밀어 준다
  weights: { lower: 0.5, back: 0.1, grip: 0.05, shoulder: 0.35 }, // TUNE
  power: {
    ready: 90, // TUNE: 공을 안고 서서 쉬는 중. wod.restPower(100) 이하라 부위 피로가 풀린다(데드리프트 ready 와 같다)
    squat: 150, // TUNE
    drive: 520, // TUNE: 일어서며 던지는 순간이 가장 세다
    flight: 140, // TUNE
    fall: 140, // TUNE
    catch: 220, // TUNE: 받는 충격
  },
};

export const PHASES = ['ready', 'squat', 'drive', 'flight', 'fall', 'catch'];

export function createWallball() {
  return {
    phase: 'ready',
    progress: 0,
    reps: 0,
    noReps: 0,
    needRelease: false,
    reach: 0,
    apex: 0,
    hit: false,
    lastMiss: null, // 'short'(표적에 못 닿음) | null
    // 받기(catch)를 다 못 하고 앉기로 넘어갔을 때 받는 동작이 어디까지 갔는지(0..1). 판정과 시간에는 안 쓰고
    // 그림만 쓴다: 남은 받는 동작을 앉기 위에 겹쳐 끝까지 이어 그린다(STEP 25-1). 1 이면 다 받은 것이다
    catchP: 1,
    power: TUNE.power.ready,
    enteredPhase: null,
  };
}

function limitsOf(input) {
  return input.limits ?? limitsAt(input.fatigue ?? 0, 0);
}

export function forceMixOf(lim) {
  let sum = 0;
  for (const [p, w] of Object.entries(TUNE.weights)) sum += w * lim.force[p];
  return sum;
}

// 공이 오르는 시간과 떨어지는 시간(초). apex 가 낮으면 둘 다 짧다(자유 낙하: 시간은 거리의 제곱근)
export function flightSecOf(apex) {
  return TUNE.flightSec * Math.sqrt(Math.max(0.05, apex));
}
export function fallSecOf(apex) {
  return TUNE.fallSec * Math.sqrt((Math.max(0.05, apex) + TUNE.catchDrop) / (1 + TUNE.catchDrop));
}

function enter(s, id, events) {
  s.phase = id;
  s.progress = 0;
  s.enteredPhase = id;
  events.push('phaseEnter');
}

// 한 걸음. 돌려주는 값은 이번 걸음에 생긴 사건 목록:
//   'phaseEnter', 'throw'(공을 놓음), 'hit'(표적에 닿음), 'rep', 'noRep'(못 닿음), 'catch'(받음)
export function stepWallball(s, input, dt) {
  const events = [];
  s.enteredPhase = null;
  const press = !!input.press;
  const lim = limitsOf(input);
  const mul = lim.minTimeMul;
  const damp = Math.sqrt(Math.min(1, lim.powerCap / TUNE.power.drive));

  if (s.needRelease && !press) s.needRelease = false;
  // 받다 만 동작은 받기와 같은 빠르기로 마저 끝난다(그림 전용)
  if (s.phase !== 'catch' && s.catchP < 1) s.catchP = Math.min(1, s.catchP + dt / TUNE.catchSec);

  if (s.phase === 'ready' || s.phase === 'catch') {
    if (s.phase === 'catch') s.progress = Math.min(1, s.progress + dt / TUNE.catchSec);
    // 받는 중에도 누르면 그대로 다음 스쿼트로 이어진다(받으면서 앉기)
    if (press && !s.needRelease) {
      s.catchP = s.phase === 'catch' ? s.progress : 1;
      enter(s, 'squat', events);
    } else if (s.phase === 'catch' && s.progress >= 1) {
      enter(s, 'ready', events);
    }
  } else if (s.phase === 'squat' || s.phase === 'drive') {
    if (!press) {
      // 던지기 전에 놓으면 공을 안은 채 그냥 일어선다(렙도 노렙도 아니다)
      enter(s, 'ready', events);
    } else if (s.phase === 'squat') {
      s.progress = Math.min(1, s.progress + dt / (TUNE.squatSec * mul));
      if (s.progress >= 1) enter(s, 'drive', events);
    } else {
      s.progress = Math.min(1, s.progress + (dt / (TUNE.driveSec * mul)) * damp);
      if (s.progress >= 1) {
        s.reach = forceMixOf(lim) / TUNE.need;
        s.hit = s.reach >= 1;
        s.apex = Math.min(s.reach, 1 + TUNE.over);
        s.needRelease = true;
        events.push('throw');
        enter(s, 'flight', events);
      }
    }
  } else if (s.phase === 'flight') {
    s.progress = Math.min(1, s.progress + dt / flightSecOf(s.apex));
    if (s.progress >= 1) {
      if (s.hit) {
        s.reps += 1;
        s.lastMiss = null;
        events.push('hit', 'rep');
      } else {
        s.noReps += 1;
        s.lastMiss = 'short';
        events.push('noRep');
      }
      enter(s, 'fall', events);
    }
  } else if (s.phase === 'fall') {
    s.progress = Math.min(1, s.progress + dt / fallSecOf(s.apex));
    if (s.progress >= 1) {
      events.push('catch');
      enter(s, 'catch', events);
    }
  }

  s.power = Math.min(TUNE.power[s.phase], lim.powerCap ?? Infinity);
  return events;
}
