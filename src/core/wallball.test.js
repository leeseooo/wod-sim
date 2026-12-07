import { describe, expect, it } from 'vitest';
import { createWallball, fallSecOf, flightSecOf, stepWallball, TUNE } from './wallball.js';
import { limitsAt } from './stamina.js';

const DT = 1 / 60;

// 규칙대로 하는 봇: 서 있거나 받을 때 누르고, 공을 놓을 때까지 누른다
const bot = (s) => s.phase === 'ready' || s.phase === 'squat' || s.phase === 'drive';

function run(s, sec, inputOf = (c) => ({ press: bot(c) })) {
  const events = [];
  for (let i = 0; i < sec * 60; i += 1) events.push(...stepWallball(s, inputOf(s), DT));
  return events;
}

// 부위 힘을 f 배로 둔 limits(조작 S 가 q 를 곱해 넘기는 모양)
const withForce = (f, base = limitsAt(0)) => ({
  ...base,
  force: { lower: f, back: f, grip: f, shoulder: f },
});

describe('wallball', () => {
  it('단계가 ready, squat, drive, flight, fall, catch 순서로 돈다', () => {
    const s = createWallball();
    const order = [];
    for (let i = 0; i < 60 * 4; i += 1) {
      stepWallball(s, { press: bot(s) }, DT);
      if (s.enteredPhase) order.push(s.enteredPhase);
    }
    expect(order.slice(0, 7)).toEqual(['squat', 'drive', 'flight', 'fall', 'catch', 'ready', 'squat']);
  });

  it('온전하면 공이 표적에 닿고 렙이다(던지기, 닿음, 렙, 받기 순)', () => {
    const s = createWallball();
    const events = run(s, 10).filter((e) => e !== 'phaseEnter');
    expect(events.slice(0, 4)).toEqual(['throw', 'hit', 'rep', 'catch']);
    expect(s.reps).toBeGreaterThan(2);
    expect(s.noReps).toBe(0);
  });

  it('한 렙 주기가 2 초 남짓이다(앉기, 던지기, 공이 오르고 떨어지고 받기)', () => {
    const s = createWallball();
    run(s, 30);
    const per = 30 / s.reps;
    expect(per).toBeGreaterThan(1.6);
    expect(per).toBeLessThan(2.8);
  });

  it('힘이 모자라면 공이 표적 아래에서 꺾여 노렙이다', () => {
    const s = createWallball();
    const events = run(s, 4, (c) => ({ press: bot(c), limits: withForce(TUNE.need * 0.9) }));
    expect(events).toContain('noRep');
    expect(events).not.toContain('hit');
    expect(s.lastMiss).toBe('short');
    expect(s.apex).toBeLessThan(1);
    expect(s.reps).toBe(0);
  });

  it('늦은 박(0.85)이어도 온전하면 닿고, 완벽(1.12)이면 가장 지쳐도(힘 0.5) 닿는다', () => {
    const late = createWallball();
    run(late, 4, (c) => ({ press: bot(c), limits: withForce(0.85) }));
    expect(late.reps).toBeGreaterThan(0);
    expect(late.noReps).toBe(0);
    const tiredPerfect = createWallball();
    run(tiredPerfect, 4, (c) => ({ press: bot(c), limits: withForce(0.5 * 1.12) }));
    expect(tiredPerfect.reps).toBeGreaterThan(0);
    expect(tiredPerfect.noReps).toBe(0);
    // 가장 지쳤는데 늦으면 못 닿는다
    const tiredLate = createWallball();
    run(tiredLate, 4, (c) => ({ press: bot(c), limits: withForce(0.5 * 0.85) }));
    expect(tiredLate.noReps).toBeGreaterThan(0);
  });

  it('힘이 남으면 표적 가운데보다 조금 위에 닿지만 상한이 있다', () => {
    const s = createWallball();
    run(s, 3, (c) => ({ press: bot(c), limits: withForce(1.3) }));
    expect(s.apex).toBeCloseTo(1 + TUNE.over, 6);
    expect(flightSecOf(0.5)).toBeLessThan(flightSecOf(1));
    expect(fallSecOf(0.5)).toBeLessThan(fallSecOf(1));
  });

  it('던지기 전에 놓으면 렙도 노렙도 없이 선다', () => {
    const s = createWallball();
    const events = [];
    for (let i = 0; i < 40; i += 1) events.push(...stepWallball(s, { press: i < 30 }, DT));
    expect(s.phase).toBe('ready');
    expect(events).not.toContain('throw');
    expect(s.reps + s.noReps).toBe(0);
  });

  it('누르고만 있으면 한 번 던지고 다음 렙은 떼었다 눌러야 한다', () => {
    const s = createWallball();
    const events = run(s, 6, () => ({ press: true }));
    expect(events.filter((e) => e === 'throw')).toHaveLength(1);
    expect(s.phase).toBe('ready');
  });

  it('바닥난 W 는 느리게 할 뿐 공 높이를 줄이지 않는다', () => {
    const fresh = createWallball();
    const dep = createWallball();
    run(fresh, 20);
    run(dep, 20, (c) => ({ press: bot(c), limits: limitsAt(0, 1, true) }));
    expect(dep.reps).toBeLessThan(fresh.reps);
    expect(dep.noReps).toBe(0);
    expect(dep.power).toBeLessThanOrEqual(limitsAt(0, 1, true).powerCap);
  });

  it('같은 입력이면 같은 상태다(결정적)', () => {
    const a = createWallball();
    const b = createWallball();
    for (let i = 0; i < 1200; i += 1) {
      const input = { press: (i * 7) % 100 < 60, limits: withForce(0.4 + (i % 50) / 50) };
      stepWallball(a, input, DT);
      stepWallball(b, input, DT);
    }
    expect(a).toEqual(b);
  });
});

describe('wallball: 받으면서 앉기', () => {
  it('받는 중에 누르면 서지 않고 바로 다음 스쿼트로 이어진다', () => {
    const s = createWallball();
    const order = [];
    const press = (c) => c.phase !== 'flight' && c.phase !== 'fall';
    for (let i = 0; i < 60 * 4; i += 1) {
      stepWallball(s, { press: press(s) }, DT);
      if (s.enteredPhase) order.push(s.enteredPhase);
    }
    expect(order.slice(0, 6)).toEqual(['squat', 'drive', 'flight', 'fall', 'catch', 'squat']);
  });

  // STEP 25-1: 받다 만 동작은 그림이 마저 끝내도록 진행도만 남긴다(판정과 시간에는 안 쓴다)
  it('받다 만 진행도를 남기고 받기와 같은 빠르기로 1 까지 채운다', () => {
    const s = createWallball();
    expect(s.catchP).toBe(1);
    // 한 번 던지고 공이 떨어져 받기가 시작될 때까지(받는 동안은 누르지 않는다)
    for (let i = 0; i < 60 * 4 && s.phase !== 'catch'; i += 1) {
      stepWallball(s, { press: s.phase === 'ready' || s.phase === 'squat' || s.phase === 'drive' }, DT);
    }
    expect(s.phase).toBe('catch');
    for (let i = 0; i < 4; i += 1) stepWallball(s, { press: false }, DT);
    const at = s.progress + DT / TUNE.catchSec; // 누르는 프레임에도 받기가 한 프레임 간다
    stepWallball(s, { press: true }, DT);
    expect(s.phase).toBe('squat');
    expect(s.catchP).toBeCloseTo(at, 9);
    expect(s.catchP).toBeLessThan(1);
    const frames = Math.ceil((1 - at) * TUNE.catchSec * 60 - 1e-9);
    for (let i = 0; i < frames - 1; i += 1) stepWallball(s, { press: true }, DT);
    expect(s.catchP).toBeLessThan(1);
    stepWallball(s, { press: true }, DT);
    expect(s.catchP).toBe(1);
  });

  it('서 있다가 누르거나 받기를 다 하면 받다 만 진행도가 없다(1)', () => {
    const s = createWallball();
    stepWallball(s, { press: true }, DT);
    expect(s.phase).toBe('squat');
    expect(s.catchP).toBe(1);
    run(s, 4);
    expect(s.catchP).toBe(1);
  });

  it('받다 만 진행도는 렙, 노렙, 단계 시간을 바꾸지 않는다', () => {
    const press = (c) => c.phase !== 'flight' && c.phase !== 'fall';
    const a = createWallball();
    const b = createWallball();
    for (let i = 0; i < 60 * 12; i += 1) {
      stepWallball(a, { press: press(a) }, DT);
      stepWallball(b, { press: press(b) }, DT);
      b.catchP = 1; // 그림 값을 지워도
      expect([b.phase, b.progress, b.reps, b.noReps]).toEqual([a.phase, a.progress, a.reps, a.noReps]);
    }
    expect(a.reps).toBeGreaterThan(4);
  });
});
