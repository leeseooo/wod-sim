import { describe, expect, it } from 'vitest';
import { FIRST_WOD_ID, WODS, isWodId, totalPointsOf } from '../data/wods.js';
import { simulate } from '../sim/bots.js';
import { simulateBeat } from '../sim/beat-bots.js';

// 첫 WOD(입문 1라운드, STEP 21-3): 처음 하는 사람이 30~60초 안에 끝내는 1라운드 완수형.
describe('첫 WOD 정의', () => {
  const d = WODS[FIRST_WOD_ID];

  it('정의돼 있고 1라운드 완수형(fortime)이다', () => {
    expect(FIRST_WOD_ID).toBe('first1');
    expect(isWodId(FIRST_WOD_ID)).toBe(true);
    expect(d.type).toBe('fortime');
    expect(d.rounds).toBe(1);
    expect(d.version).toBeGreaterThanOrEqual(1);
  });

  it('목표가 작고 시간 제한은 넉넉하다(실패 부담이 없다)', () => {
    expect(d.timeCapSec).toBeGreaterThanOrEqual(150);
    const by = Object.fromEntries(d.movements.map((m) => [m.ex, m.target]));
    expect(by.deadlift).toBeLessThanOrEqual(3);
    expect(by.burpee).toBeLessThanOrEqual(3);
    expect(by.rowing).toBeLessThanOrEqual(50);
    expect(totalPointsOf(d)).toBeLessThanOrEqual(15);
  });

  it('세 운동을 한 번씩 순서대로 배운다(데드리프트, 버피, 로잉)', () => {
    expect(d.movements.map((m) => m.ex)).toEqual(['deadlift', 'burpee', 'rowing']);
  });
});

describe('첫 WOD 플레이 시간', () => {
  const total = totalPointsOf(WODS[FIRST_WOD_ID]);

  it('S 에서 정확한 봇, 사람 수준 봇, 늦게만 누르는 봇 모두 완주하고 노렙이 없다', () => {
    for (const bot of ['exact', 'human', 'late', 'random']) {
      const r = simulateBeat({ bot, seed: 1, wodId: FIRST_WOD_ID });
      expect(r.points, bot).toBe(total);
      expect(r.noReps, bot).toBe(0);
    }
  });

  it('S 사람 수준 봇은 30~60초 안에 끝낸다(시드 1~5)', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = simulateBeat({ bot: 'human', seed, wodId: FIRST_WOD_ID });
      expect(r.t, `seed ${seed}`).toBeGreaterThanOrEqual(30);
      expect(r.t, `seed ${seed}`).toBeLessThanOrEqual(60);
    }
  });

  it('S 늦게만 누르는 봇도 90초 안에 끝낸다(서툴러도 오래 걸리지 않는다)', () => {
    const r = simulateBeat({ bot: 'late', seed: 1, wodId: FIRST_WOD_ID });
    expect(r.t).toBeLessThanOrEqual(90);
  });

  it('기본 조작 A 의 페이스 봇도 완주한다', () => {
    const r = simulate({ bot: 'pace', mode: 'A', seed: 1, wodId: FIRST_WOD_ID });
    expect(r.completed).toBe(true);
    expect(r.t).toBeLessThanOrEqual(90);
  });
});
