import { describe, expect, it } from 'vitest';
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
  wodScore,
} from './wod.js';
import { formScore } from './command.js';

const DT = 1 / 60;

// 막대가 pressAt 에 닿으면 스페이스를 한 번 톡 누른다(3걸음 쥐었다 뗀다).
function runTap(w, sec, pressAt = 0.72) {
  let hold = 0;
  let fired = false;
  const events = [];
  for (let i = 0; i < Math.round(sec / DT) && w.phase !== 'done'; i += 1) {
    let raw = false;
    if (hold > 0) {
      hold -= 1;
      raw = true;
    } else if (w.cmd.state === 'bar' && !fired && w.cmd.fill >= pressAt) {
      raw = true;
      hold = 2;
      fired = true;
    }
    if (w.cmd.state === 'bar' && w.cmd.fill < 0.05) fired = false;
    events.push(...stepWod(w, raw, DT));
  }
  return events;
}

describe('wod: 조작 S(스페이스 박자 맞추기)', () => {
  it('setWodMode 가 S 를 받고 박자 상태를 만든다', () => {
    const w = createWod();
    setWodMode(w, 'S');
    expect(w.mode).toBe('S');
    expect('fill' in w.cmd && 'wait' in w.cmd).toBe(true); // createBeat 이 만든 상태
    startWod(w);
    setWodMode(w, 'A');
    expect(w.modeSwitches).toBe(1);
    expect('wait' in w.cmd).toBe(false);
  });

  it('createWod({ mode: S }) 도 박자 상태로 시작하고 reset 해도 S 를 지킨다', () => {
    const w = createWod({ mode: 'S' });
    expect(w.cmd.state).toBe('idle');
    expect('wait' in w.cmd).toBe(true);
    resetWod(w);
    expect(w.mode).toBe('S');
    expect('wait' in w.cmd).toBe(true);
  });

  it('완벽 박자로 누르면 데드리프트 렙이 나고 노렙은 없다', () => {
    const w = createWod({ mode: 'S' });
    startWod(w);
    runTap(w, 30);
    expect(w.reps.deadlift).toBeGreaterThan(0);
    expect(w.noReps.deadlift).toBe(0);
    expect(w.points).toBeGreaterThan(0);
    expect(cmdTotals(w).perfect).toBeGreaterThan(0);
  });

  it('스페이스를 꾹 쥐고 있어도 S 에서는 렙이 없다', () => {
    const w = createWod({ mode: 'S' });
    startWod(w);
    for (let i = 0; i < 600; i += 1) stepWod(w, true, DT);
    expect(w.reps.deadlift).toBe(0);
    expect(w.dl.progress).toBe(0);
  });

  it('방향키 입력은 S 에서 아무 일도 하지 않는다', () => {
    const w = createWod({ mode: 'S' });
    startWod(w);
    for (let i = 0; i < 120; i += 1) stepWod(w, false, DT, ['ArrowUp'], ['ArrowUp']);
    expect(w.dl.progress).toBe(0);
  });

  it('연습에서도 S 로 버피를 한다', () => {
    const w = createWod({ mode: 'S' });
    startPractice(w, 'burpee');
    runTap(w, 20);
    expect(w.reps.burpee ?? 0).toBeGreaterThanOrEqual(0);
    expect(cmdTotals(w).perfect).toBeGreaterThanOrEqual(1);
  });

  it('로잉도 S 로 저어서 거리가 난다', () => {
    const w = createWod({ mode: 'S' });
    startPractice(w, 'rowing');
    runTap(w, 20);
    expect(w.row.distance).toBeGreaterThan(0);
  });

  it('운동을 바꾸면 박자 상태를 새로 만들고 지난 판정은 합계에 남긴다', () => {
    const w = createWod({ mode: 'S' });
    startPractice(w, 'deadlift');
    w.cmd.stats.perfect = 3;
    selectExercise(w, 'burpee');
    expect(w.cmd.stats.perfect).toBe(0);
    expect(cmdTotals(w).perfect).toBe(3);
  });

  it('S 의 기술 점수는 판정 합으로 읽힌다', () => {
    const w = createWod({ mode: 'S' });
    startWod(w);
    runTap(w, 40);
    expect(formScore(cmdTotals(w))).toBeGreaterThanOrEqual(80);
  });

  it('12분 판을 끝까지 돌리면 점수가 쌓이고 끝난다', () => {
    const w = createWod({ mode: 'S' });
    startWod(w);
    runTap(w, 740);
    expect(w.phase).toBe('done');
    expect(wodScore(w).points).toBeGreaterThan(50);
  });
});

describe('wod: 조작 S 의 박 품질이 피로에 들어간다', () => {
  const total = (w) => Object.values(w.st.fatigue).reduce((a, b) => a + b, 0);
  function untilReps(pressAt, reps) {
    const w = createWod({ mode: 'S' });
    startWod(w);
    let guard = 0;
    while (w.reps.deadlift < reps && guard < 60 * 120) {
      runTap(w, 1 / 6, pressAt); // 10 걸음씩
      guard += 10;
    }
    return w;
  }

  it('같은 렙 수에서 완벽 박이 늦은 박보다 덜 지친다', () => {
    const perfect = untilReps(0.72, 6);
    const late = untilReps(0.97, 6);
    expect(perfect.reps.deadlift).toBe(6);
    expect(late.reps.deadlift).toBe(6);
    expect(total(perfect)).toBeLessThan(total(late));
  });
});

describe('Tab 으로 조작 바꾸기(S 포함)', () => {
  it('A, C2, S 순서로 돈다', () => {
    expect(nextControlMode('A')).toBe('C2');
    expect(nextControlMode('C2')).toBe('S');
    expect(nextControlMode('S')).toBe('A');
  });

  it('숨긴 B 와 C 에서 Tab 을 누르면 C2 로 간다', () => {
    expect(nextControlMode('B')).toBe('C2');
    expect(nextControlMode('C')).toBe('C2');
  });
});
