import { describe, expect, it } from 'vitest';
import { DAY_EVENTS, EVENT_CYCLE } from '../data/day-events.js';
import { createDay, sleep } from './day.js';
import { applyMorningEvent, eventLine, eventOf } from './day-events.js';

describe('하루 이벤트 데이터', () => {
  it('주기에 적힌 id 는 모두 정의돼 있고 1일차와 일요일은 비어 있다', () => {
    for (const id of EVENT_CYCLE) if (id) expect(DAY_EVENTS[id]).toBeDefined();
    EVENT_CYCLE.forEach((id, i) => {
      if (i % 7 === 6) expect(id).toBeNull();
    });
    expect(EVENT_CYCLE[0]).toBeNull();
  });

  it('주기 전체 합은 0 에 가깝다(컨디션이 한쪽으로 쏠리지 않는다)', () => {
    const sum = EVENT_CYCLE.reduce((s, id) => s + (id ? DAY_EVENTS[id].condition : 0), 0);
    expect(Math.abs(sum)).toBeLessThanOrEqual(0.03);
  });

  it('이벤트 있는 날이 변화를 주고 한 주에 너무 많지 않다', () => {
    const n = EVENT_CYCLE.filter(Boolean).length;
    expect(n).toBeGreaterThanOrEqual(5);
    expect(n).toBeLessThanOrEqual(8);
  });
});

describe('eventOf', () => {
  it('같은 날이면 늘 같은 이벤트다', () => {
    for (let d = 1; d <= 30; d += 1) expect(eventOf(d)).toEqual(eventOf(d));
  });
  it('14일마다 돈다', () => {
    for (let d = 1; d <= 14; d += 1) expect(eventOf(d)).toEqual(eventOf(d + 14));
  });
  it('이상한 값도 죽지 않는다', () => {
    expect(eventOf(NaN)).toBeNull();
    expect(eventOf(-5)).toBeNull();
    expect(eventOf(undefined)).toBeNull();
  });
});

describe('applyMorningEvent', () => {
  it('이벤트 없는 날은 그대로다', () => {
    const d = { ...createDay(), day: 3, condition: 0.8 };
    expect(applyMorningEvent(d)).toEqual(d);
  });
  it('컨디션을 올리고 1 을 넘지 않는다', () => {
    const up = applyMorningEvent({ ...createDay(), day: 2, condition: 0.6 });
    expect(up.condition).toBeCloseTo(0.65, 5);
    expect(applyMorningEvent({ ...createDay(), day: 2, condition: 0.99 }).condition).toBe(1);
  });
  it('컨디션을 깎고 바닥(0.3) 아래로 안 떨어진다', () => {
    const down = applyMorningEvent({ ...createDay(), day: 11, condition: 0.8 });
    expect(down.condition).toBeCloseTo(0.72, 5);
    expect(applyMorningEvent({ ...createDay(), day: 11, condition: 0.3 }).condition).toBe(0.3);
  });
  it('잠을 잔 직후에 쓰면 날짜는 그대로이고 컨디션만 바뀐다', () => {
    const slept = sleep({ ...createDay(), day: 1, condition: 0.5, runs: 1 });
    const out = applyMorningEvent(slept);
    expect(out.day).toBe(slept.day);
    expect(out.runs).toBe(0);
    expect(out.condition).toBeGreaterThan(slept.condition);
  });
});

describe('eventLine', () => {
  it('글에 부호와 퍼센트가 붙는다', () => {
    expect(eventLine({ ...createDay(), day: 2 })).toBe(
      '상쾌한 아침이다. 몸이 가볍다. (컨디션 +5%)',
    );
    expect(eventLine({ ...createDay(), day: 11 })).toBe('뒤척이느라 잠을 설쳤다. (컨디션 -8%)');
    expect(eventLine({ ...createDay(), day: 3 })).toBe('');
  });
});
