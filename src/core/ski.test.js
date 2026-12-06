import { describe, expect, it } from 'vitest';
import { bodyAt, createSki, HANDLE_TRAVEL, stepSki, TUNE } from './ski.js';
import { createRowing, stepRowing } from './rowing.js';
import { addFatigue, createStamina, limits } from './stamina.js';

const DT = 1 / 60;

// 규칙대로 당기는 봇: 캐치에서 당기고 피니시에서 놓는다
const bot = (s) => s.phase === 'catch' || s.phase === 'drive';

function run(s, step, extra = {}, maxSec = 600) {
  const events = [];
  for (let i = 0; i < maxSec * 60 && !s.done; i += 1) {
    events.push(...step(s, { pull: bot(s), ...extra }, DT));
  }
  return events;
}

describe('skierg', () => {
  it('규칙대로 당기면 200m 를 채우고 끝난다', () => {
    const s = createSki();
    const events = run(s, stepSki);
    expect(s.done).toBe(true);
    expect(s.distance).toBe(200);
    expect(events.filter((e) => e === 'done')).toHaveLength(1);
    expect(s.t).toBeGreaterThan(30);
    expect(s.t).toBeLessThan(90);
    expect(stepSki(s, { pull: true }, DT)).toEqual([]);
  });

  it('로잉보다 스트로크가 짧고 잦다(같은 거리에 스트로크가 더 많고 spm 이 높다)', () => {
    const ski = createSki();
    const row = createRowing();
    run(ski, stepSki);
    run(row, stepRowing);
    expect(ski.strokes).toBeGreaterThan(row.strokes * 1.2);
    expect(ski.spm).toBeGreaterThan(row.spm + 5);
    expect(ski.spm).toBeGreaterThan(30);
    expect(ski.spm).toBeLessThan(60);
  });

  it('단계가 catch, drive, finish, recovery 순서로 돈다', () => {
    const s = createSki();
    const order = [];
    for (let i = 0; i < 60 * 6; i += 1) {
      stepSki(s, { pull: bot(s) }, DT);
      if (s.enteredPhase) order.push(s.enteredPhase);
    }
    expect(order.slice(0, 5)).toEqual(['drive', 'finish', 'recovery', 'catch', 'drive']);
  });

  it('드라이브는 팔이 먼저, 그다음 몸통 접기와 무릎이고 손잡이는 끊기지 않고 내려온다', () => {
    const early = bodyAt(0.2);
    expect(early.arms).toBeGreaterThan(early.hinge);
    expect(early.hinge).toBeGreaterThan(early.knees);
    let prev = bodyAt(0).handleM;
    for (let p = 0.01; p <= 0.99; p += 0.01) {
      const h = bodyAt(p).handleM;
      expect(h - prev).toBeGreaterThan(0);
      prev = h;
    }
    expect(bodyAt(1).handleM).toBeCloseTo(HANDLE_TRAVEL, 6);
  });

  it('같은 입력이면 같은 상태다(결정적)', () => {
    const a = createSki();
    const b = createSki();
    for (let i = 0; i < 1800; i += 1) {
      const input = { pull: (i * 5) % 90 < 40, fatigue: i / 1800 };
      stepSki(a, input, DT);
      stepSki(b, input, DT);
    }
    expect(a).toEqual(b);
  });

  it('noRep 사건이 없고, 누르고만 있으면 피니시에서 멈춘다', () => {
    const s = createSki();
    const events = [];
    for (let i = 0; i < 60 * 10; i += 1) events.push(...stepSki(s, { pull: true }, DT));
    expect(events).not.toContain('noRep');
    expect(s.phase).toBe('finish');
    expect(s.strokes).toBe(1);
  });

  it('연타해도 규칙대로 당기는 것보다 못 간다', () => {
    const good = createSki({ targetM: 1e6 });
    const mash = createSki({ targetM: 1e6 });
    for (let i = 0; i < 60 * 30; i += 1) {
      stepSki(good, { pull: bot(good) }, DT);
      stepSki(mash, { pull: i % 2 === 0 }, DT);
    }
    expect(mash.distance).toBeLessThan(good.distance);
    expect(60 / good.spm).toBeGreaterThanOrEqual(TUNE.driveSec + TUNE.recoverSec - 0.1);
  });

  it('어깨와 등이 지치면 로잉보다 더 느려진다(스키는 위쪽 몸을 쓴다)', () => {
    const st = createStamina();
    for (let i = 0; i < 30; i += 1) addFatigue(st, 'ski', 1);
    const lim = limits(st);
    expect(st.fatigue.shoulder).toBeGreaterThan(st.fatigue.lower);
    const fresh = createSki();
    const tired = createSki();
    run(fresh, stepSki);
    run(tired, stepSki, { limits: lim });
    expect(tired.t).toBeGreaterThan(fresh.t * 1.1);
  });
});
