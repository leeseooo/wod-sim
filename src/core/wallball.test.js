import { describe, expect, it } from 'vitest';
import { createWallball, fallSecOf, flightSecOf, stepWallball, TUNE, wallballView } from './wallball.js';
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
    // 누르는 프레임에도 받기가 한 프레임 간다. 받다 만 진행도는 그림이 보던 받기 진행이라 앞당긴 lag(STEP 27)도 더한다
    expect(s.lag).toBeGreaterThan(0);
    expect(s.lag).toBeLessThan(3 * DT);
    const at = s.progress + (DT + s.lag) / TUNE.catchSec;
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
      b.lag = 0;
      expect([b.phase, b.progress, b.reps, b.noReps]).toEqual([a.phase, a.progress, a.reps, a.noReps]);
    }
    expect(a.reps).toBeGreaterThan(4);
  });
});

// STEP 27: 코어는 밀기 끝, 비행 끝, 낙하 끝에서 그 걸음의 남은 시간을 버리고 새 단계를 0 부터 센다.
// 버린 시간(lag)은 그림만 쓴다. 그림이 보는 단계와 진행은 공을 놓은 실제 순간부터 흐른 시간과 맞아야 한다.
describe('wallball: 단계 경계에서 버린 시간(lag)', () => {
  // 그림이 보는 상태를 공을 놓은 뒤 흐른 초로 바꾼다(받기가 끝까지 가면 그 뒤는 멈춤)
  const viewSec = (s) => {
    const v = wallballView(s);
    const fl = flightSecOf(s.apex);
    const fa = fallSecOf(s.apex);
    if (v.phase === 'flight') return v.progress * fl;
    if (v.phase === 'fall') return fl + v.progress * fa;
    return fl + fa + v.progress * TUNE.catchSec;
  };
  const DTS = [1 / 60, 1 / 30, 1 / 144, 0.0213];
  for (const dt of DTS) {
    it(`걸음 ${dt.toFixed(4)} 초: 비행, 낙하, 받기를 그림은 실제 시간대로 잇는다`, () => {
      const s = createWallball();
      let t = 0;
      let thrownAt = null;
      let checked = 0;
      for (let i = 0; i < Math.round(4 / dt); i += 1) {
        if (thrownAt !== null && s.phase === 'ready') break;
        const before = s.progress;
        const was = s.phase;
        stepWallball(s, { press: s.phase === 'ready' || s.phase === 'squat' || s.phase === 'drive' }, dt);
        t += dt;
        if (was === 'drive' && s.phase === 'flight') {
          // 밀기를 1 까지 채운 순간: 걸음 시작 + (1 - before) 만큼의 시간
          const sec = (dt - s.lag) / (1 - before);
          thrownAt = t - dt + (1 - before) * sec;
          expect(s.lag).toBeGreaterThanOrEqual(0);
          expect(s.lag).toBeLessThan(dt + 1e-12);
        }
        if (thrownAt === null || s.phase === 'ready') continue;
        const real = t - thrownAt;
        const end = flightSecOf(s.apex) + fallSecOf(s.apex) + TUNE.catchSec;
        expect(viewSec(s)).toBeCloseTo(Math.min(real, end), 9);
        checked += 1;
      }
      expect(checked).toBeGreaterThan(5);
      expect(s.phase).toBe('ready');
      expect(s.lag).toBe(0);
    });
  }

  it('lag 이 0 이면 그림은 코어 값 그대로이고, 다른 단계는 lag 을 보지 않는다', () => {
    for (const phase of ['ready', 'squat', 'drive', 'flight', 'fall', 'catch'])
      expect(wallballView({ phase, progress: 0.37, apex: 1, lag: 0 })).toEqual({ phase, progress: 0.37 });
    for (const phase of ['ready', 'squat', 'drive'])
      expect(wallballView({ phase, progress: 0.37, apex: 1, lag: 0.05 })).toEqual({ phase, progress: 0.37 });
  });

  it('앞당긴 진행이 단계 끝을 넘으면 다음 단계로, 받기 끝은 넘지 않는다', () => {
    const fl = flightSecOf(1);
    const fa = fallSecOf(1);
    const a = wallballView({ phase: 'flight', progress: 0.9, apex: 1, lag: 0.1 * fl + 0.25 * fa });
    expect(a.phase).toBe('fall');
    expect(a.progress).toBeCloseTo(0.25, 9);
    const b = wallballView({ phase: 'fall', progress: 0.99, apex: 1, lag: 0.01 * fa + 0.5 * TUNE.catchSec });
    expect(b.phase).toBe('catch');
    expect(b.progress).toBeCloseTo(0.5, 9);
    expect(wallballView({ phase: 'catch', progress: 0.95, apex: 1, lag: 1 })).toEqual({ phase: 'catch', progress: 1 });
  });

  it('던지기 전에 놓거나 새로 앉으면 lag 이 0 이다', () => {
    const s = createWallball();
    for (let i = 0; i < 60 * 4 && s.phase !== 'catch'; i += 1)
      stepWallball(s, { press: s.phase === 'ready' || s.phase === 'squat' || s.phase === 'drive' }, DT);
    expect(s.lag).toBeGreaterThan(0);
    stepWallball(s, { press: true }, DT);
    expect(s.phase).toBe('squat');
    expect(s.lag).toBe(0);
    for (let i = 0; i < 40 && s.phase !== 'drive'; i += 1) stepWallball(s, { press: true }, DT);
    stepWallball(s, { press: false }, DT);
    expect(s.phase).toBe('ready');
    expect(s.lag).toBe(0);
  });
});
