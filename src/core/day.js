// 하루 생활 루프: 날짜, 컨디션, 잠, 오늘의 훈련. 순수 로직이다.
// DOM, three.js, 시계, Math.random 을 모른다. 게임 안 날짜는 잠을 잘 때만 한 칸 넘어간다(실제 시계와 무관).
//
// 한 날의 흐름: 아침 -> 박스에서 훈련(기록이 걸린 판마다 컨디션이 닳는다) -> 집 침대에서 잠 -> 다음 날 아침
//   컨디션(0.3..1): 그날 첫 판의 체력 시작점이다(W 가 덜 차 있고 부위 피로가 조금 남아 있다). 1 이면 기존 판과 똑같다.
//   훈련: 판마다 컨디션이 줄고, 피곤하게 한 훈련은 능력치가 덜 큰다(growthMulOf).
//   잠: 컨디션이 돌아온다. 그날 한 판도 안 했으면(휴식일) 더 많이 돌아온다.
// 그래서 매일 세 판씩 하면 컨디션이 서서히 깎이고, 하루 쉬면 다시 오른다(훈련과 휴식의 선택).
// 저장 키는 새로 만든다(wod-sim.day). 기존 키는 건드리지 않는다.

import { FIRST_WOD_ID } from '../data/wods.js';
import { PARTS, TUNE as STAMINA_TUNE } from './stamina.js';

export const DAY_VERSION = 1;
export const DAY_KEY = 'wod-sim.day';

export const TUNE = Object.freeze({
  minCondition: 0.3, // TUNE: 컨디션의 바닥(이 아래로는 안 떨어진다)
  strainBase: 0.08, // TUNE: 기록 판 하나가 깎는 기본량
  strainWork: 0.14, // TUNE: 오래, 제대로 한 판이 더 깎는 양(12분을 제대로 하면 합쳐서 0.22)
  refSec: 720, // TUNE: 깎는 양이 가득 차는 판 길이(초)
  pointsPerMin: 12, // TUNE: 이만큼 분당 점수를 내면 제대로 한 판으로 본다(core/athlete.js 와 같은 기준)
  sleepRecover: 0.45, // TUNE: 잠 한 번에 돌아오는 컨디션
  restBonus: 0.25, // TUNE: 그날 한 판도 안 했으면 더 돌아오는 양(휴식일)
  startW: 0.7, // TUNE: 컨디션 0 일 때 시작 W 비율(컨디션 1 이면 1)
  startFatigue: 0.25, // TUNE: 컨디션 0 일 때 부위 피로의 시작값(컨디션 1 이면 0)
  growthFloor: 0.5, // TUNE: 컨디션 0 일 때 능력치 성장 배율(컨디션 1 이면 1)
  tiredBelow: 0.5, // TUNE: 이보다 낮으면 오늘은 쉬어도 좋다고 권한다
  maxDay: 100000, // 날짜 상한(저장값이 이상해도 글이 깨지지 않게)
});

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const clamp01 = (x) => clamp(x, 0, 1);
const num = (x) => (Number.isFinite(x) ? x : 0);

export const WEEKDAYS = Object.freeze(['월', '화', '수', '목', '금', '토', '일']);
// 요일별 오늘의 훈련(WOD id). 일요일은 쉬는 날이다.
export const WEEK_PLAN = Object.freeze([
  'amrap12',
  'intro5',
  'fortime3',
  'sprint8',
  'fortime5',
  'chipper',
  null,
]);

export function createDay() {
  return { v: DAY_VERSION, day: 1, condition: 1, runs: 0 };
}

export const sanitizeCondition = (c) => (Number.isFinite(c) ? clamp(c, TUNE.minCondition, 1) : 1);

// 숫자가 아니거나 범위 밖이어도 쓸 수 있는 하루 상태로 고친다
export function sanitizeDay(d) {
  const out = createDay();
  if (d && typeof d === 'object') {
    out.day = clamp(Math.floor(num(d.day)) || 1, 1, TUNE.maxDay);
    out.condition = sanitizeCondition(d.condition);
    out.runs = clamp(Math.floor(num(d.runs)), 0, 1000);
  }
  return out;
}

export const weekdayOf = (day) => WEEKDAYS[(Math.max(1, Math.floor(day)) - 1) % 7];

// ---------- 컨디션이 판에 주는 것 ----------

// 시작 체력에 컨디션을 반영한다(createStamina 가 만든 새 체력에 부른다). 컨디션 1 이면 아무것도 안 바뀐다.
export function applyCondition(st, condition) {
  const c = sanitizeCondition(condition);
  st.W = STAMINA_TUNE.wMax * (TUNE.startW + (1 - TUNE.startW) * c);
  for (const p of PARTS) st.fatigue[p] = (1 - c) * TUNE.startFatigue;
  return st;
}

// 피곤할 때 능력치가 덜 크는 배율(0.5..1)
export const growthMulOf = (condition) =>
  TUNE.growthFloor + (1 - TUNE.growthFloor) * sanitizeCondition(condition);

// ---------- 하루가 흘러가는 규칙 ----------

// 기록 판 하나가 깎는 컨디션(0.08..0.22). 일지 항목(core/training-log.js)에서 구한다.
export function strainOf(entry) {
  const dur = Math.max(0, num(entry?.durationSec));
  const expected = (TUNE.pointsPerMin * dur) / 60;
  const work = expected > 0 ? clamp01(num(entry?.points) / expected) : 0;
  return TUNE.strainBase + TUNE.strainWork * clamp01(dur / TUNE.refSec) * work;
}

// 기록 판을 하나 끝냈다: 컨디션이 닳고 오늘 한 판 수가 는다
export function afterRun(day, entry) {
  const d = sanitizeDay(day);
  return {
    ...d,
    condition: sanitizeCondition(d.condition - strainOf(entry)),
    runs: d.runs + 1,
  };
}

// 잠을 잔다: 다음 날 아침이다. 그날 한 판도 안 했으면 더 많이 돌아온다.
export function sleep(day) {
  const d = sanitizeDay(day);
  const rested = d.runs === 0;
  const gain = TUNE.sleepRecover + (rested ? TUNE.restBonus : 0);
  return {
    ...d,
    day: Math.min(TUNE.maxDay, d.day + 1),
    condition: sanitizeCondition(Math.min(1, d.condition + gain)),
    runs: 0,
  };
}

// 오늘의 훈련 권유: { wodId, rest, tired, intro?, done? }
//   wodId 는 요일 계획(일요일은 null), 컨디션이 낮으면 가벼운 입문 5분으로 바꾸고 쉬어도 좋다고 한다.
//   log(훈련일지)를 주고 한 판도 없으면 처음 하는 사람이라 첫 WOD 를 권한다(intro). 컨디션과 요일은 보지 않는다.
//   첫날(일지의 판이 전부 오늘 한 판)에 한 판이라도 끝냈으면 done 이다(오늘 훈련은 끝, 집에 가서 자게 안내한다).
//   첫날 사이클의 안내라서 예전부터 하던 사람의 평소 날에는 붙이지 않는다. intro 와 done 은 해당할 때만 붙는다.
export function todayPlan(day, log = null) {
  const d = sanitizeDay(day);
  const firstDay = Array.isArray(log?.entries) && log.entries.length <= d.runs;
  const done = d.runs > 0 && firstDay ? { done: true } : {};
  if (log && Array.isArray(log.entries) && log.entries.length === 0)
    return { wodId: FIRST_WOD_ID, rest: false, tired: false, intro: true, ...done };
  const planned = WEEK_PLAN[(d.day - 1) % 7];
  const tired = d.condition < TUNE.tiredBelow;
  const rest = planned === null || tired;
  const wodId = planned === null ? null : tired ? 'intro5' : planned;
  return { wodId, rest, tired, ...done };
}

// ---------- 저장 ----------

// 저장 데이터(문자열이나 객체)를 하루 상태로. 깨졌거나 모르는 버전이면 { day: 처음, invalid: true }.
export function parseDay(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data) || data.v !== DAY_VERSION)
    return { day: createDay(), invalid: true };
  return { day: sanitizeDay(data), invalid: false };
}

export function serializeDay(day) {
  const d = sanitizeDay(day);
  return JSON.stringify({ v: DAY_VERSION, day: d.day, condition: d.condition, runs: d.runs });
}

export function loadDay(storage) {
  let raw;
  try {
    raw = storage?.getItem(DAY_KEY) ?? null;
  } catch {
    raw = null;
  }
  return raw === null ? createDay() : parseDay(raw).day;
}

// 저장에 성공하면 true. 저장소가 없거나 막혀 있으면 false(게임은 그대로 돈다).
export function saveDay(storage, day) {
  try {
    if (!storage) return false;
    storage.setItem(DAY_KEY, serializeDay(day));
    return true;
  } catch {
    return false;
  }
}

// ---------- 화면용 문구 ----------

export const conditionPercent = (c) => Math.round(sanitizeCondition(c) * 100);

export function conditionLabel(c) {
  const v = sanitizeCondition(c);
  if (v >= 0.85) return '최상';
  if (v >= 0.65) return '좋음';
  if (v >= 0.45) return '보통';
  return '지침';
}

// "3일차 수요일 컨디션 좋음 72%"
export function dayLine(day) {
  const d = sanitizeDay(day);
  return `${d.day}일차 ${weekdayOf(d.day)}요일 컨디션 ${conditionLabel(d.condition)} ${conditionPercent(d.condition)}%`;
}

// "오늘의 훈련 12분 AMRAP" 이나 "오늘은 쉬는 날", "컨디션이 낮아요 쉬어도 좋아요". wodName 은 wodId 를 이름으로 바꾸는 함수.
export function planLine(plan, wodName = (id) => id) {
  if (plan.done) return '오늘 훈련은 끝났어요, 집에 가서 자요'; // 첫날 한 판을 했으면 요일과 컨디션보다 먼저 말한다
  if (plan.wodId === null) return '오늘은 쉬는 날';
  if (plan.intro) return `오늘의 훈련 ${wodName(plan.wodId)}, 1분이면 끝나요`;
  if (plan.tired) return `컨디션이 낮아요, 쉬거나 가볍게 ${wodName(plan.wodId)}`;
  return `오늘의 훈련 ${wodName(plan.wodId)}`;
}
