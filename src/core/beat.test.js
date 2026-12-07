import { describe, expect, it } from 'vitest';
import { BEAT_TUNE } from '../data/beats.js';
import { createBurpee, stepBurpee } from './burpee.js';
import { createDeadlift, stepDeadlift } from './deadlift.js';
import { createRowing, stepRowing } from './rowing.js';
import { createThruster, stepThruster } from './thruster.js';
import { createWallball } from './wallball.js';
import {
  beatSide,
  beatWindow,
  createBeat,
  formScore,
  judgeBeat,
  stepBeat,
  takeFatigueMul,
  windowFactors,
} from './beat.js';
import { createStamina, limitsAt, limits } from './stamina.js';

const DT = 1 / 60;
const FRESH = limits(createStamina());

function makeCore(ex, loadRel = 0.5) {
  if (ex === 'deadlift') return createDeadlift({ loadRel });
  if (ex === 'thruster') return createThruster({ loadRel });
  if (ex === 'burpee') return createBurpee();
  return createRowing({ targetM: 5000 });
}
function stepCoreOf(ex, c, out) {
  if (ex === 'deadlift') return stepDeadlift(c, { pull: out.signal, limits: out.limits }, DT);
  if (ex === 'thruster') return stepThruster(c, { press: out.signal, limits: out.limits }, DT);
  if (ex === 'burpee') return stepBurpee(c, { press: out.signal, limits: out.limits }, DT);
  return stepRowing(c, { pull: out.signal, limits: out.limits }, DT);
}

// 막대 위치가 pressAt 이 되면 한 번 톡 누른다(tapSteps 걸음 쥐었다 뗀다). 코어까지 이어서 돌린다.
// follow: 동작이 도는 동안 후속 박(STEP 21-3)을 박 자리에서 정확히 칠지. 기본은 친다(첫 박만 보는 시험은 follow: false).
function drive(ex, { pressAt, sec = 20, lim = FRESH, loadRel = 0.5, tapSteps = 4, follow = true }) {
  const c = makeCore(ex, loadRel);
  const b = createBeat();
  const events = [];
  let tap = 0;
  let pressed = false;
  let noReps = 0;
  let firedKey = '';
  for (let i = 0; i < Math.round(sec / DT); i += 1) {
    let raw = false;
    if (tap > 0) {
      tap -= 1;
      raw = true;
    } else if (b.state === 'bar' && !pressed && b.fill >= pressAt) {
      raw = true;
      tap = tapSteps - 1;
      pressed = true;
    } else if (follow && b.state === 'act' && b.notes[b.ni]) {
      const key = `${b.nth}:${b.ni}`;
      if (key !== firedKey && b.pos >= b.notes[b.ni].at) {
        raw = true;
        tap = tapSteps - 1;
        firedKey = key;
      }
    }
    const out = stepBeat(b, ex, c, raw, lim, DT, { loadRel });
    events.push(...out.events);
    const ev = stepCoreOf(ex, c, out);
    noReps += ev.filter((e) => e === 'noRep').length;
    if (b.state === 'bar' && b.fill < 0.05) pressed = false;
  }
  return { c, b, events, noReps };
}

describe('beat: 창', () => {
  it('완벽 구간은 좋음 구간 안에 있다', () => {
    const w = beatWindow('lift', FRESH, 0.5);
    expect(w.goodStart).toBeLessThan(w.perfectStart);
    expect(w.perfectStart).toBeLessThan(w.perfectEnd);
    expect(w.perfectEnd).toBeLessThan(w.goodEnd);
    expect(w.goodEnd).toBeLessThanOrEqual(1);
  });

  it('지치면 창이 좁아진다', () => {
    const tired = limitsAt(1, 1, false);
    const fresh = beatWindow('lift', FRESH, 0);
    const worn = beatWindow('lift', tired, 0);
    expect(worn.goodEnd - worn.goodStart).toBeLessThan(fresh.goodEnd - fresh.goodStart);
    expect(worn.perfectEnd - worn.perfectStart).toBeLessThan(
      fresh.perfectEnd - fresh.perfectStart,
    );
  });

  it('무거울수록 데드리프트 창이 좁아지고, 로잉은 무게와 상관없다', () => {
    const light = beatWindow('lift', FRESH, 0);
    const heavy = beatWindow('lift', FRESH, 1);
    expect(heavy.perfectEnd - heavy.perfectStart).toBeLessThan(light.perfectEnd - light.perfectStart);
    const rowLight = beatWindow('stroke', FRESH, 0);
    const rowHeavy = beatWindow('stroke', FRESH, 1);
    expect(rowHeavy).toEqual(rowLight);
  });

  it('아무리 지치고 무거워도 창이 남는다', () => {
    const w = beatWindow('lift', limitsAt(1, 1, true), 1);
    expect(w.perfectEnd - w.perfectStart).toBeGreaterThan(0);
    expect(w.goodEnd - w.goodStart).toBeGreaterThan(w.perfectEnd - w.perfectStart);
  });
});

describe('beat: 판정', () => {
  const w = beatWindow('lift', FRESH, 0.5);

  it('완벽 구간은 perfect 이고 가장 빠르다', () => {
    const j = judgeBeat((w.perfectStart + w.perfectEnd) / 2, w);
    expect(j.kind).toBe('perfect');
    expect(j.q).toBe(BEAT_TUNE.q.perfect);
  });

  it('좋음 구간은 바깥으로 갈수록 느려지되 0.92 밑으로 안 간다', () => {
    const inner = judgeBeat(w.perfectStart - 1e-6, w);
    const outer = judgeBeat(w.goodStart + 1e-6, w);
    expect(inner.kind).toBe('good');
    expect(outer.kind).toBe('good');
    expect(inner.q).toBeGreaterThan(outer.q);
    expect(outer.q).toBeGreaterThanOrEqual(BEAT_TUNE.q.goodEdge - 1e-6);
    expect(judgeBeat(w.perfectEnd + 1e-6, w).kind).toBe('good');
  });

  it('좋음 구간 앞은 early(동작 없음), 뒤는 late(느리지만 동작은 나간다)', () => {
    expect(judgeBeat(w.goodStart - 0.01, w)).toEqual({ kind: 'early', q: 0 });
    const late = judgeBeat(Math.min(0.999, w.goodEnd + 0.02), w);
    expect(late.kind).toBe('late');
    expect(late.q).toBe(BEAT_TUNE.q.late);
  });
});

describe('beat: 한 동작', () => {
  it('완벽 구간에서 한 번 누르면 데드리프트가 나가고 렙이 된다(노렙 없음)', () => {
    const { c, events, b, noReps } = drive('deadlift', { pressAt: 0.72, sec: 8 });
    expect(c.reps).toBeGreaterThanOrEqual(1);
    expect(noReps).toBe(0);
    expect(events).toContain('tap');
    expect(b.stats.perfect).toBeGreaterThanOrEqual(1);
  });

  it('막대가 거의 다 찼을 때(late) 눌러도 렙이 된다. 노렙은 없다', () => {
    const { c, noReps, b } = drive('deadlift', { pressAt: 0.97, sec: 12 });
    expect(c.reps).toBeGreaterThanOrEqual(1);
    expect(noReps).toBe(0);
    expect(b.stats.bad).toBeGreaterThanOrEqual(1);
  });

  it('너무 일찍 누르면 동작 없이 막대만 처음으로 돌아간다', () => {
    const c = createDeadlift({ loadRel: 0.5 });
    const b = createBeat();
    stepBeat(b, 'deadlift', c, false, FRESH, DT); // 막대 시작
    for (let i = 0; i < 6; i += 1) stepBeat(b, 'deadlift', c, false, FRESH, DT);
    expect(b.fill).toBeGreaterThan(0);
    const out = stepBeat(b, 'deadlift', c, true, FRESH, DT);
    expect(out.events).toContain('tapEarly');
    expect(out.signal).toBe(false);
    expect(b.fill).toBe(0);
    expect(b.stats.early).toBe(1);
    expect(b.last.kind).toBe('early');
  });

  it('안 누르고 막대가 다 차면 miss 가 쌓이고 막대가 다시 시작한다', () => {
    const c = createDeadlift({ loadRel: 0.5 });
    const b = createBeat();
    const events = [];
    for (let i = 0; i < Math.round(3 / DT); i += 1) {
      events.push(...stepBeat(b, 'deadlift', c, false, FRESH, DT).events);
    }
    expect(events.filter((e) => e === 'tapMiss').length).toBeGreaterThanOrEqual(2);
    expect(b.stats.miss).toBeGreaterThanOrEqual(2);
    expect(c.reps).toBe(0);
  });

  it('연타(4걸음마다 톡)로는 렙을 못 얻는다', () => {
    const c = createDeadlift({ loadRel: 0.5 });
    const b = createBeat();
    for (let i = 0; i < Math.round(20 / DT); i += 1) {
      const out = stepBeat(b, 'deadlift', c, i % 4 === 0, FRESH, DT);
      stepDeadlift(c, { pull: out.signal, limits: out.limits }, DT);
    }
    expect(c.reps).toBe(0);
  });

  it('쥐고만 있어도(스페이스 꾹) 렙을 못 얻는다. 한 번 누른 것으로만 센다', () => {
    const c = createDeadlift({ loadRel: 0.5 });
    const b = createBeat();
    b.prevRaw = true; // 이미 누르고 있던 키는 새 박이 아니다
    for (let i = 0; i < Math.round(20 / DT); i += 1) {
      const out = stepBeat(b, 'deadlift', c, true, FRESH, DT);
      stepDeadlift(c, { pull: out.signal, limits: out.limits }, DT);
    }
    expect(c.reps).toBe(0);
  });

  it('완벽 박자가 늦은 박자보다 같은 시간에 더 많이 한다', () => {
    const perfect = drive('deadlift', { pressAt: 0.72, sec: 60 });
    const late = drive('deadlift', { pressAt: 0.97, sec: 60 });
    expect(perfect.c.reps).toBeGreaterThan(late.c.reps);
  });

  it('무거우면 같은 박자에서도 렙이 줄고, 지치면 더 줄어든다', () => {
    const light = drive('deadlift', { pressAt: 0.72, sec: 60, loadRel: 0.2 });
    const heavy = drive('deadlift', { pressAt: 0.72, sec: 60, loadRel: 0.9 });
    const tired = drive('deadlift', {
      pressAt: 0.72,
      sec: 60,
      loadRel: 0.5,
      lim: limitsAt(0.8, 0.6, false),
    });
    const mid = drive('deadlift', { pressAt: 0.72, sec: 60, loadRel: 0.5 });
    expect(light.c.reps).toBeGreaterThan(heavy.c.reps);
    expect(mid.c.reps).toBeGreaterThan(tired.c.reps);
  });

  it('버피는 두 박(내리기, 점프)이고 로잉은 한 박이다. 모두 노렙이 없다', () => {
    const bp = drive('burpee', { pressAt: 0.72, sec: 30 });
    expect(bp.c.reps).toBeGreaterThanOrEqual(1);
    expect(bp.noReps).toBe(0);
    expect(bp.b.stats.perfect).toBeGreaterThanOrEqual(2);
    const row = drive('rowing', { pressAt: 0.72, sec: 30 });
    expect(row.c.strokes).toBeGreaterThanOrEqual(2);
  });

  it('판정 통계는 기술 점수(formScore)로 읽힌다', () => {
    const { b } = drive('deadlift', { pressAt: 0.72, sec: 20 });
    expect(formScore(b.stats)).toBe(100);
    // 첫 박만 늦게(0.2 점) 치고 후속 박은 전부 놓치면(0 점) 렙당 3~4박 중 첫 박 몫만 남아 6 점이다.
    // v1.3 이전에는 렙당 한 박이라 20 이었다. 후속 박이 생겨 값이 바뀐 것이고 기준을 약하게 한 것이 아니라서 값을 그대로 고정한다.
    const late = drive('deadlift', { pressAt: 0.97, sec: 20, follow: false });
    expect(formScore(late.b.stats)).toBe(6);
  });
});

describe('beat: 박 품질과 피로', () => {
  it('완벽 박은 덜 지치고(1 미만) 늦은 박은 더 지친다(1 초과)', () => {
    const perfect = drive('deadlift', { pressAt: 0.72, sec: 4 });
    const late = drive('deadlift', { pressAt: 0.97, sec: 6, follow: false });
    expect(takeFatigueMul(perfect.b)).toBeLessThan(1);
    expect(takeFatigueMul(late.b)).toBeGreaterThan(1);
  });

  it('쌓인 박의 평균 q 로 배율을 주고 비운다(비면 1)', () => {
    const b = createBeat();
    expect(takeFatigueMul(b)).toBe(1);
    b.pend = { sum: BEAT_TUNE.q.perfect * 2, n: 2 };
    const m = takeFatigueMul(b);
    expect(m).toBeCloseTo(1 - BEAT_TUNE.fatigueSlope * (BEAT_TUNE.q.perfect - 1), 6);
    expect(takeFatigueMul(b)).toBe(1);
  });

  it('배율은 바닥과 천장이 있다', () => {
    const b = createBeat();
    b.pend = { sum: 9, n: 1 };
    expect(takeFatigueMul(b)).toBeGreaterThanOrEqual(0.5);
    b.pend = { sum: 0.01, n: 1 };
    expect(takeFatigueMul(b)).toBeLessThanOrEqual(1.6);
  });
});

describe('beat: 시간 제한이 노렙을 만들지 않는다', () => {
  function actingAtLimit(ex, core, unit) {
    const b = createBeat();
    b.state = 'act';
    b.unit = unit;
    b.q = 1;
    b.actT = 7.995; // 8 초 제한 직전
    b.seen = true;
    return { b, core, ex };
  }

  it('데드리프트가 락아웃에 막 들어선 순간 8 초가 되어도 놓지 않는다', () => {
    const c = createDeadlift({ loadRel: 0.5 });
    c.phase = 'lockout';
    c.progress = 0.99;
    const { b } = actingAtLimit('deadlift', c, 'lift');
    let noReps = 0;
    for (let i = 0; i < 30; i += 1) {
      const out = stepBeat(b, 'deadlift', c, false, FRESH, DT, { loadRel: 0.5 });
      noReps += stepDeadlift(c, { pull: out.signal, limits: out.limits }, DT).filter((e) => e === 'noRep').length;
    }
    expect(noReps).toBe(0);
    expect(c.reps).toBe(1);
  });

  it('버피가 가슴을 내리는 중 8 초가 되어도 놓지 않는다', () => {
    const c = createBurpee();
    c.phase = 'chest';
    c.progress = 0.5;
    const { b } = actingAtLimit('burpee', c, 'down');
    let noReps = 0;
    for (let i = 0; i < 90; i += 1) {
      const out = stepBeat(b, 'burpee', c, false, FRESH, DT);
      noReps += stepBurpee(c, { press: out.signal, limits: out.limits }, DT).filter((e) => e === 'noRep').length;
    }
    expect(noReps).toBe(0);
  });

  // STEP 25 리뷰: 많이 지쳐 바닥나면 스러스터 밀기만 8 초를 넘긴다(lv 0.6, sn 0.3, 바닥남에서 약 8.3 초).
  // 여기서 놓으면 렙이 말없이 사라지므로, 밀기 중에는 시간 제한으로 놓지 않는다.
  it('스러스터가 머리 위로 미는 중 8 초가 되어도 놓지 않는다', () => {
    const c = createThruster({ loadRel: 0.5 });
    c.phase = 'drive';
    c.progress = 0.5;
    const { b } = actingAtLimit('thruster', c, 'thrust');
    const seen = [];
    for (let i = 0; i < 120; i += 1) {
      const out = stepBeat(b, 'thruster', c, false, FRESH, DT, { loadRel: 0.5 });
      seen.push(...stepThruster(c, { press: out.signal, limits: out.limits }, DT));
    }
    expect(seen).not.toContain('noRep');
    expect(c.reps).toBe(1);
  });

  // STEP 25-1: 데드리프트도 바닥나면 들어 올리기만 8 초를 넘긴다(lv 0.6, sn 0.3, 바닥남에서 약 8.7 초).
  // 락아웃 전에 놓으면 렙이 말없이 사라지므로, 들어 올리는 중에도 시간 제한으로 놓지 않는다.
  it('데드리프트가 들어 올리는 중 8 초가 되어도 놓지 않는다', () => {
    const c = createDeadlift({ loadRel: 0.5 });
    c.phase = 'lift';
    c.progress = 0.5;
    const { b } = actingAtLimit('deadlift', c, 'lift');
    const out = stepBeat(b, 'deadlift', c, false, FRESH, DT, { loadRel: 0.5 });
    expect(out.signal).toBe(true);
  });

  // 가장 나쁜 경우(모두 지침, 숨 바닥, 가장 무거움)에도 박을 맞게 치면 렙이 끝까지 된다. 1 렙이 8 초를 크게 넘긴다.
  for (const ex of ['deadlift', 'thruster']) {
    it(`${ex}: 극한 피로와 최대 중량에서도 박만 맞으면 렙이 사라지지 않는다`, () => {
      const { c, noReps } = drive(ex, { pressAt: 0.72, sec: 40, loadRel: 1, lim: limitsAt(1, 1, true) });
      expect(noReps).toBe(0);
      expect(c.reps).toBeGreaterThanOrEqual(1);
    });
  }

  it('월볼이 앉는 중 8 초가 되어도 놓지 않는다(던지기 전에 놓으면 렙이 사라진다)', () => {
    const c = createWallball();
    c.phase = 'squat';
    c.progress = 0.5;
    const { b } = actingAtLimit('wallball', c, 'throw');
    const out = stepBeat(b, 'wallball', c, false, FRESH, DT);
    expect(out.signal).toBe(true);
  });

  it('그래도 끝없이 막히면 아주 긴 시간 뒤에는 놓는다(멈춤 방지)', () => {
    const c = createDeadlift({ loadRel: 0.5 });
    c.phase = 'lockout';
    c.progress = 0.99;
    const { b } = actingAtLimit('deadlift', c, 'lift');
    b.actT = 100;
    const out = stepBeat(b, 'deadlift', c, false, FRESH, DT, { loadRel: 0.5 });
    expect(out.signal).toBe(false);
  });
});

// STEP 23: 화면이 「왜 그 판정인가」를 말하려고 읽는 값. 점수와 판정에는 영향이 없다.
describe('판정의 쪽과 자리(HUD 가 이유를 말하는 데 쓴다)', () => {
  const WIN = beatWindow('lift', FRESH, 0, 0);

  it('beatSide: 완벽 구간보다 일렀으면 -1, 안이면 0, 늦었으면 1', () => {
    expect(beatSide(WIN.perfectStart - 0.01, WIN)).toBe(-1);
    expect(beatSide((WIN.perfectStart + WIN.perfectEnd) / 2, WIN)).toBe(0);
    expect(beatSide(WIN.perfectEnd + 0.01, WIN)).toBe(1);
  });

  it('windowFactors: 온전하고 가벼우면 둘 다 1, 지치면 fatigue 가, 무거우면 weight 가 줄어든다', () => {
    expect(windowFactors('lift', FRESH, 0)).toEqual({ fatigue: 1, weight: 1 });
    expect(windowFactors('lift', limitsAt(0.8, 0.5), 0).fatigue).toBeLessThan(1);
    expect(windowFactors('lift', FRESH, 1).weight).toBeCloseTo(1 - BEAT_TUNE.weightNarrow, 9);
    // 무게에 안 흔들리는 단위(버피 내리기)는 무거워도 weight 가 1 이다
    expect(windowFactors('down', FRESH, 1).weight).toBe(1);
  });

  it('beatWindow 는 windowFactors 로 만든 폭과 같다(두 곳이 어긋나지 않는다)', () => {
    const lim = limitsAt(0.6, 0.4);
    const f = windowFactors('lift', lim, 0.7);
    const w = beatWindow('lift', lim, 0.7, 0);
    const base = beatWindow('lift', FRESH, 0, 0);
    const k = f.fatigue * f.weight;
    expect(w.perfectEnd - w.perfectStart).toBeCloseTo(
      Math.max(2 * BEAT_TUNE.minHalf, (base.perfectEnd - base.perfectStart) * k),
      9,
    );
  });

  it('너무 일찍 누르면 last 는 early, 일찍(-1), 첫 박(bar)이다', () => {
    const c = createDeadlift({ loadRel: 0.5 });
    const b = createBeat();
    stepBeat(b, 'deadlift', c, false, FRESH, DT);
    for (let i = 0; i < 6; i += 1) stepBeat(b, 'deadlift', c, false, FRESH, DT);
    stepBeat(b, 'deadlift', c, true, FRESH, DT);
    expect(b.last).toMatchObject({ kind: 'early', side: -1, where: 'bar' });
  });

  it('안 눌러서 막대가 다 차면 last 는 miss, 늦음(1), 첫 박(bar)이다', () => {
    const c = createDeadlift({ loadRel: 0.5 });
    const b = createBeat();
    for (let i = 0; i < Math.round(3 / DT) && b.stats.miss === 0; i += 1) {
      stepBeat(b, 'deadlift', c, false, FRESH, DT);
    }
    expect(b.last).toMatchObject({ kind: 'miss', side: 1, where: 'bar' });
  });

  it('첫 박을 친 판정은 위치에 맞는 side 와 bar 를 남긴다', () => {
    for (const [at, side] of [
      [0.5, -1], // 좋음 구간의 일찍 쪽
      [0.72, 0], // 완벽 구간 가운데
      [0.9, 1], // 완벽 구간 뒤쪽
    ]) {
      const c = createDeadlift({ loadRel: 0.5 });
      const b = createBeat();
      stepBeat(b, 'deadlift', c, false, FRESH, DT);
      while (b.fill < at) stepBeat(b, 'deadlift', c, false, FRESH, DT);
      stepBeat(b, 'deadlift', c, true, FRESH, DT);
      expect(b.last.where, `at ${at}`).toBe('bar');
      expect(b.last.side, `at ${at}`).toBe(side);
    }
  });

  it('후속 박을 못 치면 last 는 miss, follow 다', () => {
    const c = createDeadlift({ loadRel: 0.5 });
    const b = createBeat();
    stepBeat(b, 'deadlift', c, false, FRESH, DT);
    while (b.fill < 0.72) stepBeat(b, 'deadlift', c, false, FRESH, DT);
    stepBeat(b, 'deadlift', c, true, FRESH, DT); // 첫 박
    for (let i = 0; i < 2000 && b.stats.miss === 0; i += 1) {
      const out = stepBeat(b, 'deadlift', c, false, FRESH, DT);
      stepDeadlift(c, { pull: out.signal, limits: out.limits }, DT);
    }
    expect(b.last).toMatchObject({ kind: 'miss', where: 'follow' });
  });
});
