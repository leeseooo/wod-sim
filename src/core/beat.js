// 조작 S: 스페이스 박자 맞추기. DOM, 시계, Math.random 을 모른다.
//
// 운동마다 「한 동작」 단위(unit)가 있고, 그 동작을 받을 수 있는 상태가 되면 막대가 차오른다(B 와 같은 단위).
// 막대의 밝은 구간(완벽)에서 스페이스를 한 번 톡 누르면 동작이 가장 빠르고 세게 나간다.
// B 와 다른 점은 쉽다는 것이다.
//   - 실패가 없다. 좋음 구간 뒤에 눌러도 동작은 나간다(느릴 뿐). 노렙이 만들어지지 않는다.
//   - 구간이 넓다. 완벽 구간 둘레에 좋음 구간이 있어 대충 맞춰도 거의 정상 속도다.
//   - 잠김이 없다. 좋음 구간보다 일찍 누르면 동작 없이 막대가 잠깐 멈췄다 처음부터 찬다(연타하면 늘 일찍이라 렙이 없다).
// 실력 차이는 세 곳에서 난다: 타이밍(완벽 1.12 배, 늦으면 0.85 배), 무게(무거우면 창이 좁다), 피로(지치면 창이 좁고 막대가 느리다).
// 코어에는 기존 입력(press/pull)을 대신 만들어 주고, 속도와 힘은 limits 로 넘긴다. 코어는 이 모듈을 모른다.
// 판정 통계(stats)의 모양은 조작 C 와 같아서 기술 점수(formScore)와 판 전체 합산(cmdBank)을 그대로 쓴다.

import { BEAT_TUNE, BEAT_UNITS } from '../data/beats.js';
import { actionOver, readyUnit, shapeLimits } from './rhythm.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ACTION_TIMEOUT_SEC = 8; // 동작이 이 시간을 넘으면 놓는다(어긋남 방지, B 와 같은 값)
const ACTION_HARD_CAP_SEC = 60; // 놓으면 노렙이 나는 자리에서도 이 시간이 넘으면 놓는다(멈춤 방지)

// 지금 놓으면 코어가 노렙으로 세는 자리인가. S 는 노렙이 없어야 하므로 이런 자리에서는 시간 제한으로 놓지 않는다.
// (많이 지쳐서 아주 느리게 올라가는 동작이 8 초를 넘기면, 락아웃 직전에 놓여 노렙이 되던 문제를 막는다)
function releaseMakesNoRep(unit, c) {
  if (unit === 'lift') return c.phase === 'lockout';
  if (unit === 'down') return c.phase === 'chest' && c.progress < 1;
  if (unit === 'jump') return c.phase === 'jump' && !c.landing;
  return false;
}

export function createBeat() {
  return {
    state: 'idle', // idle(받을 수 없음) | bar(막대가 찬다) | wait(일찍 눌러 멈춤) | act(동작 중)
    unit: null,
    fill: 0, // 막대가 찬 정도 0..1
    rate: 0, // 막대가 차는 속도(초당 fill). 봇이 앞서 누를 때 읽는다
    wait: 0, // 멈춰 있을 남은 시간(초)
    win: null, // 지금 막대의 창(beatWindow 의 값). HUD 와 봇이 읽는다
    q: 1, // 지금 동작의 배율
    weak: false, // actionOver 가 읽는다. S 에는 약한 동작이 없다(늘 false)
    actT: 0,
    seen: false,
    prevRaw: false,
    last: null, // { kind: 'perfect'|'good'|'late'|'early'|'miss', q } 마지막 판정(HUD 가 읽는다)
    streak: 0, // 연속 perfect
    pend: { sum: 0, n: 0 }, // 아직 피로에 반영하지 않은 박의 q 합과 개수(takeFatigueMul 이 비운다)
    stats: { perfect: 0, good: 0, bad: 0, miss: 0, wrong: 0, early: 0, idle: 0 }, // C 와 같은 모양(late 는 bad 로 센다)
  };
}

// 이 단위의 창. lim 은 stamina.limits, loadRel 은 선수가 느끼는 상대 중량(0..1, 데드리프트만 쓴다).
// 지치면(windowMul) 좁아지고, 무거우면(loadSens) 좁아진다.
export function beatWindow(unit, lim, loadRel = 0) {
  const u = BEAT_UNITS[unit];
  const fatigueMul = lim?.windowMul ?? 1;
  const weightMul = 1 - BEAT_TUNE.weightNarrow * clamp01(loadRel) * u.loadSens;
  const k = fatigueMul * weightMul;
  const perfectHalf = Math.max(BEAT_TUNE.minHalf, BEAT_TUNE.perfectHalf * k);
  const goodHalf = Math.max(perfectHalf + BEAT_TUNE.minHalf, BEAT_TUNE.goodHalf * k);
  const c = BEAT_TUNE.center;
  return {
    center: c,
    perfectStart: c - perfectHalf,
    perfectEnd: c + perfectHalf,
    goodStart: c - goodHalf,
    goodEnd: Math.min(1, c + goodHalf),
  };
}

// 누른 순간 막대 위치 p(0..1)로 종류와 배율을 낸다. early 는 동작이 없다(q 0).
export function judgeBeat(p, win) {
  const Q = BEAT_TUNE.q;
  if (p < win.goodStart) return { kind: 'early', q: 0 };
  if (p >= win.perfectStart && p <= win.perfectEnd) return { kind: 'perfect', q: Q.perfect };
  if (p > win.goodEnd) return { kind: 'late', q: Q.late };
  // 좋음 구간: 완벽 구간 쪽 끝은 1, 바깥 끝은 goodEdge
  const x =
    p < win.perfectStart
      ? (p - win.goodStart) / Math.max(1e-6, win.perfectStart - win.goodStart)
      : 1 - (p - win.perfectEnd) / Math.max(1e-6, win.goodEnd - win.perfectEnd);
  return { kind: 'good', q: Q.goodEdge + (1 - Q.goodEdge) * clamp01(x) };
}

const STAT_OF = { perfect: 'perfect', good: 'good', late: 'bad', early: 'early', miss: 'miss' };

function note(b, kind, q) {
  b.last = { kind, q };
  b.stats[STAT_OF[kind]] += 1;
  b.streak = kind === 'perfect' ? b.streak + 1 : 0;
}

// 지금까지 쌓인 박의 평균 q 로 피로 배율을 낸다(렙 하나, 스트로크 하나가 끝날 때 부른다). 부르면 비운다.
// 완벽한 박은 1 보다 작고(덜 지침), 늦은 박은 1 보다 크다(더 지침). 박이 없었으면 1.
export function takeFatigueMul(b) {
  const { sum, n } = b.pend;
  b.pend = { sum: 0, n: 0 };
  if (n === 0) return 1;
  const mul = 1 - BEAT_TUNE.fatigueSlope * (sum / n - 1);
  return Math.min(1.6, Math.max(0.5, mul));
}

// 한 걸음. raw 는 스페이스를 누르고 있는지, c 는 지금 운동의 코어 상태, lim 은 stamina.limits(st).
// 돌려주는 값: { signal, limits, events }. signal 이 코어에 줄 press/pull 이다.
// events: 'tap'(동작 시작, b.last 에 판정), 'tapEarly'(너무 일찍), 'tapMiss'(막대가 가득 찰 때까지 안 누름)
export function stepBeat(b, ex, c, raw, lim, dt, { loadRel = 0 } = {}) {
  const events = [];
  const edge = !!raw && !b.prevRaw;
  b.prevRaw = !!raw;

  if (b.state === 'act') {
    b.actT += dt;
    const timedOut =
      b.actT > ACTION_HARD_CAP_SEC || (b.actT > ACTION_TIMEOUT_SEC && !releaseMakesNoRep(b.unit, c));
    if (timedOut || actionOver(b, ex, c)) {
      b.state = 'idle';
      b.unit = null;
      b.fill = 0;
    } else {
      return { signal: true, limits: shapeLimits(lim, b.unit, b.q), events };
    }
  }

  const unit = readyUnit(ex, c);
  if (!unit || !BEAT_UNITS[unit]) {
    b.state = 'idle';
    b.unit = null;
    b.fill = 0;
    b.rate = 0;
    b.win = null;
    return { signal: false, limits: lim, events };
  }

  if (b.state === 'wait') {
    b.wait -= dt;
    if (b.wait > 0) return { signal: false, limits: lim, events };
    b.state = 'bar';
    b.fill = 0;
  }

  if (b.state === 'idle' || b.unit !== unit) {
    b.state = 'bar';
    b.unit = unit;
    b.fill = 0;
  }

  b.win = beatWindow(unit, lim, loadRel);
  b.rate = Math.max(0.3, lim.speedMul) / BEAT_UNITS[unit].beatSec;

  if (edge) {
    const j = judgeBeat(b.fill, b.win);
    if (j.kind === 'early') {
      note(b, 'early', 0);
      b.state = 'wait';
      b.wait = BEAT_TUNE.restartSec;
      b.fill = 0;
      events.push('tapEarly');
      return { signal: false, limits: lim, events };
    }
    note(b, j.kind, j.q);
    b.q = j.q;
    b.pend.sum += j.q;
    b.pend.n += 1;
    b.state = 'act';
    b.actT = 0;
    b.seen = false;
    events.push('tap');
    return { signal: true, limits: shapeLimits(lim, unit, b.q), events };
  }

  b.fill += dt * b.rate;
  if (b.fill >= 1) {
    // 안 눌러서 막대가 다 찼다. 처음부터 다시(쉬는 것과 같다)
    b.fill = 0;
    note(b, 'miss', 0);
    events.push('tapMiss');
  }
  return { signal: false, limits: lim, events };
}
