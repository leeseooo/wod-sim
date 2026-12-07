import { describe, expect, it } from 'vitest';
import { CARRY_TIME, carryAt, createCarry, noteDrawn, resetCarry, startCarry } from './pose-carry.js';

const DT = 1 / 60;

// 옛 코어: 초당 1.5 로 오르던 값(젓던 중). t=1 에 새 코어로 바뀌며 0 이 된다
function seamRun({ moving = true } = {}) {
  const c = createCarry();
  const drawn = [];
  for (let i = 0; i <= 120; i += 1) {
    const t = i * DT;
    if (i <= 60) {
      const raw = { x: 0.2 + (moving ? 1.5 * t : 0) };
      if (i === 60) startCarry(c, t, raw, { x: 0 });
      const d = carryAt(c, t, i === 60 ? { x: 0 } : raw);
      noteDrawn(c, t, d);
      drawn.push(d.x);
    } else {
      const d = carryAt(c, t, { x: 0 });
      noteDrawn(c, t, d);
      drawn.push(d.x);
    }
  }
  return drawn;
}

describe('관성 이어 주기(STEP 27)', () => {
  it('이어 주는 중이 아니면 코어 값 그대로 그린다', () => {
    const c = createCarry();
    expect(carryAt(c, 3, { x: 0.4, y: 1 })).toEqual({ x: 0.4, y: 1 });
  });

  it('바뀐 프레임에도 그리던 값에서 이어진다(위치)', () => {
    const d = seamRun();
    expect(d[60]).toBeCloseTo(0.2 + 1.5 * 1, 6);
  });

  it('바뀐 순간의 빠르기가 그리던 빠르기와 같다', () => {
    const d = seamRun();
    expect((d[60] - d[59]) / DT).toBeCloseTo(1.5, 6);
    // 바뀐 순간 바로 뒤(아주 짧은 h)의 빠르기. 새 코어 값은 멈춰 있으니 그리는 빠르기는 차이의 빠르기다
    const c = createCarry();
    noteDrawn(c, 1 - DT, { x: 0.2 + 1.5 * (1 - DT) });
    startCarry(c, 1, { x: 1.7 }, { x: 0 });
    const h = 1e-6;
    const v = (carryAt(c, 1 + h, { x: 0 }).x - carryAt(c, 1, { x: 0 }).x) / h;
    expect(v).toBeCloseTo(1.5, 3);
  });

  it('3차 차분이 바뀌는 곳에서도 작다(그대로 바꾸면 1.7)', () => {
    const d = seamRun();
    let worst = 0;
    for (let i = 3; i < d.length; i += 1) worst = Math.max(worst, Math.abs(d[i] - 3 * d[i - 1] + 3 * d[i - 2] - d[i - 3]));
    expect(worst).toBeLessThan(0.02);
  });

  it('차이는 곧 사라지고 새 코어 값만 남는다', () => {
    const d = seamRun();
    expect(Math.abs(d[120])).toBeLessThan(0.01);
    const c = createCarry();
    startCarry(c, 0, { x: 1 }, { x: 0 });
    expect(carryAt(c, CARRY_TIME * 9, { x: 0.3 })).toEqual({ x: 0.3 });
    expect(c.t0).toBeNull();
  });

  it('지난 그림이 없거나 오래됐으면 빠르기는 0 에서 출발한다', () => {
    const c = createCarry();
    startCarry(c, 5, { x: 1 }, { x: 0 });
    expect(c.vel.x).toBe(0);
    noteDrawn(c, 5, { x: 0.5 });
    startCarry(c, 6, { x: 1 }, { x: 0 });
    expect(c.vel.x).toBe(0);
  });

  it('이어 주던 중에 또 바뀌면 지금 그리는 값에서 다시 출발한다', () => {
    const c = createCarry();
    startCarry(c, 0, { x: 1 }, { x: 0 });
    const mid = carryAt(c, 0.1, { x: 0.5 }).x;
    startCarry(c, 0.1, { x: 0.5 }, { x: 0 });
    expect(carryAt(c, 0.1, { x: 0 }).x).toBeCloseTo(mid, 9);
  });

  it('새 판이 시작하면 이어 주기와 지난 그림을 버린다', () => {
    const c = createCarry();
    noteDrawn(c, 1, { x: 0 });
    startCarry(c, 1.01, { x: 1 }, { x: 0 });
    resetCarry(c);
    expect(c).toEqual(createCarry());
    expect(carryAt(c, 1.02, { x: 0 })).toEqual({ x: 0 });
  });

  it('새 값에 없는 키는 이어 주지 않고 그 키의 그릴 값은 코어 값이다', () => {
    const c = createCarry();
    startCarry(c, 0, { x: 1, y: 2 }, { x: 0 });
    expect(Object.keys(c.off)).toEqual(['x']);
    expect(carryAt(c, 0, { x: 0, y: 7 }).y).toBe(7);
  });

  it('멈춰 있던 값이면 빠르기 없이 부드럽게 돌아온다', () => {
    const d = seamRun({ moving: false });
    expect(d[60]).toBeCloseTo(0.2, 9);
    for (let i = 61; i < d.length; i += 1) expect(d[i]).toBeLessThanOrEqual(d[i - 1] + 1e-12);
  });
});
