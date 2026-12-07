// 조작 S: 스페이스 박자 맞추기. DOM, 시계, Math.random 을 모른다.
//
// 운동마다 「한 동작」 단위(unit)가 있고, 그 동작을 받을 수 있는 상태가 되면 막대가 차오른다(B 와 같은 단위).
// 막대의 밝은 구간(완벽)에서 스페이스를 한 번 톡 누르면 동작이 가장 빠르고 세게 나간다.
// B 와 다른 점은 쉽다는 것이다.
//   - 실패가 없다. 좋음 구간 뒤에 눌러도 동작은 나간다(느릴 뿐). 노렙이 만들어지지 않는다.
//   - 구간이 넓다. 완벽 구간 둘레에 좋음 구간이 있어 대충 맞춰도 거의 정상 속도다.
//   - 잠김이 없다. 좋음 구간보다 일찍 누르면 동작 없이 막대가 잠깐 멈췄다 처음부터 찬다(연타하면 늘 일찍이라 렙이 없다).
// 실력 차이는 세 곳에서 난다: 타이밍(완벽 1.12 배, 늦으면 0.85 배), 무게(무거우면 창이 좁다), 피로(지치면 창이 좁고 막대가 느리다).
// STEP 21-3: 한 동작이 한 박이 아니라 여러 박이다. 첫 박은 위처럼 막대(시간)를 맞춰 동작을 시작하고,
// 동작이 도는 동안 진행률(0..1) 위에 후속 박이 줄을 선다(운동 단위마다 자리와 개수가 다르고 반복마다 패턴이 번갈아 간다).
// 후속 박도 같은 판정(perfect, good, late)이고 실패(너무 이름, 놓침)는 늦음과 같은 배율(0.85)일 뿐이다. 노렙은 없다.
// 예외(STEP 25): 월볼은 던지는 박의 배율이 공의 힘이 된다. 많이 지쳤는데 그 박을 늦게 치거나 놓치면 공이 표적에 못 닿아 노렙이다
// (core/wallball.js). 박 판정 자체는 다른 운동과 같다.
// perfect 나 good 이 이어지면 콤보가 쌓이고 콤보만큼 동작이 빨라진다(상한이 있다). 숙련이 높으면 창이 넓고 상한이 높다.
// 코어에는 기존 입력(press/pull)을 대신 만들어 주고, 속도와 힘은 limits 로 넘긴다. 코어는 이 모듈을 모른다.
// 판정 통계(stats)로 기술 점수(formScore)를 내고, 판 전체 합산은 wod.js 의 cmdBank 가 한다.

import { BEAT_TUNE, BEAT_UNITS } from '../data/beats.js';
import { actionOver, readyUnit, shapeLimits } from './rhythm.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ACTION_TIMEOUT_SEC = 8; // 동작이 이 시간을 넘으면 놓는다(어긋남 방지, B 와 같은 값)
const ACTION_HARD_CAP_SEC = 60; // 놓으면 노렙이 나는 자리에서도 이 시간이 넘으면 놓는다(멈춤 방지)

// 지금 놓으면 코어가 노렙으로 세는 자리인가. S 는 노렙이 없어야 하므로 이런 자리에서는 시간 제한으로 놓지 않는다.
// (많이 지쳐서 아주 느리게 올라가는 동작이 8 초를 넘기면, 락아웃 직전에 놓여 노렙이 되던 문제를 막는다)
function releaseMakesNoRep(unit, c) {
  // 데드리프트는 들어 올리는 중에 놓아도 렙이 사라진다(바닥나면 들기만 8 초를 넘긴다, STEP 25-1). 60 초 상한은 그대로
  if (unit === 'lift') return c.phase === 'lift' || c.phase === 'lockout';
  if (unit === 'down') return c.phase === 'chest' && c.progress < 1;
  if (unit === 'jump') return c.phase === 'jump' && !c.landing;
  // 스러스터는 미는 중에 놓아도 렙이 사라진다. 바닥나면 밀기만 8 초를 넘길 수 있어 밀기도 붙든다(60 초 상한은 그대로)
  if (unit === 'thrust') return c.phase === 'drive' || c.phase === 'lockout';
  // 월볼은 던지기 전에 놓으면 그 렙이 사라진다(노렙은 아니지만 같은 까닭으로 붙든다)
  if (unit === 'throw') return c.phase === 'squat' || c.phase === 'drive';
  return false;
}

export function createBeat() {
  return {
    state: 'idle', // idle(받을 수 없음) | bar(막대가 찬다) | wait(일찍 눌러 멈춤) | act(동작 중)
    unit: null,
    notes: [], // 이번 동작의 후속 박 [{ at, kind }] (kind 는 판정 뒤에 채운다). 동작이 끝나도 다음 동작이 시작할 때까지 남는다
    ni: 0, // 다음에 칠 후속 박의 자리
    pos: 0, // 동작 진행률 0..1(후속 박이 서는 자리)
    nth: 0, // 지금까지 시작한 동작 수(패턴이 번갈아 가는 기준)
    combo: 0, // perfect 나 good 이 이어진 수
    comboBest: 0,
    fill: 0, // 막대가 찬 정도 0..1
    rate: 0, // 막대가 차는 속도(초당 fill). 봇이 앞서 누를 때 읽는다
    wait: 0, // 멈춰 있을 남은 시간(초)
    win: null, // 지금 막대의 창(beatWindow 의 값). HUD 와 봇이 읽는다
    q: 1, // 지금 동작의 배율
    weak: false, // actionOver 가 읽는다. S 에는 약한 동작이 없다(늘 false)
    actT: 0,
    seen: false,
    prevRaw: false,
    last: null, // { kind: 'perfect'|'good'|'late'|'early'|'miss', q, combo, side, where } 마지막 판정(HUD 가 읽는다)
    streak: 0, // 연속 perfect
    pend: { sum: 0, n: 0 }, // 아직 피로에 반영하지 않은 박의 q 합과 개수(takeFatigueMul 이 비운다)
    stats: { perfect: 0, good: 0, bad: 0, miss: 0, wrong: 0, early: 0, idle: 0 }, // C 와 같은 모양(late 는 bad 로 센다)
  };
}

// 창이 좁아지는 두 까닭의 배율(1 이 온전). fatigue 는 지침, weight 는 무게다. HUD 가 「왜 좁아졌나」를 말할 때도 쓴다.
export function windowFactors(unit, lim, loadRel = 0) {
  const u = BEAT_UNITS[unit];
  return {
    fatigue: lim?.windowMul ?? 1,
    weight: 1 - BEAT_TUNE.weightNarrow * clamp01(loadRel) * (u?.loadSens ?? 0),
  };
}

// 이 단위의 창. lim 은 stamina.limits, loadRel 은 선수가 느끼는 상대 중량(0..1, 데드리프트만 쓴다).
// 지치면(windowMul) 좁아지고, 무거우면(loadSens) 좁아진다.
export function beatWindow(unit, lim, loadRel = 0, skill = 0) {
  const f = windowFactors(unit, lim, loadRel);
  const k = f.fatigue * f.weight * (1 + BEAT_TUNE.skillWiden * clamp01(skill));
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

// 누른 자리가 완벽 구간보다 일렀나(-1) 안이었나(0) 늦었나(1). 판정 종류는 같아도 어느 쪽으로 어긋났는지 HUD 가 알려 주려고 쓴다.
export function beatSide(p, win) {
  if (p < win.perfectStart) return -1;
  if (p > win.perfectEnd) return 1;
  return 0;
}

const STAT_OF = { perfect: 'perfect', good: 'good', late: 'bad', early: 'early', miss: 'miss' };

// stat: 판정 통계에 세는 칸(기본은 종류대로). 후속 박의 early 는 기술 점수에 들어가도록 bad 로 센다.
// info.side: 완벽 구간보다 일렀나(-1) 늦었나(1), info.where: 첫 박(bar)인가 후속 박(follow)인가. 점수에는 쓰이지 않고 HUD 가 이유를 말하는 데만 쓴다.
function note(b, kind, q, stat = STAT_OF[kind], info = {}) {
  b.streak = kind === 'perfect' ? b.streak + 1 : 0;
  b.combo = kind === 'perfect' || kind === 'good' ? b.combo + 1 : 0;
  b.comboBest = Math.max(b.comboBest, b.combo);
  b.last = { kind, q, combo: b.combo, side: info.side ?? 0, where: info.where ?? 'bar' };
  b.stats[stat] += 1;
}

// 콤보 보너스 배율. 숙련(0..1)이 높으면 상한이 높다.
export function comboBonus(combo, skill = 0) {
  const C = BEAT_TUNE.combo;
  const cap = C.max + C.skillMax * clamp01(skill);
  return 1 + Math.min(cap, C.step * Math.max(0, combo));
}

// 이 단위의 후속 박 자리들(동작 진행률). nth 번째 동작이 쓰는 패턴이다. 반복마다 패턴이 번갈아 간다.
export function notePattern(unit, nth = 0) {
  const list = BEAT_UNITS[unit].patterns;
  return list[Math.abs(Math.floor(nth)) % list.length];
}

// 코어 상태에서 동작 진행률 0..1 을 읽는다. 적히지 않은 단계는 0(호출하는 쪽이 앞 값을 유지한다).
export function actionPos(unit, c) {
  const seg = BEAT_UNITS[unit].track[c.phase];
  if (!seg) return 0;
  const [from, to, key] = seg;
  const v = Math.min(1, Math.max(0, c[key] ?? 0));
  return from + (to - from) * v;
}

// 후속 박의 창. 박 자리(at)가 가운데이고 반폭은 진행률 단위다. 지치면, 무거우면 좁아지고 숙련이 높으면 넓어진다.
export function followWindow(at, unit, lim, loadRel = 0, skill = 0) {
  const u = BEAT_UNITS[unit];
  const F = BEAT_TUNE.follow;
  const f = windowFactors(unit, lim, loadRel);
  const k = f.fatigue * f.weight * (1 + BEAT_TUNE.skillWiden * clamp01(skill));
  const perPos = 1 / u.actSec; // 초를 진행률로
  const perfectHalf = Math.max(BEAT_TUNE.minHalf, F.perfectSec * perPos * k);
  const goodHalf = Math.max(perfectHalf + BEAT_TUNE.minHalf, F.goodSec * perPos * k);
  return {
    center: at,
    perfectStart: at - perfectHalf,
    perfectEnd: at + perfectHalf,
    goodStart: at - goodHalf,
    goodEnd: at + goodHalf,
  };
}

// 코어에 줄 limits: 박 품질 q 에 콤보 보너스를 곱한 배율로 속도와 힘을 정한다.
function shape(b, lim, skill) {
  return shapeLimits(lim, b.unit, b.q * comboBonus(b.combo, skill));
}

// 못 친 후속 박을 놓침으로 센다(동작이 끝났을 때와 창이 지나갔을 때). 피로에는 늦음과 같은 q 로 들어간다.
function missNote(b, events) {
  b.notes[b.ni].kind = 'miss';
  b.ni += 1;
  note(b, 'miss', 0, undefined, { side: 1, where: 'follow' });
  b.q = BEAT_TUNE.q.late;
  b.pend.sum += BEAT_TUNE.q.late;
  b.pend.n += 1;
  events.push('tapMiss');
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
export function stepBeat(b, ex, c, raw, lim, dt, { loadRel = 0, skill = 0 } = {}) {
  const events = [];
  let edge = !!raw && !b.prevRaw;
  b.prevRaw = !!raw;

  if (b.state === 'act') {
    b.actT += dt;
    b.pos = Math.max(b.pos, actionPos(b.unit, c));
    const timedOut =
      b.actT > ACTION_HARD_CAP_SEC || (b.actT > ACTION_TIMEOUT_SEC && !releaseMakesNoRep(b.unit, c));
    if (timedOut || actionOver(b, ex, c)) {
      // 못 친 후속 박은 놓침이다. 이 걸음의 탭은 마지막 박을 노린 것으로 보고 다음 막대에는 넘기지 않는다.
      while (b.ni < b.notes.length) missNote(b, events);
      b.win = null;
      b.state = 'idle';
      b.unit = null;
      b.fill = 0;
      edge = false;
    } else {
      const n = b.notes[b.ni];
      if (n) {
        const win = followWindow(n.at, b.unit, lim, loadRel, skill);
        b.win = win;
        if (edge) {
          const j = judgeBeat(b.pos, win);
          // 너무 이른 탭도 그 박의 실패(early)다. 연타로 박을 쓸어 담지 못하게 한다.
          const kind = j.kind;
          const q = kind === 'early' ? BEAT_TUNE.q.late : j.q;
          n.kind = kind;
          b.ni += 1;
          note(b, kind, q, kind === 'early' ? 'bad' : STAT_OF[kind], {
            side: beatSide(b.pos, win),
            where: 'follow',
          });
          b.q = q;
          b.pend.sum += q;
          b.pend.n += 1;
          events.push('tapNote');
        } else if (b.pos > win.goodEnd) {
          missNote(b, events);
        }
      } else {
        b.win = null;
      }
      return { signal: true, limits: shape(b, lim, skill), events };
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

  b.win = beatWindow(unit, lim, loadRel, skill);
  b.rate = Math.max(0.3, lim.speedMul) / BEAT_UNITS[unit].beatSec;

  if (edge) {
    const j = judgeBeat(b.fill, b.win);
    if (j.kind === 'early') {
      note(b, 'early', 0, undefined, { side: -1, where: 'bar' });
      b.state = 'wait';
      b.wait = BEAT_TUNE.restartSec;
      b.fill = 0;
      events.push('tapEarly');
      return { signal: false, limits: lim, events };
    }
    note(b, j.kind, j.q, undefined, { side: beatSide(b.fill, b.win), where: 'bar' });
    b.q = j.q;
    b.pend.sum += j.q;
    b.pend.n += 1;
    b.state = 'act';
    b.actT = 0;
    b.seen = false;
    b.notes = notePattern(unit, b.nth).map((at) => ({ at, kind: null }));
    b.ni = 0;
    b.pos = 0;
    b.nth += 1;
    b.win = null;
    events.push('tap');
    return { signal: true, limits: shape(b, lim, skill), events };
  }

  b.fill += dt * b.rate;
  if (b.fill >= 1) {
    // 안 눌러서 막대가 다 찼다. 처음부터 다시(쉬는 것과 같다)
    b.fill = 0;
    note(b, 'miss', 0, undefined, { side: 1, where: 'bar' });
    events.push('tapMiss');
  }
  return { signal: false, limits: lim, events };
}

// 기술 점수 0..100. 판정이 없으면 null.
export function formScore(stats) {
  const n = stats.perfect + stats.good + stats.bad + stats.miss;
  if (n === 0) return null;
  return Math.round((100 * (stats.perfect + 0.7 * stats.good + 0.2 * stats.bad)) / n);
}

// 기술 점수가 있는 조작(판정 통계 stats 를 쌓는 조작). 보상과 결과 화면이 같은 판단을 쓴다.
// C, C2 는 STEP 21-4 에서 없앴다. 예전 저장의 일지 항목에 이름이 남아 있을 뿐이고 보상은 지금 하는 판(S)으로만 계산하므로 이 두 이름은 쓰이지 않는 호환용이다.
export const FORM_MODES = ['C', 'C2', 'S'];
export const hasFormScore = (mode) => FORM_MODES.includes(mode);
