// 시간 압축의 순수 계산(STEP 21-2). DOM, 시계, Math.random 을 모른다. 값은 data/timescale.js.
//
// 압축 판에서 사람은 줄어든 실제 동작만 한다. 점수와 피로는 그 동작 하나를 여러 번(무게 k)으로 센다.
//   횟수 운동(데드리프트, 버피): 목표 T 를 k = min(배속, T) 렙씩 묶어 ceil(T / k) 번 한다. 마지막 번이 나머지를 진다.
//   로잉: 실제로 젓는 거리를 T / 배속(바닥 rowMinPhysM)으로 줄이고, 거리 1m 를 ratio(= T / 실제 거리) m 로 센다.
// 1 배속은 k = 1, ratio = 1 이라 기존 규칙과 똑같다.

import { TIME_SCALES, TIME_SCALE_TUNE } from '../data/timescale.js';

export const sanitizeTimeScale = (x) => (TIME_SCALES.includes(x) ? x : 1);

export function nextTimeScale(x) {
  const i = TIME_SCALES.indexOf(sanitizeTimeScale(x));
  return TIME_SCALES[(i + 1) % TIME_SCALES.length];
}

export const timeScaleLabel = (x) => (sanitizeTimeScale(x) === 1 ? '실시간' : `${sanitizeTimeScale(x)}배속`);

// 목표 T 회를 배속 scale 에서 어떻게 나눌지: { k: 한 번의 무게, phys: 실제로 할 횟수, last: 마지막 번의 무게 }
export function repPlan(target, scale) {
  const k = Math.max(1, Math.min(scale, target));
  const phys = Math.ceil(target / k);
  return { k, phys, last: target - (phys - 1) * k };
}

// plan 에서 n 번째(1부터) 실제 렙의 무게
export const repWeightAt = (plan, n) => (n >= plan.phys ? plan.last : plan.k);

// 로잉 목표 T m 를 배속 scale 에서: { physM: 실제로 저을 거리, ratio: 실제 1m 가 세는 m }
export function rowPlan(targetM, scale) {
  const physM = Math.min(targetM, Math.max(TIME_SCALE_TUNE.rowMinPhysM, targetM / scale));
  return { physM, ratio: targetM / physM };
}

export const rewardMulOf = (scale) => TIME_SCALE_TUNE.reward[sanitizeTimeScale(scale)] ?? 1;
