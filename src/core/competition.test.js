import { describe, expect, it } from 'vitest';
import {
  bestMedal,
  CAREER_KEY,
  compLine,
  createCareer,
  currentStageId,
  eligibility,
  grantBonus,
  loadCareer,
  medalOfRank,
  parseCareer,
  qualified,
  resolveRun,
  resultLine,
  saveCareer,
  serializeCareer,
  standingsOf,
} from './competition.js';
import { COMPETITIONS } from '../data/competitions.js';
import { createWallet } from './economy.js';
import { createLog } from './training-log.js';
import { createDay } from './day.js';

const ID = 'open1';
const Q = COMPETITIONS[ID].stages[0];
const F = COMPETITIONS[ID].stages[1];

const entry = (o = {}) => ({
  runId: 'r1',
  totalLb: 135,
  points: 149,
  timeSec: null,
  completed: false,
  day: 7,
  ...o,
});
const finalEntry = (timeSec, o = {}) =>
  entry({ wodId: 'fortime3', completed: true, timeSec, points: 0, ...o });
const wallet0 = () => createWallet();

// 예선을 넘긴 기록
function qualifiedCareer() {
  const r = resolveRun(createCareer(), wallet0(), ID, 'qualifier', entry({ runId: 'q1' }));
  return r.career;
}

describe('순위표', () => {
  it('AMRAP: 점수가 높을수록 앞이고 동률이면 선수가 앞선다', () => {
    expect(standingsOf(Q, { points: 149 }).rank).toBe(1);
    expect(standingsOf(Q, { points: 125 }).rank).toBe(2); // 128 만 앞
    expect(standingsOf(Q, { points: 120 }).rank).toBe(3); // 128 121 이 앞
    expect(standingsOf(Q, { points: 128 }).rank).toBe(2); // 동률은 승우가 앞
    expect(standingsOf(Q, { points: 0 }).rank).toBe(5);
    expect(standingsOf(Q, {}).rank).toBe(5);
  });

  it('포 타임: 빠를수록 앞이고 못 끝내면 맨 뒤다', () => {
    expect(standingsOf(F, { completed: true, timeSec: 236 }).rank).toBe(1);
    expect(standingsOf(F, { completed: true, timeSec: 250 }).rank).toBe(2);
    expect(standingsOf(F, { completed: true, timeSec: 400 }).rank).toBe(5);
    expect(standingsOf(F, { completed: false, timeSec: 100 }).rank).toBe(5);
  });

  it('표에 내가 한 줄 있고 순위가 1부터 이어진다', () => {
    const { rows, rank } = standingsOf(Q, { points: 125 });
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(rows.filter((r) => r.me)).toHaveLength(1);
    expect(rows[rank - 1].me).toBe(true);
  });
});

describe('참가 조건', () => {
  const ctx = (day, entries = []) => ({
    log: { ...createLog(), entries },
    day: { ...createDay(), day },
  });
  const e = (o) => ({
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

  it('처음에는 못 나가고 이유가 나온다', () => {
    const r = eligibility(ID, ctx(1));
    expect(r.ok).toBe(false);
    expect(r.reasons).toHaveLength(2);
  });

  it('날짜와 첫 주 목표를 모두 채워야 한다', () => {
    const entries = [
      e({ day: 1 }),
      e({ wodId: 'intro5', totalLb: 95, day: 2 }),
      e({ wodId: 'fortime3', type: 'fortime', completed: true, timeSec: 240, day: 3 }),
    ];
    expect(eligibility(ID, ctx(5, entries)).ok).toBe(false); // 날짜가 모자람
    expect(eligibility(ID, ctx(7, [])).ok).toBe(false); // 목표가 모자람
    expect(eligibility(ID, ctx(7, entries)).ok).toBe(true);
  });

  it('모르는 대회는 못 나간다', () => {
    expect(eligibility('nope', ctx(7)).ok).toBe(false);
  });
});

describe('예선', () => {
  it('처음에는 예선 차례다', () => {
    expect(currentStageId(createCareer(), ID)).toBe('qualifier');
    expect(currentStageId(createCareer(), 'nope')).toBeNull();
  });

  it('3위 안이면 본선에 오르고 보너스는 한 번만 준다', () => {
    const w = wallet0();
    const r = resolveRun(createCareer(), w, ID, 'qualifier', entry());
    expect(r.ok).toBe(true);
    expect(r.result.rank).toBe(1);
    expect(r.result.advanced).toBe(true);
    expect(r.result.reward).toEqual(Q.reward);
    expect(r.wallet.yen).toBe(w.yen + Q.reward.yen);
    expect(r.wallet.xp).toBe(w.xp + Q.reward.xp);
    expect(qualified(r.career, ID)).toBe(true);
    expect(currentStageId(r.career, ID)).toBe('final');
    expect(w.yen).toBe(wallet0().yen); // 원래 지갑은 그대로
  });

  it('4위 이하면 본선에 못 오르고 다시 도전할 수 있다', () => {
    const r = resolveRun(createCareer(), wallet0(), ID, 'qualifier', entry({ points: 110 }));
    expect(r.ok).toBe(true);
    expect(r.result.rank).toBe(4);
    expect(r.result.advanced).toBe(false);
    expect(r.result.reward).toEqual({ yen: 0, xp: 0 });
    expect(currentStageId(r.career, ID)).toBe('qualifier');
    const again = resolveRun(r.career, r.wallet, ID, 'qualifier', entry({ runId: 'r2' }));
    expect(again.ok).toBe(true);
    expect(again.result.advanced).toBe(true);
  });

  it('가벼운 무게(스케일)는 순위에 안 든다', () => {
    const r = resolveRun(createCareer(), wallet0(), ID, 'qualifier', entry({ totalLb: 95 }));
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('scaled');
    expect(r.career.results).toHaveLength(0);
  });

  it('같은 runId 는 한 번만 반영한다', () => {
    const a = resolveRun(createCareer(), wallet0(), ID, 'qualifier', entry());
    const b = resolveRun(a.career, a.wallet, ID, 'final', entry());
    expect(b.reason).toBe('duplicate');
    expect(b.wallet.yen).toBe(a.wallet.yen);
  });

  it('예선을 넘긴 뒤에 예선으로는 반영되지 않는다', () => {
    const c = qualifiedCareer();
    const r = resolveRun(c, wallet0(), ID, 'qualifier', entry({ runId: 'r9' }));
    expect(r.reason).toBe('wrong-stage');
  });

  it('본선 차례가 아닐 때 본선 판은 반영되지 않는다', () => {
    const r = resolveRun(createCareer(), wallet0(), ID, 'final', finalEntry(200));
    expect(r.reason).toBe('wrong-stage');
  });

  it('runId 가 없거나 모르는 대회와 단계는 거절한다', () => {
    expect(
      resolveRun(createCareer(), wallet0(), ID, 'qualifier', entry({ runId: '' })).reason,
    ).toBe('no-run-id');
    expect(resolveRun(createCareer(), wallet0(), 'nope', 'qualifier', entry()).reason).toBe(
      'unknown',
    );
    expect(resolveRun(createCareer(), wallet0(), ID, 'semi', entry()).reason).toBe('unknown');
    expect(resolveRun(createCareer(), wallet0(), ID, 'qualifier', null).reason).toBe('unknown');
  });
});

describe('본선과 메달', () => {
  const finalRun = (career, wallet, id, sec) =>
    resolveRun(career, wallet, ID, 'final', finalEntry(sec, { runId: id }));

  it('순위가 메달이 된다', () => {
    expect(medalOfRank(ID, 1)).toBe('gold');
    expect(medalOfRank(ID, 2)).toBe('silver');
    expect(medalOfRank(ID, 3)).toBe('bronze');
    expect(medalOfRank(ID, 4)).toBeNull();
    expect(medalOfRank('nope', 1)).toBeNull();
  });

  it('1위면 금메달과 보너스를 받는다', () => {
    const c = qualifiedCareer();
    const w = wallet0();
    const r = finalRun(c, w, 'f1', 236);
    expect(r.result.medal).toBe('gold');
    expect(r.result.medalImproved).toBe(true);
    expect(r.result.reward).toEqual({ yen: 3000, xp: 300 });
    expect(r.wallet.yen).toBe(w.yen + 3000);
    expect(bestMedal(r.career, ID)).toBe('gold');
  });

  it('4위 이하나 못 끝낸 판은 메달이 없고 다시 나갈 수 있다', () => {
    const c = qualifiedCareer();
    const slow = finalRun(c, wallet0(), 'f1', 400);
    expect(slow.result.medal).toBeNull();
    expect(slow.result.reward).toEqual({ yen: 0, xp: 0 });
    const cap = resolveRun(c, wallet0(), ID, 'final', {
      ...finalEntry(0, { runId: 'f2' }),
      completed: false,
    });
    expect(cap.result.rank).toBe(5);
    expect(cap.result.medal).toBeNull();
    expect(currentStageId(slow.career, ID)).toBe('final');
  });

  it('더 좋은 메달일 때만 차액을 준다(같은 메달 반복 파밍 막기)', () => {
    let c = qualifiedCareer();
    let w = wallet0();
    const bronze = finalRun(c, w, 'f1', 300); // 정아(290)보다 느리고 서윤(330)보다 빠르니 4위
    expect(bronze.result.rank).toBe(4);
    const b = finalRun(c, w, 'f2', 285); // 3위
    expect(b.result.medal).toBe('bronze');
    expect(b.result.reward).toEqual({ yen: 1000, xp: 100 });
    c = b.career;
    w = b.wallet;
    const same = finalRun(c, w, 'f3', 286);
    expect(same.result.medal).toBe('bronze');
    expect(same.result.medalImproved).toBe(false);
    expect(same.result.reward).toEqual({ yen: 0, xp: 0 });
    c = same.career;
    w = same.wallet;
    const gold = finalRun(c, w, 'f4', 200);
    expect(gold.result.reward).toEqual({ yen: 3000 - 1000, xp: 300 - 100 });
    const worse = finalRun(gold.career, gold.wallet, 'f5', 280);
    expect(worse.result.reward).toEqual({ yen: 0, xp: 0 });
    expect(bestMedal(worse.career, ID)).toBe('gold');
  });

  it('보너스로 레벨이 오르면 지갑 레벨이 따라온다', () => {
    const w = { ...wallet0(), xp: 0, level: 1 };
    const next = grantBonus(w, { yen: 0, xp: 100000 });
    expect(next.level).toBeGreaterThan(1);
    expect(grantBonus(w, null)).toEqual(w);
    expect(grantBonus(w, { yen: -5, xp: NaN })).toEqual(w);
  });
});

describe('저장', () => {
  const full = () => {
    const a = resolveRun(createCareer(), wallet0(), ID, 'qualifier', entry({ runId: 'q1' }));
    return resolveRun(a.career, a.wallet, ID, 'final', finalEntry(236, { runId: 'f1' })).career;
  };

  it('저장했다가 읽으면 같다', () => {
    const c = full();
    const back = parseCareer(serializeCareer(c));
    expect(back.invalid).toBe(false);
    expect(back.career).toEqual(c);
  });

  it('깨졌거나 모르는 버전이면 빈 기록이다', () => {
    for (const raw of ['', 'x{', null, '[]', '{"v":2,"results":[]}', '{"results":[]}', 7]) {
      const r = parseCareer(raw);
      expect(r.invalid).toBe(true);
      expect(r.career.results).toEqual([]);
    }
  });

  it('깨진 항목만 버리고 같은 runId 는 먼저 것만 남긴다', () => {
    const good = full().results[0];
    const raw = JSON.stringify({
      v: 1,
      results: [
        good,
        { ...good },
        null,
        { ...good, runId: '' },
        { ...good, runId: 'x', comp: 'nope' },
        { ...good, runId: 'y', rank: 0 },
        { ...good, runId: 'z', rank: 9, size: 5 },
      ],
    });
    expect(parseCareer(raw).career.results).toEqual([good]);
  });

  it('저장된 advanced 와 medal 을 믿지 않고 순위에서 다시 구한다', () => {
    const base = full().results[0];
    const raw = JSON.stringify({
      v: 1,
      results: [{ ...base, rank: 4, advanced: true, medal: 'gold' }],
    });
    const r = parseCareer(raw).career.results[0];
    expect(r.advanced).toBe(false);
    expect(r.medal).toBeNull();
  });

  it('읽기와 쓰기는 저장소가 막혀도 터지지 않는다', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadCareer(throwing).results).toEqual([]);
    expect(loadCareer(null).results).toEqual([]);
    expect(saveCareer(throwing, createCareer())).toBe(false);
    expect(saveCareer(null, createCareer())).toBe(false);
    const mem = new Map();
    const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    expect(saveCareer(store, full())).toBe(true);
    expect(mem.has(CAREER_KEY)).toBe(true);
    expect(loadCareer(store).results).toHaveLength(2);
  });

  it('기록이 너무 많으면 오래된 것부터 버린다', () => {
    let c = createCareer();
    c = {
      ...c,
      results: Array.from({ length: 150 }, (_, i) => ({ ...full().results[0], runId: `r${i}` })),
    };
    const back = parseCareer(serializeCareer(c)).career;
    expect(back.results).toHaveLength(100);
    expect(back.results.at(-1).runId).toBe('r149');
  });
});

describe('화면 문구', () => {
  const ctxOk = {
    log: {
      ...createLog(),
      entries: [
        { wodId: 'amrap12', type: 'amrap', totalLb: 135, points: 100, day: 1 },
        { wodId: 'intro5', type: 'amrap', totalLb: 95, points: 50, day: 2 },
        { wodId: 'fortime3', type: 'fortime', totalLb: 135, completed: true, timeSec: 240, day: 3 },
      ],
    },
    day: { ...createDay(), day: 7 },
  };

  it('결과 줄: 예선 통과, 예선 탈락, 금메달, 메달 없음', () => {
    const q = resolveRun(createCareer(), wallet0(), ID, 'qualifier', entry());
    expect(resultLine(q.result)).toMatch(
      /예선 5명 중 1위\. 본선에 올랐다\. 보너스 \+500원, \+50 xp\./,
    );
    const miss = resolveRun(createCareer(), wallet0(), ID, 'qualifier', entry({ points: 50 }));
    expect(resultLine(miss.result)).toMatch(/5명 중 5위\. 본선은 3위 안이어야 한다/);
    const f = resolveRun(q.career, q.wallet, ID, 'final', finalEntry(236, { runId: 'f1' }));
    expect(resultLine(f.result)).toMatch(/본선 5명 중 1위\. 금메달\. 보너스 \+3,000원, \+300 xp\./);
    const none = resolveRun(q.career, q.wallet, ID, 'final', finalEntry(500, { runId: 'f2' }));
    expect(resultLine(none.result)).toMatch(/메달은 3위 안이다/);
  });

  it('안내 줄: 조건이 모자라면 이유, 되면 나갈 단계', () => {
    expect(compLine(ID, createCareer(), { log: createLog(), day: createDay() })).toMatch(
      /박스 오픈은 7일차부터/,
    );
    expect(compLine(ID, createCareer(), ctxOk)).toBe('박스 오픈 예선에 나갈 수 있어요.');
    expect(compLine('nope', createCareer(), ctxOk)).toBe('');
    expect(compLine(ID, qualifiedCareer(), ctxOk)).toBe('박스 오픈 본선에 나갈 수 있어요.');
  });

  it('문구에 가운뎃점과 줄표가 없다', () => {
    const q = resolveRun(createCareer(), wallet0(), ID, 'qualifier', entry());
    const f = resolveRun(q.career, q.wallet, ID, 'final', finalEntry(236, { runId: 'f1' }));
    for (const t of [
      resultLine(q.result),
      resultLine(f.result),
      compLine(ID, createCareer(), ctxOk),
    ])
      expect(t).not.toMatch(/[·—]/);
  });
});
