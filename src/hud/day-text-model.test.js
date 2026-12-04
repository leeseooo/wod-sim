import { describe, expect, it } from 'vitest';
import { worldDayTextOf } from './day-text-model.js';
import { createLog } from '../core/training-log.js';
import { createDay } from '../core/day.js';
import { FIRST_WOD_ID, WODS } from '../data/wods.js';

const nameOf = (id) => WODS[id].short;
const day = (o = {}) => ({ ...createDay(), ...o });
const played = (...ids) => ({
  ...createLog(),
  entries: ids.map((wodId, i) => ({ runId: `r${i}`, wodId, day: 1 })),
});
const ctx = (o = {}) => ({
  place: 'home',
  day: day(),
  log: createLog(),
  level: 1,
  athlete: { strength: 3, endurance: 2, skill: 1 },
  wodName: nameOf,
  ...o,
});
const lines = (o) => worldDayTextOf(ctx(o)).split('\n');

describe('월드 날짜 글(STEP 21-3: 첫날 안내)', () => {
  it('집, 처음 온 날: 날짜, 첫 WOD 안내, 목표. 아직 한 판도 안 해서 몸 줄은 없다', () => {
    const l = lines();
    expect(l[0]).toMatch(/^1일차 /);
    expect(l[1]).toBe('오늘의 훈련 첫 WOD, 1분이면 끝나요');
    expect(l[2]).toBe('첫 주 목표 0/7 첫 WOD 끝내기');
    expect(l.some((x) => x.startsWith('레벨'))).toBe(false);
  });

  it('집, 첫 WOD 를 끝낸 날: 집에 가서 자라고 하고 레벨과 능력치(성장 확인)를 보여 준다', () => {
    const l = lines({
      day: day({ runs: 1 }),
      log: played(FIRST_WOD_ID),
      level: 2,
      athlete: { strength: 3.6, endurance: 2.2, skill: 1.4 },
    });
    expect(l[1]).toBe('오늘 훈련은 끝났어요, 집에 가서 자요');
    expect(l[2]).toBe('첫 주 목표 1/7 입문 5분 한 판 끝내기');
    // 소수 한 자리까지 보여 준다: 첫 판의 성장은 0.3 처럼 작아서, 내림하면 결과 화면의 "+0.3"이 집에서 0 으로 사라져 보인다
    expect(l).toContain('레벨 2, 근력 3.6, 지구력 2.2, 숙련 1.4');
  });

  it('집, 첫 WOD 직후의 작은 성장도 0 으로 내려가지 않고 결과 화면의 성장과 같은 수로 보인다', () => {
    const l = lines({
      day: day({ runs: 1 }),
      log: played(FIRST_WOD_ID),
      level: 2,
      athlete: { strength: 0.25, endurance: 0.2025, skill: 0.3 },
    });
    expect(l).toContain('레벨 2, 근력 0.3, 지구력 0.2, 숙련 0.3');
  });

  it('집, 평범한 날: 예전처럼 오늘의 훈련 줄이 나온다', () => {
    const l = lines({ log: played('amrap12'), day: day({ day: 1 }) });
    expect(l[1]).toBe('오늘의 훈련 12분 AMRAP');
  });

  it('박스, 처음 온 날: 첫 WOD 안내가 목표 앞에 붙는다', () => {
    const l = lines({ place: 'box' });
    expect(l).toHaveLength(3);
    expect(l[1]).toBe('오늘의 훈련 첫 WOD, 1분이면 끝나요');
    expect(l[2]).toMatch(/^첫 주 목표/);
  });

  it('박스, 평범한 날: 예전 그대로 날짜와 목표 두 줄', () => {
    const l = lines({ place: 'box', log: played('amrap12') });
    expect(l).toHaveLength(2);
    expect(l[1]).toMatch(/^첫 주 목표/);
  });

  it('박스, 오늘 훈련을 끝낸 뒤: 집에 가서 자라는 줄이 붙는다', () => {
    const l = lines({ place: 'box', log: played('amrap12'), day: day({ runs: 1 }) });
    expect(l[1]).toBe('오늘 훈련은 끝났어요, 집에 가서 자요');
  });

  it('동네: 날짜 한 줄만', () => {
    expect(lines({ place: 'town' })).toHaveLength(1);
  });

  it('가운뎃점과 줄표가 없다', () => {
    for (const o of [{}, { place: 'box' }, { day: day({ runs: 1 }), log: played(FIRST_WOD_ID) }])
      expect(worldDayTextOf(ctx(o))).not.toMatch(/[·—]/);
  });
});
