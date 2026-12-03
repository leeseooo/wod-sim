// 첫 대회(박스 오픈): 참가 조건, 예선과 본선 순위, 메달, 보너스. 순수 로직이다(DOM, three.js, 시계, Math.random 이 없다).
//
// 흐름: 참가 조건(날짜와 첫 주 목표) -> 예선(12분 AMRAP, 3위 안이면 본선) -> 본선(3라운드 포 타임) -> 메달
// 경쟁 상대의 기록은 data/competitions.js 의 정해진 값이다. 같은 기록이면 늘 같은 순위가 나온다.
// 대회 판도 보통 훈련 판이다: 훈련일지와 지갑에는 늘 하던 대로 한 번 정산된다(core/training-log.js).
// 여기서는 그 위에 순위, 메달, 보너스만 더한다. 같은 runId 는 한 번만 반영한다(보상 중복 방지).
// 저장 키는 새로 만든다(wod-sim.career). 기존 키는 건드리지 않는다.
//
// 예선은 넘길 때까지 다시 도전할 수 있고, 본선은 메달이 나온 뒤에도 다시 나가 더 좋은 메달에 도전할 수 있다.
// 보너스는 처음 넘긴 예선과 더 좋아진 메달에만 준다(같은 메달로 반복해서 못 번다).

import { COMPETITIONS } from '../data/competitions.js';
import { sanitizeDay } from './day.js';
import { levelUps, yenText } from './economy.js';
import { goalProgress } from './goals.js';

export const CAREER_VERSION = 1;
export const CAREER_KEY = 'wod-sim.career';
export const RESULT_CAP = 100; // 가장 오래된 것부터 버린다

const MEDAL_ORDER = ['gold', 'silver', 'bronze'];

const count = (n) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

export const compOf = (compId) => COMPETITIONS[compId] ?? null;
export const stageOf = (compId, stageId) =>
  compOf(compId)?.stages.find((s) => s.id === stageId) ?? null;

export function createCareer() {
  return { v: CAREER_VERSION, results: [] };
}

export const hasResult = (career, runId) => career.results.some((r) => r.runId === runId);

const resultsOf = (career, compId, stageId) =>
  career.results.filter((r) => r.comp === compId && (!stageId || r.stage === stageId));

// ---------- 지금 어디까지 왔나 ----------

// 순위가 메달이면 메달 id(gold, silver, bronze), 아니면 null
export function medalOfRank(compId, rank) {
  const c = compOf(compId);
  if (!c) return null;
  return MEDAL_ORDER.find((m) => c.medals[m].rank === rank) ?? null;
}

// 지금까지 딴 가장 좋은 메달(없으면 null)
export function bestMedal(career, compId) {
  let best = null;
  for (const r of resultsOf(career, compId, 'final')) {
    if (r.medal && (best === null || MEDAL_ORDER.indexOf(r.medal) < MEDAL_ORDER.indexOf(best)))
      best = r.medal;
  }
  return best;
}

// 예선을 넘겼는가
export function qualified(career, compId) {
  const q = compOf(compId)?.stages[0];
  if (!q) return false;
  return resultsOf(career, compId, q.id).some((r) => r.advanced);
}

// 지금 나갈 단계 id: 'qualifier' | 'final' (모르는 대회면 null)
export function currentStageId(career, compId) {
  const c = compOf(compId);
  if (!c) return null;
  return qualified(career, compId) ? c.stages[1].id : c.stages[0].id;
}

// 참가 조건: { ok, reasons: string[], day, goals, goalsTotal }
// ctx: { log, day }
export function eligibility(compId, ctx) {
  const c = compOf(compId);
  if (!c) return { ok: false, reasons: ['없는 대회'], day: 0, goals: 0, goalsTotal: 0 };
  const day = sanitizeDay(ctx.day).day;
  const p = goalProgress(ctx);
  const reasons = [];
  if (day < c.minDay) reasons.push(`${c.minDay}일차부터(지금 ${day}일차)`);
  if (p.done < c.minGoals) reasons.push(`첫 주 목표 ${c.minGoals}개 이상(지금 ${p.done}개)`);
  return { ok: reasons.length === 0, reasons, day, goals: p.done, goalsTotal: p.total };
}

// ---------- 순위 ----------

// 한 단계의 순위표. mine: { points, timeSec, completed }
// 돌려주는 값: { rows: [{ rank, name, value, me }], rank }  value 는 점수(AMRAP)나 초(포 타임, 못 끝내면 null)
// 동률이면 선수가 앞선다. 포 타임을 못 끝낸 나는 맨 뒤다.
export function standingsOf(stage, mine) {
  const amrap = stage.field[0].score !== undefined;
  const rows = stage.field.map((f) => ({
    name: f.name,
    value: amrap ? f.score : f.timeSec,
    me: false,
  }));
  let myValue = null;
  if (amrap) myValue = Number.isFinite(mine.points) ? mine.points : 0;
  else if (mine.completed && Number.isFinite(mine.timeSec)) myValue = mine.timeSec;
  const before = (v) => {
    if (amrap) return v >= myValue;
    return myValue === null || v <= myValue;
  };
  const rank = 1 + rows.filter((r) => before(r.value)).length;
  const sorted = [...rows];
  sorted.splice(rank - 1, 0, { name: '나', value: myValue, me: true });
  return { rows: sorted.map((r, i) => ({ ...r, rank: i + 1 })), rank };
}

// ---------- 보너스 ----------

const medalReward = (compId, medal) => {
  const m = medal ? compOf(compId)?.medals[medal] : null;
  return m ? { yen: m.yen, xp: m.xp } : { yen: 0, xp: 0 };
};

// 지갑에 원과 경험치를 더한다(레벨은 경험치에서 다시 구한다). 원래 지갑은 건드리지 않는다.
export function grantBonus(wallet, bonus) {
  const yen = count(bonus?.yen);
  const xp = count(bonus?.xp);
  const next = { ...wallet, owned: [...wallet.owned], equipped: { ...wallet.equipped } };
  next.yen += yen;
  next.xp += xp;
  next.level = levelUps(wallet.xp, next.xp).to;
  return next;
}

// ---------- 한 판을 대회 기록으로 반영 ----------

// entry: 훈련일지 항목(runId, totalLb, points, timeSec, completed, day 를 쓴다).
// 돌려주는 값:
//  { ok: true, career, wallet, result }   처음 반영
//  { ok: false, reason: 'unknown' | 'no-run-id' | 'duplicate' | 'wrong-stage' | 'scaled', career, wallet }   아무것도 안 바뀜
// result: { runId, comp, stage, rank, size, advanced, medal, medalImproved, reward: { yen, xp }, rows }
export function resolveRun(career, wallet, compId, stageId, entry) {
  const stage = stageOf(compId, stageId);
  const fail = (reason) => ({ ok: false, reason, career, wallet });
  if (!stage || !entry) return fail('unknown');
  if (typeof entry.runId !== 'string' || entry.runId === '') return fail('no-run-id');
  if (hasResult(career, entry.runId)) return fail('duplicate');
  if (stageId !== currentStageId(career, compId)) return fail('wrong-stage');
  if (!(entry.totalLb >= compOf(compId).minLb)) return fail('scaled');

  const { rows, rank } = standingsOf(stage, entry);
  const advanced = stage.advanceRank > 0 && rank <= stage.advanceRank;
  let medal = null;
  let reward = { yen: 0, xp: 0 };
  let medalImproved = false;
  if (stage.advanceRank > 0) {
    // 예선: 처음 넘길 때만 보너스(이 단계는 넘기기 전에만 나올 수 있다)
    if (advanced) reward = { ...stage.reward };
  } else {
    medal = medalOfRank(compId, rank);
    const prev = bestMedal(career, compId);
    const rankIdx = (m) => (m === null ? MEDAL_ORDER.length : MEDAL_ORDER.indexOf(m));
    if (medal !== null && rankIdx(medal) < rankIdx(prev)) {
      medalImproved = true;
      const a = medalReward(compId, medal);
      const b = medalReward(compId, prev);
      reward = { yen: a.yen - b.yen, xp: a.xp - b.xp };
    }
  }
  const result = {
    runId: entry.runId,
    comp: compId,
    stage: stageId,
    rank,
    size: rows.length,
    advanced,
    medal,
    medalImproved,
    reward,
    rows,
  };
  const saved = {
    runId: entry.runId,
    comp: compId,
    stage: stageId,
    rank,
    size: rows.length,
    advanced,
    medal,
    points: Number.isFinite(entry.points) ? entry.points : 0,
    timeSec: Number.isFinite(entry.timeSec) ? entry.timeSec : null,
    day: count(entry.day),
    yen: reward.yen,
    xp: reward.xp,
  };
  return {
    ok: true,
    career: { v: CAREER_VERSION, results: [...career.results, saved].slice(-RESULT_CAP) },
    wallet: grantBonus(wallet, reward),
    result,
  };
}

// ---------- 저장 ----------

function cleanResult(r) {
  if (!r || typeof r !== 'object') return null;
  if (typeof r.runId !== 'string' || r.runId === '') return null;
  const stage = stageOf(r.comp, r.stage);
  if (!stage) return null;
  const rank = count(r.rank);
  const size = count(r.size);
  if (rank < 1 || size < rank) return null;
  const advanced = stage.advanceRank > 0 && rank <= stage.advanceRank; // 저장값을 믿지 않고 다시 구한다
  const medal = stage.advanceRank > 0 ? null : medalOfRank(r.comp, rank);
  return {
    runId: r.runId,
    comp: r.comp,
    stage: r.stage,
    rank,
    size,
    advanced,
    medal,
    points: Number.isFinite(r.points) ? Math.max(0, r.points) : 0,
    timeSec: Number.isFinite(r.timeSec) && r.timeSec >= 0 ? r.timeSec : null,
    day: count(r.day),
    yen: count(r.yen),
    xp: count(r.xp),
  };
}

// 저장 데이터(문자열이나 객체)를 대회 기록으로. 깨졌거나 모르는 버전이면 { career: 빈 기록, invalid: true }.
export function parseCareer(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data) || data.v !== CAREER_VERSION)
    return { career: createCareer(), invalid: true };
  const seen = new Set();
  const results = [];
  for (const raw of Array.isArray(data.results) ? data.results : []) {
    const r = cleanResult(raw);
    if (!r || seen.has(r.runId)) continue;
    seen.add(r.runId);
    results.push(r);
  }
  return { career: { v: CAREER_VERSION, results: results.slice(-RESULT_CAP) }, invalid: false };
}

export const serializeCareer = (career) =>
  JSON.stringify({ v: CAREER_VERSION, results: career.results.slice(-RESULT_CAP) });

export function loadCareer(storage) {
  let raw;
  try {
    raw = storage?.getItem(CAREER_KEY) ?? null;
  } catch {
    raw = null;
  }
  return raw === null ? createCareer() : parseCareer(raw).career;
}

export function saveCareer(storage, career) {
  try {
    if (!storage) return false;
    storage.setItem(CAREER_KEY, serializeCareer(career));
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

const bonusText = (b) => (b.yen > 0 || b.xp > 0 ? ` 보너스 +${yenText(b.yen)}, +${b.xp} xp.` : '');

// 판이 끝난 뒤 결과 한 줄
export function resultLine(result) {
  const c = compOf(result.comp);
  const s = stageOf(result.comp, result.stage);
  const head = `${c.name} ${s.name} ${result.size}명 중 ${result.rank}위.`;
  if (result.stage === c.stages[0].id) {
    return `${head} ${result.advanced ? '본선에 올랐다.' : '본선은 3위 안이어야 한다. 다시 도전할 수 있다.'}${bonusText(result.reward)}`;
  }
  if (result.medal) {
    const text = c.medals[result.medal].text;
    return `${head} ${text}.${result.medalImproved ? bonusText(result.reward) : ' 더 좋은 메달에 다시 도전할 수 있다.'}`;
  }
  return `${head} 메달은 3위 안이다. 다시 도전할 수 있다.`;
}

// 순위표 한 줄: "1위 승우 128점, 2위 나 149점" 처럼 AMRAP 은 점수, 포 타임은 시간
export function rowsLine(result) {
  const amrap = stageOf(result.comp, result.stage)?.field[0].score !== undefined;
  const value = (v) => {
    if (v === null) return '못 끝냄';
    return amrap ? `${Math.round(v)}점` : clockText(v);
  };
  return result.rows.map((r) => `${r.rank}위 ${r.name} ${value(r.value)}`).join(', ');
}

// 규칙 안내용 한 줄(스테이션 안내와 시작 카드에 쓴다). ctx: { log, day }
export function compLine(compId, career, ctx) {
  const c = compOf(compId);
  if (!c) return '';
  const e = eligibility(compId, ctx);
  if (!e.ok) return `${c.name}은 ${e.reasons.join(', ')} 필요해요.`;
  const stage = stageOf(compId, currentStageId(career, compId));
  const medal = bestMedal(career, compId);
  const tail = medal ? ` 지금 ${c.medals[medal].text}.` : '';
  return `${c.name} ${stage.name}에 나갈 수 있어요.${tail}`;
}
