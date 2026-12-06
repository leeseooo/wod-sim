import { describe, expect, it } from 'vitest';
import { createThruster, legOf, pressOf, stepThruster, TUNE } from './thruster.js';
import { limitsAt } from './stamina.js';

const DT = 1 / 60;

// 규칙대로 하는 봇: 랙에서 누르고 락아웃 rep 까지 누른다
const bot = (s) => s.phase !== 'lower';

function run(s, sec, inputOf = (c) => ({ press: bot(c) })) {
  const events = [];
  for (let i = 0; i < sec * 60; i += 1) events.push(...stepThruster(s, inputOf(s), DT));
  return events;
}

describe('thruster', () => {
  it('단계가 rack, squat, drive, lockout, lower, rack 순서로 돈다', () => {
    const s = createThruster({ loadRel: 0.3 });
    const order = [];
    for (let i = 0; i < 60 * 5; i += 1) {
      stepThruster(s, { press: bot(s) }, DT);
      if (s.enteredPhase) order.push(s.enteredPhase);
    }
    expect(order.slice(0, 6)).toEqual(['squat', 'drive', 'lockout', 'lower', 'rack', 'squat']);
  });

  it('규칙대로 하면 렙이 쌓이고 노렙이 없다', () => {
    const s = createThruster({ loadRel: 0.5 });
    const events = run(s, 20);
    expect(s.reps).toBeGreaterThan(5);
    expect(s.noReps).toBe(0);
    expect(events).toContain('rack');
  });

  it('락아웃을 채우기 전에 놓으면 노렙이다', () => {
    const s = createThruster({ loadRel: 0.3 });
    const events = run(s, 3, (c) => ({ press: c.phase !== 'lockout' && c.phase !== 'lower' }));
    expect(events).toContain('noRep');
    expect(s.reps).toBe(0);
  });

  it('밀다가 놓으면 렙도 노렙도 없이 어깨로 받는다', () => {
    const s = createThruster({ loadRel: 0.3 });
    const events = run(s, 3, (c) => ({ press: c.phase !== 'drive' || c.progress < 0.5 }));
    expect(events).not.toContain('noRep');
    expect(events).not.toContain('rep');
  });

  it('무거울수록, 지칠수록 느리다', () => {
    const light = createThruster({ loadRel: 0.2 });
    const heavy = createThruster({ loadRel: 0.9 });
    run(light, 30);
    run(heavy, 30);
    expect(heavy.reps).toBeLessThan(light.reps);
    const tired = createThruster({ loadRel: 0.2 });
    run(tired, 30, (c) => ({ press: bot(c), limits: limitsAt(0.8, 0.5) }));
    expect(tired.reps).toBeLessThan(light.reps);
  });

  it('다리가 먼저 펴지고 팔이 이어 민다(겹친다)', () => {
    expect(legOf(0.3)).toBeGreaterThan(pressOf(0.3));
    expect(pressOf(TUNE.pressStart)).toBe(0);
    expect(legOf(TUNE.legEnd)).toBe(1);
    expect(pressOf(1)).toBe(1);
    expect(legOf(0.5)).toBeLessThan(1);
    expect(pressOf(0.5)).toBeGreaterThan(0);
  });

  it('렌더 값(squat, press)이 단계 경계에서 튀지 않는다', () => {
    const s = createThruster({ loadRel: 0.4 });
    let prev = { squat: s.squat, press: s.press };
    for (let i = 0; i < 60 * 8; i += 1) {
      stepThruster(s, { press: bot(s) }, DT);
      expect(Math.abs(s.squat - prev.squat)).toBeLessThan(0.15);
      expect(Math.abs(s.press - prev.press)).toBeLessThan(0.15);
      prev = { squat: s.squat, press: s.press };
    }
  });

  it('누르고만 있으면 한 번만 하고 다음 렙은 떼었다 눌러야 한다', () => {
    const s = createThruster({ loadRel: 0.3 });
    run(s, 8, () => ({ press: true }));
    expect(s.reps).toBe(1);
    expect(s.phase).toBe('rack');
  });
});
