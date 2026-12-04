// 첫 주 목표, 코치 피드백, 라이벌 기록. 순수 로직이다(DOM, three.js, 시계, Math.random 이 없다).
// 새 저장 키가 없다: 모든 것은 훈련일지(core/training-log.js)와 하루 상태(core/day.js)에서 매번 계산한다.
// 그래서 저장 호환이 깨질 일이 없고, 같은 일지면 늘 같은 글이 나온다.
//
//   코치 상현   첫 주 목표를 알려 주고, 방금 한 판과 컨디션을 보고 한마디 한다.
//   라이벌 승우  135 lb 이상으로 12분 AMRAP 을 한 기록이 있고, 날짜가 갈수록 조금씩 올라간다.
//
// npcContextLines(id, phase, ctx) 가 NPC 의 상황 대사를 돌려준다(없으면 []). npc-talk 가 정해진 대사 앞에 붙인다.

import { FIRST_WOD_ID, WODS } from '../data/wods.js';
import { TUNE as DAY_TUNE, sanitizeDay, todayPlan } from './day.js';
import { bestOf, isBetter } from './training-log.js';

// ---------- 라이벌 ----------

export const RIVAL = Object.freeze({
  id: 'seungwoo',
  wodId: 'amrap12',
  minLb: 135, // TUNE: 이 무게 이상으로 한 기록만 겨룬다(가벼운 무게로 이기는 것을 막는다)
  base: 100, // TUNE: 1일차 기록(점)
  perDay: 2, // TUNE: 하루에 오르는 점수
  cap: 160, // TUNE: 더는 안 오르는 기록
});

export const rivalRecord = (day) => {
  const d = sanitizeDay({ day }).day;
  return Math.min(RIVAL.cap, RIVAL.base + RIVAL.perDay * (d - 1));
};

// 그 항목이 라이벌과 겨루는 기록인가
const isRivalRun = (e) => e.wodId === RIVAL.wodId && e.totalLb >= RIVAL.minLb;

// 내 기록 중 라이벌과 겨루는 것의 최고 점수(없으면 null)
export function myRivalBest(log) {
  let best = null;
  for (const e of log.entries) if (isRivalRun(e)) best = Math.max(best ?? 0, e.points);
  return best;
}

// ---------- 첫 주 목표 ----------

const ran = (log, wodId) => log.entries.some((e) => e.wodId === wodId);

// 일지에 판이 하나도 없는 지난 날이 있는가(하루 푹 쉬었다)
function hasRestDay(log, day) {
  const days = new Set(log.entries.map((e) => e.day).filter((d) => d >= 1));
  for (let d = 1; d < day; d += 1) if (!days.has(d)) return true;
  return false;
}

// 목표 하나: { id, text, done(ctx) }. 순서대로 하나씩 코치가 권한다.
// STEP 21-3: 첫 목표를 12분 AMRAP 에서 1분짜리 첫 WOD 로 바꿨다(첫날 3~5분 사이클). 12분 AMRAP 은 네 번째로 물러났다.
// 첫 WOD 는 어떤 판이든 한 판이라도 있으면 채워진다. 예전 저장(12분 AMRAP 부터 한 사람)도 이미 끝난 것으로 본다.
export const FIRST_WEEK = Object.freeze([
  Object.freeze({
    id: 'first-wod',
    text: '첫 WOD 끝내기',
    done: ({ log }) => log.entries.length > 0,
  }),
  Object.freeze({
    id: 'intro',
    text: '입문 5분 한 판 끝내기',
    done: ({ log }) => ran(log, 'intro5'),
  }),
  Object.freeze({
    id: 'fortime',
    text: '3라운드 포 타임 완주하기',
    done: ({ log }) => log.entries.some((e) => e.wodId === 'fortime3' && e.completed),
  }),
  Object.freeze({
    id: 'first-amrap',
    text: '12분 AMRAP 한 판 끝내기',
    done: ({ log }) => ran(log, 'amrap12'),
  }),
  Object.freeze({
    id: 'heavy',
    text: `${RIVAL.minLb} lb 이상으로 한 판 끝내기`,
    done: ({ log }) => log.entries.some((e) => e.totalLb >= RIVAL.minLb),
  }),
  Object.freeze({
    id: 'rest',
    text: '하루 푹 쉬기(한 판도 안 하고 자기)',
    done: ({ log, day }) => hasRestDay(log, sanitizeDay(day).day),
  }),
  Object.freeze({
    id: 'rival',
    text: `승우 기록 넘기기(${RIVAL.minLb} lb 이상 12분 AMRAP)`,
    done: ({ log, day }) => {
      const mine = myRivalBest(log);
      return mine !== null && mine > rivalRecord(sanitizeDay(day).day);
    },
  }),
]);

// [{ id, text, done }]
export const goalStates = (ctx) =>
  FIRST_WEEK.map((g) => ({ id: g.id, text: g.text, done: !!g.done(ctx) }));

// 아직 안 한 첫 목표(다 했으면 null)
export const currentGoal = (ctx) => goalStates(ctx).find((g) => !g.done) ?? null;

export function goalProgress(ctx) {
  const all = goalStates(ctx);
  return {
    done: all.filter((g) => g.done).length,
    total: all.length,
    current: all.find((g) => !g.done) ?? null,
  };
}

// 화면 한 줄: "첫 주 목표 2/7 3라운드 포 타임 완주하기" 나 "첫 주 목표 모두 달성"
export function goalLine(ctx) {
  const p = goalProgress(ctx);
  return p.current ? `첫 주 목표 ${p.done}/${p.total} ${p.current.text}` : '첫 주 목표 모두 달성';
}

// ---------- 코치 피드백 ----------

const nameOf = (wodId) => WODS[wodId]?.short ?? wodId;

// 방금 한 판(일지 맨 끝)의 기록 상태: 'first' | 'pb' | null
function lastStatus(log) {
  const last = log.entries[log.entries.length - 1];
  if (!last) return null;
  const prev = bestOf({ entries: log.entries.slice(0, -1) }, last);
  if (prev === null) return 'first';
  return isBetter(last, prev) ? 'pb' : null;
}

// 방금 한 판이 「첫 WOD 를 처음 완주한 판」인가(축하와 내일 줄의 조건).
// 시간 안에 못 끝낸 판은 아니고, 이미 완주한 적이 있으면(다른 조작이나 무게로 또 해도) 아니다.
function finishedFirstWod(log) {
  const last = log.entries[log.entries.length - 1];
  if (last?.wodId !== FIRST_WOD_ID || last.completed !== true) return false;
  return !log.entries.slice(0, -1).some((e) => e.wodId === FIRST_WOD_ID && e.completed === true);
}

// 방금 한 판에 대한 코치 한마디(판이 없으면 null). 가장 중요한 한 가지만 말한다.
function lastRunFeedback(log) {
  const last = log.entries[log.entries.length - 1];
  if (!last) return null;
  // 첫 WOD 를 처음 끝낸 판은 노렙을 나무라지 않고 축하부터 한다(실패 부담을 줄인다)
  if (finishedFirstWod(log)) return '첫 WOD 완주예요. 오늘부터 선수예요.';
  if (last.noReps >= 3) return `노렙이 ${last.noReps}번 나왔어요. 속도보다 자세부터 잡읍시다.`;
  const st = lastStatus(log);
  if (st === 'pb') return `${nameOf(last.wodId)} 신기록이에요. 좋았어요.`;
  if (st === 'first')
    return `${nameOf(last.wodId)}, 이 무게는 처음이네요. 오늘 기록이 기준선이에요.`;
  if (last.condition < DAY_TUNE.tiredBelow) return '컨디션이 낮았는데 잘 버텼어요.';
  return `${nameOf(last.wodId)} ${Math.round(last.points)}점. 흐름은 나쁘지 않았어요.`;
}

// 첫날 코치가 내일 할 일을 말하는 줄. 내일이 쉬는 날이면 훈련이 아니라 쉬는 날이라고 한다.
function tomorrowLine(day) {
  const { wodId } = todayPlan({ ...day, day: day.day + 1, runs: 0, condition: 1 });
  return wodId === null
    ? '집에 가서 자고 나면 내일은 쉬는 날이에요.'
    : `집에 가서 자고 나면 내일은 ${nameOf(wodId)} 해요.`;
}

function sanghyunLines(ctx, phase) {
  const day = sanitizeDay(ctx.day);
  const lines = [];
  if (phase === 'after') {
    const fb = lastRunFeedback(ctx.log);
    if (fb) lines.push(fb);
    if (day.condition < DAY_TUNE.tiredBelow) lines.push('오늘은 여기까지 하고 집에 가서 자요.');
    // 첫 WOD 를 처음 끝낸 날: 내일 할 일을 하나 쥐여 준다
    if (finishedFirstWod(ctx.log)) lines.push(tomorrowLine(day));
  } else {
    const plan = todayPlan(day, ctx.log);
    if (plan.intro)
      lines.push('처음이죠? 첫 WOD 는 1라운드만 해요. 1분이면 끝나고, 못해도 괜찮아요.');
    else if (plan.tired) lines.push('컨디션이 낮아요. 쉬거나 가볍게 입문 5분만 해요.');
    else if (plan.wodId === null) lines.push('오늘은 쉬는 날이에요. 푹 자야 늘어요.');
    else lines.push(`오늘은 ${nameOf(plan.wodId)} 어때요?`);
  }
  lines.push(goalLine(ctx));
  return lines;
}

// ---------- 라이벌 대사 ----------

function seungwooLines(ctx, phase) {
  const day = sanitizeDay(ctx.day).day;
  const rec = rivalRecord(day);
  const mine = myRivalBest(ctx.log);
  const head = `제 ${nameOf(RIVAL.wodId)} 기록은 ${RIVAL.minLb} lb 이상으로 ${rec}점입니다.`;
  if (mine === null) {
    return phase === 'after' ? [] : [`${head} 넘어 보시죠.`];
  }
  const gap = rec - mine;
  if (gap < 0) {
    return [`${head} 어... 최고 ${Math.round(mine)}점이면 제가 졌네요. 내일부턴 더 올립니다.`];
  }
  return [`${head} 지금 최고 ${Math.round(mine)}점이니 ${Math.ceil(gap) + 1}점만 더 내면 됩니다.`];
}

// NPC 의 상황 대사(정해진 대사 앞에 붙는다). 모르는 NPC 면 [].
// ctx: { log, day } (day 는 core/day.js 상태)
export function npcContextLines(id, phase, ctx) {
  if (id === 'sanghyun') return sanghyunLines(ctx, phase);
  if (id === RIVAL.id) return seungwooLines(ctx, phase);
  return [];
}
