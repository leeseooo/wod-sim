import { describe, expect, it } from 'vitest';
import {
  bestLine,
  bestOf,
  bestsOf,
  createLog,
  entryFromWod,
  hasRun,
  isBetter,
  LOG_CAP,
  LOG_KEY,
  loadLog,
  parseLog,
  recentEntries,
  recordLine,
  recordStatus,
  saveLog,
  scoreText,
  serializeLog,
  settleOnce,
} from './training-log.js';
import { createWallet, loadWallet, saveWallet, summarizeWod } from './economy.js';
import { createWod, startPractice, startWod, stepWod } from './wod.js';
import { createBot, DT } from '../sim/bots.js';

// 한 판을 끝까지 돌려 끝난 wod 를 돌려준다
function playOut({ wodId, bot = 'pace', mode = 'A', seed = 1 } = {}) {
  const w = createWod({ mode, wodId });
  startWod(w);
  const b = createBot(bot, { seed });
  for (let i = 0; i < 60 * 900 && w.phase === 'run'; i += 1) stepWod(w, b.think(w), DT);
  return w;
}

const memStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    raw: m,
  };
};

const settle = (wallet, log, runId, w, totalLb = 135, at = 1000) =>
  settleOnce(wallet, log, runId, summarizeWod(w), ({ wallet: next, reward }) =>
    entryFromWod(w, { runId, at, totalLb, reward, level: next.level }),
  );

describe('기록 비교', () => {
  const base = { wodId: 'amrap12', mode: 'A', totalLb: 135, type: 'amrap' };

  it('AMRAP 은 점수가 높을수록 낫다', () => {
    expect(isBetter({ ...base, points: 150 }, { ...base, points: 149 })).toBe(true);
    expect(isBetter({ ...base, points: 149 }, { ...base, points: 149 })).toBe(false);
  });

  it('포 타임은 완주가 미완주보다 낫고, 완주끼리는 짧은 시간, 미완주끼리는 점수다', () => {
    const f = { ...base, wodId: 'fortime3', type: 'fortime' };
    const a = { ...f, completed: true, timeSec: 230, points: 60 };
    const b = { ...f, completed: true, timeSec: 240, points: 60 };
    const c = { ...f, completed: false, timeSec: null, points: 55 };
    const d = { ...f, completed: false, timeSec: null, points: 50 };
    expect(isBetter(a, b)).toBe(true);
    expect(isBetter(b, a)).toBe(false);
    expect(isBetter(a, c)).toBe(true);
    expect(isBetter(c, a)).toBe(false);
    expect(isBetter(c, d)).toBe(true);
  });

  it('조건(WOD, 조작, 무게)이 다르면 서로 견주지 않는다', () => {
    const w = playOut();
    let log = createLog();
    log = settle(createWallet(), log, 'a', w, 135).log;
    const other = { ...bestOf(log, { ...base, totalLb: 135 }) };
    expect(bestOf(log, { ...base, totalLb: 225 })).toBeNull();
    expect(bestOf(log, { ...base, mode: 'B' })).toBeNull();
    expect(bestOf(log, { ...base, wodId: 'intro5' })).toBeNull();
    expect(other.points).toBe(149);
  });

  it('첫 기록, 신기록, 아닌 기록을 가른다', () => {
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'a', w);
    expect(first.record.kind).toBe('first');
    // 같은 점수는 신기록이 아니다
    const same = settle(first.wallet, first.log, 'b', w);
    expect(same.record.kind).toBeNull();
    // 점수를 올려 만든 항목은 신기록이다
    const better = { ...first.entry, runId: 'c', points: first.entry.points + 1 };
    expect(recordStatus(same.log, better).kind).toBe('pb');
    const worse = { ...first.entry, runId: 'd', points: first.entry.points - 1 };
    expect(recordStatus(same.log, worse).kind).toBeNull();
  });

  it('bestsOf 는 조건마다 최고 하나만 준다', () => {
    const w = playOut();
    let wallet = createWallet();
    let log = createLog();
    for (const [i, lb] of [135, 135, 225].entries()) {
      const r = settle(wallet, log, `r${i}`, w, lb, i);
      wallet = r.wallet;
      log = r.log;
    }
    expect(log.entries).toHaveLength(3);
    expect(bestsOf(log)).toHaveLength(2);
  });
});

describe('같은 runId 는 한 번만 정산한다', () => {
  it('두 번째 정산은 지갑도 일지도 바꾸지 않는다', () => {
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'run-1', w);
    expect(first.ok).toBe(true);
    expect(first.wallet.runs).toBe(1);
    expect(hasRun(first.log, 'run-1')).toBe(true);
    const again = settle(first.wallet, first.log, 'run-1', w);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('duplicate');
    expect(again.wallet).toBe(first.wallet);
    expect(again.log).toBe(first.log);
    expect(again.wallet.yen).toBe(first.wallet.yen);
    expect(again.wallet.xp).toBe(first.wallet.xp);
  });

  it('다른 runId 면 다시 보상을 받는다', () => {
    const w = playOut();
    const a = settle(createWallet(), createLog(), 'a', w);
    const b = settle(a.wallet, a.log, 'b', w);
    expect(b.ok).toBe(true);
    expect(b.wallet.runs).toBe(2);
    expect(b.wallet.yen).toBe(a.wallet.yen + a.reward.yen);
  });

  it('runId 가 없거나 비었으면 정산하지 않는다', () => {
    const w = playOut();
    for (const id of [null, undefined, '', 3]) {
      const r = settleOnce(createWallet(), createLog(), id, summarizeWod(w), () => null);
      expect(r.ok).toBe(false);
      expect(r.reason).toBe('no-run-id');
    }
  });

  it('연습, 자유 모드, 끝나지 않은 판은 요약이 없어 정산하지 않고 일지에도 안 남는다', () => {
    const practice = createWod();
    expect(startPractice(practice, 'deadlift')).toBe(true);
    stepWod(practice, false, 5);
    expect(entryFromWod(practice, { runId: 'p', totalLb: 135 })).toBeNull();
    expect(settle(createWallet(), createLog(), 'p', practice).reason).toBe('no-result');

    const running = createWod();
    startWod(running);
    stepWod(running, false, 5);
    expect(entryFromWod(running, { runId: 'g', totalLb: 135 })).toBeNull();
    expect(settle(createWallet(), createLog(), 'g', running).reason).toBe('no-result');

    const free = createWod();
    free.free = true;
    expect(entryFromWod(free, { runId: 'f', totalLb: 135 })).toBeNull();
  });
});

describe('항목 내용', () => {
  it('WOD id 와 version, 조작, 무게, 점수, 보상, 레벨을 담는다', () => {
    const w = playOut({ wodId: 'intro5', mode: 'B' });
    const r = settle(createWallet(), createLog(), 'x', w, 185, 777);
    const e = r.entry;
    expect(e).toMatchObject({
      runId: 'x',
      at: 777,
      wodId: 'intro5',
      wodVersion: 1,
      type: 'amrap',
      mode: 'B',
      totalLb: 185,
      completed: false,
      timeSec: null,
    });
    expect(e.points).toBe(w.points);
    expect(e.yen).toBe(r.reward.yen);
    expect(e.xp).toBe(r.reward.xp);
    expect(e.level).toBe(r.wallet.level);
  });

  it('게임 안 날짜와 그 판의 시작 컨디션을 담고, 저장했다 읽어도 같다', () => {
    const w = createWod({ condition: 0.6 });
    startWod(w);
    const b = createBot('pace', { seed: 1 });
    for (let i = 0; i < 60 * 900 && w.phase === 'run'; i += 1) stepWod(w, b.think(w), DT);
    const r = settleOnce(createWallet(), createLog(), 'd1', summarizeWod(w), ({ wallet, reward }) =>
      entryFromWod(w, { runId: 'd1', at: 1, totalLb: 135, reward, level: wallet.level, day: 4 }),
    );
    expect(r.entry.day).toBe(4);
    expect(r.entry.condition).toBe(0.6);
    const st = memStorage();
    saveLog(st, r.log);
    const back = loadLog(st).entries[0];
    expect(back.day).toBe(4);
    expect(back.condition).toBe(0.6);
  });

  it('날짜와 컨디션이 없는 옛 항목은 날짜 0, 컨디션 1 로 읽는다', () => {
    const w = playOut();
    const e = settle(createWallet(), createLog(), 'old', w).entry;
    const legacy = { ...e };
    delete legacy.day;
    delete legacy.condition;
    const st = memStorage();
    st.setItem('wod-sim.trainingLog', JSON.stringify({ v: 1, entries: [legacy] }));
    const back = loadLog(st).entries[0];
    expect(back.day).toBe(0);
    expect(back.condition).toBe(1);
  });

  it('포 타임 완주 항목은 시간이 있다', () => {
    const w = playOut({ wodId: 'fortime3', bot: 'rush' });
    const e = settle(createWallet(), createLog(), 'ft', w).entry;
    expect(e.completed).toBe(true);
    expect(e.timeSec).toBeGreaterThan(0);
    expect(scoreText(e)).toMatch(/^\d\d:\d\d$/);
  });
});

describe('저장', () => {
  it('저장하고 읽으면 같다', () => {
    const w = playOut();
    const r = settle(createWallet(), createLog(), 'a', w);
    const st = memStorage();
    expect(saveLog(st, r.log)).toBe(true);
    expect(st.raw.has(LOG_KEY)).toBe(true);
    expect(loadLog(st)).toEqual(r.log);
  });

  it('저장소가 없거나 막혀도 죽지 않는다', () => {
    expect(loadLog(null)).toEqual(createLog());
    expect(saveLog(null, createLog())).toBe(false);
    const broken = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    };
    expect(loadLog(broken)).toEqual(createLog());
    expect(saveLog(broken, createLog())).toBe(false);
  });

  it('깨졌거나 모르는 버전이면 빈 일지로 돌아간다', () => {
    for (const raw of ['{{', 'null', '[]', '{"v":99,"entries":[]}', '{"entries":[]}']) {
      const r = parseLog(raw);
      expect(r.invalid).toBe(true);
      expect(r.log.entries).toEqual([]);
    }
  });

  it('깨진 항목만 버리고 runId 가 겹치면 먼저 나온 것만 남긴다', () => {
    const w = playOut();
    const e = settle(createWallet(), createLog(), 'ok', w).entry;
    const raw = JSON.stringify({
      v: 1,
      entries: [
        e,
        { ...e, points: 1 }, // 같은 runId
        { ...e, runId: '' },
        { ...e, runId: 'no-lb', totalLb: 0 },
        { ...e, runId: 'bad-type', type: 'emom' },
        { ...e, runId: 'ft-no-time', type: 'fortime', completed: true, timeSec: null },
        null,
        'x',
      ],
    });
    const { log, invalid } = parseLog(raw);
    expect(invalid).toBe(false);
    expect(log.entries).toHaveLength(1);
    expect(log.entries[0].points).toBe(e.points);
  });

  it('수가 많으면 오래된 것부터 버린다', () => {
    const w = playOut();
    const e = settle(createWallet(), createLog(), 'seed', w).entry;
    let log = createLog();
    let wallet = createWallet();
    for (let i = 0; i < LOG_CAP + 20; i += 1) {
      const r = settleOnce(wallet, log, `r${i}`, summarizeWod(w), () => ({ ...e, runId: `r${i}` }));
      wallet = r.wallet;
      log = r.log;
    }
    expect(log.entries).toHaveLength(LOG_CAP);
    expect(log.entries[0].runId).toBe('r20');
    expect(parseLog(serializeLog(log)).log.entries).toHaveLength(LOG_CAP);
  });

  it('지갑 저장과 따로라 기존 옷, 경험치, 프로필 키를 건드리지 않는다', () => {
    const st = memStorage();
    const wallet = { ...createWallet(), yen: 5000, xp: 700, level: 3 };
    saveWallet(st, wallet);
    st.setItem('wod-sim.profile', '{"created":true}');
    const before = [...st.raw.entries()];
    saveLog(st, createLog());
    for (const [k, v] of before) expect(st.getItem(k)).toBe(v);
    expect(loadWallet(st).yen).toBe(5000);
    expect(loadWallet(st).xp).toBe(700);
  });
});

describe('화면 문구', () => {
  it('결과와 시작 화면 글', () => {
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'a', w);
    expect(recordLine(first.record)).toBe('이 조건의 첫 기록');
    expect(recordLine({ kind: 'pb', prev: first.entry })).toBe('신기록! (이전 149점)');
    expect(recordLine({ kind: null, prev: first.entry }, first.entry)).toBe('이 조건 최고 149점');
    expect(recordLine({ kind: null, prev: null }, null)).toBe('');
    expect(bestLine(first.entry)).toBe('내 최고 149점');
    expect(bestLine(null)).toBe('');
    expect(recentEntries(first.log, 3)).toHaveLength(1);
  });

  it('포 타임 미완주는 CAP 점수로 보인다', () => {
    expect(scoreText({ type: 'fortime', completed: false, points: 42.4, timeSec: null })).toBe(
      'CAP 42점',
    );
  });
});
