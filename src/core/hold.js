// 조작 C2: 쥐고 갈아 누르기(A 와 C 를 섞은 조작). DOM, 시계, Math.random 을 모른다.
//
// 방향키를 쥐고 있는 동안 동작이 진행되고(A), 체크포인트에서 다음 키로 갈아 누르는 순간이 판정이 된다(C).
// 코어에는 pull(press)과 cap 과 limits 를 대신 만들어 준다(조작 B 의 리듬 막대, 기존 C 와 같은 자리).
// 입력: { held: 지금 눌려 있는 키 코드 배열, keys: 이번 걸음에 새로 눌린 키 코드 배열(key repeat 는 바깥에서 거른다) }
//
// 상태(status): idle(바닥, 쥐기를 기다림) | move(쥔 키로 진행) | arm(체크포인트에서 갈아 누르기를 기다림) | lower(내림)
// 판정: 기존 C 와 같다. 중심 대비 ±perfectMs PERFECT, ±goodMs GOOD, 표시가 뜬 뒤 시간 초과 전까지 BAD.
//   표시 전(연타)과 틀린 키는 입력이 잠깐 잠기고 쥐고 있던 키는 계속 쥔 것이다.
// No Rep 완화: 시간 초과(MISS)는 쥔 채로 다시 기다릴 뿐이고, BAD 도 속도와 힘만 깎는다.
//   noRep 은 락아웃에 닿고도 렙이 나올 때까지 쥐지 못했을 때만 코어가 낸다.

import { CMD_TUNE, HOLD_STEPS, HOLD_TUNE } from '../data/commands.js';
import { shapeLimits } from './rhythm.js';

export const HOLD_EXERCISES = Object.keys(HOLD_STEPS);
const UNIT = { deadlift: 'lift', burpee: 'jump', rowing: 'stroke' };

export function createHold() {
  return {
    status: 'idle',
    step: 0,
    cueT: 0, // 기준 순간(체크포인트 도착)부터 지난 시간(초)
    lock: 0, // 입력이 잠긴 남은 시간(초)
    grace: 0, // 쥐어야 할 키를 놓은 뒤 지난 시간(초)
    ready: false, // 신호를 기다리는 자리(버피의 발 당김, 로잉의 캐치)에 닿아 판정 시계가 돌고 있다
    q: 1, // 지금 구간의 속도 배율(직전 판정이 정한다)
    needRelease: false, // 렙이나 내림 뒤 첫 키를 한 번 놓아야 새로 시작한다
    last: null, // { kind, step, offsetMs } 마지막 판정(HUD 가 읽는다)
    stats: { perfect: 0, good: 0, bad: 0, miss: 0, wrong: 0, early: 0, idle: 0 },
  };
}

// HUD 와 봇이 읽는 이번 단계의 창 값(초). 지친 만큼 창이 좁아진다.
export function holdWindow(s, ex, lim) {
  const steps = HOLD_STEPS[ex];
  const st = steps[Math.min(s.step, steps.length - 1)];
  const wm = lim?.windowMul ?? 1;
  const center = st.centerSec ?? 0;
  return {
    step: st,
    center,
    open: center - CMD_TUNE.leadMs / 1000,
    perfect: (CMD_TUNE.perfectMs / 1000) * wm,
    good: (CMD_TUNE.goodMs / 1000) * wm,
    timeout: center + CMD_TUNE.timeoutMs / 1000,
  };
}

// 코어에 줄 limits: 판정 배율 q 를 속도와 힘에 곱하고, 코어의 판정 여유를 넓힌다(No Rep 완화).
function shaped(ex, lim, q) {
  const out = shapeLimits(lim, UNIT[ex], q);
  out.windowMul = lim.windowMul * HOLD_TUNE.slackMul;
  return out;
}

function note(s, events, kind, offsetMs = 0) {
  s.last = { kind, step: s.step, offsetMs };
  if (kind in s.stats) s.stats[kind] += 1;
  events.push('cmd');
}

function addLock(s, sec) {
  s.lock = Math.min(CMD_TUNE.lockMaxSec, Math.max(s.lock + CMD_TUNE.lockAddSec, sec));
}

// 쥐어야 할 키가 눌려 있는가. 놓은 뒤 graceSec 까지는 이어서 쥔 것으로 본다.
function holdSignal(s, isHeld, dt, graceSec) {
  if (isHeld) {
    s.grace = 0;
    return true;
  }
  s.grace += dt;
  return s.grace <= graceSec;
}

// 한 걸음. 돌려주는 값: { signal, cap, limits, events }. events 에는 'cmd'(새 판정이 있음)가 들어간다.
export function stepHold(s, ex, core, input, lim, dt) {
  if (!HOLD_STEPS[ex]) throw new Error(`쥐기 조작이 없는 운동: ${ex}`);
  const events = [];
  const keys = input.keys ?? [];
  const down = new Set([...(input.held ?? []), ...keys]);
  s.lock = Math.max(0, s.lock - dt);
  return STEPPERS[ex](s, core, down, keys, lim, dt, events);
}

// 키 하나를 판정한다. 판정(PERFECT, GOOD, BAD)이 났으면 true. 잠김, 틀린 키, 이른 키는 기록만 하고 false 다.
function press(s, events, win, code, t) {
  if (s.lock > 0) {
    addLock(s, s.lock);
    note(s, events, 'locked');
    return false;
  }
  if (code !== win.step.key) {
    addLock(s, CMD_TUNE.wrongLockSec);
    note(s, events, 'wrong');
    return false;
  }
  if (t < win.open) {
    addLock(s, CMD_TUNE.earlyLockSec);
    note(s, events, 'early');
    return false;
  }
  const off = t - win.center;
  const abs = Math.abs(off);
  const kind = abs <= win.perfect ? 'perfect' : abs <= win.good ? 'good' : 'bad';
  note(s, events, kind, Math.round(off * 1000));
  s.q = CMD_TUNE.speedMul[kind];
  return true;
}

// 중심이 지난 뒤 시간 초과면 MISS 를 적고 다시 기다린다(노렙이 아니다)
function timeoutMiss(s, events, win) {
  if (s.cueT > win.timeout) {
    note(s, events, 'miss');
    s.cueT = 0;
  }
}

function stepDeadliftHold(s, core, down, keys, lim, dt, events) {
  const steps = HOLD_STEPS.deadlift;
  const k0 = steps[0].key;
  const out = (signal, cap, q = 1) => ({ signal, cap, limits: shaped('deadlift', lim, q), events });
  const toLower = () => {
    s.status = 'lower';
    s.needRelease = true;
    return out(false, 1);
  };
  if (s.needRelease && !down.has(k0)) s.needRelease = false;

  if (s.status === 'lower') {
    if (core.phase !== 'ready' || core.needRelease) return out(false, 1);
    s.status = 'idle';
    s.step = 0;
    s.cueT = 0;
    s.q = 1;
  }

  if (s.status === 'idle') {
    if (s.needRelease || !down.has(k0)) return out(false, 1);
    s.status = 'move';
    s.step = 0;
    s.q = 1;
    s.grace = 0;
  }

  if (s.status === 'move') {
    if (core.phase === 'lower') return toLower(); // 렙이 났다
    const cur = steps[s.step];
    const graceSec = s.step === 0 ? 0 : core.phase === 'lockout' ? HOLD_TUNE.lockoutGraceSec : HOLD_TUNE.graceSec;
    const holding = holdSignal(s, down.has(cur.key), dt, graceSec);
    if (s.step === 0) {
      if (!holding && core.phase === 'ready') {
        s.status = 'idle'; // 다 내려와 바닥에서 다시 기다린다
        return out(false, 1);
      }
    } else if (!holding) {
      return toLower(); // 유예를 넘겨 놓았다. 코어가 락아웃이었다면 noRep 이 난다
    }
    if (core.held && cur.cap < 1 && holding) {
      s.step += 1;
      s.status = 'arm';
      s.cueT = 0;
      s.grace = 0;
      return stepArm(s, steps, down, keys, lim, dt, events, false);
    }
    return out(holding, cur.cap, s.q);
  }

  return stepArm(s, steps, down, keys, lim, dt, events, true);
}

function stepArm(s, steps, down, keys, lim, dt, events, tick) {
  if (tick) s.cueT += dt;
  const win = holdWindow(s, 'deadlift', lim);
  const prev = steps[s.step - 1];
  const out = (signal, cap, q = 1) => ({ signal, cap, limits: shaped('deadlift', lim, q), events });
  // 쥐고 있던 키나 갈아 쥘 키 중 하나라도 눌려 있으면 바벨을 붙들고 있다
  const grasp = down.has(prev.key) || down.has(win.step.key);
  const holding = holdSignal(s, grasp, dt, HOLD_TUNE.graceSec);
  if (!holding) {
    s.status = 'lower';
    s.needRelease = true;
    return out(false, 1);
  }

  for (const code of keys) {
    if (press(s, events, win, code, s.cueT - dt / 2)) {
      // 이번 걸음의 한가운데에 눌렸다고 본다
      s.status = 'move';
      s.grace = 0;
      return out(true, win.step.cap, s.q);
    }
  }

  timeoutMiss(s, events, win);
  return out(true, prev.cap);
}

// 신호를 기다리는 자리(버피의 발 당김, 로잉의 캐치). 신호가 뜬 뒤 중심 타이밍에 키를 새로 누르면 판정이 난다.
// 신호가 뜨기 전부터 쥐고 있던 키는 신호가 뜨자마자 눌린 것으로 친다(BAD 에 가깝다).
function stepWait(s, ex, ready, down, keys, lim, dt, events, out) {
  if (!ready) {
    s.ready = false;
    return out(false);
  }
  const win = holdWindow(s, ex, lim);
  const key = win.step.key;
  let hit = false;
  if (!s.ready) {
    s.ready = true;
    s.cueT = 0;
    if (down.has(key) && !keys.includes(key)) hit = press(s, events, win, key, 0);
  } else {
    s.cueT += dt;
  }
  if (!hit) {
    for (const code of keys) {
      if (press(s, events, win, code, s.cueT - dt / 2)) {
        hit = true;
        break;
      }
    }
  }
  if (hit) {
    s.status = 'move';
    s.ready = false;
    s.grace = 0;
    return out(true, s.q);
  }
  timeoutMiss(s, events, win);
  return out(false);
}

function stepBurpeeHold(s, core, down, keys, lim, dt, events) {
  const [downStep, jumpStep] = HOLD_STEPS.burpee;
  const out = (signal, q = 1) => ({ signal, cap: 1, limits: shaped('burpee', lim, q), events });
  const toLower = () => {
    s.status = 'lower';
    s.needRelease = true;
    s.ready = false;
    return out(false);
  };
  if (s.needRelease && !down.has(downStep.key)) s.needRelease = false;

  if (s.status === 'lower') {
    if (core.phase !== 'stand' || core.needRelease) return out(false);
    s.status = 'idle';
    s.step = 0;
    s.q = 1;
  }

  if (s.status === 'idle') {
    if (s.needRelease || !down.has(downStep.key)) return out(false);
    s.status = 'move';
    s.step = 0;
    s.q = 1;
    s.grace = 0;
  }

  if (s.status === 'move') {
    if (s.step === 0) {
      // 내려가는 중: ↓ 를 쥐는 동안만 가슴이 내려간다. 놓았을 때 닿았으면 일어서고 못 닿았으면 코어가 noRep 을 낸다
      if (core.phase === 'push' || core.phase === 'tuck' || core.phase === 'rise') {
        if (core.failed) return toLower();
        s.status = 'arm';
        s.step = 1;
        s.ready = false;
        s.cueT = 0;
        return out(false);
      }
      return out(down.has(downStep.key));
    }
    // 점프: 오를 때까지 쥔다. 잠깐 놓친 것은 유예가 이어 준다
    if (core.phase === 'stand' || (core.phase === 'jump' && core.landing)) return toLower();
    return out(holdSignal(s, down.has(jumpStep.key), dt, HOLD_TUNE.graceSec), s.q);
  }

  // arm: 일어서 발을 당기고 점프 신호를 기다린다
  if (core.failed || core.phase === 'stand' || core.phase === 'rise') return toLower();
  const ready = core.phase === 'tuck' && core.progress >= 1;
  return stepWait(s, 'burpee', ready, down, keys, lim, dt, events, out);
}

function stepRowingHold(s, core, down, keys, lim, dt, events) {
  const key = HOLD_STEPS.rowing[0].key;
  const out = (signal, q = 1) => ({ signal, cap: 1, limits: shaped('rowing', lim, q), events });
  if (core.done) return out(false);

  if (s.status === 'idle') {
    if (!down.has(key)) return out(false);
    s.status = 'move'; // 첫 당김은 판정 없이 시작한다
    s.q = 1;
  }

  if (s.status === 'move') {
    if (core.phase === 'recovery') {
      s.status = 'arm';
      s.ready = false;
      return out(false);
    }
    return out(down.has(key), s.q); // 로잉은 쥐는 것이 곧 당김이다. 유예를 두지 않는다
  }

  return stepWait(s, 'rowing', core.phase === 'catch' && core.pos <= 0, down, keys, lim, dt, events, out);
}

const STEPPERS = { deadlift: stepDeadliftHold, burpee: stepBurpeeHold, rowing: stepRowingHold };
