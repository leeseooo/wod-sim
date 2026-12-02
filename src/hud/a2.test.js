import { describe, expect, it } from 'vitest';
import { createWod, startWod } from '../core/wod.js';
import { a2Model } from './a2.js';

function a2Wod() {
  const w = createWod({ mode: 'A2' });
  startWod(w);
  return w;
}

describe('A-2 HUD 값', () => {
  it('이벤트가 없으면 보이지 않는다', () => {
    const m = a2Model(a2Wod());
    expect(m.visible).toBe(false);
    expect(m.event).toBeNull();
    expect(m.result).toBeNull();
  });

  it('다른 모드와 시작 대기 화면에서는 보이지 않는다', () => {
    const w = a2Wod();
    w.a2.ev = { name: 'GRIP', t: 0, limit: 1.5, n: 0, need: 7 };
    expect(a2Model(w).visible).toBe(true);
    w.mode = 'A';
    expect(a2Model(w).visible).toBe(false);
    const ready = createWod({ mode: 'A2' });
    ready.a2.ev = w.a2.ev;
    expect(a2Model(ready).visible).toBe(false);
    ready.practice = true;
    expect(a2Model(ready).visible).toBe(true);
  });

  it('GRIP: 키 G, 누른 횟수와 남은 시간', () => {
    const w = a2Wod();
    w.a2.ev = { name: 'GRIP', t: 0.75, limit: 1.5, n: 3, need: 7 };
    const e = a2Model(w).event;
    expect(e.kind).toBe('grip');
    expect(e.key).toBe('G');
    expect(e.count).toBe('3 / 7');
    expect(e.pips).toBe(7);
    expect(e.progress).toBeCloseTo(3 / 7);
    expect(e.left).toBeCloseTo(0.5);
    expect(e.urgent).toBe(false);
  });

  it('남은 시간이 얼마 없으면 급하다고 알린다', () => {
    const w = a2Wod();
    w.a2.ev = { name: 'GRIP', t: 1.2, limit: 1.5, n: 1, need: 7 };
    expect(a2Model(w).event.urgent).toBe(true);
  });

  it('BREATHE: 키 H, 누르기 전에는 0, 누르는 중에는 진행', () => {
    const w = a2Wod();
    w.a2.ev = {
      name: 'BREATHE',
      t: 0.5,
      limit: 2.5,
      hold: 0,
      holdNeed: 0.8,
      holding: false,
      up: true,
    };
    let e = a2Model(w).event;
    expect(e.kind).toBe('breathe');
    expect(e.key).toBe('H');
    expect(e.progress).toBe(0);
    expect(e.count).toBe('누르세요');
    w.a2.ev.holding = true;
    w.a2.ev.hold = 0.4;
    e = a2Model(w).event;
    expect(e.progress).toBeCloseTo(0.5);
    expect(e.count).toBe('누르는 중');
  });

  it('결과 글은 left 가 남은 동안만 뜨고 성공과 실패를 글자로 말한다', () => {
    const w = a2Wod();
    w.a2.result = { id: 2, name: 'SLIP', ok: false, left: 0.6 };
    let m = a2Model(w);
    expect(m.visible).toBe(true);
    expect(m.result.title).toBe('SLIP');
    expect(m.result.ok).toBe(false);
    expect(m.result.sub).toContain('실패');
    w.a2.result = { id: 3, name: 'SAVE', ok: true, left: 0.2 };
    m = a2Model(w);
    expect(m.result.sub).toContain('성공');
    w.a2.result.left = 0;
    expect(a2Model(w).visible).toBe(false);
  });

  it('이벤트가 떠 있는 동안에는 이전 결과를 가린다', () => {
    const w = a2Wod();
    w.a2.result = { id: 1, name: 'SAVE', ok: true, left: 0.8 };
    w.a2.ev = { name: 'GRIP', t: 0, limit: 1.5, n: 0, need: 7 };
    const m = a2Model(w);
    expect(m.event).not.toBeNull();
    expect(m.result).toBeNull();
  });
});
