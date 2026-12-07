// 훈련일지: 끝난 판마다 기록 한 줄을 남기고, 같은 판(runId)은 보상을 한 번만 준다. 순수 로직이다.
// DOM, three.js, 시계, Math.random 을 모른다. runId 와 시각(at)은 부르는 쪽(main.js)이 만들어 넘긴다.
//
// 항목: { runId, at, wodId, wodVersion, type, mode, totalLb, points, rounds, noReps, completed,
//         timeSec, durationSec, rowM, deadlift, burpee, form, yen, xp, level, athlete, day, condition, timeScale? }
// timeScale(시간 압축 배속)은 압축 판에만 적는다. 없으면 실시간(1 배속)이고, 배속이 다르면 기록을 서로 견주지 않는다.
// athlete 는 그 판을 시작할 때의 능력치(근력, 지구력, 숙련), day 는 게임 안 날짜, condition 은 그 판의 시작 컨디션이다.
// 옛 항목에는 없어서 능력치는 0, 날짜는 0(모름), 컨디션은 1 로 읽는다.
// 기록 비교는 같은 WOD, 같은 WOD 정의 버전, 같은 조작, 같은 바벨 무게끼리만 한다(조건이 다르면 점수를 견주지 않는다).
// wodVersion 이 없는 옛 항목은 처음 버전(1)으로 읽는다. 정의 버전을 올리면 새 버전은 「첫 기록」부터 다시 쌓인다.
// 저장 키는 새로 만든다(wod-sim.trainingLog). 기존 profile, wallet, liftHistory 는 건드리지 않는다.
//
// v2(STEP 27): 일지에 played(한 번이라도 정산한 WOD id 목록)를 더한다. 일지는 300판에서 잘려 옛 항목이 밀려나지만
// played 는 잘리지 않아, 첫 판 보너스(isFirstRun)가 일지 길이와 상관없이 WOD 마다 한 번만 나온다.
// v1 저장은 save-schema 의 이전 함수(migrateLogV1)로 올린다. 그때 played 는 v1 일지에 남아 있는 항목의 WOD 로만 채운다.
// 이미 밀려나 사라진 판은 v1 에 흔적이 없어 되살릴 수 없다(그 WOD 의 항목이 하나도 안 남았으면 첫 판 보너스가 한 번 더 나올 수 있다).

import { newExerciseFields, settleRun } from './economy.js';
import { createAthlete, sanitizeAthlete } from './athlete.js';
import { sanitizeCondition } from './day.js';
import { sanitizeTimeScale } from './timescale.js';
import { TIME_SCALES } from '../data/timescale.js';
import { getWod, isWodId, scaleForWod } from '../data/wods.js';

export const LOG_VERSION = 2;
export const LOG_KEY = 'wod-sim.trainingLog';
export const LOG_CAP = 300; // 넘으면 오래된 것부터 버리되, 조건별 최고 기록은 남긴다(capEntries)

const nonNeg = (n) => (Number.isFinite(n) ? Math.max(0, n) : 0);
const count = (n) => Math.floor(nonNeg(n));

export function createLog() {
  return { v: LOG_VERSION, entries: [], played: [] };
}

export const PLAYED_CAP = 1000; // played 목록 상한(WOD 는 지금 16종이라 한참 아래다. 이상한 저장이 끝없이 크지 않게)
const isPlayedId = (id) => typeof id === 'string' && id !== '' && id.length <= 64;

// played 를 고르게 한다: 문자열 id 만, 겹치지 않게, 처음 나온 순서대로. extra(항목의 wodId 등)를 뒤에 더한다
function mergePlayed(list, extra = []) {
  const out = [];
  const seen = new Set();
  for (const id of [...(Array.isArray(list) ? list : []), ...extra]) {
    if (!isPlayedId(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out.slice(-PLAYED_CAP);
}

// 일지의 played(옛 일지 꼴이라 없으면 항목에서 읽는다). 항목에 있는 WOD 는 늘 들어 있다
export const playedOf = (log) =>
  mergePlayed(log?.played, (log?.entries ?? []).map((e) => e?.wodId));

// v1 -> v2 이전(save-schema 가 부른다). 항목은 그대로 두고, played 를 v1 에 남은 항목의 WOD 로 채운다.
// 이미 300판에서 잘려 나간 판은 알 길이 없어 되살리지 않는다.
export function migrateLogV1(data) {
  const entries = Array.isArray(data?.entries) ? data.entries : [];
  const ids = entries.map((e) => (cleanEntry(e) ? e.wodId : null));
  return { ...data, v: 2, played: mergePlayed([], ids) };
}

export const hasRun = (log, runId) =>
  typeof runId === 'string' && log.entries.some((e) => e.runId === runId);

// 그 WOD 를 지금까지 한 번도 정산하지 않았는가(played 에도 일지 항목에도 없다). 판을 정산하기 전에 물어야 한다
// (정산하면 그 판이 일지와 played 에 들어간다). played 는 300판에서 잘리지 않으니 오래된 판이 밀려나도 다시 첫 판이 되지 않는다.
export const isFirstRun = (log, wodId) =>
  !(Array.isArray(log.played) && log.played.includes(wodId)) &&
  !log.entries.some((e) => e.wodId === wodId);

// ---------- 기록 비교 ----------

// WOD 정의 버전(없거나 이상하면 처음 버전 1)
export const versionOf = (e) => count(e?.wodVersion) || 1;

// 같은 조건 열쇠: WOD, WOD 정의 버전, 조작, 바벨 무게, 시간 압축 배속
// 1 배속(실시간)은 열쇠가 예전과 같고, 압축 판만 끝에 |x배속 이 붙어서 서로 견주지 않는다.
export const recordKey = (e) => {
  const scale = sanitizeTimeScale(e?.timeScale);
  return `${e.wodId}|v${versionOf(e)}|${e.mode}|${e.totalLb}${scale !== 1 ? `|x${scale}` : ''}`;
};

// a 가 b 보다 나은 기록인가. 같은 조건끼리만 부른다.
//  amrap: 점수가 높을수록
//  fortime: 완주가 미완주보다, 둘 다 완주면 짧은 시간, 둘 다 미완주면 높은 점수
//  emom(STEP 26): 시간 안에 끝낸 구간이 많을수록, 같으면 높은 점수
export function isBetter(a, b) {
  if (a.type === 'emom' && a.rounds !== b.rounds) return a.rounds > b.rounds;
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

// 일지가 cap 개를 넘으면 줄인다. 오래된 것부터 버리되 조건(recordKey)마다 최고 기록 하나는 남긴다
// (bestOf 와 같은 기준: 같으면 먼저 낸 것). 최고 기록이 오래된 판이어도 300판 뒤에 밀려나지 않게 하려는 것이다.
// 가장 새 항목(방금 정산한 판)은 최고 기록이 아니어도 늘 남긴다. 조건 수가 cap 이상인 극단에서는
// 최고 기록끼리 오래된 것부터 버려 한 칸을 비운다. 남은 항목의 순서는 그대로다.
// 버려진 항목의 runId 는 일지에서 사라진다(hasRun 은 남은 항목으로만 답한다). 그래도 같은 판이 다시 정산될 길은 없다:
// runId 는 판마다 새로 만들어지고(시각+순번), 정산하는 순간 그 판은 가장 새 항목이라 늘 남으며,
// 밀려나는 것은 그 뒤로 다른 판이 쌓여 이미 끝난 판의 runId 뿐이다.
export function capEntries(entries, cap = LOG_CAP) {
  if (entries.length <= cap) return entries;
  const last = entries.length - 1;
  const bestIdx = new Map();
  entries.forEach((e, i) => {
    const key = recordKey(e);
    const cur = bestIdx.get(key);
    if (cur === undefined || isBetter(e, entries[cur])) bestIdx.set(key, i);
  });
  const bests = [...bestIdx.values()].filter((i) => i !== last).sort((a, b) => a - b);
  const kept = new Set(bests.slice(-(cap - 1)));
  kept.add(last);
  for (let i = last - 1; i >= 0 && kept.size < cap; i -= 1) kept.add(i);
  return entries.filter((_, i) => kept.has(i));
}

export const recentEntries = (log, n = 5) => log.entries.slice(-n).reverse();

// ---------- 항목 만들기 ----------

// 끝난 wod 에서 항목을 만든다. 연습, 자유 모드, 끝나지 않은 판이면 null.
// meta: { runId, at, totalLb, reward: { yen, xp }, level }
export function entryFromWod(w, meta) {
  if (!w || w.phase !== 'done' || w.practice || w.free) return null;
  const done = !!w.result?.completed;
  const timeSec = w.def.type === 'fortime' && done ? w.result.timeSec : null;
  // 판이 실제로 돈 배속(이 판의 한도를 넘게 골랐으면 한도 안의 배속). 기록은 실제로 돈 배속끼리 견준다(STEP 26)
  const scale = scaleForWod(w.def, sanitizeTimeScale(w.timeScale), TIME_SCALES);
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
    ...newExerciseFields(w.skiMeters, w.reps),
    form: meta.form ?? null,
    yen: meta.reward?.yen ?? 0,
    xp: meta.reward?.xp ?? 0,
    level: meta.level ?? 1,
    athlete: sanitizeAthlete(w.athlete),
    day: count(meta.day),
    condition: sanitizeCondition(w.condition),
    ...(scale !== 1 ? { timeScale: scale } : {}),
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
  const entries = capEntries([...log.entries, entry]);
  return {
    ok: true,
    wallet: settled.wallet,
    log: { v: LOG_VERSION, entries, played: mergePlayed(playedOf(log), [entry.wodId]) },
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
  if (e.type !== 'amrap' && e.type !== 'fortime' && e.type !== 'emom') return null;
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
    ...newExerciseFields(e.skiM, e),
    form: Number.isFinite(e.form) ? Math.min(100, Math.max(0, e.form)) : null,
    yen: count(e.yen),
    xp: count(e.xp),
    level: Math.max(1, count(e.level)),
    athlete: e.athlete ? sanitizeAthlete(e.athlete) : createAthlete(),
    day: count(e.day),
    condition: sanitizeCondition(e.condition),
    ...(sanitizeTimeScale(e.timeScale) !== 1 ? { timeScale: sanitizeTimeScale(e.timeScale) } : {}),
  };
}

// 저장 데이터(문자열이나 객체)를 일지로. 깨졌거나 모르는 버전이면 { log: 빈 일지, invalid: true }.
// 항목 하나가 깨져도 그것만 버리고, runId 가 겹치면 먼저 나온 것만 남긴다.
// v1 은 migrateLogV1 로 올려서 읽는다(저장소의 원문은 save-guard 가 같은 이전 함수로 바꿔 쓴다).
export function parseLog(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  if (data !== null && typeof data === 'object' && !Array.isArray(data) && data.v === 1)
    data = migrateLogV1(data);
  if (data === null || typeof data !== 'object' || Array.isArray(data) || data.v !== LOG_VERSION)
    return { log: createLog(), invalid: true };
  // played 가 배열이 아니면(손으로 고친 저장 등) 버리고 항목에서 다시 채운다. 그것 하나로 일지 전체를 버리지 않는다
  const seen = new Set();
  const entries = [];
  for (const raw of Array.isArray(data.entries) ? data.entries : []) {
    const e = cleanEntry(raw);
    if (!e || seen.has(e.runId)) continue;
    seen.add(e.runId);
    entries.push(e);
  }
  const played = mergePlayed(data.played, entries.map((e) => e.wodId));
  return { log: { v: LOG_VERSION, entries: capEntries(entries), played }, invalid: false };
}

export const serializeLog = (log) =>
  JSON.stringify({ v: LOG_VERSION, entries: capEntries(log.entries), played: playedOf(log) });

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

// EMOM 기록 글: 끝낸 구간 수 / 전체 구간 수(모르는 WOD 면 구간 수만)
const emomText = (e) =>
  isWodId(e.wodId) && getWod(e.wodId).type === 'emom'
    ? `${e.rounds}/${getWod(e.wodId).rounds} 성공`
    : `${e.rounds}구간 성공`;

// 기록 한 줄 값: 포 타임 완주는 시간, EMOM 은 끝낸 구간, 그 밖에는 점수
export const scoreText = (e) =>
  e.type === 'emom'
    ? emomText(e)
    : e.type === 'fortime' && e.completed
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
