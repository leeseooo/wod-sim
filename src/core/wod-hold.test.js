import { describe, expect, it } from 'vitest';
import { HOLD_STEPS } from '../data/commands.js';
import { holdWindow } from './hold.js';
import {
  cmdTotals,
  createWod,
  nextControlMode,
  resetWod,
  selectExercise,
  setWodMode,
  startPractice,
  startWod,
  stepWod,
} from './wod.js';

const DT = 1 / 60;
const UP = 'ArrowUp';
const RIGHT = 'ArrowRight';
const DOWN = 'ArrowDown';

// 판을 한 걸음 돌린다. 누른 키는 쥔 것으로도 센다.
function drive(w, held, keys = [], raw = false) {
  for (const k of keys) held.add(k);
  return stepWod(w, raw, DT, keys, [...held]);
}

// 중심 타이밍에 맞춰 쥔 키를 갈아 누른다(데드리프트 한 단계)
function switchOn(w, held, from, to) {
  const step = HOLD_STEPS.deadlift[w.cmd.step];
  for (let i = 0; i < 6 / DT && w.cmd.status === 'arm' && w.cmd.cueT + DT / 2 < step.centerSec - DT; i += 1) {
    drive(w, held);
  }
  held.delete(from);
  drive(w, held, [to]);
}

function settle(w, held) {
  for (let i = 0; i < 3 / DT && w.cmd.status === 'move'; i += 1) drive(w, held);
}

describe('wod: 조작 C2(쥐고 갈아 누르기)', () => {
  it('setWodMode 가 C2 를 받고 쥐기 상태를 만든다', () => {
    const w = createWod();
    setWodMode(w, 'C2');
    expect(w.mode).toBe('C2');
    expect('ready' in w.cmd).toBe(true); // createHold 가 만든 상태
    startWod(w);
    setWodMode(w, 'A');
    expect(w.modeSwitches).toBe(1);
    expect('ready' in w.cmd).toBe(false); // 다시 C 의 커맨드 상태
  });

  it('createWod({ mode: C2 }) 도 쥐기 상태로 시작한다', () => {
    const w = createWod({ mode: 'C2' });
    expect(w.cmd.status).toBe('idle');
    expect('ready' in w.cmd).toBe(true);
    resetWod(w);
    expect(w.mode).toBe('C2');
    expect('ready' in w.cmd).toBe(true);
  });

  it('데드리프트는 쥐고 두 번 갈아 눌러 렙이 나고 판정 합이 쌓인다', () => {
    const w = createWod({ mode: 'C2' });
    startWod(w);
    const held = new Set();
    drive(w, held, [UP]);
    for (let i = 0; i < 4 / DT && w.cmd.status === 'move'; i += 1) drive(w, held);
    switchOn(w, held, UP, RIGHT);
    settle(w, held);
    switchOn(w, held, RIGHT, UP);
    for (let i = 0; i < 4 / DT && w.reps.deadlift < 1; i += 1) drive(w, held);
    expect(w.reps.deadlift).toBe(1);
    expect(w.points).toBeGreaterThan(0);
    expect(cmdTotals(w).perfect).toBe(2);
  });

  it('스페이스(raw)는 C2 에서 아무 일도 하지 않는다', () => {
    const w = createWod({ mode: 'C2' });
    startWod(w);
    for (let i = 0; i < 120; i += 1) stepWod(w, true, DT, [], []);
    expect(w.dl.progress).toBe(0);
  });

  it('쥔 방향키 목록 없이(기존 호출) 불러도 C2 는 아무 일도 하지 않고 터지지 않는다', () => {
    const w = createWod({ mode: 'C2' });
    startWod(w);
    for (let i = 0; i < 60; i += 1) stepWod(w, false, DT);
    expect(w.dl.progress).toBe(0);
  });

  it('연습에서도 C2 로 버피를 한다(↓ 를 쥐면 내려간다)', () => {
    const w = createWod({ mode: 'C2' });
    startPractice(w, 'burpee');
    const held = new Set();
    drive(w, held, [DOWN]);
    for (let i = 0; i < 30; i += 1) drive(w, held);
    expect(w.burpee.phase).not.toBe('stand');
    expect(w.cmd.status).toBe('move');
  });

  it('운동을 바꾸면 쥐기 상태를 새로 만들고 지난 판정은 합계에 남긴다', () => {
    const w = createWod({ mode: 'C2' });
    startPractice(w, 'deadlift');
    w.cmd.stats.perfect = 3;
    selectExercise(w, 'burpee');
    expect(w.cmd.stats.perfect).toBe(0);
    expect(cmdTotals(w).perfect).toBe(3);
    expect(holdWindow(w.cmd, 'burpee', { windowMul: 1 }).step.id).toBe('down');
  });
});

describe('Tab 으로 조작 바꾸기', () => {
  // 순환은 STEP 21-1 에서 A, C2, S 로 늘었다(전체 순서는 wod-beat.test.js)
  it('A 에서 Tab 을 누르면 C2 로 간다', () => {
    expect(nextControlMode('A')).toBe('C2');
  });

  it('숨긴 B 와 C 에서 Tab 을 누르면 C2 로 간다', () => {
    expect(nextControlMode('B')).toBe('C2');
    expect(nextControlMode('C')).toBe('C2');
  });
});
