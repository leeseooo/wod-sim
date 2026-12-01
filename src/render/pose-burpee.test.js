import { describe, expect, it } from 'vitest';
import { BURPEE_KEYS, STAND, burpeePoseAt, sampleBurpeeKeys } from '../data/poses/burpee.js';

const PHASES = ['stand', 'squat', 'plank', 'chest', 'push', 'tuck', 'jump'];
const FIELDS = Object.keys(STAND);

// 단계의 한 시점을 코어 상태 모양으로 만든다
const at = (phase, progress, extra = {}) => ({
  phase,
  progress,
  landing: false,
  chestDepth: 1,
  ...extra,
});

function expectSame(a, b) {
  for (const f of FIELDS) expect(a[f], f).toBeCloseTo(b[f], 6);
}

// 모든 단계와 착지를 촘촘히 훑는다
function sweep(fn) {
  for (const phase of PHASES) {
    for (let i = 0; i <= 40; i += 1) {
      fn(burpeePoseAt(at(phase, i / 40)), phase, i / 40);
      if (phase === 'jump') fn(burpeePoseAt(at(phase, i / 40, { landing: true })), 'land', i / 40);
      if (phase === 'push') fn(burpeePoseAt(at(phase, i / 40, { chestDepth: 0.5 })), phase, i / 40);
    }
  }
}

describe('버피 포즈 표 이어짐', () => {
  it('단계마다 키프레임에 모든 필드가 있다', () => {
    for (const keys of Object.values(BURPEE_KEYS)) {
      for (const k of keys) expect(Object.keys(k).sort()).toEqual(['p', ...FIELDS].sort());
    }
  });

  it('단계 끝 값이 다음 단계 첫 값과 같다(포즈가 튀지 않는다)', () => {
    const end = (phase) => burpeePoseAt(at(phase, 1));
    const start = (phase) => burpeePoseAt(at(phase, 0));
    expectSame(end('stand'), start('squat'));
    expectSame(end('squat'), start('plank'));
    expectSame(end('plank'), start('chest'));
    expectSame(end('chest'), start('push'));
    expectSame(end('push'), start('tuck'));
    expectSame(end('tuck'), start('jump'));
  });

  it('착지는 꼭대기에서 시작해 서 있기로 끝난다', () => {
    const top = burpeePoseAt(at('jump', 1));
    expectSame(burpeePoseAt(at('jump', 1, { landing: true })), top);
    expectSame(burpeePoseAt(at('jump', 0, { landing: true })), burpeePoseAt(at('stand', 0)));
  });

  it('밀어 올림은 뗀 순간의 깊이에서 이어서 시작한다', () => {
    const deep = burpeePoseAt(at('chest', 1));
    expectSame(burpeePoseAt(at('push', 0, { chestDepth: 1 })), deep);
    for (const d of [0.3, 0.6, 0.9]) {
      expectSame(burpeePoseAt(at('push', 0, { chestDepth: d })), burpeePoseAt(at('chest', d)));
      // 끝은 깊이와 상관없이 플랭크다
      expectSame(
        burpeePoseAt(at('push', 1, { chestDepth: d })),
        burpeePoseAt(at('tuck', 0, { chestDepth: d })),
      );
    }
  });

  it('진행을 조금씩 올려도 값이 한 번에 크게 뛰지 않는다', () => {
    // 가장 빠른 구간이어도 1/40 걸음에 각도는 15도, 위치는 0.25m 안이다
    for (const phase of PHASES) {
      let prev = burpeePoseAt(at(phase, 0));
      for (let i = 1; i <= 40; i += 1) {
        const cur = burpeePoseAt(at(phase, i / 40));
        for (const f of ['pitch', 'spine', 'neck', 'toe']) {
          expect(Math.abs(cur[f] - prev[f]), `${phase} ${f}`).toBeLessThanOrEqual(15);
        }
        for (const f of ['hipY', 'hipZ', 'handY', 'handZ', 'ballY', 'ballZ']) {
          expect(Math.abs(cur[f] - prev[f]), `${phase} ${f}`).toBeLessThanOrEqual(0.25);
        }
        prev = cur;
      }
    }
  });

  it('알 수 없는 단계와 범위 밖 progress 는 안전한 값으로 고정한다', () => {
    expectSame(burpeePoseAt(at('nope', 0.5)), burpeePoseAt(at('stand', 0)));
    expectSame(burpeePoseAt(at('squat', -1)), burpeePoseAt(at('squat', 0)));
    expectSame(burpeePoseAt(at('squat', 3)), burpeePoseAt(at('squat', 1)));
  });

  it('키프레임이 하나뿐이면 그 값을 그대로 돌려준다', () => {
    expectSame(sampleBurpeeKeys(BURPEE_KEYS.stand, 0.7), STAND);
  });
});

describe('버피 포즈 표 값 범위', () => {
  it('몸통 각도와 척추, 목, 발끝 꺾임이 상한 안이다', () => {
    sweep((k, tag) => {
      expect(k.pitch, `pitch ${tag}`).toBeGreaterThanOrEqual(0);
      expect(k.pitch, `pitch ${tag}`).toBeLessThanOrEqual(90);
      expect(Math.abs(k.spine), `spine ${tag}`).toBeLessThanOrEqual(20);
      expect(k.neck, `neck ${tag}`).toBeGreaterThanOrEqual(-50);
      expect(k.neck, `neck ${tag}`).toBeLessThanOrEqual(20);
      expect(k.toe, `toe ${tag}`).toBeGreaterThanOrEqual(0);
      expect(k.toe, `toe ${tag}`).toBeLessThanOrEqual(70);
      expect(k.curl, `curl ${tag}`).toBeLessThanOrEqual(70);
    });
  });

  it('골반 높이는 바닥 위, 서 있을 때보다 낮거나 점프 한도 안이다', () => {
    sweep((k, tag) => {
      expect(k.hipY, `hipY ${tag}`).toBeGreaterThanOrEqual(0.15);
      expect(k.hipY, `hipY ${tag}`).toBeLessThanOrEqual(STAND.hipY + 0.35);
    });
  });

  it('발볼은 바닥(0.02m)보다 아래로 가지 않는다', () => {
    sweep((k, tag) => expect(k.ballY, `ballY ${tag}`).toBeGreaterThanOrEqual(0.02 - 1e-9));
  });

  it('점프 중 발이 바닥에서 뜨고, 높이는 0.45m 이하다', () => {
    let peak = 0;
    for (let i = 0; i <= 100; i += 1) {
      peak = Math.max(peak, burpeePoseAt(at('jump', i / 100)).ballY - 0.02);
    }
    expect(peak).toBeGreaterThan(0.1);
    expect(peak).toBeLessThanOrEqual(0.45);
    expect(burpeePoseAt(at('jump', 1)).ballY - 0.02).toBeCloseTo(peak, 6);
  });

  it('서 있을 때와 점프 시작에서는 발바닥이 평평하다(toe 0, 바닥 높이)', () => {
    for (const k of [burpeePoseAt(at('stand', 0)), burpeePoseAt(at('jump', 0))]) {
      expect(k.toe).toBeCloseTo(0, 6);
      expect(k.ballY).toBeCloseTo(0.02, 6);
    }
  });

  it('플랭크에서는 발끝으로 서고(toe 40도 이상) 손은 바닥에 평평하다', () => {
    const k = burpeePoseAt(at('plank', 1));
    expect(k.toe).toBeGreaterThanOrEqual(40);
    expect(k.ballY).toBeCloseTo(0.02, 6);
    expect(k.handFlat).toBe(1);
    expect(k.handY).toBeGreaterThanOrEqual(0.04);
    expect(k.handY).toBeLessThanOrEqual(0.06);
  });

  it('플랭크 이후 chest, push 에서 손과 발은 제자리에 붙어 있다', () => {
    const ref = burpeePoseAt(at('plank', 1));
    for (const [phase, extra] of [
      ['chest', {}],
      ['push', {}],
      ['push', { chestDepth: 0.4 }],
    ]) {
      for (let i = 0; i <= 20; i += 1) {
        const k = burpeePoseAt(at(phase, i / 20, extra));
        for (const f of ['handX', 'handY', 'handZ', 'handFlat', 'ballY', 'ballZ', 'toe']) {
          expect(k[f], `${phase} ${f}`).toBeCloseTo(ref[f], 6);
        }
      }
    }
  });

  it('가슴 단계는 내려갈수록 골반이 낮아지고 척추가 바닥에 가까워진다', () => {
    let prev = Infinity;
    for (let i = 0; i <= 20; i += 1) {
      const k = burpeePoseAt(at('chest', i / 20));
      expect(k.hipY).toBeLessThanOrEqual(prev + 1e-9);
      prev = k.hipY;
    }
    expect(burpeePoseAt(at('chest', 1)).hipY).toBeLessThanOrEqual(0.25);
    expect(burpeePoseAt(at('chest', 1)).pitch).toBeGreaterThanOrEqual(80);
  });

  it('꼭대기에서는 팔을 위로 뻗어 손바닥이 마주 본다', () => {
    const k = burpeePoseAt(at('jump', 1));
    expect(k.handY).toBeGreaterThan(1.9);
    expect(k.handClap).toBe(1);
    expect(k.handX).toBeLessThan(0.15);
  });

  it('같은 상태는 같은 값을 돌려준다', () => {
    const s = at('push', 0.37, { chestDepth: 0.62 });
    expect(burpeePoseAt(s)).toEqual(burpeePoseAt({ ...s }));
  });
});
