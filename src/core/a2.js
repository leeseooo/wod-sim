// 조작 후보 A-2(버티기 이벤트).
//
// A 계열 변형 계층의 규칙(A-1 과 같다):
//   - 스페이스(raw)는 여전히 당김 신호다. 동작이 끊기지 않는 것이 A 의 장점이므로 계층은 동작을 멈추지 않는다.
//   - 코어는 이 계층을 모른다. 계층은 limits(속도, 힘), 출력 배율(powerMul), 피로 배율(fatigueMul)만 바꾼다.
//   - 시계, DOM, Math.random 을 모른다. 시간은 dt 로만 받는다. 체력(st)은 읽기만 한다.
// input: { raw: 스페이스, keys: 이번 걸음에 새로 눌린 키 코드 배열, held: 지금 누르고 있는 키 코드 배열,
//          st: 체력 상태(W, fatigue 4부위, depleted. 읽기만 한다), practice: 연습 중인가(연습은 체력이 늘 가득이다) }
//   keys 와 held 에 들어오는 키는 main.js 의 ASSIST_KEYS 에 있는 것뿐이다(방향키, KeyG, KeyH).
// 돌려주는 값: { signal, limits, powerMul, fatigueMul, events, extra }
//   events: HUD 와 소리가 읽는 사건 이름 배열(코어 사건처럼 세지 않는다)
//   extra:  코어 사건처럼 세는 것('noRep' 등). 점수와 피로에 들어간다. A-2 는 쓰지 않는다.
//
// 규칙: 힘든 순간에 "위기 이벤트"가 뜬다. 스페이스를 누른 채로 보조 키를 처리하면 된다(정밀한 타이밍은 없다).
//   GRIP    악력 위기. 데드리프트에서 손 피로가 높을 때. 제한 시간 안에 G 를 N 번 누른다.
//           성공 SAVE: 잠깐 가속. 실패 SLIP: 바가 미끄러져 한동안 느려지고 피로가 더 쌓인다.
//   BREATHE 숨 고르기. 체력(W)이 낮을 때. H 를 꾹 누르고 있는다(떼면 실패).
//           성공 CALM: 한동안 출력이 크게 줄어(CP 아래) W 가 찬다. 실패 GASP: 작은 페널티.
//   이벤트가 떠 있는 동안(처리 전)은 살짝 힘들다(위기). 처리가 빠를수록 덜 잃는다.
//   이벤트는 겹치지 않고, 끝난 뒤 최소 간격(피로가 높을수록 짧다)이 지나야 다시 뜬다.
//   연습은 체력이 늘 가득이라 조건이 없다. 일정한 간격으로 GRIP 과 BREATHE 가 번갈아 뜬다.
// events 이름: GRIP, BREATHE(이벤트 시작), SAVE, SLIP(GRIP 결과), CALM, GASP(BREATHE 결과)

import { TUNE as STAMINA, fatigueLevel } from './stamina.js';

export const TUNE = {
  firstGapSec: 20, // TUNE: 판을 시작하고 첫 이벤트까지 최소 시간
  gapSec: { calm: 20, tired: 15 }, // TUNE: 이벤트 사이 최소 간격(피로 0 일 때, 피로 1 일 때)
  practiceFirstSec: 3, // TUNE: 연습에서 첫 이벤트까지
  practiceGapSec: 8, // TUNE: 연습에서 이벤트 사이 간격(GRIP 과 BREATHE 가 번갈아)
  grip: {
    need: 7, // TUNE: G 를 눌러야 하는 횟수
    limitSec: 1.5, // TUNE: 제한 시간
    minFatigue: 0.15, // TUNE: 손(grip) 피로가 이 이상이면 데드리프트에서 뜰 수 있다
  },
  breathe: {
    holdSec: 0.8, // TUNE: H 를 꾹 누르고 있어야 하는 시간
    limitSec: 2.5, // TUNE: 제한 시간(이 안에 누르기 시작해 끝까지 눌러야 한다)
    maxW: 0.6, // TUNE: W 비율이 이 이하면 뜰 수 있다(바닥났을 때도)
  },
  // 효과: 기간(초)과 배율. speed 는 움직임 속도(speedMul 과 단계 최소 시간), power 는 낼 출력, fat 는 한 번에 쌓는 피로
  fx: {
    SAVE: { name: 'boost', sec: 3, speed: 1.2, power: 1, fat: 1 }, // TUNE: 짧은 가속
    SLIP: { name: 'slip', sec: 4, speed: 0.65, power: 1, fat: 1.4 }, // TUNE: 미끄러짐
    CALM: { name: 'calm', sec: 3, speed: 1, power: 0.4, fat: 0.75 }, // TUNE: 호흡 회복(출력이 CP 아래로)
    GASP: { name: 'gasp', sec: 2, speed: 0.95, power: 1.1, fat: 1.1 }, // TUNE: 숨이 찬다
  },
  crisis: {
    GRIP: { speed: 0.8, power: 1, fat: 1 }, // TUNE: 처리 전에는 느리다
    BREATHE: { speed: 1, power: 1.15, fat: 1 }, // TUNE: 처리 전에는 숨이 가쁘다
  },
  resultSec: 1, // TUNE: 결과 글을 띄워 두는 시간(HUD)
};

const EPS = 1e-9;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

export function createA2() {
  return {
    gap: null, // 다음 이벤트까지 남은 시간(첫 걸음에 연습인지 보고 정한다)
    next: 'GRIP', // 연습에서 다음에 뜰 이벤트
    last: null, // 마지막으로 뜬 이벤트 이름
    ev: null, // 지금 떠 있는 이벤트: { name, t, limit, n, need, hold, holdNeed, holding, up }
    fx: null, // 지금 걸린 효과: { result, name, left, speed, power, fat }
    result: null, // 마지막 결과: { id, name, ok, left } (left 가 0 이하면 글을 거둔다)
    resultId: 0,
    stats: { SAVE: 0, SLIP: 0, CALM: 0, GASP: 0 }, // 판 전체 결과 수
  };
}

// 효과가 움직임 속도에 곱해진다: speedMul 은 데드리프트, minTimeMul 은 버피와 로잉이 읽는다
function scaleSpeed(lim, k) {
  if (k === 1) return lim;
  return { ...lim, speedMul: lim.speedMul * k, minTimeMul: lim.minTimeMul / k };
}

function stressOf(st) {
  return clamp01(Math.max(fatigueLevel(st), 1 - st.W / STAMINA.wMax));
}

// WOD 에서 지금 뜰 수 있는 이벤트 이름들
function candidates(ex, st) {
  const out = [];
  if (ex === 'deadlift' && st.fatigue.grip >= TUNE.grip.minFatigue) out.push('GRIP');
  if (st.depleted || st.W / STAMINA.wMax <= TUNE.breathe.maxW) out.push('BREATHE');
  return out;
}

function startEvent(s, name) {
  s.last = name;
  s.next = name === 'GRIP' ? 'BREATHE' : 'GRIP';
  s.ev =
    name === 'GRIP'
      ? { name, t: 0, limit: TUNE.grip.limitSec, n: 0, need: TUNE.grip.need }
      : {
          name,
          t: 0,
          limit: TUNE.breathe.limitSec,
          hold: 0,
          holdNeed: TUNE.breathe.holdSec,
          holding: false,
          up: false, // 이벤트가 뜬 뒤 H 가 한 번 떨어져 있었는가(미리 눌러 둔 채로는 안 된다)
        };
}

// 결과가 났다: name 은 SAVE, SLIP, CALM, GASP
function resolve(s, name, practice, events) {
  const f = TUNE.fx[name];
  s.fx = { result: name, name: f.name, left: f.sec, speed: f.speed, power: f.power, fat: f.fat };
  s.resultId += 1;
  s.result = {
    id: s.resultId,
    name,
    ok: name === 'SAVE' || name === 'CALM',
    left: TUNE.resultSec,
  };
  s.stats[name] += 1;
  s.ev = null;
  s.gap = practice ? TUNE.practiceGapSec : TUNE.gapSec.calm;
  events.push(name);
}

function stepEvent(s, input, practice, dt, events) {
  const ev = s.ev;
  if (ev.name === 'GRIP') {
    if (ev.t < ev.limit - EPS) {
      for (const k of input.keys ?? []) if (k === 'KeyG') ev.n += 1;
    }
    ev.t += dt;
    if (ev.n >= ev.need) resolve(s, 'SAVE', practice, events);
    else if (ev.t >= ev.limit - EPS) resolve(s, 'SLIP', practice, events);
    return;
  }
  const held = (input.held ?? []).includes('KeyH');
  if (ev.holding) {
    if (!held) {
      resolve(s, 'GASP', practice, events); // 중간에 뗐다
      return;
    }
    ev.hold += dt;
  } else if (held && ev.up) {
    ev.holding = true;
    ev.hold = dt;
  } else if (!held) {
    ev.up = true;
  }
  ev.t += dt;
  if (ev.holding && ev.hold >= ev.holdNeed - EPS) resolve(s, 'CALM', practice, events);
  else if (ev.t >= ev.limit - EPS) resolve(s, 'GASP', practice, events);
}

export function stepA2(s, ex, core, input, lim, dt) {
  void core;
  const practice = !!input.practice;
  const events = [];
  if (s.gap === null) s.gap = practice ? TUNE.practiceFirstSec : TUNE.firstGapSec;

  // 시간이 가면 효과와 결과 글이 줄어든다(이번 걸음에 새로 걸린 것은 줄이지 않는다)
  if (s.fx) {
    s.fx.left -= dt;
    if (s.fx.left <= EPS) s.fx = null;
  }
  if (s.result) s.result.left -= dt;

  if (s.ev) {
    stepEvent(s, input, practice, dt, events);
  } else {
    // 피로가 높을수록 간격이 빨리 줄어든다(최소 간격 20초에서 15초까지)
    const rate = practice ? 1 : 1 + (TUNE.gapSec.calm / TUNE.gapSec.tired - 1) * stressOf(input.st);
    s.gap -= dt * rate;
    if (s.gap <= EPS) {
      const c = practice ? [s.next] : candidates(ex, input.st);
      const name = c.find((n) => n !== s.last) ?? c[0] ?? null;
      if (name) {
        startEvent(s, name);
        events.push(name);
      }
    }
  }

  // 이번 걸음의 배율
  let speed = 1;
  let power = 1;
  let fat = 1;
  if (s.fx) {
    speed *= s.fx.speed;
    power *= s.fx.power;
    fat *= s.fx.fat;
  }
  if (s.ev) {
    const c = TUNE.crisis[s.ev.name];
    speed *= c.speed;
    power *= c.power;
    fat *= c.fat;
  }
  return {
    signal: !!input.raw,
    limits: scaleSpeed(lim, speed),
    powerMul: power,
    fatigueMul: fat,
    events,
    extra: [],
  };
}

// HUD 가 읽는 값: 지금 떠 있는 이벤트의 종류, 진행(0..1), 남은 시간 비율(0..1). 없으면 null
export function eventView(s) {
  const ev = s.ev;
  if (!ev) return null;
  const left = clamp01(1 - ev.t / ev.limit);
  if (ev.name === 'GRIP') {
    return {
      kind: 'grip',
      name: ev.name,
      n: ev.n,
      need: ev.need,
      progress: clamp01(ev.n / ev.need),
      left,
    };
  }
  return {
    kind: 'breathe',
    name: ev.name,
    progress: ev.holding ? clamp01(ev.hold / ev.holdNeed) : 0,
    left,
  };
}
