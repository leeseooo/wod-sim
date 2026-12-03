// 훈련일지: 끝난 판마다 기록 한 줄을 남기고, 같은 판(runId)은 보상을 한 번만 준다. 순수 로직이다.
// DOM, three.js, 시계, Math.random 을 모른다. runId 와 시각(at)은 부르는 쪽(main.js)이 만들어 넘긴다.
//
// 항목: { runId, at, wodId, wodVersion, type, mode, totalLb, points, rounds, noReps, completed,
//         timeSec, durationSec, rowM, deadlift, burpee, form, yen, xp, level, athlete, day, condition }
// athlete 는 그 판을 시작할 때의 능력치(근력, 지구력, 숙련), day 는 게임 안 날짜, condition 은 그 판의 시작 컨디션이다.
// 옛 항목에는 없어서 능력치는 0, 날짜는 0(모름), 컨디션은 1 로 읽는다.
// 기록 비교는 같은 WOD, 같은 조작, 같은 바벨 무게끼리만 한다(조건이 다르면 점수를 견주지 않는다).
// 저장 키는 새로 만든다(wod-sim.trainingLog). 기존 profile, wallet, liftHistory 는 건드리지 않는다.

import { settleRun } from './economy.js';
import { createAthlete, sanitizeAthlete } from './athlete.js';
import { sanitizeCondition } from './day.js';

export const LOG_VERSION = 1;
export const LOG_KEY = 'wod-sim.trainingLog';
export const LOG_CAP = 300; // 가장 오래된 것부터 버린다

const nonNeg = (n) => (Number.isFinite(n) ? Math.max(0, n) : 0);
const count = (n) => Math.floor(nonNeg(n));

export function createLog() {
  return { v: LOG_VERSION, entries: [] };
}

export const hasRun = (log, runId) =>
  typeof runId === 'string' && log.entries.some((e) => e.runId === runId);

// ---------- 기록 비교 ----------

// 같은 조건 열쇠: WOD, 조작, 바벨 무게
export const recordKey = (e) => `${e.wodId}|${e.mode}|${e.totalLb}`;

// a 가 b 보다 나은 기록인가. 같은 조건끼리만 부른다.
//  amrap: 점수가 높을수록
//  fortime: 완주가 미완주보다, 둘 다 완주면 짧은 시간, 둘 다 미완주면 높은 점수
export function isBetter(a, b) {
  if (a.type === 'fortime') {
    if (a.completed !== b.completed) return a.completed;
    if (a.completed) return a.timeSec < b.timeSec;
  }
  return a.points > b.points;
}

// 그 조건의 최고 기록(없으면 null). 같으면 먼저 낸 것이 남는다.
export function bestOf(log, cond) {
  const key = recordKey(cond);
  let best = null;
  for (const e of log.entries) {
    if (recordKey(e) !== key) continue;
    if (best === null || isBetter(e, best)) best = e;
  }
  return best;
}

// 조건마다 최고 기록 하나씩(최근에 낸 순서)
export function bestsOf(log) {
  const map = new Map();
  for (const e of log.entries) {
    const key = recordKey(e);
    const cur = map.get(key);
    if (!cur || isBetter(e, cur)) map.set(key, e);
  }
  return [...map.values()].sort((a, b) => b.at - a.at);
}

// 새 항목이 들어가기 전 일지로 본 기록 상태: 'first'(이 조건 첫 기록) | 'pb'(신기록) | null
export function recordStatus(log, entry) {
  const prev = bestOf(log, entry);
  if (prev === null) return { kind: 'first', prev: null };
  return isBetter(entry, prev) ? { kind: 'pb', prev } : { kind: null, prev };
}

export const recentEntries = (log, n = 5) => log.entries.slice(-n).reverse();

// ---------- 항목 만들기 ----------

// 끝난 wod 에서 항목을 만든다. 연습, 자유 모드, 끝나지 않은 판이면 null.
// meta: { runId, at, totalLb, reward: { yen, xp }, level }
export function entryFromWod(w, meta) {
  if (!w || w.phase !== 'done' || w.practice || w.free) return null;
  const done = !!w.result?.completed;
  const timeSec = w.def.type === 'fortime' && done ? w.result.timeSec : null;
  return {
    runId: meta.runId,
    at: meta.at,
    wodId: w.def.id,
    wodVersion: w.def.version ?? 1,
    type: w.def.type,
    mode: w.mode,
    totalLb: meta.totalLb,
    points: w.points,
    rounds: w.round,
    noReps: w.noRepCount,
    completed: done,
    timeSec,
    durationSec: Math.round(w.result?.timeSec ?? w.clock.t),
    rowM: Math.floor(w.rowMeters ?? 0),
    deadlift: w.reps?.deadlift ?? 0,
    burpee: w.reps?.burpee ?? 0,
    form: meta.form ?? null,
    yen: meta.reward?.yen ?? 0,
    xp: meta.reward?.xp ?? 0,
    level: meta.level ?? 1,
    athlete: sanitizeAthlete(w.athlete),
    day: count(meta.day),
    condition: sanitizeCondition(w.condition),
  };
}

// ---------- 정산(같은 runId 는 한 번만) ----------

// 판 하나를 지갑과 일지에 반영한다. 돌려주는 값:
//  { ok: true, wallet, log, reward, entry, record }   처음 정산
//  { ok: false, reason: 'duplicate' | 'no-run-id' | 'no-result', wallet, log }   아무것도 안 바뀜
// summary 는 economy.summarizeWod 의 값, build 는 보상 뒤에 항목을 채울 함수(runId 가 이미 정해진 판).
export function settleOnce(wallet, log, runId, summary, build) {
  if (typeof runId !== 'string' || runId === '')
    return { ok: false, reason: 'no-run-id', wallet, log };
  if (!summary) return { ok: false, reason: 'no-result', wallet, log };
  if (hasRun(log, runId)) return { ok: false, reason: 'duplicate', wallet, log };
  const settled = settleRun(wallet, summary);
  const entry = build(settled);
  const record = recordStatus(log, entry);
  const entries = [...log.entries, entry].slice(-LOG_CAP);
  return {
    ok: true,
    wallet: settled.wallet,
    log: { v: LOG_VERSION, entries },
    reward: settled.reward,
    entry,
    record,
  };
}

// ---------- 저장 ----------

function cleanEntry(e) {
  if (!e || typeof e !== 'object') return null;
  if (typeof e.runId !== 'string' || e.runId === '') return null;
  if (typeof e.wodId !== 'string' || typeof e.mode !== 'string') return null;
  if (e.type !== 'amrap' && e.type !== 'fortime') return null;
  if (!Number.isFinite(e.totalLb) || e.totalLb <= 0) return null;
  const completed = e.completed === true;
  const timeSec = Number.isFinite(e.timeSec) && e.timeSec >= 0 ? e.timeSec : null;
  if (e.type === 'fortime' && completed && timeSec === null) return null;
  return {
    runId: e.runId,
    at: Number.isFinite(e.at) ? e.at : 0,
    wodId: e.wodId,
    wodVersion: count(e.wodVersion) || 1,
    type: e.type,
    mode: e.mode,
    totalLb: e.totalLb,
    points: nonNeg(e.points),
    rounds: count(e.rounds),
    noReps: count(e.noReps),
    completed,
    timeSec: e.type === 'fortime' && completed ? timeSec : null,
    durationSec: count(e.durationSec),
    rowM: count(e.rowM),
    deadlift: count(e.deadlift),
    burpee: count(e.burpee),
    form: Number.isFinite(e.form) ? Math.min(100, Math.max(0, e.form)) : null,
    yen: count(e.yen),
    xp: count(e.xp),
    level: Math.max(1, count(e.level)),
    athlete: e.athlete ? sanitizeAthlete(e.athlete) : createAthlete(),
    day: count(e.day),
    condition: sanitizeCondition(e.condition),
  };
}

// 저장 데이터(문자열이나 객체)를 일지로. 깨졌거나 모르는 버전이면 { log: 빈 일지, invalid: true }.
// 항목 하나가 깨져도 그것만 버리고, runId 가 겹치면 먼저 나온 것만 남긴다.
export function parseLog(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data) || data.v !== LOG_VERSION)
    return { log: createLog(), invalid: true };
  const seen = new Set();
  const entries = [];
  for (const raw of Array.isArray(data.entries) ? data.entries : []) {
    const e = cleanEntry(raw);
    if (!e || seen.has(e.runId)) continue;
    seen.add(e.runId);
    entries.push(e);
  }
  return { log: { v: LOG_VERSION, entries: entries.slice(-LOG_CAP) }, invalid: false };
}

export const serializeLog = (log) =>
  JSON.stringify({ v: LOG_VERSION, entries: log.entries.slice(-LOG_CAP) });

// 저장소(localStorage 꼴)에서 읽는다. 없거나 깨졌거나 접근이 막혀도 빈 일지로 돈다.
export function loadLog(storage) {
  let raw;
  try {
    raw = storage?.getItem(LOG_KEY) ?? null;
  } catch {
    raw = null;
  }
  return raw === null ? createLog() : parseLog(raw).log;
}

// 저장에 성공하면 true. 저장소가 없거나 막혀 있으면 false(게임은 그대로 돈다).
export function saveLog(storage, log) {
  try {
    if (!storage) return false;
    storage.setItem(LOG_KEY, serializeLog(log));
    return true;
  } catch {
    return false;
  }
}

// ---------- 화면용 문구 ----------

const clockText = (sec) => {
  const t = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

// 기록 한 줄 값: 포 타임 완주는 시간, 그 밖에는 점수
export const scoreText = (e) =>
  e.type === 'fortime' && e.completed
    ? clockText(e.timeSec)
    : e.type === 'fortime'
      ? `CAP ${Math.round(e.points)}점`
      : `${Math.round(e.points)}점`;

// 결과 화면 한 줄: "신기록! (이전 120점)", "첫 기록", 아니면 "이 조건 최고 149점"
export function recordLine(record, best = null) {
  if (record.kind === 'first') return '이 조건의 첫 기록';
  if (record.kind === 'pb') return `신기록! (이전 ${scoreText(record.prev)})`;
  return best ? `이 조건 최고 ${scoreText(best)}` : '';
}

// 시작 화면 한 줄: 지금 조건의 내 최고. 기록이 없으면 빈 글.
export const bestLine = (best) => (best ? `내 최고 ${scoreText(best)}` : '');
