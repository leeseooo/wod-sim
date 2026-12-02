import { describe, expect, it } from 'vitest';
import { createA2, eventView, stepA2, TUNE } from './a2.js';
import { createStamina, limits, TUNE as STAMINA } from './stamina.js';
import { createWod, setWodMode, startPractice, startWod, stepWod } from './wod.js';

const DT = 1 / 60;

// 판 도중(연습 아님)의 입력을 만든다. st 는 마음대로 고친다.
function rig({ ex = 'deadlift', practice = false, st = createStamina() } = {}) {
  const s = createA2();
  const ctx = { s, ex, practice, st, t: 0, starts: [], log: [] };
  ctx.step = (o = {}, dt = DT) => {
    const lim = limits(ctx.st);
    const out = stepA2(
      s,
      ctx.ex,
      null,
      {
        raw: o.raw ?? true,
        keys: o.keys ?? [],
        held: o.held ?? [],
        st: ctx.st,
        practice: ctx.practice,
      },
      lim,
      dt,
    );
    ctx.t += dt;
    for (const e of out.events) {
      ctx.log.push({ t: ctx.t, name: e });
      if (e === 'GRIP' || e === 'BREATHE') ctx.starts.push({ t: ctx.t, name: e });
    }
    ctx.lim = lim;
    return out;
  };
  // 조건이 될 때까지(최대 maxSec) 이벤트를 안 건드리고 지나간다
  ctx.until = (pred, maxSec = 60, dt = DT) => {
    for (let t = 0; t < maxSec; t += dt) {
      const out = ctx.step({}, dt);
      if (pred(out)) return out;
    }
    return null;
  };
  // 다음 이벤트가 뜰 때까지
  ctx.untilStart = (maxSec = 60, dt = DT) =>
    ctx.until((o) => o.events.some((e) => e === 'GRIP' || e === 'BREATHE'), maxSec, dt);
  return ctx;
}

const tired = (st, { grip = 0.3, W = 0.45 } = {}) => {
  st.fatigue.grip = grip;
  st.W = STAMINA.wMax * W;
  return st;
};

describe('a2: 이벤트가 뜨는 조건', () => {
  it('체력이 가득하면 아무 이벤트도 뜨지 않는다', () => {
    const c = rig({ ex: 'burpee' });
    expect(c.until((o) => o.events.length > 0, 200)).toBeNull();
  });

  it('손 피로가 높으면 데드리프트에서 GRIP 이 뜬다', () => {
    const c = rig({ ex: 'deadlift', st: tired(createStamina(), { grip: 0.3, W: 1 }) });
    const out = c.untilStart();
    expect(out.events).toEqual(['GRIP']);
  });

  it('손 피로가 낮으면 데드리프트에서도 GRIP 이 안 뜬다', () => {
    const c = rig({ ex: 'deadlift', st: tired(createStamina(), { grip: 0.05, W: 1 }) });
    expect(c.untilStart(120)).toBeNull();
  });

  it('손 피로가 높아도 버피와 로잉에서는 GRIP 이 안 뜬다', () => {
    for (const ex of ['burpee', 'rowing']) {
      const c = rig({ ex, st: tired(createStamina(), { grip: 0.9, W: 1 }) });
      expect(c.untilStart(120)).toBeNull();
    }
  });

  it('체력이 낮으면 버피와 로잉에서 BREATHE 가 뜬다', () => {
    for (const ex of ['burpee', 'rowing']) {
      const c = rig({ ex, st: tired(createStamina(), { grip: 0, W: 0.4 }) });
      expect(c.untilStart().events).toEqual(['BREATHE']);
    }
  });

  it('바닥나면(depleted) W 가 많아 보여도 BREATHE 가 뜬다', () => {
    const st = createStamina();
    st.depleted = true;
    const c = rig({ ex: 'rowing', st });
    expect(c.untilStart().events).toEqual(['BREATHE']);
  });

  it('첫 이벤트는 판이 시작하고 15초 안에는 뜨지 않는다', () => {
    const c = rig({ ex: 'burpee', st: tired(createStamina(), { grip: 1, W: 0 }) });
    c.untilStart();
    expect(c.starts[0].t).toBeGreaterThanOrEqual(15 - 1e-6);
  });

  it('이벤트 사이는 늘 15초 이상이고 피로가 높을수록 자주 뜬다', () => {
    const gaps = (W) => {
      const c = rig({ ex: 'rowing', st: tired(createStamina(), { grip: 0, W }) });
      for (let t = 0; t < 400; t += DT) c.step({ held: [] }); // 처리 없이 시간 초과로 끝나게 둔다
      const ends = c.log.filter((e) => e.name === 'GASP' || e.name === 'CALM').map((e) => e.t);
      const starts = c.starts.map((e) => e.t);
      return starts.slice(1).map((t, i) => t - ends[i]);
    };
    const mild = gaps(0.55);
    const heavy = gaps(0.02);
    for (const g of [...mild, ...heavy]) expect(g).toBeGreaterThanOrEqual(15 - 0.05);
    expect(mild.length).toBeGreaterThan(5);
    expect(heavy.length).toBeGreaterThan(mild.length);
    expect(Math.min(...mild)).toBeGreaterThan(Math.min(...heavy));
  });
});

describe('a2: 연습', () => {
  it('체력이 가득이어도 약 8초 간격으로 GRIP 과 BREATHE 가 번갈아 뜬다', () => {
    const c = rig({ ex: 'deadlift', practice: true });
    for (let t = 0; t < 60; t += DT) c.step();
    const names = c.log.map((e) => e.name);
    expect(names.slice(0, 6)).toEqual(['GRIP', 'SLIP', 'BREATHE', 'GASP', 'GRIP', 'SLIP']);
    const starts = c.starts.map((e) => e.t);
    expect(starts[0]).toBeCloseTo(TUNE.practiceFirstSec, 1);
    // 끝난 뒤 8초 만에 다음 이벤트
    const ends = c.log.filter((e) => e.name === 'SLIP' || e.name === 'GASP').map((e) => e.t);
    expect(starts[1] - ends[0]).toBeCloseTo(TUNE.practiceGapSec, 1);
    expect(starts[2] - ends[1]).toBeCloseTo(TUNE.practiceGapSec, 1);
  });

  it('연습에서는 운동이 무엇이든 번갈아 뜬다', () => {
    const c = rig({ ex: 'rowing', practice: true });
    for (let t = 0; t < 30; t += DT) c.step();
    expect(c.starts.map((e) => e.name).slice(0, 3)).toEqual(['GRIP', 'BREATHE', 'GRIP']);
  });
});

describe('a2: GRIP(G 연타)', () => {
  const start = () => {
    const c = rig({ ex: 'deadlift', practice: true });
    expect(c.untilStart().events).toEqual(['GRIP']);
    return c;
  };
  // 이벤트가 뜬 뒤 n 번을 interval 간격으로 누르고, 끝날 때까지 돈다. 돌려주는 값은 결과 사건 이름
  const tap = (c, n, interval, firstAt = 0.1, maxSec = 3) => {
    const at = Array.from({ length: n }, (_, i) => firstAt + i * interval);
    let k = 0;
    for (let t = 0; t < maxSec; t += DT) {
      const keys = [];
      while (k < at.length && at[k] <= t + 1e-9) {
        keys.push('KeyG');
        k += 1;
      }
      const out = c.step({ keys });
      const r = out.events.find((e) => e === 'SAVE' || e === 'SLIP');
      if (r) return { r, t: t + DT };
    }
    return { r: null };
  };

  it('제한 시간 안에 N 번 누르면 SAVE', () => {
    const c = start();
    const { r, t } = tap(c, TUNE.grip.need, 0.12);
    expect(r).toBe('SAVE');
    expect(t).toBeLessThan(TUNE.grip.limitSec);
  });

  it('N-1 번만 누르면 제한 시간이 끝나는 순간 SLIP', () => {
    const c = start();
    const { r, t } = tap(c, TUNE.grip.need - 1, 0.1);
    expect(r).toBe('SLIP');
    expect(t).toBeCloseTo(TUNE.grip.limitSec, 1);
  });

  it('제한 시간이 지난 뒤에 누른 것은 세지 않는다', () => {
    const c = start();
    // 마지막 한 번만 1.6 초에 누른다: 먼저 N-1 번을 0.9 초 안에, 늦은 한 번은 이미 SLIP 이후
    const at = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 1.6];
    let res = null;
    for (let t = 0; t < 2 && !res; t += DT) {
      const keys = at.filter((a) => a > t - 1e-9 && a <= t + DT - 1e-9).map(() => 'KeyG');
      const out = c.step({ keys });
      res = out.events.find((e) => e === 'SAVE' || e === 'SLIP') ?? null;
    }
    expect(res).toBe('SLIP');
  });

  it('G 가 아닌 키와 H 는 세지 않는다', () => {
    const c = start();
    let res = null;
    for (let t = 0; t < 2 && !res; t += DT) {
      const out = c.step({ keys: ['KeyH', 'ArrowUp', 'KeyH'], held: ['KeyH'] });
      res = out.events.find((e) => e === 'SAVE' || e === 'SLIP') ?? null;
    }
    expect(res).toBe('SLIP');
  });

  it('진행 정보(eventView)가 누른 횟수를 보여 준다', () => {
    const c = start();
    c.step({ keys: ['KeyG', 'KeyG'] });
    const v = eventView(c.s);
    expect(v).toMatchObject({ kind: 'grip', n: 2, need: TUNE.grip.need });
    expect(v.progress).toBeCloseTo(2 / TUNE.grip.need);
    expect(v.left).toBeGreaterThan(0.9);
  });
});

describe('a2: BREATHE(H 꾹)', () => {
  const start = () => {
    const c = rig({ ex: 'rowing', practice: true });
    c.untilStart(); // GRIP
    c.until((o) => o.events.includes('SLIP'));
    expect(c.untilStart(20).events).toEqual(['BREATHE']);
    return c;
  };
  const holdFor = (c, sec, { startAt = 0, maxSec = 4 } = {}) => {
    for (let t = 0; t < maxSec; t += DT) {
      const down = t >= startAt - 1e-9 && t < startAt + sec - 1e-9;
      const out = c.step({ held: down ? ['KeyH'] : [] });
      const r = out.events.find((e) => e === 'CALM' || e === 'GASP');
      if (r) return { r, t: t + DT };
    }
    return { r: null };
  };

  it('H 를 0.8 초 꾹 누르면 CALM', () => {
    const c = start();
    const { r, t } = holdFor(c, 1.2, { startAt: 0.2 });
    expect(r).toBe('CALM');
    expect(t).toBeCloseTo(0.2 + TUNE.breathe.holdSec, 1);
  });

  it('0.8 초가 되기 전에 떼면 바로 GASP', () => {
    const c = start();
    const { r, t } = holdFor(c, 0.5, { startAt: 0.1 });
    expect(r).toBe('GASP');
    expect(t).toBeLessThan(0.8);
  });

  it('눌러 보지 않으면 제한 시간이 끝날 때 GASP', () => {
    const c = start();
    const { r, t } = holdFor(c, 0);
    expect(r).toBe('GASP');
    expect(t).toBeCloseTo(TUNE.breathe.limitSec, 1);
  });

  it('제한 시간 끝에 겨우 누르기 시작하면 모자라서 GASP', () => {
    const c = start();
    const { r } = holdFor(c, 2, { startAt: TUNE.breathe.limitSec - 0.3 });
    expect(r).toBe('GASP');
  });

  it('이벤트가 뜨기 전부터 눌러 둔 H 는 떼었다 다시 눌러야 센다', () => {
    const c = start();
    let res = null;
    for (let t = 0; t < 3 && !res; t += DT) {
      const out = c.step({ held: ['KeyH'] }); // 계속 누르고만 있다
      res = out.events.find((e) => e === 'CALM' || e === 'GASP') ?? null;
    }
    expect(res).toBe('GASP');
    // 떼었다 누르면 성공
    const r = holdFor(start(), 1.2, { startAt: 0.3 });
    expect(r.r).toBe('CALM');
  });

  it('진행 정보(eventView)가 누른 시간을 보여 준다', () => {
    const c = start();
    for (let i = 0; i < 6; i += 1) c.step({ held: [] });
    for (let i = 0; i < 24; i += 1) c.step({ held: ['KeyH'] });
    const v = eventView(c.s);
    expect(v.kind).toBe('breathe');
    expect(v.progress).toBeCloseTo((24 * DT) / TUNE.breathe.holdSec, 1);
  });
});

describe('a2: 겹침, 스페이스, 결정성', () => {
  it('이벤트가 떠 있는 동안 다른 이벤트가 뜨지 않는다(시작과 결과가 번갈아 나온다)', () => {
    const st = tired(createStamina(), { grip: 0.6, W: 0.1 });
    const c = rig({ ex: 'deadlift', st });
    for (let t = 0; t < 300; t += DT) c.step();
    const names = c.log.map((e) => e.name);
    expect(names.length).toBeGreaterThan(10);
    names.forEach((n, i) => {
      const isStart = n === 'GRIP' || n === 'BREATHE';
      expect(isStart).toBe(i % 2 === 0);
    });
  });

  it('스페이스를 떼도 이벤트는 진행되고 signal 만 false 다', () => {
    const c = rig({ ex: 'deadlift', practice: true });
    c.untilStart();
    let out = null;
    for (let i = 0; i < 3; i += 1) out = c.step({ raw: false, keys: ['KeyG'] });
    expect(out.signal).toBe(false);
    expect(eventView(c.s).n).toBe(3);
    // 스페이스를 누르면 signal 은 true, 다시 떼도 이벤트는 그대로 이어져 결과가 난다
    expect(c.step({ raw: true }).signal).toBe(true);
    for (let i = 0; i < TUNE.grip.need - 3; i += 1) out = c.step({ raw: false, keys: ['KeyG'] });
    expect(out.events).toEqual(['SAVE']);
    expect(out.signal).toBe(false);
  });

  it('같은 입력이면 같은 결과다', () => {
    const run = () => {
      const c = rig({ ex: 'rowing', st: tired(createStamina(), { grip: 0, W: 0.3 }) });
      const rec = [];
      for (let i = 0; i < 60 * 90; i += 1) {
        const out = c.step({ held: i % 200 < 70 ? ['KeyH'] : [] });
        rec.push(out.events.join(','), out.powerMul, out.fatigueMul, out.limits.speedMul);
      }
      return rec;
    };
    expect(run()).toEqual(run());
  });

  it('Math.random 을 부르지 않는다', () => {
    const real = Math.random;
    Math.random = () => {
      throw new Error('Math.random 금지');
    };
    try {
      const c = rig({ ex: 'rowing', practice: true });
      for (let i = 0; i < 60 * 30; i += 1) c.step();
    } finally {
      Math.random = real;
    }
  });
});

describe('a2: 프레임을 나눠도 같은 결과', () => {
  // 이벤트가 뜬 시각을 기준으로 정해진 때에 키를 누르는 사람. 같은 시나리오를 dt 만 바꿔 돌린다.
  function scenario(dt) {
    const c = rig({ ex: 'rowing', practice: true });
    let origin = null;
    let name = null;
    let gTaps = 0;
    const seq = [];
    for (let i = 0; i * dt < 70; i += 1) {
      const t = i * dt;
      const keys = [];
      const held = [];
      if (origin !== null) {
        const rel = t - origin;
        if (name === 'GRIP') {
          // 0.31 초부터 0.13 초마다 8 번: 첫 키가 걸음 경계에서 멀다
          while (gTaps < 8 && rel >= 0.31 + gTaps * 0.13) {
            keys.push('KeyG');
            gTaps += 1;
          }
        } else if (rel >= 0.33 && rel < 1.43) held.push('KeyH');
      }
      const out = c.step({ keys, held }, dt);
      for (const e of out.events) {
        seq.push(e);
        if (e === 'GRIP' || e === 'BREATHE') {
          origin = t + dt;
          name = e;
          gTaps = 0;
        }
      }
    }
    return { seq, stats: { ...c.s.stats } };
  }

  it('dt 1/30, 1/60, 1/120 모두 같은 사건 순서와 결과 수를 낸다', () => {
    const a = scenario(1 / 30);
    const b = scenario(1 / 60);
    const d = scenario(1 / 120);
    expect(a.seq.length).toBeGreaterThan(8);
    expect(a.seq).toEqual(b.seq);
    expect(d.seq).toEqual(b.seq);
    expect(a.stats).toEqual(b.stats);
    expect(a.stats.SAVE).toBeGreaterThan(0);
    expect(a.stats.CALM).toBeGreaterThan(0);
  });
});

describe('a2: 결과가 limits, powerMul, fatigueMul 에 반영된다', () => {
  // 연습에서 GRIP 을 SAVE 나 SLIP 으로 끝낸다
  const gripResult = (ok) => {
    const c = rig({ ex: 'deadlift', practice: true });
    c.untilStart();
    for (let i = 0; i < 90 && !c.log.some((e) => e.name === 'SAVE' || e.name === 'SLIP'); i += 1) {
      c.step({ keys: ok && i < 7 ? ['KeyG'] : [] });
    }
    return c;
  };
  const breatheResult = (ok) => {
    const c = rig({ ex: 'rowing', practice: true });
    c.untilStart();
    c.until((o) => o.events.includes('SLIP'));
    c.untilStart(20);
    for (let i = 0; i < 400 && !c.log.some((e) => e.name === 'CALM' || e.name === 'GASP'); i += 1) {
      c.step({ held: ok && i > 6 ? ['KeyH'] : [] });
    }
    return c;
  };

  it('위기 중(처리 전)에는 약간 힘들다', () => {
    const c = rig({ ex: 'deadlift', practice: true });
    c.untilStart();
    const out = c.step();
    expect(out.limits.speedMul).toBeCloseTo(c.lim.speedMul * TUNE.crisis.GRIP.speed);
    expect(out.limits.minTimeMul).toBeGreaterThan(c.lim.minTimeMul);
  });

  it('SAVE: 잠깐 가속하고 기간이 끝나면 돌아온다', () => {
    const c = gripResult(true);
    const out = c.step();
    expect(out.limits.speedMul).toBeCloseTo(c.lim.speedMul * TUNE.fx.SAVE.speed);
    expect(out.limits.minTimeMul).toBeLessThan(c.lim.minTimeMul);
    expect(out.fatigueMul).toBe(1);
    for (let t = 0; t < TUNE.fx.SAVE.sec + 0.2; t += DT) c.step();
    expect(c.step().limits.speedMul).toBeCloseTo(c.lim.speedMul);
  });

  it('SLIP: 속도가 크게 줄고 피로가 더 쌓이지만 멈추지 않는다', () => {
    const c = gripResult(false);
    const out = c.step({ raw: true });
    expect(out.limits.speedMul).toBeCloseTo(c.lim.speedMul * TUNE.fx.SLIP.speed);
    expect(out.limits.speedMul).toBeGreaterThan(0);
    expect(out.fatigueMul).toBeGreaterThan(1);
    expect(out.signal).toBe(true);
  });

  it('CALM: 출력 배율이 크게 줄어 CP 아래로 내려간다', () => {
    const c = breatheResult(true);
    const out = c.step();
    expect(out.powerMul).toBeCloseTo(TUNE.fx.CALM.power);
    expect(out.fatigueMul).toBeLessThan(1);
    // 데드리프트 당기는 출력 400 W 도 CP(180) 아래로 내려간다
    expect(400 * out.powerMul).toBeLessThan(STAMINA.cp);
    for (let t = 0; t < TUNE.fx.CALM.sec + 0.2; t += DT) c.step();
    expect(c.step().powerMul).toBe(1);
  });

  it('GASP: 작은 페널티(출력과 피로가 조금 늘고 속도가 조금 준다)', () => {
    const c = breatheResult(false);
    const out = c.step();
    expect(out.powerMul).toBeGreaterThan(1);
    expect(out.powerMul).toBeLessThan(1.3);
    expect(out.fatigueMul).toBeGreaterThan(1);
    expect(out.limits.speedMul).toBeLessThan(c.lim.speedMul);
    expect(out.limits.speedMul).toBeGreaterThan(c.lim.speedMul * 0.85);
  });

  it('입력 limits 와 체력(st)을 고치지 않는다', () => {
    const c = gripResult(false);
    const before = JSON.stringify(c.st);
    const lim = limits(c.st);
    const copy = JSON.stringify(lim);
    stepA2(
      c.s,
      'deadlift',
      null,
      { raw: true, keys: [], held: [], st: c.st, practice: true },
      lim,
      DT,
    );
    expect(JSON.stringify(lim)).toBe(copy);
    expect(JSON.stringify(c.st)).toBe(before);
  });
});

describe('a2: wod 에 연결했을 때', () => {
  it('A2 에서 체력이 낮으면 BREATHE 가 뜨고 H 를 꾹 누르면 W 가 덜 닳는다', () => {
    const run = (hold) => {
      const w = createWod({ mode: 'A2' });
      startWod(w);
      w.ex = 'rowing';
      w.st.W = STAMINA.wMax * 0.4;
      w.a2.gap = 0.1; // 곧바로 뜨게
      let started = false;
      let calmed = false;
      let since = 0; // 이벤트가 뜬 뒤 지난 걸음 수(몇 걸음은 H 를 떼고 있다가 누른다)
      for (let i = 0; i < 60 * 8; i += 1) {
        const held = hold && started && !calmed && since > 6 ? ['KeyH'] : [];
        const ev = stepWod(w, true, DT, [], held);
        if (started) since += 1;
        if (ev.includes('BREATHE')) started = true;
        if (ev.includes('CALM')) calmed = true;
      }
      return { started, calmed, W: w.st.W };
    };
    const a = run(true);
    const b = run(false);
    expect(a.started && b.started).toBe(true);
    expect(a.calmed).toBe(true);
    expect(b.calmed).toBe(false);
    expect(a.W).toBeGreaterThan(b.W);
  });

  it('연습에서 A2 이벤트가 뜬다(체력 없이)', () => {
    const w = createWod({ mode: 'A' });
    setWodMode(w, 'A2');
    startPractice(w, 'deadlift');
    let seen = null;
    for (let i = 0; i < 60 * 5 && !seen; i += 1) {
      seen = stepWod(w, true, DT, [], []).find((e) => e === 'GRIP') ?? null;
    }
    expect(seen).toBe('GRIP');
  });
});
