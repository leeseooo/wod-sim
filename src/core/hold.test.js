import { describe, expect, it } from 'vitest';
import { CMD_TUNE, HOLD_STEPS, HOLD_TUNE } from '../data/commands.js';
import { createBurpee, stepBurpee } from './burpee.js';
import { createDeadlift, stepDeadlift } from './deadlift.js';
import { createHold, HOLD_EXERCISES, holdWindow, stepHold } from './hold.js';
import { createRowing, stepRowing } from './rowing.js';
import { createStamina, limits } from './stamina.js';

const DT = 1 / 60;
const FRESH = limits(createStamina());
const UP = 'ArrowUp';
const RIGHT = 'ArrowRight';
const LEFT = 'ArrowLeft';
const STEP = HOLD_STEPS.deadlift;

// 데드리프트 장비: 쥐기 계층과 코어를 이어서 돌린다. held 는 지금 눌려 있는 키 집합이다.
function dl(lim = FRESH) {
  return { ex: 'deadlift', s: createHold(), c: createDeadlift({ loadRel: 0.5 }), lim, held: new Set(), events: [] };
}

function coreStep(r, out) {
  if (r.ex === 'deadlift') {
    return stepDeadlift(r.c, { pull: out.signal, cap: out.cap, limits: out.limits }, DT);
  }
  if (r.ex === 'burpee') return stepBurpee(r.c, { press: out.signal, limits: out.limits }, DT);
  return stepRowing(r.c, { pull: out.signal, limits: out.limits }, DT);
}

// 한 걸음. keys 는 이번 걸음에 새로 눌린 키(눌린 키는 쥔 것으로도 센다)
function tick(r, keys = []) {
  for (const k of keys) r.held.add(k);
  const out = stepHold(r.s, r.ex, r.c, { held: [...r.held], keys }, r.lim, DT);
  r.events.push(...out.events);
  r.events.push(...coreStep(r, out));
  return out;
}

function ticks(r, sec) {
  for (let i = 0; i < Math.round(sec / DT); i += 1) tick(r);
}

// 첫 키를 쥐고 체크포인트(또는 끝)까지 올라간다
function climb(r, key = UP) {
  tick(r, [key]);
  for (let i = 0; i < 4 / DT && r.s.status === 'move'; i += 1) tick(r);
}

// cueT 가 sec 에 가장 가까운 걸음까지 키 없이 기다린다(arm 에서)
function waitCue(r, sec) {
  for (let i = 0; i < 6 / DT && r.s.status === 'arm' && r.s.cueT + DT / 2 < sec; i += 1) tick(r);
}

// 지금 단계의 중심에서 offsetMs 만큼 어긋난 순간에 key 를 새로 누른다
function pressAt(r, key, offsetMs) {
  waitCue(r, holdWindow(r.s, r.ex, r.lim).center + offsetMs / 1000 - DT);
  return tick(r, [key]);
}

// 중심에서 offsetMs 만큼 어긋난 순간에 쥐던 키를 놓고 다음 키로 갈아 누른다
function switchAt(r, from, to, offsetMs) {
  const target = STEP[r.s.step].centerSec + offsetMs / 1000;
  waitCue(r, target - DT);
  r.held.delete(from);
  return tick(r, [to]);
}

function settle(r) {
  for (let i = 0; i < 3 / DT && r.s.status === 'move'; i += 1) tick(r);
}

// 한 렙을 완벽하게(락아웃 키는 렙이 나올 때까지 쥔다)
function perfectRep(r) {
  climb(r, UP);
  switchAt(r, UP, RIGHT, 0);
  settle(r);
  switchAt(r, RIGHT, UP, 0);
  settle(r);
}

describe('hold(C2) 데드리프트: 쥐고 올라가기', () => {
  it('첫 키를 쥐고 있으면 무릎 체크포인트까지 올라가 거기서 기다린다', () => {
    const r = dl();
    climb(r);
    expect(r.s.status).toBe('arm');
    expect(r.s.step).toBe(1);
    expect(r.c.progress).toBeCloseTo(STEP[0].cap, 2);
    expect(r.c.held).toBe(true);
  });

  it('첫 단계에서 키를 놓으면 A 처럼 내려와 바닥에서 다시 기다린다', () => {
    const r = dl();
    tick(r, [UP]);
    ticks(r, 0.2);
    expect(r.c.progress).toBeGreaterThan(0.1);
    r.held.delete(UP);
    ticks(r, 2);
    expect(r.c.progress).toBeLessThan(0.03);
    expect(r.s.status).toBe('idle');
  });

  it('쥐는 키가 아닌 방향키는 바닥에서 아무것도 하지 않는다', () => {
    const r = dl();
    tick(r, [RIGHT]);
    ticks(r, 1);
    expect(r.c.progress).toBe(0);
    expect(r.s.stats.wrong).toBe(0);
  });

  it('체크포인트에서 쥔 키를 놓아도 유예 안에 다시 쥐면 이어진다', () => {
    const r = dl();
    climb(r);
    r.held.delete(UP);
    ticks(r, HOLD_TUNE.graceSec * 0.5);
    tick(r, [UP]);
    ticks(r, 0.5);
    expect(r.s.status).toBe('arm');
    expect(r.c.held).toBe(true);
  });

  it('체크포인트에서 유예를 넘겨 놓으면 바벨이 내려와 새로 시작한다', () => {
    const r = dl();
    climb(r);
    r.held.delete(UP);
    ticks(r, HOLD_TUNE.graceSec + 0.2);
    expect(r.s.status).toBe('lower');
    ticks(r, 2);
    expect(r.c.phase).toBe('ready');
    expect(r.s.status).toBe('idle');
    expect(r.s.step).toBe(0);
  });
});

describe('hold(C2) 데드리프트: 갈아 누르기 판정', () => {
  it('중심에서 90ms 이내로 갈아 누르면 PERFECT 이고 다음 구간이 올라간다', () => {
    const r = dl();
    climb(r);
    switchAt(r, UP, RIGHT, 0);
    expect(r.s.last.kind).toBe('perfect');
    expect(r.s.status).toBe('move');
    expect(r.s.step).toBe(1);
    settle(r);
    expect(r.c.progress).toBeCloseTo(STEP[1].cap, 2);
    expect(r.s.stats.perfect).toBe(1);
  });

  it('PERFECT 와 GOOD 와 BAD 의 경계는 90ms 와 220ms 다', () => {
    for (const [off, kind] of [
      [-60, 'perfect'],
      [150, 'good'],
      [-150, 'good'],
      [300, 'bad'],
      [-250, 'bad'],
    ]) {
      const r = dl();
      climb(r);
      switchAt(r, UP, RIGHT, off);
      expect(r.s.last.kind, `offset ${off}`).toBe(kind);
    }
  });

  it('판정이 다음 구간의 속도에 곱해진다(PERFECT 가 BAD 보다 빠르다)', () => {
    const t = (off) => {
      const r = dl();
      climb(r);
      switchAt(r, UP, RIGHT, off);
      let n = 0;
      while (r.s.status === 'move' && n < 600) {
        tick(r);
        n += 1;
      }
      return n;
    };
    expect(t(0)).toBeLessThan(t(300));
  });

  it('표시가 뜨기 전에 갈아 누르면 입력이 잠기고 체크포인트에서 기다린다', () => {
    const r = dl();
    climb(r);
    r.held.delete(UP);
    tick(r, [RIGHT]); // 도착 직후라 아직 이르다
    expect(r.s.last.kind).toBe('early');
    expect(r.s.lock).toBeGreaterThan(0);
    expect(r.s.status).toBe('arm');
    expect(r.s.stats.early).toBe(1);
  });

  it('틀린 키는 잠그고 단계는 그대로다', () => {
    const r = dl();
    climb(r);
    waitCue(r, STEP[1].centerSec - DT);
    tick(r, [LEFT]);
    expect(r.s.last.kind).toBe('wrong');
    expect(r.s.status).toBe('arm');
    expect(r.s.step).toBe(1);
  });

  it('잠긴 동안 쥐고 있던 키는 계속 쥐는 것이다(바벨이 떨어지지 않는다)', () => {
    const r = dl();
    climb(r);
    tick(r, [RIGHT]); // early 로 잠김
    ticks(r, 0.2);
    expect(r.c.held).toBe(true);
  });
});

describe('hold(C2) 데드리프트: 렙과 No Rep 완화', () => {
  it('두 번 완벽하게 갈아 누르고 락아웃을 쥐면 렙 1', () => {
    const r = dl();
    perfectRep(r);
    expect(r.c.reps).toBe(1);
    expect(r.events).toContain('rep');
    expect(r.events).not.toContain('noRep');
    expect(r.s.stats.perfect).toBe(2);
  });

  it('락아웃 키를 늦게 눌러 시간 초과(MISS)가 나도 noRep 이 아니고 엉덩이에서 다시 기다린다', () => {
    const r = dl();
    climb(r);
    switchAt(r, UP, RIGHT, 0);
    settle(r);
    ticks(r, 3); // 락아웃 키를 누르지 않는다(RIGHT 를 쥐고 기다림)
    expect(r.s.stats.miss).toBeGreaterThanOrEqual(1);
    expect(r.c.noReps).toBe(0);
    expect(r.events).not.toContain('noRep');
    expect(r.s.status).toBe('arm');
    expect(r.s.step).toBe(2);
    expect(r.c.held).toBe(true);
  });

  it('MISS 뒤에 다시 갈아 누르면 렙이 난다', () => {
    const r = dl();
    climb(r);
    switchAt(r, UP, RIGHT, 0);
    settle(r);
    ticks(r, 2);
    expect(r.s.stats.miss).toBeGreaterThanOrEqual(1);
    switchAt(r, RIGHT, UP, 0);
    settle(r);
    expect(r.c.reps).toBe(1);
  });

  it('BAD 로 갈아 눌러도 렙은 난다(속도만 깎인다)', () => {
    const r = dl();
    climb(r);
    switchAt(r, UP, RIGHT, 300);
    settle(r);
    switchAt(r, RIGHT, UP, 300);
    settle(r);
    expect(r.s.stats.bad).toBe(2);
    expect(r.c.reps).toBe(1);
    expect(r.c.noReps).toBe(0);
  });

  it('락아웃에 닿자마자 놓으면 noRep 이다(락아웃을 시도하고 못 채움)', () => {
    const r = dl();
    climb(r);
    switchAt(r, UP, RIGHT, 0);
    settle(r);
    switchAt(r, RIGHT, UP, 0);
    for (let i = 0; i < 3 / DT && r.c.phase !== 'lockout'; i += 1) tick(r);
    expect(r.c.phase).toBe('lockout');
    r.held.delete(UP);
    ticks(r, HOLD_TUNE.lockoutGraceSec + 0.2);
    expect(r.events).toContain('noRep');
    expect(r.c.reps).toBe(0);
  });

  it('락아웃에서 아주 잠깐(유예 안) 놓았다 쥐면 렙이 난다', () => {
    const r = dl();
    climb(r);
    switchAt(r, UP, RIGHT, 0);
    settle(r);
    switchAt(r, RIGHT, UP, 0);
    for (let i = 0; i < 3 / DT && r.c.phase !== 'lockout'; i += 1) tick(r);
    r.held.delete(UP);
    tick(r);
    tick(r, [UP]);
    ticks(r, 0.5);
    expect(r.c.reps).toBe(1);
    expect(r.events).not.toContain('noRep');
  });

  it('렙이 끝난 뒤 키를 쥐고 있어도 놓았다 다시 눌러야 새 렙이 시작된다', () => {
    const r = dl();
    perfectRep(r);
    ticks(r, 3); // UP 을 쥔 채
    expect(r.c.phase).toBe('ready');
    expect(r.c.progress).toBe(0);
    r.held.delete(UP);
    ticks(r, 0.2);
    tick(r, [UP]);
    ticks(r, 0.3);
    expect(r.c.progress).toBeGreaterThan(0.1);
  });

  it('연타(올림 키 반복)는 무릎을 넘지 못한다', () => {
    const r = dl();
    for (let i = 0; i < 20 / DT; i += 1) {
      if (i % 4 === 0) {
        r.held.add(UP);
        tick(r, [UP]);
      } else {
        r.held.delete(UP);
        tick(r);
      }
    }
    expect(r.c.reps).toBe(0);
    expect(r.c.progress).toBeLessThan(STEP[0].cap + 0.01);
  });

  it('랜덤 방향키 누르기는 렙을 못 만든다', () => {
    const r = dl();
    const keys = [UP, RIGHT, LEFT, 'ArrowDown'];
    for (let i = 0; i < 30 / DT; i += 1) {
      if (i % 21 === 0) {
        const k = keys[(i / 21) % 4];
        r.held.clear();
        r.held.add(k);
        tick(r, [k]);
      } else tick(r);
    }
    expect(r.c.reps).toBe(0);
  });
});

describe('hold(C2) 판정 창과 힘', () => {
  it('지치면 창이 좁아진다(기존 C 와 같은 방식)', () => {
    const tired = { ...FRESH, windowMul: 0.5 };
    const a = holdWindow(createHold(), 'deadlift', FRESH);
    const b = holdWindow(createHold(), 'deadlift', tired);
    expect(b.perfect).toBeCloseTo(a.perfect * 0.5, 6);
    expect(a.perfect).toBeCloseTo(CMD_TUNE.perfectMs / 1000, 6);
  });

  it('BAD 는 속도와 힘을 깎고 PERFECT 는 올린다', () => {
    const r = dl();
    climb(r);
    const out = switchAt(r, UP, RIGHT, 300);
    expect(out.limits.speedMul).toBeLessThan(FRESH.speedMul);
    const r2 = dl();
    climb(r2);
    const out2 = switchAt(r2, UP, RIGHT, 0);
    expect(out2.limits.speedMul).toBeGreaterThan(FRESH.speedMul);
  });

  it('코어에 주는 판정 창 배율은 완화되어 노렙이 덜 난다', () => {
    const r = dl();
    const out = tick(r, [UP]);
    expect(out.limits.windowMul).toBeCloseTo(FRESH.windowMul * HOLD_TUNE.slackMul, 6);
  });
});

// ---------- 버피 ----------
const DOWN = 'ArrowDown';

function bp(lim = FRESH) {
  return { ex: 'burpee', s: createHold(), c: createBurpee(), lim, held: new Set(), events: [] };
}

// ↓ 를 쥐고 가슴이 바닥에 닿을 때까지 내려간다
function dive(r) {
  tick(r, [DOWN]);
  for (let i = 0; i < 4 / DT && !(r.c.phase === 'chest' && r.c.progress >= 0.99); i += 1) tick(r);
}

// ↓ 를 놓고 일어나 발을 당긴 채 점프 신호를 기다리는 자리까지
function toTuck(r) {
  dive(r);
  r.held.delete(DOWN);
  for (let i = 0; i < 4 / DT && !(r.c.phase === 'tuck' && r.c.progress >= 1); i += 1) tick(r);
}

// 한 버피를 완벽하게: 내려가고, 일어나고, 중심에 점프를 눌러 쥔다. 놓고 착지해 설 때까지
function perfectBurpee(r) {
  toTuck(r);
  pressAt(r, UP, 0);
  ticks(r, 0.6);
  r.held.delete(UP);
  ticks(r, 1.2);
}

describe('hold(C2) 버피: ↓ 로 내려가고 ↑ 로 점프', () => {
  it('↓ 를 쥐면 가슴이 닿고, 놓으면 일어나 발을 당긴 채 점프 신호를 기다린다', () => {
    const r = bp();
    toTuck(r);
    tick(r);
    expect(r.s.status).toBe('arm');
    expect(r.s.step).toBe(1);
    expect(r.c.phase).toBe('tuck');
    expect(r.c.noReps).toBe(0);
  });

  it('점프 키를 누르지 않으면 점프하지 않고 MISS 만 쌓인다(노렙이 아니다)', () => {
    const r = bp();
    toTuck(r);
    ticks(r, 3);
    expect(r.c.phase).toBe('tuck');
    expect(r.s.stats.miss).toBeGreaterThanOrEqual(1);
    expect(r.c.noReps).toBe(0);
    expect(r.events).not.toContain('noRep');
  });

  it('중심에 맞춰 ↑ 를 누르고 쥐면 PERFECT 점프로 렙 1', () => {
    const r = bp();
    toTuck(r);
    pressAt(r, UP, 0);
    expect(r.s.last.kind).toBe('perfect');
    ticks(r, 0.6);
    expect(r.c.reps).toBe(1);
    expect(r.events).toContain('rep');
    expect(r.events).not.toContain('noRep');
  });

  it('PERFECT 와 GOOD 와 BAD 의 경계는 기존 C 와 같다(90ms, 220ms)', () => {
    for (const [off, kind] of [
      [-60, 'perfect'],
      [150, 'good'],
      [300, 'bad'],
      [-250, 'bad'],
    ]) {
      const r = bp();
      toTuck(r);
      pressAt(r, UP, off);
      expect(r.s.last.kind, `offset ${off}`).toBe(kind);
    }
  });

  it('판정이 점프 속도에 곱해진다', () => {
    const a = bp();
    toTuck(a);
    expect(pressAt(a, UP, 0).limits.speedMul).toBeGreaterThan(FRESH.speedMul);
    const b = bp();
    toTuck(b);
    expect(pressAt(b, UP, 300).limits.speedMul).toBeLessThan(FRESH.speedMul);
  });

  it('BAD 로 점프해도 렙은 난다', () => {
    const r = bp();
    toTuck(r);
    pressAt(r, UP, 300);
    ticks(r, 1);
    expect(r.c.reps).toBe(1);
    expect(r.c.noReps).toBe(0);
  });

  it('시간 초과 뒤에 늦게 눌러도 점프한다', () => {
    const r = bp();
    toTuck(r);
    ticks(r, 2);
    tick(r, [UP]);
    ticks(r, 0.8);
    expect(r.c.reps).toBe(1);
  });

  it('미리 쥐고 있던 ↑ 는 신호가 뜨자마자 눌린 것으로 쳐서 BAD 점프다(노렙이 아니다)', () => {
    const r = bp();
    dive(r);
    r.held.delete(DOWN);
    tick(r, [UP]); // 일어서는 중에 먼저 누르고 계속 쥔다
    for (let i = 0; i < 4 / DT && !(r.c.phase === 'tuck' && r.c.progress >= 1); i += 1) tick(r);
    ticks(r, 0.8);
    expect(r.s.last.kind).toBe('bad');
    expect(r.c.reps).toBe(1);
    expect(r.events).not.toContain('noRep');
  });

  it('가슴이 닿기 전에 ↓ 를 놓으면 noRep 이고 점프 없이 일어서 다시 기다린다', () => {
    const r = bp();
    tick(r, [DOWN]);
    for (let i = 0; i < 4 / DT && !(r.c.phase === 'chest' && r.c.progress > 0.1); i += 1) tick(r);
    r.held.delete(DOWN);
    ticks(r, 3);
    expect(r.events).toContain('noRep');
    expect(r.c.reps).toBe(0);
    expect(r.s.status).toBe('idle');
  });

  it('점프를 누르자마자 놓으면 noRep 이다', () => {
    const r = bp();
    toTuck(r);
    pressAt(r, UP, 0);
    r.held.delete(UP);
    ticks(r, HOLD_TUNE.graceSec + 0.3);
    expect(r.events).toContain('noRep');
    expect(r.c.reps).toBe(0);
  });

  it('점프에서 잠깐(유예 안) 놓았다 쥐면 렙이 난다', () => {
    const r = bp();
    toTuck(r);
    pressAt(r, UP, 0);
    ticks(r, 0.1);
    r.held.delete(UP);
    ticks(r, 0.1);
    tick(r, [UP]);
    ticks(r, 0.5);
    expect(r.c.reps).toBe(1);
    expect(r.events).not.toContain('noRep');
  });

  it('렙을 연달아 두 번 할 수 있다', () => {
    const r = bp();
    perfectBurpee(r);
    perfectBurpee(r);
    expect(r.c.reps).toBe(2);
    expect(r.c.noReps).toBe(0);
  });

  it('연타(↓ 와 ↑ 를 톡톡)는 렙을 못 만든다', () => {
    const r = bp();
    for (let i = 0; i < 20 / DT; i += 1) {
      const m = i % 8;
      if (m === 0 || m === 4) {
        const k = m === 0 ? DOWN : UP;
        r.held.add(k);
        tick(r, [k]);
      } else {
        r.held.clear();
        tick(r);
      }
    }
    expect(r.c.reps).toBe(0);
  });
});

// ---------- 로잉 ----------
const ROW = 'ArrowDown';

function rw(lim = FRESH) {
  return { ex: 'rowing', s: createHold(), c: createRowing(), lim, held: new Set(), events: [] };
}

// 첫 당김을 시작해 피니시까지
function firstStroke(r) {
  tick(r, [ROW]);
  for (let i = 0; i < 4 / DT && r.c.phase !== 'finish'; i += 1) tick(r);
}

// 놓고 회복해 캐치에서 다음 신호를 기다리는 자리까지
function toCatch(r) {
  firstStroke(r);
  r.held.delete(ROW);
  for (let i = 0; i < 5 / DT && !(r.c.phase === 'catch' && r.c.pos <= 0); i += 1) tick(r);
  tick(r);
}

describe('hold(C2) 로잉: 쥐고 당기고 캐치에서 타이밍', () => {
  it('첫 당김은 판정 없이 시작한다', () => {
    const r = rw();
    tick(r, [ROW]);
    expect(r.c.phase).toBe('drive');
    expect(r.s.status).toBe('move');
    expect(r.s.last).toBeNull();
    expect(r.s.stats.miss).toBe(0);
  });

  it('쥐고 있으면 피니시까지 당겨 스트로크 1회로 센다', () => {
    const r = rw();
    firstStroke(r);
    expect(r.c.phase).toBe('finish');
    expect(r.c.strokes).toBe(1);
  });

  it('놓으면 회복하고 캐치에서 다음 당김 신호를 기다린다', () => {
    const r = rw();
    toCatch(r);
    expect(r.c.phase).toBe('catch');
    expect(r.s.status).toBe('arm');
  });

  it('중심에 맞춰 누르면 PERFECT 이고 다음 스트로크가 빨라진다', () => {
    const r = rw();
    toCatch(r);
    const out = pressAt(r, ROW, 0);
    expect(r.s.last.kind).toBe('perfect');
    expect(out.limits.speedMul).toBeGreaterThan(FRESH.speedMul);
    expect(r.c.phase).toBe('drive');
  });

  it('PERFECT 와 GOOD 와 BAD 의 경계는 기존 C 와 같다(90ms, 220ms)', () => {
    for (const [off, kind] of [
      [-60, 'perfect'],
      [150, 'good'],
      [300, 'bad'],
      [-250, 'bad'],
    ]) {
      const r = rw();
      toCatch(r);
      pressAt(r, ROW, off);
      expect(r.s.last.kind, `offset ${off}`).toBe(kind);
    }
  });

  it('BAD 로 당겨도 스트로크는 센다(속도와 힘만 깎인다)', () => {
    const r = rw();
    toCatch(r);
    const out = pressAt(r, ROW, 300);
    expect(out.limits.speedMul).toBeLessThan(FRESH.speedMul);
    for (let i = 0; i < 4 / DT && r.c.phase !== 'finish'; i += 1) tick(r);
    expect(r.c.strokes).toBe(2);
  });

  it('시간 초과(MISS)는 캐치에서 기다릴 뿐이다', () => {
    const r = rw();
    toCatch(r);
    ticks(r, 3);
    expect(r.s.stats.miss).toBeGreaterThanOrEqual(1);
    expect(r.s.status).toBe('arm');
    expect(r.c.phase).toBe('catch');
  });

  it('미리 쥐고 있던 키는 캐치에 닿자마자 눌린 것으로 쳐서 BAD 다', () => {
    const r = rw();
    firstStroke(r);
    r.held.delete(ROW);
    for (let i = 0; i < 4 / DT && r.c.phase !== 'recovery'; i += 1) tick(r);
    tick(r, [ROW]); // 회복 중에 먼저 누르고 계속 쥔다
    for (let i = 0; i < 4 / DT && r.c.phase !== 'drive'; i += 1) tick(r);
    expect(r.s.last.kind).toBe('bad');
    expect(r.c.phase).toBe('drive');
  });

  it('당기다 일찍 놓으면 그 스트로크는 세지 않고 회복으로 넘어간다', () => {
    const r = rw();
    tick(r, [ROW]);
    ticks(r, 0.2);
    r.held.delete(ROW);
    ticks(r, 0.1);
    expect(r.c.phase).toBe('recovery');
    expect(r.c.strokes).toBe(0);
    expect(r.s.status).toBe('arm');
  });

  it('연타(톡톡)로는 스트로크도 거리도 안 나온다', () => {
    const r = rw();
    for (let i = 0; i < 20 / DT; i += 1) {
      if (i % 5 === 0) {
        r.held.add(ROW);
        tick(r, [ROW]);
      } else {
        r.held.clear();
        tick(r);
      }
    }
    expect(r.c.strokes).toBe(0);
    expect(r.c.distance).toBe(0);
  });

  it('목표 거리를 채워 끝나면 신호를 끈다', () => {
    const r = rw();
    r.c.done = true;
    const out = tick(r, [ROW]);
    expect(out.signal).toBe(false);
  });
});

describe('hold(C2) 운동 목록', () => {
  it('데드리프트와 버피와 로잉이 쥐기 조작을 갖는다', () => {
    expect(HOLD_EXERCISES).toEqual(['deadlift', 'burpee', 'rowing']);
  });
});
