import { describe, expect, it } from 'vitest';
import {
  currentGoal,
  FIRST_WEEK,
  goalLine,
  goalProgress,
  goalStates,
  myRivalBest,
  npcContextLines,
  RIVAL,
  rivalRecord,
} from './goals.js';
import { createLog } from './training-log.js';
import { createDay } from './day.js';
import { createTalk, pressTalk } from '../world/npc-talk.js';
import { FIRST_WOD_ID, WODS } from '../data/wods.js';

// 합성 일지 항목(필요한 필드만 쓴다)
const entry = (o = {}) => ({
  wodId: 'amrap12',
  type: 'amrap',
  mode: 'A',
  totalLb: 135,
  points: 100,
  noReps: 0,
  completed: false,
  timeSec: null,
  day: 1,
  condition: 1,
  ...o,
});
const logOf = (...entries) => ({ ...createLog(), entries });
const dayOf = (day, condition = 1) => ({ ...createDay(), day, condition });
const ctxOf = (log, day = dayOf(1)) => ({ log, day });

describe('라이벌 기록', () => {
  it('날짜가 갈수록 오르고 상한에서 멈춘다', () => {
    expect(rivalRecord(1)).toBe(RIVAL.base);
    expect(rivalRecord(2)).toBe(RIVAL.base + RIVAL.perDay);
    expect(rivalRecord(7)).toBe(RIVAL.base + 6 * RIVAL.perDay);
    expect(rivalRecord(100000)).toBe(RIVAL.cap);
  });

  it('이상한 날짜 값에도 숫자가 나온다', () => {
    for (const d of [0, -3, NaN, undefined, 1.7])
      expect(Number.isFinite(rivalRecord(d))).toBe(true);
  });

  it('135 lb 이상 12분 AMRAP 기록만 겨룬다(가벼운 무게와 다른 WOD 는 뺀다)', () => {
    const log = logOf(
      entry({ totalLb: 95, points: 200 }),
      entry({ wodId: 'intro5', points: 300 }),
      entry({ totalLb: 135, points: 110 }),
      entry({ totalLb: 185, points: 120 }),
    );
    expect(myRivalBest(log)).toBe(120);
    expect(myRivalBest(createLog())).toBeNull();
    expect(myRivalBest(logOf(entry({ totalLb: 95, points: 200 })))).toBeNull();
  });
});

describe('첫 주 목표', () => {
  it('빈 일지에서는 아무것도 안 했고 첫 목표가 첫 WOD 이다(STEP 21-3: 12분 AMRAP 에서 바뀜)', () => {
    const p = goalProgress(ctxOf(createLog()));
    expect(p.done).toBe(0);
    expect(p.total).toBe(FIRST_WEEK.length);
    expect(FIRST_WEEK).toHaveLength(7);
    expect(p.current.id).toBe('first-wod');
    expect(p.current.text).toBe('첫 WOD 끝내기');
  });

  it('목표 순서: 첫 WOD, 입문 5분, 포 타임, 12분 AMRAP, 무게, 쉬기, 승우', () => {
    expect(FIRST_WEEK.map((g) => g.id)).toEqual([
      'first-wod',
      'intro',
      'fortime',
      'first-amrap',
      'heavy',
      'rest',
      'rival',
    ]);
  });

  it('첫 WOD 목표: 어떤 판이든 한 판이라도 있으면 채워진다(예전 저장도 이미 끝난 것으로 본다)', () => {
    const done = (log) => goalStates(ctxOf(log)).find((g) => g.id === 'first-wod').done;
    expect(done(createLog())).toBe(false);
    expect(done(logOf(entry({ wodId: FIRST_WOD_ID, type: 'fortime', totalLb: 45 })))).toBe(true);
    expect(done(logOf(entry()))).toBe(true); // 12분 AMRAP 부터 한 예전 저장
  });

  it('한 일에 따라 하나씩 채워진다', () => {
    const log = logOf(
      entry({ wodId: 'amrap12' }),
      entry({ wodId: 'intro5', totalLb: 95 }),
      entry({ wodId: 'fortime3', type: 'fortime', completed: true, timeSec: 240 }),
    );
    const ids = goalStates(ctxOf(log))
      .filter((g) => g.done)
      .map((g) => g.id);
    expect(ids).toEqual(['first-wod', 'intro', 'fortime', 'first-amrap', 'heavy']);
  });

  it('포 타임은 완주해야 채워진다(CAP 은 안 된다)', () => {
    const cap = logOf(entry({ wodId: 'fortime3', type: 'fortime', completed: false }));
    expect(goalStates(ctxOf(cap)).find((g) => g.id === 'fortime').done).toBe(false);
  });

  it('쉬는 날: 판이 없는 지난 날이 있어야 채워진다', () => {
    const log = logOf(entry({ day: 1 }), entry({ day: 3 }));
    const rest = (day) => goalStates(ctxOf(log, dayOf(day))).find((g) => g.id === 'rest').done;
    expect(rest(1)).toBe(false);
    expect(rest(2)).toBe(false); // 1일차에 했다
    expect(rest(3)).toBe(true); // 2일차가 비었다
    // 옛 항목(day 0)은 날짜로 세지 않는다
    expect(
      goalStates(ctxOf(logOf(entry({ day: 0 })), dayOf(2))).find((g) => g.id === 'rest').done,
    ).toBe(true);
  });

  it('승우 기록 넘기기: 그날의 라이벌 기록보다 높아야 하고 같으면 안 된다', () => {
    const at = (points, day) =>
      goalStates(ctxOf(logOf(entry({ points })), dayOf(day))).find((g) => g.id === 'rival').done;
    expect(at(rivalRecord(1), 1)).toBe(false);
    expect(at(rivalRecord(1) + 1, 1)).toBe(true);
    // 날이 지나 라이벌이 올라가면 옛 기록으로는 다시 모자란다
    expect(at(rivalRecord(1) + 1, 30)).toBe(false);
  });

  it('줄글: 진행 수와 지금 목표, 다 하면 달성 문구', () => {
    expect(goalLine(ctxOf(createLog()))).toBe('첫 주 목표 0/7 첫 WOD 끝내기');
    expect(goalLine(ctxOf(logOf(entry())))).toMatch(/^첫 주 목표 3\/7 /);
    const all = logOf(
      entry({ day: 1, points: 999 }),
      entry({ wodId: 'intro5', day: 1 }),
      entry({ wodId: 'fortime3', type: 'fortime', completed: true, timeSec: 200, day: 3 }),
    );
    const ctx = ctxOf(all, dayOf(4));
    expect(goalLine(ctx)).toBe('첫 주 목표 모두 달성');
    expect(currentGoal(ctx)).toBeNull();
  });

  it('줄글에 가운뎃점과 줄표가 없다', () => {
    for (const log of [createLog(), logOf(entry())]) {
      expect(goalLine(ctxOf(log))).not.toMatch(/[·—]/);
    }
  });
});

describe('코치 상현', () => {
  const lines = (log, day, phase) => npcContextLines('sanghyun', phase, ctxOf(log, day));

  it('운동 전: 오늘의 훈련을 권하고 목표 줄이 따라온다', () => {
    const out = lines(logOf(entry({ wodId: 'intro5' })), dayOf(1), 'before');
    expect(out[0]).toContain('12분 AMRAP');
    expect(out.at(-1)).toMatch(/^첫 주 목표/);
  });

  it('처음 온 날(일지가 비었다): 첫 WOD 를 권하고 부담을 덜어 준다', () => {
    const out = lines(createLog(), dayOf(1), 'before');
    expect(out[0]).toContain('첫 WOD');
    expect(out[0]).toContain('1라운드');
    expect(out[0]).not.toContain('12분 AMRAP');
    expect(out.at(-1)).toBe('첫 주 목표 0/7 첫 WOD 끝내기');
    // 컨디션이 낮아도, 일요일이어도 처음 온 날은 첫 WOD 다
    expect(lines(createLog(), dayOf(1, 0.3), 'before')[0]).toContain('첫 WOD');
    expect(lines(createLog(), dayOf(7), 'before')[0]).toContain('첫 WOD');
  });

  it('첫 WOD 를 끝낸 직후: 축하하고 내일 할 일을 말한다(노렙을 나무라지 않는다)', () => {
    const first = logOf(
      entry({ wodId: FIRST_WOD_ID, type: 'fortime', totalLb: 45, noReps: 5, completed: true }),
    );
    const out = lines(first, dayOf(1), 'after');
    expect(out[0]).toContain('첫 WOD');
    expect(out[0]).not.toContain('노렙');
    expect(out.some((l) => l.includes('내일') && l.includes(WODS.intro5.short))).toBe(true);
    expect(out.at(-1)).toBe('첫 주 목표 1/7 입문 5분 한 판 끝내기');
  });

  it('첫 WOD 를 또 하면 평범한 코치 말로 돌아온다(축하와 내일 줄이 없다)', () => {
    const again = logOf(
      entry({ wodId: FIRST_WOD_ID, type: 'fortime', totalLb: 45, points: 30, completed: true }),
      entry({ wodId: FIRST_WOD_ID, type: 'fortime', totalLb: 45, points: 20, completed: true }),
    );
    const out = lines(again, dayOf(1), 'after');
    expect(out.some((l) => l.includes('내일'))).toBe(false);
    expect(out[0]).toContain('20점');
  });

  // 리뷰 지적(STEP 21-3): 축하는 「첫 WOD 를 처음 완주한 판」에만 나온다
  it('첫 WOD 를 시간 안에 못 끝냈으면 완주 축하도 내일 줄도 없다', () => {
    const dnf = logOf(
      entry({ wodId: FIRST_WOD_ID, type: 'fortime', totalLb: 45, completed: false }),
    );
    const out = lines(dnf, dayOf(1), 'after');
    expect(out.join('\n')).not.toContain('완주예요');
    expect(out.some((l) => l.includes('내일'))).toBe(false);
  });

  it('못 끝낸 뒤 다시 해서 처음 완주하면 그 판에 축하한다', () => {
    const retry = logOf(
      entry({ wodId: FIRST_WOD_ID, type: 'fortime', totalLb: 45, completed: false }),
      entry({ wodId: FIRST_WOD_ID, type: 'fortime', totalLb: 45, completed: true }),
    );
    const out = lines(retry, dayOf(1), 'after');
    expect(out[0]).toContain('완주예요');
    expect(out.some((l) => l.includes('내일'))).toBe(true);
  });

  it('이미 완주한 첫 WOD 를 다른 무게로 다시 해도 축하를 되풀이하지 않는다', () => {
    const heavier = logOf(
      entry({ wodId: FIRST_WOD_ID, type: 'fortime', totalLb: 45, completed: true }),
      entry({ wodId: FIRST_WOD_ID, type: 'fortime', totalLb: 135, completed: true }),
    );
    const out = lines(heavier, dayOf(2), 'after');
    expect(out.join('\n')).not.toContain('완주예요');
    expect(out.some((l) => l.includes('내일'))).toBe(false);
  });

  it('내일이 쉬는 날이면 훈련이 아니라 쉬는 날이라고 말한다', () => {
    const first = logOf(
      entry({ wodId: FIRST_WOD_ID, type: 'fortime', totalLb: 45, completed: true }),
    );
    const out = lines(first, dayOf(6), 'after'); // 7일차는 쉬는 날
    const tomorrow = out.find((l) => l.includes('내일'));
    expect(tomorrow).toContain('쉬는 날');
    expect(tomorrow).not.toContain(WODS.intro5.short);
  });

  it('쉬는 날(일요일)과 컨디션이 낮은 날은 쉬라고 한다', () => {
    // 일지가 비었으면 처음 온 날이라 첫 WOD 를 권한다(위 테스트). 쉬는 날과 낮은 컨디션은 한 판이라도 한 뒤의 이야기다
    const played = logOf(entry({ wodId: 'intro5' }));
    expect(lines(played, dayOf(7), 'before')[0]).toContain('쉬는 날');
    expect(lines(played, dayOf(1, 0.4), 'before')[0]).toContain('컨디션이 낮아요');
  });

  it('운동 후: 첫 기록, 신기록, 노렙 많음을 구분한다', () => {
    const first = lines(logOf(entry()), dayOf(1), 'after')[0];
    expect(first).toContain('처음');
    const pb = lines(logOf(entry({ points: 100 }), entry({ points: 120 })), dayOf(1), 'after')[0];
    expect(pb).toContain('신기록');
    const plain = lines(
      logOf(entry({ points: 120 }), entry({ points: 100 })),
      dayOf(1),
      'after',
    )[0];
    expect(plain).toContain('100점');
    const sloppy = lines(logOf(entry({ noReps: 4 })), dayOf(1), 'after')[0];
    expect(sloppy).toContain('노렙이 4번');
  });

  it('운동 후 컨디션이 바닥이면 집에 가서 자라고 한다', () => {
    const out = lines(logOf(entry()), dayOf(1, 0.3), 'after');
    expect(out.some((l) => l.includes('자요'))).toBe(true);
    expect(lines(logOf(entry()), dayOf(1, 1), 'after').some((l) => l.includes('자요'))).toBe(false);
  });

  it('운동 후 판이 없어도 깨지지 않는다', () => {
    expect(lines(createLog(), dayOf(1), 'after')).toEqual(['첫 주 목표 0/7 첫 WOD 끝내기']);
  });
});

describe('라이벌 승우', () => {
  const lines = (log, day, phase = 'before') => npcContextLines('seungwoo', phase, ctxOf(log, day));

  it('기록이 없으면 자기 기록을 말하고 도전하라고 한다', () => {
    const out = lines(createLog(), dayOf(1));
    expect(out).toHaveLength(1);
    expect(out[0]).toContain(`${rivalRecord(1)}점`);
    expect(out[0]).toContain('135 lb');
  });

  it('운동 후 기록이 없으면 말이 없다(정해진 대사가 나온다)', () => {
    expect(lines(createLog(), dayOf(1), 'after')).toEqual([]);
  });

  it('모자라면 몇 점 더 필요한지, 넘기면 졌다고 한다', () => {
    const behind = lines(logOf(entry({ points: 95 })), dayOf(1))[0];
    expect(behind).toContain('95점');
    expect(behind).toContain('점만 더');
    const need = Number(behind.match(/(\d+)점만 더/)[1]);
    expect(95 + need).toBeGreaterThan(rivalRecord(1));
    expect(95 + need - 1).toBeLessThanOrEqual(rivalRecord(1));
    expect(lines(logOf(entry({ points: 150 })), dayOf(1))[0]).toContain('제가 졌네요');
  });

  it('상황 대사가 없는 NPC 는 빈 목록이다', () => {
    for (const id of ['jeonga', 'chaewon', 'cashew', 'nobody'])
      expect(npcContextLines(id, 'before', ctxOf(createLog()))).toEqual([]);
  });
});

describe('말 걸기와 상황 대사', () => {
  const talkAt = (provider) => {
    const t = createTalk();
    t.provider = provider;
    t.near = 'sanghyun';
    return t;
  };

  it('상황 대사가 정해진 대사보다 먼저 나오고 그다음에 정해진 대사가 이어진다', () => {
    const t = talkAt(() => ['상황 하나', '상황 둘']);
    pressTalk(t);
    expect(t.text).toBe('상황 하나');
    pressTalk(t);
    expect(t.text).toBe('상황 둘');
    pressTalk(t);
    expect(t.text).toBe('...오셨어요.');
  });

  it('provider 가 없거나 이상한 값을 줘도 정해진 대사만 나온다', () => {
    const a = createTalk();
    a.near = 'sanghyun';
    pressTalk(a);
    expect(a.text).toBe('...오셨어요.');
    const b = talkAt(() => null);
    pressTalk(b);
    expect(b.text).toBe('...오셨어요.');
  });

  it('provider 는 지금 묶음(phase)을 받는다', () => {
    const seen = [];
    const t = talkAt((id, phase) => {
      seen.push([id, phase]);
      return [];
    });
    pressTalk(t);
    t.phase = 'after';
    t.open = null;
    t.near = 'sanghyun';
    pressTalk(t);
    expect(seen).toEqual([
      ['sanghyun', 'before'],
      ['sanghyun', 'after'],
    ]);
  });
});
