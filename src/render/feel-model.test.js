import { describe, expect, it } from 'vitest';
import { FX, FX_NAMES } from '../core/fx.js';
import {
  BAR_MAX,
  CAM_FWD_MAX,
  CAM_SIDE_MAX,
  CATCH_UP,
  createFeel,
  FEEL_PROFILE,
  feelDuration,
  pushFeel,
  resetFeel,
  rumbleOf,
  sampleFeel,
} from './feel-model.js';

const DT = 1 / 60;

// 효과 하나를 0 초에 걸고 duration 동안 60fps 로 본 값들
function trace(name, { reduced = false, until = feelDuration(name) + 0.05 } = {}) {
  const feel = createFeel();
  pushFeel(feel, name, 0);
  const out = [];
  for (let t = 0; t <= until; t += DT) out.push({ t, ...sampleFeel(feel, t, { reduced }) });
  return out;
}

const peak = (rows, pick) => Math.max(...rows.map((r) => Math.abs(pick(r))));
const camSide = (r) => Math.hypot(r.cam[0], r.cam[1]);
const tintKinds = (rows) => new Set(rows.map((r) => r.tint?.kind).filter(Boolean));
// 그림이 늦어진 시간(느려짐의 넓이). 딱 멈춤이 아니라 스르륵 느려졌다 돌아와서 칸 수가 아니라 넓이로 잰다.
const holdTime = (rows) => rows.reduce((s, r) => s + r.slow, 0) * DT;

describe('FEEL_PROFILE', () => {
  it('판 끝(wod.end)만 빼고 효과 사건마다 연출이 있다', () => {
    for (const n of FX_NAMES) {
      if (n === FX.WOD_END) expect(FEEL_PROFILE[n]).toBeUndefined();
      else expect(FEEL_PROFILE[n], n).toBeDefined();
    }
  });

  it('진동 세기는 0~1, 길이는 0~200ms 다', () => {
    for (const n of Object.keys(FEEL_PROFILE)) {
      const r = rumbleOf(n);
      expect(r.strong).toBeGreaterThanOrEqual(0);
      expect(r.strong).toBeLessThanOrEqual(1);
      expect(r.weak).toBeGreaterThanOrEqual(0);
      expect(r.weak).toBeLessThanOrEqual(1);
      expect(r.duration).toBeGreaterThan(0);
      expect(r.duration).toBeLessThanOrEqual(200);
    }
    expect(rumbleOf(FX.WOD_END)).toBeNull();
    expect(rumbleOf('nope')).toBeNull();
  });

  it('실패 진동이 가장 길고, 락아웃 진동이 가장 세다', () => {
    const names = Object.keys(FEEL_PROFILE);
    const longest = names.reduce((a, b) => (rumbleOf(a).duration >= rumbleOf(b).duration ? a : b));
    const strongest = names.reduce((a, b) => (rumbleOf(a).strong >= rumbleOf(b).strong ? a : b));
    expect(longest).toBe(FX.MISS);
    expect(strongest).toBe(FX.LOCKOUT);
  });
});

describe('세 순간(완벽, 실패, 락아웃)의 구별', () => {
  const perfect = trace(FX.PERFECT);
  const miss = trace(FX.MISS);
  const lockout = trace(FX.LOCKOUT);

  it('완벽은 앞으로 밀고(확대처럼), 옆으로는 흔들지 않는다', () => {
    expect(peak(perfect, (r) => r.cam[2])).toBeGreaterThan(0.08);
    expect(peak(perfect, camSide)).toBe(0);
  });

  it('실패는 옆으로 흔들고, 앞으로는 밀지 않는다', () => {
    expect(peak(miss, camSide)).toBeGreaterThan(0.015);
    expect(peak(miss, (r) => r.cam[2])).toBe(0);
    // 좌우가 실제로 오간다(한쪽으로만 밀린 것이 아니다)
    expect(miss.some((r) => r.cam[0] > 0.005)).toBe(true);
    expect(miss.some((r) => r.cam[0] < -0.005)).toBe(true);
  });

  it('락아웃은 아래로 꾹 누르고, 멈췄다가 바가 출렁인다', () => {
    expect(Math.min(...lockout.map((r) => r.cam[1]))).toBeLessThan(-0.015);
    expect(peak(lockout, (r) => r.cam[2])).toBe(0);
    expect(peak(lockout, (r) => r.bar)).toBeGreaterThan(0.004);
    expect(lockout.some((r) => r.bar > 0.002)).toBe(true);
    expect(lockout.some((r) => r.bar < -0.002)).toBe(true);
  });

  it('화면 가장자리 색이 셋 다 다르다', () => {
    expect([...tintKinds(perfect)]).toEqual(['perfect']);
    expect([...tintKinds(miss)]).toEqual(['miss']);
    expect([...tintKinds(lockout)]).toEqual(['lockout']);
  });

  it('멈춤은 완벽과 락아웃에만 있고, 락아웃이 더 길다', () => {
    expect(holdTime(miss)).toBe(0);
    expect(holdTime(perfect)).toBeGreaterThan(0.03);
    expect(holdTime(lockout)).toBeGreaterThan(holdTime(perfect));
  });

  it('좋음과 늦음은 완벽과 실패보다 약하고 색이 없다', () => {
    const good = trace(FX.GOOD);
    const late = trace(FX.LATE);
    expect(peak(good, (r) => r.cam[2])).toBeLessThan(peak(perfect, (r) => r.cam[2]) / 2);
    expect(peak(late, camSide)).toBeLessThan(peak(miss, camSide) / 2);
    expect(tintKinds(good).size + tintKinds(late).size).toBe(0);
  });
});

describe('움직임 줄이기', () => {
  for (const name of Object.keys(FEEL_PROFILE)) {
    it(`${name}: 카메라와 바는 늘 0 이다`, () => {
      const rows = trace(name, { reduced: true });
      expect(peak(rows, camSide)).toBe(0);
      expect(peak(rows, (r) => r.cam[2])).toBe(0);
      expect(peak(rows, (r) => r.bar)).toBe(0);
    });
  }

  it('느려짐과 색은 남아서 세 순간을 여전히 가를 수 있다', () => {
    const p = trace(FX.PERFECT, { reduced: true });
    const m = trace(FX.MISS, { reduced: true });
    const l = trace(FX.LOCKOUT, { reduced: true });
    expect([...tintKinds(p)]).toEqual(['perfect']);
    expect([...tintKinds(m)]).toEqual(['miss']);
    expect([...tintKinds(l)]).toEqual(['lockout']);
    expect(holdTime(p)).toBeGreaterThan(0);
    expect(holdTime(l)).toBeGreaterThan(holdTime(p));
  });
});

describe('이어짐', () => {
  for (const name of Object.keys(FEEL_PROFILE)) {
    it(`${name}: 0 에서 시작해 0 으로 끝나고, 한 프레임에 크게 튀지 않는다`, () => {
      const rows = trace(name);
      const first = rows[0];
      expect(camSide(first)).toBe(0);
      expect(first.cam[2]).toBe(0);
      expect(first.bar).toBe(0);
      const last = rows[rows.length - 1];
      expect(camSide(last)).toBe(0);
      expect(last.cam[2]).toBe(0);
      expect(last.bar).toBe(0);
      expect(last.tint).toBeNull();
      expect(last.slow).toBe(0);
      for (let i = 1; i < rows.length; i += 1) {
        const a = rows[i - 1];
        const b = rows[i];
        // 부드러운 연출(밀기, 누르기, 바)은 한 프레임에 크게 옮기지 않는다. 옆과 위아래는 3cm(포즈 이어짐 기준과 같은 한도),
        // 앞뒤는 화면에서 덜 보여서 8cm(화면 가장자리에서 약 1% 확대). 흔들림은 일부러 떨리는 것이라 이 검사에서 뺀다.
        if (FEEL_PROFILE[name].cam?.type !== 'shake') {
          const side = Math.hypot(b.cam[0] - a.cam[0], b.cam[1] - a.cam[1]);
          expect(side, `t=${b.t.toFixed(3)}`).toBeLessThan(0.03);
          expect(Math.abs(b.cam[2] - a.cam[2]), `t=${b.t.toFixed(3)}`).toBeLessThan(0.08);
        }
        expect(Math.abs(b.bar - a.bar), `t=${b.t.toFixed(3)}`).toBeLessThan(0.01);
      }
    });
  }

  it('바 닿음의 튕김은 바닥 아래로 내려가지 않는다', () => {
    const rows = trace(FX.BAR_TOUCH);
    expect(Math.min(...rows.map((r) => r.bar))).toBeGreaterThanOrEqual(0);
    expect(peak(rows, (r) => r.bar)).toBeGreaterThan(0.002);
  });

  it('락아웃 바 출렁임은 가장 느린 순간(hold 초) 뒤에 시작한다', () => {
    const rows = trace(FX.LOCKOUT);
    const hold = FEEL_PROFILE[FX.LOCKOUT].hold;
    for (const r of rows.filter((x) => x.t <= hold)) expect(r.bar).toBe(0);
    expect(
      peak(
        rows.filter((x) => x.t > hold),
        (r) => r.bar,
      ),
    ).toBeGreaterThan(0.005);
  });

  it('느려짐은 0 에서 스르륵 올라 hold 초에 멈췄다가 hold 의 두 배에 0 으로 돌아온다', () => {
    for (const name of [FX.PERFECT, FX.LOCKOUT]) {
      const hold = FEEL_PROFILE[name].hold;
      const feel = createFeel();
      pushFeel(feel, name, 0);
      const at = (t) => sampleFeel(feel, t).slow;
      expect(at(0)).toBe(0);
      expect(at(hold)).toBeCloseTo(1, 9);
      expect(at(hold * 2)).toBe(0);
      // 처음과 끝에서 기울기가 0 이라 딱 멈추거나 딱 풀리지 않는다
      expect(at(hold * 0.05)).toBeLessThan(0.01);
      expect(at(hold * 1.95)).toBeLessThan(0.01);
      // 가운데로 갈수록 느려지고 지나면 다시 빨라진다
      for (let k = 1; k <= 10; k += 1) {
        expect(at((hold * k) / 10)).toBeGreaterThan(at((hold * (k - 1)) / 10));
        expect(at(hold + (hold * k) / 10)).toBeLessThan(at(hold + (hold * (k - 1)) / 10));
      }
    }
  });

  it('같은 시각이면 같은 값이다(무작위를 쓰지 않는다)', () => {
    const a = trace(FX.MISS);
    const b = trace(FX.MISS);
    expect(a).toEqual(b);
  });
});

describe('겹침과 한도', () => {
  it('효과가 겹쳐도 카메라와 바는 한도를 넘지 않는다', () => {
    const feel = createFeel();
    for (let i = 0; i < 12; i += 1) {
      pushFeel(feel, FX.MISS, i * 0.01);
      pushFeel(feel, FX.PERFECT, i * 0.01);
      pushFeel(feel, FX.LOCKOUT, i * 0.01);
    }
    for (let t = 0; t < 1; t += DT) {
      const s = sampleFeel(feel, t);
      expect(Math.hypot(s.cam[0], s.cam[1])).toBeLessThanOrEqual(CAM_SIDE_MAX + 1e-9);
      expect(Math.abs(s.cam[2])).toBeLessThanOrEqual(CAM_FWD_MAX + 1e-9);
      expect(Math.abs(s.bar)).toBeLessThanOrEqual(BAR_MAX + 1e-9);
    }
  });

  it('기억해 두는 효과 수에 끝이 있다', () => {
    const feel = createFeel();
    for (let i = 0; i < 100; i += 1) pushFeel(feel, FX.MISS, 0);
    expect(feel.live.length).toBeLessThanOrEqual(16);
  });

  it('넘치면 가장 오래된 효과부터 버린다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.LOCKOUT, 0);
    for (let i = 0; i < 16; i += 1) pushFeel(feel, FX.GOOD, 0);
    expect(feel.live).toHaveLength(16);
    expect(feel.live.some((e) => e.name === FX.LOCKOUT)).toBe(false);
    expect(feel.live.every((e) => e.name === FX.GOOD)).toBe(true);
  });

  it('끝난 효과는 다음에 걸 때 치운다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.MISS, 0);
    pushFeel(feel, FX.GOOD, 5);
    expect(feel.live.map((e) => e.name)).toEqual([FX.GOOD]);
  });

  it('색은 가장 진한 하나만 보인다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.LOCKOUT, 0);
    pushFeel(feel, FX.MISS, 0);
    expect(sampleFeel(feel, 0.03).tint.kind).toBe('miss');
  });
});

describe('시계와 초기화', () => {
  it('표에 없는 이름과 이상한 시각은 걸지 않는다', () => {
    const feel = createFeel();
    expect(pushFeel(feel, FX.WOD_END, 0)).toBe(false);
    expect(pushFeel(feel, 'nope', 0)).toBe(false);
    expect(pushFeel(feel, FX.MISS, Number.NaN)).toBe(false);
    expect(feel.live).toEqual([]);
  });

  it('시계가 거꾸로 가면(새 판) 지난 효과를 지운다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.MISS, 10);
    pushFeel(feel, FX.PERFECT, 2);
    expect(feel.live.map((e) => e.name)).toEqual([FX.PERFECT]);
  });

  it('건 시각보다 앞선 시각에는 아무 효과도 없다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.MISS, 1);
    expect(sampleFeel(feel, 0.5)).toEqual({
      cam: [0, 0, 0],
      slow: 0,
      delay: 0,
      bar: 0,
      tint: null,
    });
  });

  it('resetFeel 은 걸린 효과를 다 지운다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.LOCKOUT, 0);
    resetFeel(feel);
    expect(sampleFeel(feel, 0.05)).toEqual({
      cam: [0, 0, 0],
      slow: 0,
      delay: 0,
      bar: 0,
      tint: null,
    });
    expect(feel.lastT).toBeNull();
  });
});

describe('그림 늦어짐(delay)', () => {
  const holdOf = (n) => FEEL_PROFILE[n].hold;
  const delayAt = (feel, t) => sampleFeel(feel, t).delay;

  it('스르륵 hold 초까지 늘었다가 CATCH_UP 동안 0 으로 돌아온다', () => {
    for (const name of [FX.PERFECT, FX.LOCKOUT]) {
      const h = holdOf(name);
      const feel = createFeel();
      pushFeel(feel, name, 1);
      expect(delayAt(feel, 0.5)).toBe(0);
      expect(delayAt(feel, 1)).toBe(0);
      expect(delayAt(feel, 1 + h)).toBeCloseTo(h / 2, 9); // 느려짐의 앞 절반 넓이
      expect(delayAt(feel, 1 + h * 2)).toBeCloseTo(h, 9);
      expect(delayAt(feel, 1 + h * 2 + CATCH_UP / 2)).toBeCloseTo(h / 2, 9);
      expect(delayAt(feel, 1 + h * 2 + CATCH_UP)).toBe(0);
      expect(delayAt(feel, 3)).toBe(0);
    }
  });

  it('효과가 지워지기 전에 따라잡기가 끝난다', () => {
    for (const name of [FX.PERFECT, FX.LOCKOUT]) {
      expect(feelDuration(name)).toBeGreaterThanOrEqual(holdOf(name) * 2 + CATCH_UP);
      const feel = createFeel();
      pushFeel(feel, name, 0);
      // 따라잡는 도중에 다른 효과가 와도 늦어짐이 0 으로 뚝 떨어지지 않는다
      const t = holdOf(name) * 2 + CATCH_UP * 0.5;
      pushFeel(feel, FX.MISS, t);
      expect(delayAt(feel, t)).toBeCloseTo(holdOf(name) / 2, 9);
    }
  });

  it('그림 시계(t - delay)는 거꾸로 가지 않고, 빠르기가 계단 없이 바뀐다', () => {
    const step = 1 / 960;
    for (const name of [FX.PERFECT, FX.LOCKOUT]) {
      const feel = createFeel();
      pushFeel(feel, name, 0);
      const speed = [];
      for (let t = 0; t < 1; t += step)
        speed.push((step - (delayAt(feel, t + step) - delayAt(feel, t))) / step);
      expect(Math.min(...speed)).toBeGreaterThanOrEqual(-1e-9);
      // 가장 느릴 때 거의 멈추고, 따라잡을 때는 1.5 배를 넘지 않는다
      expect(Math.min(...speed)).toBeLessThan(0.01);
      expect(Math.max(...speed)).toBeLessThan(1.5);
      for (let i = 1; i < speed.length; i += 1)
        expect(
          Math.abs(speed[i] - speed[i - 1]),
          `${name} t=${(i * step).toFixed(4)}`,
        ).toBeLessThan(0.05);
    }
  });

  it('겹치면 큰 쪽을 따른다(쌓이지 않고 그림이 거꾸로 가지 않는다)', () => {
    const feel = createFeel();
    pushFeel(feel, FX.PERFECT, 0);
    pushFeel(feel, FX.LOCKOUT, 0.02);
    pushFeel(feel, FX.PERFECT, 0.15);
    const step = 1 / 960;
    let prev = -Infinity;
    let most = 0;
    for (let t = 0; t < 1.5; t += step) {
      const d = delayAt(feel, t);
      most = Math.max(most, d);
      expect(t - d).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = t - d;
    }
    expect(most).toBeCloseTo(holdOf(FX.LOCKOUT), 6);
    expect(delayAt(feel, 1.5)).toBe(0);
  });

  it('느려짐이 없는 효과는 그림을 늦추지 않고, 움직임 줄이기에도 늦어짐은 남는다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.MISS, 0);
    pushFeel(feel, FX.REP, 0);
    for (let t = 0; t < 1; t += DT) expect(delayAt(feel, t)).toBe(0);
    const l = createFeel();
    pushFeel(l, FX.LOCKOUT, 0);
    const h = holdOf(FX.LOCKOUT);
    expect(sampleFeel(l, h * 2, { reduced: true }).delay).toBeCloseTo(h, 9);
  });
});

// STEP 24-1: 운동 그림에 붙는 느려짐, 늦어짐, 바 출렁임은 그 운동의 사건만 받는다.
// 카메라와 색은 화면 전체의 연출이라 운동이 바뀌어도 끝까지 간다.
describe('운동별 범위', () => {
  const hold = (n) => FEEL_PROFILE[n].hold;
  const at = (feel, t, ex, reduced = false) => sampleFeel(feel, t, { ex, reduced });

  it('효과마다 그 사건이 난 운동을 같이 적는다(안 주면 없음)', () => {
    const feel = createFeel();
    pushFeel(feel, FX.PERFECT, 0, { ex: 'rowing' });
    pushFeel(feel, FX.MISS, 0);
    expect(feel.live.map((e) => e.ex)).toEqual(['rowing', null]);
  });

  it('다른 운동의 완벽은 이 운동 그림을 늦추지도 느리게 하지도 않는다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.PERFECT, 0, { ex: 'rowing' });
    const h = hold(FX.PERFECT);
    for (let t = 0; t < 1; t += DT) {
      expect(at(feel, t, 'deadlift').delay).toBe(0);
      expect(at(feel, t, 'deadlift').slow).toBe(0);
    }
    // 같은 운동이나 운동을 안 주면(개발 훅) 그대로 걸린다
    expect(at(feel, h * 2, 'rowing').delay).toBeCloseTo(h, 9);
    expect(at(feel, h * 2, null).delay).toBeCloseTo(h, 9);
  });

  it('카메라와 색은 운동이 바뀌어도 그대로 간다', () => {
    for (const name of [FX.PERFECT, FX.MISS, FX.LOCKOUT]) {
      const feel = createFeel();
      pushFeel(feel, name, 0, { ex: 'rowing' });
      let seen = 0;
      for (let t = 0; t < feelDuration(name) + 0.05; t += DT) {
        const same = at(feel, t, 'rowing');
        const other = at(feel, t, 'deadlift');
        expect(other.cam).toEqual(same.cam);
        expect(other.tint).toEqual(same.tint);
        if (other.tint) seen += 1;
      }
      expect(seen, name).toBeGreaterThan(0);
    }
  });

  it('바 출렁임은 그 바를 든 운동의 효과만 받는다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.LOCKOUT, 0, { ex: 'deadlift' });
    let dl = 0;
    for (let t = 0; t < 1; t += DT) {
      expect(at(feel, t, 'burpee').bar).toBe(0);
      dl = Math.max(dl, Math.abs(at(feel, t, 'deadlift').bar));
    }
    expect(dl).toBeGreaterThan(0.004);
  });

  it('새 운동(STEP 25)도 제 효과만 받는다: 스러스터 락아웃은 다음 스키에르그와 같은 바벨을 쓰는 데드리프트에 새지 않는다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.LOCKOUT, 0, { ex: 'thruster' });
    pushFeel(feel, FX.PERFECT, 0.01, { ex: 'wallball' });
    let th = 0;
    for (let t = 0; t < 1; t += DT) {
      for (const ex of ['skierg', 'deadlift']) {
        expect(at(feel, t, ex).delay, ex).toBe(0);
        expect(at(feel, t, ex).bar, ex).toBe(0);
      }
      // 월볼 완벽도 스러스터 그림을 늦추지 않는다: 스러스터 늦어짐은 락아웃 hold 를 넘지 않는다
      expect(at(feel, t, 'thruster').delay).toBeLessThanOrEqual(hold(FX.LOCKOUT) + 1e-9);
      th = Math.max(th, Math.abs(at(feel, t, 'thruster').bar));
    }
    expect(th).toBeGreaterThan(0.004);
    expect(at(feel, hold(FX.LOCKOUT) * 2, 'thruster').delay).toBeCloseTo(hold(FX.LOCKOUT), 9);
  });

  it('운동이 적히지 않은 효과는 어느 운동 그림에나 걸린다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.LOCKOUT, 0);
    const h = hold(FX.LOCKOUT);
    for (const ex of ['deadlift', 'burpee', 'rowing'])
      expect(at(feel, h * 2, ex).delay).toBeCloseTo(h, 9);
  });

  it('전환 직전의 판정과 연달은 판정이 섞여도 데드리프트 그림은 데드리프트 효과만 따른다', () => {
    // 로잉 완벽 직후 데드리프트로 넘어가 곧바로 락아웃과 완벽이 겹치고, 그 사이에도 로잉 사건이 끼어든다
    const mixed = createFeel();
    const only = createFeel();
    const put = (name, t, ex) => {
      pushFeel(mixed, name, t, { ex });
      if (ex === 'deadlift') pushFeel(only, name, t, { ex });
    };
    put(FX.PERFECT, 0, 'rowing');
    put(FX.REP, 0, 'rowing');
    put(FX.PERFECT, 0.03, 'deadlift');
    put(FX.LOCKOUT, 0.05, 'deadlift');
    put(FX.PERFECT, 0.08, 'rowing');
    for (let i = 0; i < 12; i += 1)
      put(i % 2 ? FX.PERFECT : FX.LOCKOUT, 0.3 + i * 0.09, i % 3 ? 'deadlift' : 'rowing');
    const step = 1 / 960;
    let prev = -Infinity;
    let most = 0;
    for (let t = 0; t < 2.5; t += step) {
      const d = at(mixed, t, 'deadlift').delay;
      expect(d).toBe(at(only, t, 'deadlift').delay);
      expect(t - d).toBeGreaterThanOrEqual(prev - 1e-12); // 그림이 거꾸로 가지 않는다
      prev = t - d;
      most = Math.max(most, d);
    }
    expect(most).toBeLessThanOrEqual(hold(FX.LOCKOUT) + 1e-9); // 쌓이지 않는다
    expect(most).toBeGreaterThan(hold(FX.PERFECT));
  });

  it('움직임 줄이기에서도 같은 운동의 늦어짐만 남고 카메라와 바는 0 이다', () => {
    const feel = createFeel();
    pushFeel(feel, FX.LOCKOUT, 0, { ex: 'deadlift' });
    pushFeel(feel, FX.PERFECT, 0, { ex: 'rowing' });
    const h = hold(FX.LOCKOUT);
    for (let t = 0; t < 1; t += DT) {
      const s = at(feel, t, 'deadlift', true);
      expect(s.cam).toEqual([0, 0, 0]);
      expect(s.bar).toBe(0);
    }
    expect(at(feel, h * 2, 'deadlift', true).delay).toBeCloseTo(h, 9);
    expect(at(feel, hold(FX.PERFECT) * 2, 'burpee', true).delay).toBe(0);
  });
});
