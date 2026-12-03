import { describe, expect, it } from 'vitest';
import {
  afterRun,
  applyCondition,
  conditionLabel,
  conditionPercent,
  createDay,
  DAY_KEY,
  dayLine,
  growthMulOf,
  loadDay,
  parseDay,
  planLine,
  sanitizeCondition,
  sanitizeDay,
  saveDay,
  serializeDay,
  sleep,
  strainOf,
  todayPlan,
  TUNE,
  weekdayOf,
} from './day.js';
import { createStamina, TUNE as STAMINA_TUNE } from './stamina.js';
import { createWod, setWodCondition, setWodDef, resetWod, startWod } from './wod.js';
import { simulate } from '../sim/bots.js';
import { createAthlete, growFromEntry } from './athlete.js';

const memStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    raw: m,
  };
};

// 제대로 한 12분 판의 일지 항목 모양
const fullRun = { durationSec: 720, points: 149 };
const shortRun = { durationSec: 300, points: 60 };

describe('컨디션 1 은 기존 판과 같다', () => {
  it('체력을 건드리지 않는다', () => {
    const st = applyCondition(createStamina(), 1);
    expect(st).toEqual(createStamina());
  });

  it('기준선 점수 149(A), 143(B) 가 그대로다', () => {
    expect(simulate({ bot: 'pace', mode: 'A', seed: 1 }).points).toBe(149);
    expect(simulate({ bot: 'pace', mode: 'B', seed: 1 }).points).toBe(143);
    const w = createWod();
    expect(w.condition).toBe(1);
    expect(w.st).toEqual(createStamina());
  });
});

describe('컨디션이 낮으면 시작 체력이 줄어든다', () => {
  it('컨디션이 낮을수록 W 가 덜 차고 부위 피로가 남는다', () => {
    const low = applyCondition(createStamina(), 0.3);
    expect(low.W).toBeCloseTo(STAMINA_TUNE.wMax * (TUNE.startW + (1 - TUNE.startW) * 0.3), 6);
    expect(low.W).toBeLessThan(STAMINA_TUNE.wMax);
    expect(low.fatigue.back).toBeCloseTo(0.7 * TUNE.startFatigue, 10);
    const mid = applyCondition(createStamina(), 0.65);
    expect(mid.W).toBeGreaterThan(low.W);
    expect(mid.fatigue.back).toBeLessThan(low.fatigue.back);
  });

  it('컨디션이 낮으면 점수가 낮고, 낮아도 바닥이 있다(컨디션 0.3 에서 -35% 이내)', () => {
    for (const mode of ['A', 'B']) {
      const full = simulate({ bot: 'pace', mode, seed: 1 }).points;
      const tired = simulate({ bot: 'pace', mode, seed: 1, condition: 0.3 }).points;
      expect(tired).toBeLessThan(full);
      expect(tired).toBeGreaterThan(full * 0.65);
    }
  });

  it('컨디션이 높을수록 점수가 같거나 높다', () => {
    const score = (c) => simulate({ bot: 'pace', mode: 'A', seed: 1, condition: c }).points;
    const a = score(0.3);
    const b = score(0.65);
    const c = score(1);
    expect(b).toBeGreaterThanOrEqual(a);
    expect(c).toBeGreaterThanOrEqual(b);
  });

  it('다시 시작하거나 WOD 를 바꿔도 컨디션이 이어진다', () => {
    const w = createWod({ condition: 0.5 });
    resetWod(w);
    expect(w.condition).toBe(0.5);
    expect(w.st.W).toBeLessThan(STAMINA_TUNE.wMax);
    setWodDef(w, 'intro5');
    expect(w.condition).toBe(0.5);
    expect(w.st.W).toBeLessThan(STAMINA_TUNE.wMax);
  });

  it('도는 중에는 컨디션을 못 바꾼다', () => {
    const w = createWod();
    expect(setWodCondition(w, 0.4)).toBe(true);
    expect(w.condition).toBe(0.4);
    startWod(w);
    expect(setWodCondition(w, 1)).toBe(false);
    expect(w.condition).toBe(0.4);
  });

  it('피곤하면 능력치가 덜 큰다', () => {
    expect(growthMulOf(1)).toBe(1);
    expect(growthMulOf(0.3)).toBeLessThan(growthMulOf(0.7));
    expect(growthMulOf(0)).toBe(growthMulOf(TUNE.minCondition));
    const e = { totalLb: 135, deadlift: 100, burpee: 100, noReps: 0, rowM: 400, ...fullRun };
    const fresh = growFromEntry(createAthlete(), e, { mul: growthMulOf(1) }).gain;
    const tired = growFromEntry(createAthlete(), e, { mul: growthMulOf(0.3) }).gain;
    expect(tired.strength).toBeLessThan(fresh.strength);
    expect(tired.strength).toBeGreaterThan(0);
  });
});

describe('하루가 흘러가는 규칙', () => {
  it('판을 끝낼 때마다 컨디션이 닳고 오늘 한 판 수가 는다', () => {
    let d = createDay();
    d = afterRun(d, fullRun);
    expect(d.runs).toBe(1);
    expect(d.condition).toBeCloseTo(1 - 0.22, 6);
    d = afterRun(d, fullRun);
    expect(d.runs).toBe(2);
    expect(d.condition).toBeLessThan(0.78);
  });

  it('짧은 판은 덜 깎고, 아무것도 안 한 판도 기본량은 깎는다', () => {
    expect(strainOf(shortRun)).toBeLessThan(strainOf(fullRun));
    expect(strainOf({ durationSec: 720, points: 0 })).toBeCloseTo(TUNE.strainBase, 10);
    expect(strainOf(null)).toBe(TUNE.strainBase);
  });

  it('컨디션은 바닥 아래로 안 떨어진다', () => {
    let d = createDay();
    for (let i = 0; i < 50; i += 1) d = afterRun(d, fullRun);
    expect(d.condition).toBe(TUNE.minCondition);
  });

  it('잠을 자면 다음 날이 되고 한 판 수가 0 으로 돌아온다', () => {
    let d = afterRun(createDay(), fullRun);
    d = sleep(d);
    expect(d.day).toBe(2);
    expect(d.runs).toBe(0);
    expect(d.condition).toBeGreaterThan(1 - 0.22);
    expect(d.condition).toBeLessThanOrEqual(1);
  });

  it('쉰 날은 훈련한 날보다 더 많이 회복한다', () => {
    let tired = createDay();
    for (let i = 0; i < 6; i += 1) tired = afterRun(tired, fullRun);
    const base = tired.condition;
    const afterTrain = sleep({ ...tired, runs: 3 }).condition;
    const afterRest = sleep({ ...tired, runs: 0 }).condition;
    expect(afterTrain).toBeCloseTo(Math.min(1, base + TUNE.sleepRecover), 6);
    expect(afterRest).toBeGreaterThan(afterTrain);
    expect(afterRest).toBeCloseTo(Math.min(1, base + TUNE.sleepRecover + TUNE.restBonus), 6);
  });

  it('매일 세 판씩 하면 컨디션이 서서히 깎이고, 하루 쉬면 다시 오른다', () => {
    let d = createDay();
    const mornings = [d.condition];
    for (let day = 0; day < 4; day += 1) {
      for (let i = 0; i < 3; i += 1) d = afterRun(d, fullRun);
      d = sleep(d);
      mornings.push(d.condition);
    }
    expect(mornings[4]).toBeLessThan(mornings[0]);
    expect(mornings[4]).toBeGreaterThanOrEqual(TUNE.minCondition);
    const rested = sleep(d); // 오늘 한 판도 안 하고 잔다
    expect(rested.condition).toBeGreaterThan(d.condition);
    expect(rested.day).toBe(d.day + 1);
  });

  it('원본을 바꾸지 않는다', () => {
    const d = createDay();
    afterRun(d, fullRun);
    sleep(d);
    expect(d).toEqual(createDay());
  });
});

describe('오늘의 훈련', () => {
  it('요일 계획대로 WOD 를 권하고 일요일은 쉬는 날이다', () => {
    const ids = [];
    for (let day = 1; day <= 7; day += 1) ids.push(todayPlan({ ...createDay(), day }).wodId);
    expect(ids).toEqual(['amrap12', 'intro5', 'fortime3', 'sprint8', 'fortime5', 'chipper', null]);
    expect(todayPlan({ ...createDay(), day: 7 }).rest).toBe(true);
    expect(todayPlan({ ...createDay(), day: 8 }).wodId).toBe('amrap12');
  });

  it('컨디션이 낮으면 가벼운 입문 5분을 권하고 쉬어도 좋다고 한다', () => {
    const p = todayPlan({ ...createDay(), day: 1, condition: 0.4 });
    expect(p).toEqual({ wodId: 'intro5', rest: true, tired: true });
    expect(todayPlan(createDay()).rest).toBe(false);
  });
});

describe('저장', () => {
  it('저장하고 읽으면 같다', () => {
    const st = memStorage();
    const d = { v: 1, day: 5, condition: 0.62, runs: 2 };
    expect(saveDay(st, d)).toBe(true);
    expect(st.raw.has(DAY_KEY)).toBe(true);
    expect(loadDay(st)).toEqual(d);
  });

  it('저장소가 없거나 막혀도 죽지 않는다', () => {
    expect(loadDay(null)).toEqual(createDay());
    expect(saveDay(null, createDay())).toBe(false);
    const broken = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    };
    expect(loadDay(broken)).toEqual(createDay());
    expect(saveDay(broken, createDay())).toBe(false);
  });

  it('깨졌거나 모르는 버전이면 첫날로 돌아간다', () => {
    for (const raw of ['{{', 'null', '[]', '{"v":99,"day":9}', '{"day":9}', '3']) {
      const r = parseDay(raw);
      expect(r.invalid).toBe(true);
      expect(r.day).toEqual(createDay());
    }
  });

  it('숫자가 아니거나 범위 밖인 값은 고쳐서 쓴다', () => {
    const r = parseDay('{"v":1,"day":-4,"condition":9,"runs":"x"}');
    expect(r.invalid).toBe(false);
    expect(r.day).toEqual({ v: 1, day: 1, condition: 1, runs: 0 });
    expect(sanitizeDay({ day: 2.9, condition: 0, runs: 3.7 })).toEqual({
      v: 1,
      day: 2,
      condition: TUNE.minCondition,
      runs: 3,
    });
    expect(sanitizeCondition(NaN)).toBe(1);
    expect(parseDay(serializeDay({ day: 8, condition: 0.5, runs: 1 })).day.day).toBe(8);
  });

  it('다른 저장 키를 건드리지 않는다', () => {
    const st = memStorage();
    st.setItem('wod-sim.wallet', '{"v":1}');
    st.setItem('wod-sim.trainingLog', '{"v":1,"entries":[]}');
    st.setItem('wod-sim.athlete', '{"v":1}');
    st.setItem('wod-sim.profile', '{"created":true}');
    const before = [...st.raw.entries()];
    saveDay(st, createDay());
    for (const [k, v] of before) expect(st.getItem(k)).toBe(v);
  });
});

describe('화면 문구', () => {
  it('요일, 컨디션 이름, 줄 글', () => {
    expect([1, 2, 7, 8].map(weekdayOf)).toEqual(['월', '화', '일', '월']);
    expect([1, 0.7, 0.5, 0.3].map(conditionLabel)).toEqual(['최상', '좋음', '보통', '지침']);
    expect(conditionPercent(0.724)).toBe(72);
    expect(dayLine({ day: 3, condition: 0.72, runs: 0 })).toBe('3일차 수요일 컨디션 좋음 72%');
    const name = (id) => ({ amrap12: '12분 AMRAP', intro5: '입문 5분' })[id];
    expect(planLine(todayPlan(createDay()), name)).toBe('오늘의 훈련 12분 AMRAP');
    expect(planLine(todayPlan({ ...createDay(), day: 7 }), name)).toBe('오늘은 쉬는 날');
    expect(planLine(todayPlan({ ...createDay(), condition: 0.4 }), name)).toBe(
      '컨디션이 낮아요, 쉬거나 가볍게 입문 5분',
    );
  });
});
