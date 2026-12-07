import { describe, expect, it } from 'vitest';
import {
  clockText,
  createWod,
  resetWod,
  ROUND_POINTS,
  setWodDef,
  startPractice,
  startWod,
  stepWod,
  TUNE,
  wodScore,
} from './wod.js';
import {
  DEFAULT_WOD_ID,
  getWod,
  isWodId,
  nextWodId,
  roundPointsOf,
  totalPointsOf,
  WOD_IDS,
  WODS,
} from '../data/wods.js';
import { createBeatBot, DT, simulateBeat } from '../sim/beat-bots.js';
import { boardLinesOf, hudModel, wodDesc } from '../hud/model.js';

// simulateBeat 결과에는 completed 가 없다. 포 타임을 끝까지 하면 글이 mm:ss(완주 시간)이고, AMRAP 이나 CAP 은 아니다
const finished = (r) => /^\d\d:\d\d$/.test(r.text);

describe('WOD 정의 데이터', () => {
  it('기본 WOD 는 기존 12분 AMRAP 과 값이 같다(회귀 기준)', () => {
    const d = WODS[DEFAULT_WOD_ID];
    expect(d.timeCapSec).toBe(TUNE.timeCapSec);
    expect(d.movements.map((m) => m.ex)).toEqual(TUNE.order);
    for (const m of d.movements) expect(m.target).toBe(TUNE.target[m.ex]);
    expect(d.rowMetersPerPoint).toBe(TUNE.rowMetersPerPoint);
    expect(roundPointsOf(d)).toBe(ROUND_POINTS);
  });

  it('정의는 얼려 있고, 모르는 id 는 기본 WOD 로 돌아간다', () => {
    expect(Object.isFrozen(WODS)).toBe(true);
    expect(Object.isFrozen(WODS.intro5.movements)).toBe(true);
    expect(getWod('nope')).toBe(WODS[DEFAULT_WOD_ID]);
    expect(getWod(undefined)).toBe(WODS[DEFAULT_WOD_ID]);
    expect(isWodId('intro5')).toBe(true);
    expect(isWodId('toString')).toBe(false);
    expect(isWodId(3)).toBe(false);
  });

  it('입문판은 4~6분이고 포 타임은 라운드가 있다', () => {
    expect(WODS.intro5.timeCapSec).toBeGreaterThanOrEqual(240);
    expect(WODS.intro5.timeCapSec).toBeLessThanOrEqual(360);
    expect(WODS.fortime3.type).toBe('fortime');
    expect(totalPointsOf(WODS.fortime3)).toBe(roundPointsOf(WODS.fortime3) * 3);
    expect(totalPointsOf(WODS.amrap12)).toBeNull();
  });

  it('nextWodId 는 한 바퀴 돈다', () => {
    let id = WOD_IDS[0];
    const seen = [];
    for (let i = 0; i < WOD_IDS.length; i += 1) {
      seen.push(id);
      id = nextWodId(id);
    }
    expect(id).toBe(WOD_IDS[0]);
    expect(new Set(seen).size).toBe(WOD_IDS.length);
  });
});

describe('기존 12분판 회귀', () => {
  it('wodId 를 안 줘도 amrap12 를 줘도 점수와 기록이 같다', () => {
    for (const seed of [1, 2, 3]) {
      const a = simulateBeat({ bot: 'human', seed });
      const b = simulateBeat({ bot: 'human', seed, wodId: 'amrap12' });
      expect(b.points).toBe(a.points);
      expect(b.text).toBe(a.text);
      expect(b.reps).toEqual(a.reps);
    }
  });

  it('기준선: exact S seed 1 은 162점(4 + 2)', () => {
    // exact 봇, 시드 1. 옛 pace A seed 1 의 149점(3 + 29)을 S 봇으로 다시 쟀다
    const r = simulateBeat({ bot: 'exact', seed: 1 });
    expect(r.points).toBe(162);
    expect(r.text).toBe('4 + 2');
  });
});

describe('입문 5분 AMRAP', () => {
  it('5분에 끝나고 한 라운드는 20점이다', () => {
    const w = createWod({ wodId: 'intro5' });
    expect(w.clock.timeCapSec).toBe(300);
    expect(roundPointsOf(w.def)).toBe(20);
    const r = simulateBeat({ bot: 'exact', seed: 1, wodId: 'intro5' });
    expect(r.t).toBe(300);
    expect(r.points).toBeGreaterThan(20);
    expect(r.rounds).toBeGreaterThanOrEqual(1);
    expect(finished(r)).toBe(false);
  });

  it('목표 횟수가 정의를 따른다(데드리프트 5회면 버피로 넘어간다)', () => {
    const w = createWod({ wodId: 'intro5' });
    startWod(w);
    const bot = createBeatBot('exact', { seed: 1 });
    for (let i = 0; i < 120 / DT && w.reps.deadlift < 5; i += 1) stepWod(w, bot.think(w), DT);
    expect(w.reps.deadlift).toBe(5);
    for (let i = 0; i < 5 / DT && !w.trans && w.ex === 'deadlift'; i += 1) {
      stepWod(w, bot.think(w), DT);
    }
    expect(w.trans?.next ?? w.ex).toBe('burpee');
  });
});

describe('3라운드 포 타임', () => {
  const run = (bot = 'exact', seed = 1) => simulateBeat({ bot, seed, wodId: 'fortime3' });

  it('봇이 시간 제한 안에 완주하고 완주 시간이 기록된다', () => {
    const r = run();
    expect(finished(r)).toBe(true);
    expect(r.rounds).toBe(3);
    expect(r.points).toBe(60);
    expect(r.rowM).toBe(300);
    expect(r.t).toBeLessThan(600);
    expect(r.text).toMatch(/^\d\d:\d\d$/);
  });

  it('완주하면 끝 사건을 한 번 내고 그 뒤에는 아무것도 바뀌지 않는다', () => {
    const w = createWod({ wodId: 'fortime3' });
    startWod(w);
    const bot = createBeatBot('exact', { seed: 1 });
    let ends = 0;
    for (let i = 0; i < 60 * 600 && w.phase === 'run'; i += 1) {
      ends += stepWod(w, bot.think(w), DT).filter((e) => e === 'end').length;
    }
    expect(w.phase).toBe('done');
    expect(ends).toBe(1);
    expect(w.result.completed).toBe(true);
    const t = w.clock.t;
    const snap = JSON.stringify([w.points, w.reps, w.rowMeters, w.round]);
    for (let i = 0; i < 600; i += 1) stepWod(w, bot.think(w), DT);
    expect(JSON.stringify([w.points, w.reps, w.rowMeters, w.round])).toBe(snap);
    expect(w.clock.t).toBe(t);
    expect(wodScore(w).timeSec).toBe(t);
  });

  it('시간 제한 안에 못 끝내면 CAP 으로 기록한다', () => {
    const w = createWod({ wodId: 'fortime3' });
    startWod(w);
    w.points = 12;
    stepWod(w, false, 700);
    expect(w.phase).toBe('done');
    expect(w.result.completed).toBe(false);
    expect(wodScore(w).text).toBe('CAP 12점');
    expect(wodScore(w).completed).toBe(false);
  });

  it('플레이 수준이 완주 시간에 영향을 준다(정확한 봇과 늦게만 누르는 봇의 시간이 다르다)', () => {
    const exact = run('exact');
    const late = run('late');
    expect(finished(exact) && finished(late)).toBe(true);
    expect(exact.t).not.toBeCloseTo(late.t, 0);
    expect(Math.max(exact.t, late.t)).toBeLessThan(WODS.fortime3.timeCapSec);
  });

  it('시계는 완주 전에는 지난 시간, AMRAP 은 남은 시간을 보여 준다', () => {
    const f = createWod({ wodId: 'fortime3' });
    expect(clockText(f)).toBe('00:00');
    f.clock.t = 75;
    expect(clockText(f)).toBe('01:15');
    const a = createWod();
    expect(clockText(a)).toBe('12:00');
    a.clock.t = 75;
    expect(clockText(a)).toBe('10:45');
  });
});

describe('setWodDef', () => {
  it('시작 대기에서 바꾸면 조작과 중량이 이어진다', () => {
    const w = createWod({ loadRel: 0.8 });
    expect(setWodDef(w, 'intro5')).toBe(true);
    expect(w.def.id).toBe('intro5');
    expect(w.mode).toBe('S');
    expect(w.loadRel).toBe(0.8);
    expect(w.clock.timeCapSec).toBe(300);
  });

  it('도는 중에는 거절한다', () => {
    const w = createWod();
    startWod(w);
    expect(setWodDef(w, 'fortime3')).toBe(false);
    expect(w.def.id).toBe(DEFAULT_WOD_ID);
  });

  it('재시작과 연습 뒤에도 같은 WOD 다', () => {
    const w = createWod({ wodId: 'fortime3' });
    startWod(w);
    resetWod(w);
    expect(w.def.id).toBe('fortime3');
    expect(startPractice(w, 'burpee')).toBe(true);
    expect(w.def.id).toBe('fortime3');
  });

  it('끝난 판 뒤에는 바꿀 수 있다', () => {
    const w = createWod();
    startWod(w);
    stepWod(w, false, 800);
    expect(w.phase).toBe('done');
    expect(setWodDef(w, 'intro5')).toBe(true);
    expect(w.phase).toBe('ready');
  });
});

describe('HUD 모델', () => {
  it('포 타임은 ROUND n / N 을 보여 주고 AMRAP 은 ROUND n 이다', () => {
    expect(hudModel(createWod({ wodId: 'fortime3' })).roundLabel).toBe('ROUND 1 / 3');
    expect(hudModel(createWod()).roundLabel).toBe('ROUND 1');
  });

  it('시작 화면 설명이 정의에서 만들어진다', () => {
    // STEP 25-1: AMRAP 과 포 타임에 쉬운 말 풀이를 붙였다(의도된 변경)
    expect(wodDesc(WODS.amrap12)).toBe(
      '12분 AMRAP(시간 안에 최대한 많이): 데드리프트 10, 버피 10, 로잉 200m 를 한 라운드로 돈다',
    );
    expect(wodDesc(WODS.fortime3)).toBe(
      '3라운드 포 타임(빨리 끝내기, 10분 제한): 데드리프트 5, 버피 5, 로잉 100m 를 한 라운드로 가장 빨리 끝낸다',
    );
    expect(hudModel(createWod({ wodId: 'intro5' })).wodName).toBe('입문 5분 AMRAP');
  });

  it('화이트보드 글: 기본 판은 기존 글과 같고 다른 판은 정의를 따른다', () => {
    expect(boardLinesOf(WODS.amrap12)).toEqual([
      'TODAY WOD',
      'AMRAP 12:00',
      '10  DEADLIFT',
      '10  BURPEE',
      '200 m  ROW',
    ]);
    expect(boardLinesOf(WODS.intro5)[1]).toBe('AMRAP 05:00');
    expect(boardLinesOf(WODS.fortime3)).toEqual([
      'TODAY WOD',
      '3 ROUNDS FOR TIME',
      '5  DEADLIFT',
      '5  BURPEE',
      '100 m  ROW',
    ]);
  });
});

describe('STEP 10 새 WOD', () => {
  it('스프린트 8분은 8분에 끝나고 한 라운드는 31점이다', () => {
    const w = createWod({ wodId: 'sprint8' });
    expect(w.clock.timeCapSec).toBe(480);
    expect(roundPointsOf(w.def)).toBe(31);
    const r = simulateBeat({ bot: 'exact', seed: 1, wodId: 'sprint8' });
    expect(r.t).toBe(480);
    expect(r.rounds).toBeGreaterThanOrEqual(2);
    expect(finished(r)).toBe(false);
  });

  it('5라운드 포 타임은 100점이고 제한 안에 완주한다', () => {
    expect(totalPointsOf(WODS.fortime5)).toBe(100);
    const r = simulateBeat({ bot: 'exact', seed: 1, wodId: 'fortime5' });
    expect(finished(r)).toBe(true);
    expect(r.points).toBe(100);
    expect(r.t).toBeLessThan(WODS.fortime5.timeCapSec);
  });

  it('칩퍼는 한 라운드에 80점을 순서대로 끝내고 제한 안에 완주한다', () => {
    expect(WODS.chipper.rounds).toBe(1);
    expect(totalPointsOf(WODS.chipper)).toBe(80);
    const r = simulateBeat({ bot: 'exact', seed: 1, wodId: 'chipper' });
    expect(finished(r)).toBe(true);
    expect(r.points).toBe(80);
    expect(r.t).toBeLessThan(WODS.chipper.timeCapSec);
  });

  it('새 WOD 도 id 와 version 이 정의되고 기존 판과 겹치지 않는다', () => {
    for (const id of ['sprint8', 'fortime5', 'chipper']) {
      expect(WODS[id].id).toBe(id);
      expect(WODS[id].version).toBeGreaterThanOrEqual(1);
      expect(isWodId(id)).toBe(true);
    }
    expect(new Set(WOD_IDS).size).toBe(WOD_IDS.length);
  });

  it('주간 계획이 가리키는 WOD 는 모두 정의돼 있다', async () => {
    const { WEEK_PLAN } = await import('./day.js');
    for (const id of WEEK_PLAN) if (id) expect(isWodId(id)).toBe(true);
    expect(new Set(WEEK_PLAN.filter(Boolean)).size).toBeGreaterThanOrEqual(5);
  });
});
