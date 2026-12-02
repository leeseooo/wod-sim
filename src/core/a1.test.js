import { describe, expect, it } from 'vitest';
import { createStamina, limits } from './stamina.js';
import { createWod, setWodMode, startPractice, startWod, stepWod } from './wod.js';
import { START_LEVEL, TIERS, createA1, stepA1 } from './a1.js';
import { createBot } from '../sim/bots.js';

const DT = 1 / 60;
const UP = 'ArrowUp';
const DOWN = 'ArrowDown';

// 코어를 거치지 않고 계층만 한 걸음 돌린다
function step(
  s,
  { raw = true, keys = [], st = createStamina(), practice = false, ex = 'deadlift' } = {},
) {
  const lim = limits(st);
  return stepA1(s, ex, null, { raw, keys, held: [], st, practice }, lim, DT);
}

describe('A-1 강도 단계', () => {
  it('시작은 가운데 단계다', () => {
    expect(createA1().level).toBe(START_LEVEL);
    expect(START_LEVEL).toBe(1);
    expect(TIERS).toHaveLength(3);
  });

  it('위로 한 단계 올리고 아래로 한 단계 내린다', () => {
    const s = createA1();
    const up = step(s, { keys: [UP] });
    expect(s.level).toBe(2);
    expect(up.events).toEqual(['a1Up']);
    const down = step(s, { keys: [DOWN] });
    expect(s.level).toBe(1);
    expect(down.events).toEqual(['a1Down']);
  });

  it('최고에서 위, 최저에서 아래는 그대로이고 사건도 없다', () => {
    const s = createA1();
    step(s, { keys: [UP] });
    const top = step(s, { keys: [UP] });
    expect(s.level).toBe(2);
    expect(top.events).toEqual([]);
    step(s, { keys: [DOWN, DOWN] });
    expect(s.level).toBe(0);
    const bottom = step(s, { keys: [DOWN] });
    expect(s.level).toBe(0);
    expect(bottom.events).toEqual([]);
  });

  it('한 걸음에 키가 여럿이면 눌린 순서대로 적용한다', () => {
    const s = createA1();
    step(s, { keys: [UP, DOWN, DOWN] });
    expect(s.level).toBe(0);
    step(s, { keys: [UP, UP, UP] });
    expect(s.level).toBe(2);
  });

  it('관계없는 키와 키가 없는 걸음은 바꾸지 않는다', () => {
    const s = createA1();
    const none = step(s);
    expect(s.level).toBe(1);
    expect(none.events).toEqual([]);
    step(s, { keys: ['ArrowLeft', 'KeyG', 'KeyH'] });
    expect(s.level).toBe(1);
  });
});

describe('A-1 체력이 바닥나면', () => {
  const depletedSt = () => ({ ...createStamina(), W: 0, depleted: true });

  it('강도가 편하게로 강제로 떨어진다', () => {
    const s = createA1();
    step(s, { keys: [UP] });
    expect(s.level).toBe(2);
    const r = step(s, { st: depletedSt() });
    expect(s.level).toBe(0);
    expect(r.events).toEqual(['a1Forced']);
    // 이미 편하게면 다시 알리지 않는다
    expect(step(s, { st: depletedSt() }).events).toEqual([]);
  });

  it('바닥난 동안은 올릴 수 없다(거절 사건). 내리는 키는 이미 최저라 변화 없다', () => {
    const s = createA1();
    const r = step(s, { st: depletedSt(), keys: [UP] });
    expect(s.level).toBe(0);
    expect(r.events).toEqual(['a1Forced', 'a1Denied']);
    step(s, { st: depletedSt(), keys: [UP, UP] });
    expect(s.level).toBe(0);
  });

  it('체력이 돌아오면(바닥 해제) 그 단계에 머물다가 사람이 올려야 올라간다', () => {
    const s = createA1();
    step(s, { st: depletedSt() });
    step(s);
    expect(s.level).toBe(0);
    step(s, { keys: [UP] });
    expect(s.level).toBe(1);
  });

  it('연습은 체력이 늘 가득이라 강제로 떨어지지 않는다', () => {
    const s = createA1();
    step(s, { keys: [UP] });
    step(s, { st: depletedSt(), practice: true });
    expect(s.level).toBe(2);
    step(s, { st: depletedSt(), practice: true, keys: [DOWN] });
    expect(s.level).toBe(1);
  });
});

describe('A-1 배율', () => {
  const at = (level, ex = 'deadlift') => {
    const s = { level };
    return { s, r: step(s, { ex }) };
  };

  it('단계마다 속도, 출력, 피로 배율이 정해진 값이다', () => {
    const base = limits(createStamina());
    TIERS.forEach((t, i) => {
      const { r } = at(i);
      expect(r.limits.speedMul).toBeCloseTo(base.speedMul * t.speed, 10);
      expect(r.limits.minTimeMul).toBeCloseTo(base.minTimeMul / t.speed, 10);
      expect(r.powerMul).toBeCloseTo(t.power, 10);
      expect(r.fatigueMul).toBeCloseTo(t.fatigue, 10);
    });
  });

  it('높은 단계일수록 빠르고, 출력과 피로 배율이 크다', () => {
    for (let i = 1; i < TIERS.length; i += 1) {
      const a = at(i - 1).r;
      const b = at(i).r;
      expect(b.limits.speedMul).toBeGreaterThan(a.limits.speedMul);
      expect(b.limits.minTimeMul).toBeLessThan(a.limits.minTimeMul);
      expect(b.powerMul).toBeGreaterThan(a.powerMul);
      expect(b.fatigueMul).toBeGreaterThan(a.fatigueMul);
    }
    // 가운데는 A 와 같다
    expect(at(1).r.powerMul).toBe(1);
    expect(at(1).r.fatigueMul).toBe(1);
  });

  it('로잉은 속도가 이미 출력을 키우므로 출력 배율을 속도로 나눠 준다', () => {
    const t = TIERS[2];
    expect(at(2, 'rowing').r.powerMul).toBeCloseTo(t.power / t.speed, 10);
    expect(at(2, 'burpee').r.powerMul).toBeCloseTo(t.power, 10);
  });

  it('입력 limits 를 바꾸지 않는다', () => {
    const lim = limits(createStamina());
    const copy = JSON.parse(JSON.stringify(lim));
    stepA1(
      { level: 2 },
      'deadlift',
      null,
      { raw: true, keys: [], held: [], st: createStamina() },
      lim,
      DT,
    );
    expect(JSON.parse(JSON.stringify(lim))).toEqual(copy);
  });
});

describe('A-1 신호와 결정성', () => {
  it('스페이스를 누르면 signal true, 떼면 false(계층이 신호를 멈추지 않는다)', () => {
    const s = createA1();
    expect(step(s, { raw: true }).signal).toBe(true);
    expect(step(s, { raw: false }).signal).toBe(false);
    // 어느 단계에서도, 키를 누른 걸음에도 같다
    step(s, { keys: [UP] });
    expect(step(s, { raw: true, keys: [DOWN] }).signal).toBe(true);
    expect(step(s, { raw: false, keys: [UP] }).signal).toBe(false);
  });

  it('같은 입력이면 같은 결과다', () => {
    const run = () => {
      const s = createA1();
      const out = [];
      const script = [[], [UP], [], [DOWN, DOWN], [UP], []];
      for (const keys of script) out.push(step(s, { keys }));
      return JSON.stringify({ out, s });
    };
    expect(run()).toBe(run());
  });

  it('wod 와 이어 붙여 12분 안에서도 같은 입력이면 같은 점수다', () => {
    const play = () => {
      const w = createWod({ mode: 'A1' });
      startWod(w);
      for (let i = 0; i < 60 * 120; i += 1) {
        const keys = i % 300 === 0 ? [UP] : i % 450 === 0 ? [DOWN] : [];
        stepWod(w, i % 90 < 60, DT, keys, []);
      }
      return JSON.stringify({ p: w.points, W: w.st.W, lv: w.a1.level, f: w.st.fatigue });
    };
    expect(play()).toBe(play());
  });
});

describe('A-1 wod 연결', () => {
  const run = (level, sec = 30) => {
    const w = createWod({ mode: 'A1' });
    startWod(w);
    w.a1.level = level;
    const bot = createBot('rush', { seed: 1, mode: 'A1' });
    for (let i = 0; i < sec * 60; i += 1) stepWod(w, bot.think(w), DT, [], []);
    return w;
  };

  it('높은 단계는 같은 시간에 더 많이 하고 체력을 더 쓴다', () => {
    const easy = run(0);
    const max = run(2);
    expect(max.points).toBeGreaterThan(easy.points);
    expect(max.st.W).toBeLessThan(easy.st.W);
  });

  it('렙당 피로는 단계 배율만큼 쌓인다', () => {
    const w = createWod({ mode: 'A1' });
    startWod(w);
    stepWod(w, true, DT, [UP], []); // 전력
    expect(w.fatigueMul).toBe(TIERS[2].fatigue);
  });

  it('연습에서는 체력이 가득인 채 속도 차이만 난다', () => {
    const reps = (level) => {
      const w = createWod({ mode: 'A1' });
      startPractice(w, 'deadlift');
      w.a1.level = level;
      let hold = true;
      for (let i = 0; i < 60 * 30; i += 1) {
        const c = w.dl;
        if (c.reps > 0 && c.phase === 'lower') hold = false;
        if (c.phase === 'ready' && !c.needRelease) hold = true;
        stepWod(w, hold, DT, [], []);
      }
      return w.dl.reps;
    };
    expect(reps(2)).toBeGreaterThan(reps(0));
  });

  it('조작을 바꾸면 다이얼이 가운데로 돌아간다', () => {
    const w = createWod({ mode: 'A1' });
    w.a1.level = 2;
    setWodMode(w, 'B');
    setWodMode(w, 'A1');
    expect(w.a1.level).toBe(START_LEVEL);
  });
});
