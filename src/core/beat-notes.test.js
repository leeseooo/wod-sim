import { describe, expect, it } from 'vitest';
import { BEAT_TUNE, BEAT_UNITS } from '../data/beats.js';
import { createBurpee, stepBurpee } from './burpee.js';
import { createDeadlift, stepDeadlift } from './deadlift.js';
import { createRowing, stepRowing } from './rowing.js';
import {
  actionPos,
  comboBonus,
  createBeat,
  followWindow,
  notePattern,
  stepBeat,
  takeFatigueMul,
} from './beat.js';
import { createStamina, limitsAt, limits } from './stamina.js';

// STEP 21-3: 한 동작을 여러 박으로 만든다. 첫 박은 막대(시간)로 동작을 시작하고, 동작이 도는 동안 진행률 위의 후속 박을 친다.
// 실패는 늦음과 같은 배율(0.85)일 뿐이고 노렙은 없다. 콤보와 숙련은 속도의 보너스다.

const DT = 1 / 60;
const FRESH = limits(createStamina());

function makeCore(ex, loadRel = 0.5) {
  if (ex === 'deadlift') return createDeadlift({ loadRel });
  if (ex === 'burpee') return createBurpee();
  return createRowing({ targetM: 5000 });
}
function stepCoreOf(ex, c, out) {
  if (ex === 'deadlift') return stepDeadlift(c, { pull: out.signal, limits: out.limits }, DT);
  if (ex === 'burpee') return stepBurpee(c, { press: out.signal, limits: out.limits }, DT);
  return stepRowing(c, { pull: out.signal, limits: out.limits }, DT);
}

// first: 첫 박을 칠 막대 위치. follow: 'perfect'(박 한가운데) | 'none'(안 침) | 'early'(창 앞) | 'mash'(4걸음마다)
function drive(
  ex,
  { first = 0.72, follow = 'perfect', sec = 12, lim = FRESH, loadRel = 0.5, skill = 0, combo0 = 0 } = {},
) {
  const c = makeCore(ex, loadRel);
  const b = createBeat();
  b.combo = combo0;
  const events = [];
  const kinds = [];
  const noteKinds = []; // 후속 박(tapNote)만
  let tap = 0;
  let pressedBar = false;
  let firedNote = -1;
  let noReps = 0;
  let lastNth = -1;
  for (let i = 0; i < Math.round(sec / DT); i += 1) {
    let raw = false;
    if (tap > 0) {
      tap -= 1;
      raw = true;
    } else if (b.state === 'bar' && !pressedBar && b.fill >= first) {
      raw = true;
      tap = 3;
      pressedBar = true;
    } else if (b.state === 'act' && follow !== 'none') {
      const n = b.notes[b.ni];
      if (follow === 'mash') {
        raw = i % 4 === 0;
      } else if (n && firedNote !== b.ni + b.nth * 100) {
        const w = followWindow(n.at, b.unit, FRESH, loadRel, skill);
        const target = follow === 'early' ? w.goodStart - 0.05 : n.at;
        if (b.pos >= target) {
          raw = true;
          tap = 3;
          firedNote = b.ni + b.nth * 100;
        }
      }
    }
    const out = stepBeat(b, ex, c, raw, lim, DT, { loadRel, skill });
    for (const e of out.events) {
      events.push(e);
      if (e === 'tap' || e === 'tapNote' || e === 'tapMiss') kinds.push(b.last.kind);
      if (e === 'tapNote') noteKinds.push(b.last.kind);
    }
    const ev = stepCoreOf(ex, c, out);
    noReps += ev.filter((e) => e === 'noRep').length;
    if (b.state === 'bar' && b.fill < 0.05) pressedBar = false;
    lastNth = b.nth;
  }
  return { c, b, events, kinds, noteKinds, noReps, lastNth };
}

describe('beat 후속 박: 패턴', () => {
  it('운동 단위마다 후속 박 패턴이 있고, 입력 횟수가 운동마다 다르다', () => {
    const counts = new Set(
      ['lift', 'down', 'jump', 'stroke'].map((u) => 1 + notePattern(u, 0).length),
    );
    expect(counts.size).toBeGreaterThan(1); // 모든 운동이 같은 횟수가 아니다
    expect(notePattern('lift', 0).length).toBeGreaterThanOrEqual(2); // 데드리프트는 한 렙에 3박 이상
    for (const u of Object.keys(BEAT_UNITS)) {
      const p = notePattern(u, 0);
      for (const at of p) {
        expect(at).toBeGreaterThan(0);
        expect(at).toBeLessThanOrEqual(1);
      }
      expect([...p].sort((a, b) => a - b)).toEqual(p); // 앞에서 뒤로
    }
  });

  it('데드리프트와 로잉은 반복마다 패턴이 번갈아 간다(같은 박자만 반복하지 않는다)', () => {
    expect(notePattern('lift', 0)).not.toEqual(notePattern('lift', 1));
    expect(notePattern('stroke', 0)).not.toEqual(notePattern('stroke', 1));
    expect(notePattern('lift', 0)).toEqual(notePattern('lift', 2)); // 번갈아 돌아온다
  });

  it('동작 위치는 코어 상태에서 0..1 로 단조롭게 나온다(데드리프트)', () => {
    expect(actionPos('lift', { phase: 'ready', progress: 0 })).toBe(0);
    expect(actionPos('lift', { phase: 'lift', progress: 0.4 })).toBeCloseTo(0.4, 6);
    expect(actionPos('lift', { phase: 'lockout', progress: 1 })).toBe(1);
  });

  it('버피 내리기는 손 짚기, 뻗기, 가슴 순으로 0..1 을 채운다', () => {
    const a = actionPos('down', { phase: 'squat', progress: 1 });
    const b = actionPos('down', { phase: 'plank', progress: 1 });
    const c = actionPos('down', { phase: 'chest', progress: 0.5 });
    const d = actionPos('down', { phase: 'chest', progress: 1 });
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
    expect(c).toBeLessThan(d);
    expect(d).toBeCloseTo(1, 6);
  });
});

describe('beat 후속 박: 창', () => {
  it('후속 박 창은 완벽이 좋음 안에 있고 박 위치가 가운데다', () => {
    const w = followWindow(0.5, 'lift', FRESH, 0, 0);
    expect(w.center).toBe(0.5);
    expect(w.goodStart).toBeLessThan(w.perfectStart);
    expect(w.perfectEnd).toBeLessThan(w.goodEnd);
  });

  it('지치면, 무거우면 좁아진다(데드리프트)', () => {
    const base = followWindow(0.5, 'lift', FRESH, 0, 0);
    const tired = followWindow(0.5, 'lift', limitsAt(1, 1, false), 0, 0);
    const heavy = followWindow(0.5, 'lift', FRESH, 1, 0);
    const width = (w) => w.perfectEnd - w.perfectStart;
    expect(width(tired)).toBeLessThan(width(base));
    expect(width(heavy)).toBeLessThan(width(base));
  });

  it('숙련이 높으면 창이 넓다', () => {
    const novice = followWindow(0.5, 'lift', FRESH, 0.5, 0);
    const adept = followWindow(0.5, 'lift', FRESH, 0.5, 1);
    expect(adept.perfectEnd - adept.perfectStart).toBeGreaterThan(novice.perfectEnd - novice.perfectStart);
  });
});

describe('beat 후속 박: 콤보', () => {
  it('콤보 보너스는 쌓일수록 크고 상한이 있다', () => {
    expect(comboBonus(0, 0)).toBe(1);
    expect(comboBonus(5, 0)).toBeGreaterThan(comboBonus(1, 0));
    expect(comboBonus(500, 0)).toBeCloseTo(1 + BEAT_TUNE.combo.max, 6);
  });

  it('숙련이 높으면 콤보 보너스의 상한이 더 높다', () => {
    expect(comboBonus(500, 1)).toBeCloseTo(1 + BEAT_TUNE.combo.max + BEAT_TUNE.combo.skillMax, 6);
    expect(comboBonus(500, 1)).toBeGreaterThan(comboBonus(500, 0));
  });
});

describe('beat 후속 박: 한 렙', () => {
  it('첫 박을 치고 동작이 시작되면 후속 박이 줄을 선다', () => {
    const { b } = drive('deadlift', { follow: 'none', sec: 1.5 });
    expect(b.notes.length).toBe(notePattern('lift', 0).length);
    expect(b.nth).toBeGreaterThanOrEqual(1);
  });

  it('후속 박을 모두 한가운데에 치면 전부 perfect 이고 콤보가 쌓인다', () => {
    const { kinds, b, noReps, c } = drive('deadlift', { sec: 10 });
    expect(c.reps).toBeGreaterThanOrEqual(2);
    expect(noReps).toBe(0);
    expect(kinds.every((k) => k === 'perfect')).toBe(true);
    expect(kinds.length).toBeGreaterThanOrEqual(5); // 렙마다 3~4 박
    expect(b.combo).toBeGreaterThanOrEqual(5);
    expect(b.stats.miss).toBe(0);
  });

  it('후속 박을 하나도 안 쳐도 렙은 나고 노렙은 없다. 못 친 박은 놓침으로 센다', () => {
    const { c, noReps, b, kinds } = drive('deadlift', { follow: 'none', sec: 12 });
    expect(c.reps).toBeGreaterThanOrEqual(1);
    expect(noReps).toBe(0);
    expect(b.stats.miss).toBeGreaterThanOrEqual(2);
    expect(kinds.filter((k) => k === 'miss').length).toBe(b.stats.miss);
    expect(b.combo).toBe(0);
  });

  it('후속 박을 못 치면 그 렙이 더 지친다(평균 박 품질이 낮아 피로 배율이 커진다)', () => {
    const perfect = drive('deadlift', { follow: 'perfect', sec: 5 });
    const none = drive('deadlift', { follow: 'none', sec: 5 });
    expect(takeFatigueMul(none.b)).toBeGreaterThan(takeFatigueMul(perfect.b));
  });

  it('후속 박을 창보다 일찍 치면 그 박은 early 로 실패한다. 렙은 난다', () => {
    const { kinds, c, noReps } = drive('deadlift', { follow: 'early', sec: 10 });
    expect(kinds.includes('early')).toBe(true);
    expect(c.reps).toBeGreaterThanOrEqual(1);
    expect(noReps).toBe(0);
  });

  it('첫 박 뒤에 연타(4걸음마다)해도 후속 박을 얻지 못한다(콤보가 안 쌓인다)', () => {
    const { noteKinds } = drive('deadlift', { follow: 'mash', sec: 10 });
    expect(noteKinds.length).toBeGreaterThan(0);
    expect(noteKinds.every((k) => k === 'early')).toBe(true);
  });

  it('콤보가 쌓인 렙은 같은 완벽 박에서도 더 빠르다', () => {
    const run = (combo) => {
      const c = createDeadlift({ loadRel: 0.5 });
      const b = createBeat();
      b.combo = combo;
      // 첫 박 한가운데에서 시작
      let t = 0;
      let tap = 0;
      let pressed = false;
      for (let i = 0; i < 600 && c.phase !== 'lockout'; i += 1) {
        let raw = false;
        if (tap > 0) {
          tap -= 1;
          raw = true;
        } else if (b.state === 'bar' && !pressed && b.fill >= 0.72) {
          raw = true;
          tap = 3;
          pressed = true;
        }
        const out = stepBeat(b, 'deadlift', c, raw, FRESH, DT);
        stepDeadlift(c, { pull: out.signal, limits: out.limits }, DT);
        if (c.phase === 'lift' || c.phase === 'lockout') t += DT;
      }
      return t;
    };
    expect(run(20)).toBeLessThan(run(0));
  });

  it('실패(early, late, miss)는 콤보를 끊고, perfect 와 good 은 잇는다', () => {
    // 콤보 7 에서 시작해 첫 박은 perfect 라 8 이 되고, 후속 박을 못 치면 끊긴다(두 번째 렙의 첫 박이 오기 전)
    const none = drive('deadlift', { follow: 'none', sec: 2.8, combo0: 7 });
    expect(none.b.comboBest).toBe(8);
    expect(none.b.combo).toBe(0);
    // 이어 치면 계속 쌓인다
    const keep = drive('deadlift', { follow: 'perfect', sec: 2.8, combo0: 7 });
    expect(keep.b.combo).toBeGreaterThan(8);
  });

  it('동작이 끝난 뒤 늦게 눌러도 다음 막대를 일찍 눌렀다는 벌(멈춤)이 없다', () => {
    const c = createDeadlift({ loadRel: 0.5 });
    const b = createBeat();
    let tap = 0;
    let pressed = false;
    let ended = false;
    let lateTapped = false;
    for (let i = 0; i < 600; i += 1) {
      let raw = false;
      if (tap > 0) {
        tap -= 1;
        raw = true;
      } else if (b.state === 'bar' && !pressed && b.fill >= 0.72) {
        raw = true;
        tap = 3;
        pressed = true;
      } else if (c.phase === 'lower' && !lateTapped) {
        // 렙이 난 직후(동작은 이미 끝났다)에 톡
        raw = true;
        lateTapped = true;
      }
      const out = stepBeat(b, 'deadlift', c, raw, FRESH, DT);
      stepDeadlift(c, { pull: out.signal, limits: out.limits }, DT);
      if (c.reps >= 1) ended = true;
      if (ended && lateTapped) break;
    }
    expect(b.stats.early).toBe(0);
    expect(b.state).not.toBe('wait');
  });
});

describe('beat 후속 박: 세 운동 모두', () => {
  for (const ex of ['burpee', 'rowing']) {
    it(`${ex}: 후속 박을 쳐도 안 쳐도 동작은 끝까지 가고 노렙이 없다`, () => {
      const hit = drive(ex, { follow: 'perfect', sec: 16, loadRel: 0 });
      const skip = drive(ex, { follow: 'none', sec: 16, loadRel: 0 });
      expect(hit.noReps).toBe(0);
      expect(skip.noReps).toBe(0);
      expect(hit.kinds.filter((k) => k === 'perfect').length).toBeGreaterThan(
        skip.kinds.filter((k) => k === 'perfect').length,
      );
      expect(skip.b.stats.miss).toBeGreaterThan(0);
    });
  }
});
