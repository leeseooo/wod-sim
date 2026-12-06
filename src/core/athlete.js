// 선수 능력치: 근력, 지구력, 숙련 세 축(0..100). 훈련하면 늘고, 늘면 같은 판이 조금 쉬워진다. 순수 로직이다.
// DOM, three.js, 시계, Math.random 을 모른다. 균형 수치는 TUNE 한 곳에 모았다.
//
// 효과(능력치 0 이면 배율이 전부 1 이라 기존 판과 같다):
//   근력   실제로 드는 상대 중량을 줄인다      loadMul    = 1 - strengthEase * (근력 / 100)
//   지구력 같은 출력에 W 가 덜 닳는다          powerMul   = 1 - enduranceEase * (지구력 / 100)
//   숙련   반복 한 번에 쌓이는 피로가 준다     fatigueMul = 1 - skillEase * (숙련 / 100)
// 성장(판 하나가 끝날 때 한 번, 같은 runId 는 일지가 막는다):
//   얻는 양 = base[축] * 자극(0..1) * (1 - 지금 값/100)^falloff * (신기록이면 prBonus), 한 판 maxGainPerRun 이하
//   - 자극은 그 판에서 실제로 한 일이다(근력은 든 횟수와 무게, 지구력은 일한 시간과 점수, 숙련은 깔끔한 횟수)
//   - 근력은 지금 능력에 비해 가벼운 무게로는 거의 안 는다(challenge). 같은 가벼운 판을 반복해도 못 키운다
//   - 값이 높을수록 덜 는다(수확 체감)라 100 은 사실상 닿기 어렵고, 능력치는 100 에서 멈춘다
// 저장 키는 새로 만든다(wod-sim.athlete). 기존 키는 건드리지 않는다.

import { loadRelOfTotal } from './plates-link.js';

export const AXES = Object.freeze(['strength', 'endurance', 'skill']);
export const AXIS_LABELS = Object.freeze({ strength: '근력', endurance: '지구력', skill: '숙련' });
export const MAX_STAT = 100;

export const TUNE = Object.freeze({
  strengthEase: 0.25, // TUNE: 근력 100 이면 실효 중량이 25% 가벼워진다
  enduranceEase: 0.13, // TUNE: 지구력 100 이면 W 소모가 13% 줄어든다
  skillEase: 0.11, // TUNE: 숙련 100 이면 반복당 피로가 11% 준다
  base: Object.freeze({ strength: 2.5, endurance: 2.5, skill: 2.0 }), // TUNE: 자극 1, 능력치 0 일 때 한 판에 느는 양
  falloff: 1.5, // TUNE: 수확 체감 지수(클수록 높은 값에서 더 안 큰다)
  prBonus: 1.25, // TUNE: 신기록을 세운 판의 성장 배율
  maxGainPerRun: 3, // TUNE: 한 축이 한 판에 느는 양의 상한
  refDeadlifts: 30, // TUNE: 근력 자극이 가득 차는 데드리프트 횟수
  refReps: 40, // TUNE: 숙련 자극이 가득 차는 데드리프트와 버피 횟수
  refSec: 600, // TUNE: 지구력 자극에서 일한 시간이 가득 차는 초
  refRowM: 400, // TUNE: 지구력 자극에서 로잉 거리가 가득 차는 m
  pointsPerMin: 12, // TUNE: 이만큼 분당 점수를 내면 판을 제대로 한 것으로 본다(12분 판 약 149점이 1.0)
  challengePow: 3, // TUNE: 가벼운 무게의 자극을 얼마나 세게 깎나(클수록 가벼운 판 반복이 안 먹는다)
  challengeFloor: 0.25, // TUNE: 근력 0 인 선수가 감당하는 상대 중량. 이보다 가벼우면 근력 자극이 준다
});

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const clamp01 = (x) => clamp(x, 0, 1);
const num = (x) => (Number.isFinite(x) ? x : 0);

export const createAthlete = () => ({ strength: 0, endurance: 0, skill: 0 });

// 숫자가 아니거나 범위 밖이어도 쓸 수 있는 능력치로 고친다
export function sanitizeAthlete(a) {
  const out = createAthlete();
  if (a && typeof a === 'object') {
    for (const k of AXES) out[k] = clamp(num(a[k]), 0, MAX_STAT);
  }
  return out;
}

// 능력치가 판에 주는 배율
export function effectsOf(athlete) {
  const a = sanitizeAthlete(athlete);
  return {
    loadMul: 1 - (TUNE.strengthEase * a.strength) / MAX_STAT,
    powerMul: 1 - (TUNE.enduranceEase * a.endurance) / MAX_STAT,
    fatigueMul: 1 - (TUNE.skillEase * a.skill) / MAX_STAT,
  };
}

// ---------- 성장 ----------

// 일지 항목(core/training-log.js)에서 축마다 자극 0..1 을 구한다.
export function stimuliOf(entry, athlete = createAthlete()) {
  const a = sanitizeAthlete(athlete);
  const loadRel = loadRelOfTotal(num(entry.totalLb));
  const dur = Math.max(0, num(entry.durationSec));
  const deadlift = Math.max(0, num(entry.deadlift));
  const burpee = Math.max(0, num(entry.burpee));
  // STEP 25 새 운동: 스러스터는 같은 바벨을 들어서 근력에, 월볼과 스러스터는 렙으로 숙련에, 스키 거리는 로잉과 함께 지구력에 든다.
  // 옛 항목과 새 운동이 없는 WOD 는 이 칸이 없어서(0) 전과 같다.
  const thruster = Math.max(0, num(entry.thruster));
  const reps = deadlift + burpee + Math.max(0, num(entry.wallball)) + thruster;
  const noReps = Math.max(0, num(entry.noReps));
  // 근력: 든 횟수 x 지금 능력에 비해 얼마나 무거웠나
  const capacity = TUNE.challengeFloor + (1 - TUNE.challengeFloor) * (a.strength / MAX_STAT);
  const challenge = clamp01(loadRel / capacity) ** TUNE.challengePow;
  const strength = clamp01((deadlift + thruster) / TUNE.refDeadlifts) * challenge;
  // 지구력: 판을 제대로 했을 때(분당 점수)만, 오래 일할수록 로잉을 많이 할수록
  const expected = (TUNE.pointsPerMin * dur) / 60;
  const work = expected > 0 ? clamp01(num(entry.points) / expected) : 0;
  const endurance =
    work *
    (0.6 * clamp01(dur / TUNE.refSec) +
      0.4 * clamp01((num(entry.rowM) + num(entry.skiM)) / TUNE.refRowM));
  // 숙련: 노렙 없이 깔끔하게 한 횟수(조작 S 의 기술 점수가 있으면 조금 더)
  const clean = reps > 0 ? reps / (reps + 3 * noReps) : 0;
  const formBonus = 1 + clamp(num(entry.form), 0, 100) / 200;
  const skill = clamp01((clamp01(reps / TUNE.refReps) * clean * formBonus) / 1.5) * 1.5;
  return { strength, endurance, skill: clamp01(skill) };
}

// 판 하나의 성장. 돌려주는 값: { athlete, gain }(둘 다 새 객체, 원본은 안 바꾼다)
// mul: 그 판의 성장 배율(피곤하면 줄인다, 기본 1)
export function growFromEntry(athlete, entry, { pb = false, mul = 1 } = {}) {
  const a = sanitizeAthlete(athlete);
  const stim = stimuliOf(entry, a);
  const next = createAthlete();
  const gain = createAthlete();
  for (const k of AXES) {
    const left = 1 - a[k] / MAX_STAT;
    let g = TUNE.base[k] * stim[k] * left ** TUNE.falloff * (pb ? TUNE.prBonus : 1) * num(mul);
    g = clamp(g, 0, TUNE.maxGainPerRun);
    next[k] = Math.min(MAX_STAT, a[k] + g);
    gain[k] = next[k] - a[k];
  }
  return { athlete: next, gain };
}

// ---------- 저장 ----------

export const ATHLETE_VERSION = 1;
export const ATHLETE_KEY = 'wod-sim.athlete';

// 저장 데이터(문자열이나 객체)를 능력치로. 깨졌거나 모르는 버전이면 { athlete: 0, invalid: true }.
export function parseAthlete(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  if (
    data === null ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    data.v !== ATHLETE_VERSION
  )
    return { athlete: createAthlete(), invalid: true };
  return { athlete: sanitizeAthlete(data), invalid: false };
}

export function serializeAthlete(athlete) {
  const a = sanitizeAthlete(athlete);
  return JSON.stringify({
    v: ATHLETE_VERSION,
    strength: a.strength,
    endurance: a.endurance,
    skill: a.skill,
  });
}

export function loadAthlete(storage) {
  let raw;
  try {
    raw = storage?.getItem(ATHLETE_KEY) ?? null;
  } catch {
    raw = null;
  }
  return raw === null ? createAthlete() : parseAthlete(raw).athlete;
}

// 저장에 성공하면 true. 저장소가 없거나 막혀 있으면 false(게임은 그대로 돈다).
export function saveAthlete(storage, athlete) {
  try {
    if (!storage) return false;
    storage.setItem(ATHLETE_KEY, serializeAthlete(athlete));
    return true;
  } catch {
    return false;
  }
}

// ---------- 화면용 문구 ----------

const r1 = (n) => (Math.round(n * 10) / 10).toFixed(1);

// "근력 12, 지구력 8, 숙련 5". digits 를 주면(1) 그 자리까지 반올림해 "근력 12.3, 지구력 8.0, 숙련 5.2" 로 보여 준다(성장 줄과 같은 반올림).
export const athleteLine = (athlete, digits = 0) => {
  const a = sanitizeAthlete(athlete);
  const shown = (v) =>
    digits > 0 ? (Math.round(v * 10 ** digits) / 10 ** digits).toFixed(digits) : Math.floor(v);
  return AXES.map((k) => `${AXIS_LABELS[k]} ${shown(a[k])}`).join(', ');
};

// "성장 근력 +2.5, 지구력 +2.4, 숙련 +1.1". 늘어난 축이 없으면 빈 글.
export function growthLine(gain) {
  const parts = AXES.filter((k) => num(gain?.[k]) >= 0.05).map(
    (k) => `${AXIS_LABELS[k]} +${r1(gain[k])}`,
  );
  return parts.length ? `성장 ${parts.join(', ')}` : '';
}
