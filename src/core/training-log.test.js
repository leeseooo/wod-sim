import { describe, expect, it } from 'vitest';
import {
  bestLine,
  bestOf,
  bestsOf,
  capEntries,
  createLog,
  entryFromWod,
  hasRun,
  isBetter,
  isFirstRun,
  LOG_CAP,
  LOG_KEY,
  loadLog,
  parseLog,
  PLAYED_CAP,
  recentEntries,
  recordKey,
  recordLine,
  recordStatus,
  saveLog,
  scoreText,
  serializeLog,
  settleOnce,
} from './training-log.js';
import { createWallet, loadWallet, saveWallet, summarizeWod } from './economy.js';
import { createWod, startPractice, startWod, stepWod } from './wod.js';
import { createBeatBot, DT } from '../sim/beat-bots.js';

// 한 판을 끝까지 돌려 끝난 wod 를 돌려준다
function playOut({ wodId, bot = 'exact', seed = 1 } = {}) {
  const w = createWod({ wodId });
  startWod(w);
  const b = createBeatBot(bot, { seed });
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

describe('첫 도전 판별(STEP 21-3)', () => {
  it('그 WOD 를 한 번도 안 했을 때만 첫 도전이다', () => {
    const w = playOut({ wodId: 'intro5' });
    const first = settle(createWallet(), createLog(), 'r1', w);
    expect(isFirstRun(createLog(), 'intro5')).toBe(true);
    expect(isFirstRun(first.log, 'intro5')).toBe(false); // 했다
    expect(isFirstRun(first.log, 'amrap12')).toBe(true); // 다른 WOD 는 아직이다
  });

  it('이상한 입력에도 깨지지 않는다', () => {
    expect(isFirstRun(createLog(), undefined)).toBe(true);
    expect(isFirstRun({ entries: [] }, 'x')).toBe(true);
  });

  // main.js 의 정산 흐름 그대로: 일지로 첫 판을 가른 뒤 settleOnce 로 한 번만 정산한다
  const settleFirst = (wallet, log, runId, w) => {
    const base = summarizeWod(w);
    const summary = base && isFirstRun(log, w.def.id) ? { ...base, firstRun: true } : base;
    return settleOnce(wallet, log, runId, summary, ({ wallet: next, reward }) =>
      entryFromWod(w, { runId, at: 1000, totalLb: 135, reward, level: next.level }),
    );
  };

  it('첫 판 보너스는 WOD 마다 한 번이다: 포기, 시간 제한, 다시 정산, 저장 뒤 다시 열기(STEP 26-1)', () => {
    // 포기한 판은 끝나지 않아 요약이 없다. 정산하지 않고 보너스도 쓰지 않는다
    const aborted = createWod({ wodId: 'tap12' });
    startWod(aborted);
    stepWod(aborted, false, 1);
    expect(summarizeWod(aborted)).toBeNull();
    expect(settleFirst(createWallet(), createLog(), 'r0', aborted).ok).toBe(false);
    // 연타 봇은 렙을 못 해 시간 제한(CAP)에 걸린다. 끝난 판이라 첫 판 보너스를 받고 일지에 남는다
    const cap = playOut({ wodId: 'tap12', bot: 'mash' });
    expect(cap.result.completed).toBe(false);
    const a = settleFirst(createWallet(), createLog(), 'r1', cap);
    expect(a.ok).toBe(true);
    expect(a.reward.parts.yen.firstRun).toBe(3000);
    expect(a.reward.parts.xp.firstRun).toBe(200);
    // 같은 판을 다시 정산해도(다시 정산, 다시 하기) 두 번 받지 않는다
    expect(settleFirst(a.wallet, a.log, 'r1', cap)).toMatchObject({ ok: false, reason: 'duplicate' });
    // 저장했다가 다시 열어도 일지가 남아 있으니 다음 판은 첫 판이 아니다
    const st = memStorage();
    saveLog(st, a.log);
    saveWallet(st, a.wallet);
    const log2 = loadLog(st);
    const wallet2 = loadWallet(st);
    expect(isFirstRun(log2, 'tap12')).toBe(false);
    const b = settleFirst(wallet2, log2, 'r2', playOut({ wodId: 'tap12', bot: 'human' }));
    expect(b.ok).toBe(true);
    expect(b.reward.parts.yen.firstRun).toBeUndefined();
    expect(b.reward.parts.xp.firstRun).toBeUndefined();
    expect(b.reward.yen).toBeLessThan(3000);
    expect(b.wallet.yen - wallet2.yen).toBe(b.reward.yen);
  });

  it('일지가 잘려 그 WOD 항목이 모두 밀려나도 played 가 남아 첫 판 보너스가 다시 나오지 않는다(STEP 27)', () => {
    const x = playOut({ wodId: 'tap12', bot: 'human' });
    const first = settleFirst(createWallet(), createLog(), 'x1', x);
    expect(first.reward.parts.yen.firstRun).toBe(3000);
    expect(first.log.played).toEqual(['tap12']);
    // 다른 WOD 를 무게마다 다른 조건으로 상한보다 많이 정산해 tap12 항목을 밀어낸다(조건별 최고도 오래된 것부터 버려진다)
    const w = playOut();
    expect(w.def.id).not.toBe('tap12');
    const e = settle(createWallet(), createLog(), 'seed', w).entry;
    let { wallet, log } = first;
    for (let i = 0; i < LOG_CAP + 5; i += 1) {
      const r = settleOnce(wallet, log, `f${i}`, summarizeWod(w), () => ({
        ...e,
        runId: `f${i}`,
        totalLb: 100 + i,
      }));
      wallet = r.wallet;
      log = r.log;
    }
    expect(log.entries).toHaveLength(LOG_CAP);
    expect(log.entries.some((en) => en.wodId === 'tap12')).toBe(false);
    expect(log.played).toEqual(['tap12', e.wodId]);
    expect(isFirstRun(log, 'tap12')).toBe(false);
    // v1 꼴(played 없음)이었다면 다시 첫 판이 된다(STEP 26-1 에 남긴 문제)
    expect(isFirstRun({ entries: log.entries }, 'tap12')).toBe(true);
    // 저장했다 다시 읽어도 played 가 남는다
    const back = parseLog(serializeLog(log)).log;
    expect(back.played).toEqual(['tap12', e.wodId]);
    const again = settleFirst(wallet, back, 'x2', x);
    expect(again.ok).toBe(true);
    expect(again.reward.parts.yen.firstRun).toBeUndefined();
    expect(again.reward.parts.xp.firstRun).toBeUndefined();
  });

  it('played 는 정산한 판만 더한다: 포기는 그대로, 같은 판 다시 정산도 그대로(STEP 27)', () => {
    const aborted = createWod({ wodId: 'tap12' });
    startWod(aborted);
    stepWod(aborted, false, 1);
    const none = settleFirst(createWallet(), createLog(), 'r0', aborted);
    expect(none.ok).toBe(false);
    expect(none.log.played).toEqual([]);
    const cap = playOut({ wodId: 'tap12', bot: 'mash' });
    const a = settleFirst(createWallet(), createLog(), 'r1', cap);
    expect(a.log.played).toEqual(['tap12']);
    const dup = settleFirst(a.wallet, a.log, 'r1', cap);
    expect(dup.reason).toBe('duplicate');
    expect(dup.log).toBe(a.log);
    expect(dup.wallet).toBe(a.wallet);
  });
});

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
    const sBase = { ...base, mode: 'S' }; // 실제로 돌린 판의 조작은 S 다
    const other = { ...bestOf(log, { ...sBase, totalLb: 135 }) };
    expect(bestOf(log, { ...sBase, totalLb: 225 })).toBeNull();
    expect(bestOf(log, { ...sBase, mode: 'A' })).toBeNull(); // 옛 조작(A)의 기록과는 견주지 않는다
    expect(bestOf(log, { ...sBase, wodId: 'intro5' })).toBeNull();
    expect(other.points).toBe(162); // exact 봇 시드 1, amrap12 (옛 pace 149)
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
    const w = playOut({ wodId: 'intro5' });
    const r = settle(createWallet(), createLog(), 'x', w, 185, 777);
    const e = r.entry;
    expect(e).toMatchObject({
      runId: 'x',
      at: 777,
      wodId: 'intro5',
      wodVersion: 1,
      type: 'amrap',
      mode: 'S',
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
    const b = createBeatBot('exact', { seed: 1 });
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
    const w = playOut({ wodId: 'fortime3', bot: 'exact' });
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

  it('v1 일지를 읽으면 v2 로 올리고 played 를 항목에서 채운다(STEP 27)', () => {
    const w = playOut({ wodId: 'intro5' });
    const e = settle(createWallet(), createLog(), 'a', w).entry;
    const v1 = JSON.stringify({ v: 1, entries: [e, { ...e, runId: 'b', wodId: 'tap12' }, { x: 1 }] });
    const r = parseLog(v1);
    expect(r.invalid).toBe(false);
    expect(r.log.v).toBe(2);
    expect(r.log.entries.map((en) => en.runId)).toEqual(['a', 'b']);
    expect(r.log.played).toEqual(['intro5', 'tap12']);
    expect(JSON.parse(serializeLog(r.log)).v).toBe(2);
  });

  it('played 는 문자열 id 만 겹침 없이 남기고, 배열이 아니면 항목에서 다시 채운다(STEP 27)', () => {
    const r = parseLog('{"v":2,"entries":[],"played":["a","a",3,"",null,"b"]}');
    expect(r.invalid).toBe(false);
    expect(r.log.played).toEqual(['a', 'b']);
    // played 하나가 깨졌다고 일지 전체(항목, 기록)를 버리지 않는다. 항목이 깨졌을 때처럼 너그럽게 읽는다
    const e = settle(createWallet(), createLog(), 'a', playOut({ wodId: 'intro5' })).entry;
    for (const bad of [null, { a: 1 }, 'intro5', 3]) {
      const b = parseLog(JSON.stringify({ v: 2, entries: [e], played: bad }));
      expect(b.invalid).toBe(false);
      expect(b.log.entries.map((en) => en.runId)).toEqual(['a']);
      expect(b.log.played).toEqual(['intro5']);
      expect(isFirstRun(b.log, 'intro5')).toBe(false);
    }
    const many = Array.from({ length: PLAYED_CAP + 5 }, (_, i) => `w${i}`);
    const big = parseLog(JSON.stringify({ v: 2, entries: [], played: many })).log.played;
    expect(big).toHaveLength(PLAYED_CAP);
    expect(big.at(-1)).toBe(`w${PLAYED_CAP + 4}`);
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
        { ...e, runId: 'bad-type', type: 'tabata' }, // 모르는 판 종류(emom 은 STEP 26 부터 읽는다)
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
    // 같은 점수면 먼저 낸 r0 가 그 조건의 최고라서 남고, 그다음 오래된 r1 부터 밀려난다
    expect(log.entries[0].runId).toBe('r0');
    expect(log.entries[1].runId).toBe('r21');
    expect(log.entries.at(-1).runId).toBe(`r${LOG_CAP + 19}`);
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
    // 점수 162 는 exact 봇 시드 1, amrap12 로 잰 값이다(옛 pace 149)
    expect(recordLine({ kind: 'pb', prev: first.entry })).toBe('신기록! (이전 162점)');
    expect(recordLine({ kind: null, prev: first.entry }, first.entry)).toBe('이 조건 최고 162점');
    expect(recordLine({ kind: null, prev: null }, null)).toBe('');
    expect(bestLine(first.entry)).toBe('내 최고 162점');
    expect(bestLine(null)).toBe('');
    expect(recentEntries(first.log, 3)).toHaveLength(1);
  });

  it('포 타임 미완주는 CAP 점수로 보인다', () => {
    expect(scoreText({ type: 'fortime', completed: false, points: 42.4, timeSec: null })).toBe(
      'CAP 42점',
    );
  });
});

describe('WOD 정의 버전이 기록 비교 조건에 들어간다', () => {
  const base = { wodId: 'amrap12', mode: 'A', totalLb: 135, type: 'amrap', completed: false };
  const entry = (runId, points, wodVersion) => ({ ...base, runId, points, wodVersion });

  it('버전이 다르면 열쇠도 다르고 서로 견주지 않는다', () => {
    expect(recordKey(entry('a', 100, 1))).not.toBe(recordKey(entry('b', 100, 2)));
    const log = { v: 1, entries: [entry('a', 200, 1)] };
    expect(bestOf(log, { ...base, wodVersion: 2 })).toBeNull();
    expect(recordStatus(log, entry('b', 50, 2)).kind).toBe('first');
    expect(bestOf(log, { ...base, wodVersion: 1 }).runId).toBe('a');
    expect(bestsOf({ v: 1, entries: [entry('a', 200, 1), entry('b', 50, 2)] })).toHaveLength(2);
  });

  it('wodVersion 이 없는 옛 항목과 조건은 처음 버전(1)으로 읽는다', () => {
    const old = { ...base, runId: 'old', points: 120 };
    expect(recordKey(old)).toBe(recordKey({ ...old, wodVersion: 1 }));
    const log = { v: 1, entries: [old] };
    expect(bestOf(log, base).runId).toBe('old'); // 조건에도 버전이 없으면 1
    expect(bestOf(log, { ...base, wodVersion: 1 }).runId).toBe('old');
    expect(recordStatus(log, entry('n', 130, 1)).kind).toBe('pb');
  });

  it('옛 저장 데이터(wodVersion 없음)를 읽으면 같은 조건으로 비교된다', () => {
    const raw = JSON.stringify({
      v: 1,
      entries: [
        {
          runId: 'old1',
          at: 5,
          wodId: 'amrap12',
          type: 'amrap',
          mode: 'A',
          totalLb: 135,
          points: 120,
        },
      ],
    });
    const { log, invalid } = parseLog(raw);
    expect(invalid).toBe(false);
    expect(log.entries[0].wodVersion).toBe(1);
    expect(bestOf(log, { ...base, wodVersion: 1 }).runId).toBe('old1');
    const st = memStorage();
    st.setItem(LOG_KEY, raw);
    expect(loadLog(st).entries[0].points).toBe(120);
  });

  it('새로 만든 항목은 WOD 정의의 버전을 적는다', () => {
    const w = playOut();
    const r = settle(createWallet(), createLog(), 'a', w);
    expect(r.entry.wodVersion).toBe(w.def.version ?? 1);
    expect(recordKey(r.entry)).toContain(`|v${r.entry.wodVersion}|`);
  });
});

describe('일지가 가득 차도 조건별 최고 기록은 남긴다', () => {
  const mk = (runId, points, extra = {}) => ({
    runId,
    wodId: 'amrap12',
    wodVersion: 1,
    type: 'amrap',
    mode: 'A',
    totalLb: 135,
    completed: false,
    points,
    ...extra,
  });

  it('상한 이하면 그대로 돌려준다', () => {
    const list = [mk('a', 1), mk('b', 2)];
    expect(capEntries(list)).toBe(list);
  });

  it('가장 오래된 판이 최고 기록이어도 밀려나지 않는다', () => {
    const list = [mk('best', 999)];
    for (let i = 0; i < LOG_CAP + 50; i += 1) list.push(mk(`r${i}`, 10));
    const out = capEntries(list);
    expect(out).toHaveLength(LOG_CAP);
    expect(out[0].runId).toBe('best');
    expect(out.at(-1).runId).toBe(`r${LOG_CAP + 49}`);
    // 나머지는 최근 것이 이어진다(순서 유지)
    expect(out[1].runId).toBe(`r${LOG_CAP + 49 - (LOG_CAP - 2)}`);
  });

  it('조건마다 최고 하나씩 남고, 최고가 아닌 오래된 것이 먼저 버려진다', () => {
    const list = [
      mk('a-best', 500, { totalLb: 135 }),
      mk('b-best', 300, { totalLb: 225 }),
      mk('b-older', 100, { totalLb: 225 }),
    ];
    for (let i = 0; i < LOG_CAP; i += 1) list.push(mk(`r${i}`, 10, { totalLb: 135 }));
    const out = capEntries(list);
    const ids = out.map((e) => e.runId);
    expect(out).toHaveLength(LOG_CAP);
    expect(ids).toContain('a-best');
    expect(ids).toContain('b-best');
    expect(ids).not.toContain('b-older');
    expect(bestOf({ v: 1, entries: out }, mk('x', 0, { totalLb: 225 })).runId).toBe('b-best');
  });

  it('포 타임은 가장 빠른 완주 기록이 남는다', () => {
    const f = (runId, timeSec) =>
      mk(runId, 50, { wodId: 'fortime3', type: 'fortime', completed: true, timeSec });
    const list = [f('fast', 200)];
    for (let i = 0; i < LOG_CAP + 5; i += 1) list.push(f(`s${i}`, 300));
    const out = capEntries(list);
    expect(out[0].runId).toBe('fast');
  });

  it('조건 수가 상한보다 많으면 최고 기록끼리 오래된 것부터 버린다', () => {
    const list = [];
    for (let i = 0; i < LOG_CAP + 10; i += 1) list.push(mk(`r${i}`, 1, { totalLb: 45 + i }));
    const out = capEntries(list);
    expect(out).toHaveLength(LOG_CAP);
    expect(out[0].runId).toBe('r10');
  });

  it('조건 수가 상한 이상이어도 가장 새 항목은 최고 기록이 아니어도 남는다', () => {
    const list = [];
    for (let i = 0; i < LOG_CAP + 10; i += 1) list.push(mk(`r${i}`, 50, { totalLb: 45 + i }));
    // 가장 새 항목: 첫 조건(45 lb)의 더 낮은 점수라 최고가 아니다
    list.push(mk('newest', 1, { totalLb: 45 }));
    const out = capEntries(list);
    expect(out).toHaveLength(LOG_CAP);
    expect(out.at(-1).runId).toBe('newest');
    expect(out.map((e) => e.runId)).not.toContain('r0'); // 최고끼리는 오래된 것이 한 칸 밀린다
    expect(out.map((e) => e.runId)).toContain(`r${LOG_CAP + 9}`);
  });

  it('가장 새 항목이 최고 기록이면 칸을 더 비우지 않는다', () => {
    const list = [];
    for (let i = 0; i < LOG_CAP; i += 1) list.push(mk(`r${i}`, 50, { totalLb: 45 + i }));
    list.push(mk('newest', 99, { totalLb: 45 + LOG_CAP })); // 새 조건의 첫 기록 = 그 조건 최고
    const out = capEntries(list);
    expect(out).toHaveLength(LOG_CAP);
    expect(out[0].runId).toBe('r1');
    expect(out.at(-1).runId).toBe('newest');
  });

  it('정산을 거듭해도 최고 기록의 runId 는 남아 같은 판이 다시 정산되지 않는다', () => {
    const w = playOut();
    let wallet = createWallet();
    let log = createLog();
    const first = settle(wallet, log, 'best-run', w); // 이 조건의 최고(먼저 낸 것)
    wallet = first.wallet;
    log = first.log;
    for (let i = 0; i < LOG_CAP + 30; i += 1) {
      const r = settle(wallet, log, `r${i}`, w);
      wallet = r.wallet;
      log = r.log;
    }
    expect(log.entries).toHaveLength(LOG_CAP);
    expect(hasRun(log, 'best-run')).toBe(true);
    const again = settle(wallet, log, 'best-run', w);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('duplicate');
    expect(again.wallet.yen).toBe(wallet.yen);
    // 한계: 최고가 아니라 밀려난 판의 runId 는 일지가 기억하지 못한다. runId 는 판마다 새로 만들어지고
    // 정산 직후 가장 새 항목이라 그 판이 밀려나기 전에 다시 정산될 길이 없다(main.js 의 settled 표시도 같이 막는다).
    expect(hasRun(log, 'r0')).toBe(false);
    expect(hasRun(log, `r${LOG_CAP + 29}`)).toBe(true);
  });

  it('저장하고 불러와도 최고 기록이 남는다', () => {
    const list = [mk('best', 999)];
    for (let i = 0; i < LOG_CAP + 50; i += 1) list.push(mk(`r${i}`, 10));
    const log = { v: 1, entries: list };
    const back = parseLog(serializeLog(log)).log;
    expect(back.entries).toHaveLength(LOG_CAP);
    expect(back.entries[0].runId).toBe('best');
    expect(parseLog(JSON.stringify(log)).log.entries[0].runId).toBe('best');
  });
});

describe('시간 압축 판의 기록은 실시간 기록과 따로 쌓는다', () => {
  const base = { wodId: 'amrap12', wodVersion: 1, mode: 'A', totalLb: 135, type: 'amrap', completed: false };
  const entry = (runId, points, timeScale) => ({
    ...base,
    runId,
    points,
    ...(timeScale && timeScale !== 1 ? { timeScale } : {}),
  });

  it('1 배속(없거나 1)은 열쇠가 그대로고, 압축 판은 배속이 열쇠에 붙는다', () => {
    const plain = recordKey(base);
    expect(recordKey({ ...base, timeScale: 1 })).toBe(plain);
    expect(recordKey({ ...base, timeScale: 5 })).toBe(`${plain}|x5`);
    expect(recordKey({ ...base, timeScale: 30 })).not.toBe(recordKey({ ...base, timeScale: 5 }));
    expect(recordKey({ ...base, timeScale: 7 })).toBe(plain); // 이상한 배속은 1
  });

  it('실시간 최고 기록과 압축 기록을 서로 견주지 않는다', () => {
    const log = { v: 1, entries: [entry('real', 150), entry('fast', 400, 5)] };
    expect(bestOf(log, base).runId).toBe('real');
    expect(bestOf(log, { ...base, timeScale: 5 }).runId).toBe('fast');
    expect(bestOf(log, { ...base, timeScale: 10 })).toBeNull();
    expect(recordStatus(log, entry('n', 160)).kind).toBe('pb');
    expect(recordStatus(log, entry('m', 100, 10)).kind).toBe('first');
    expect(bestsOf(log)).toHaveLength(2);
  });

  it('압축 판 항목에는 timeScale 이 적히고 1 배속 항목에는 없다', () => {
    const fast = createWod({ timeScale: 5 });
    fast.phase = 'done';
    const e = entryFromWod(fast, { runId: 'x', totalLb: 135 });
    expect(e.timeScale).toBe(5);
    expect(recordKey(e)).toContain('|x5');
    const slow = createWod();
    slow.phase = 'done';
    expect('timeScale' in entryFromWod(slow, { runId: 'y', totalLb: 135 })).toBe(false);
  });

  it('저장하고 읽어도 timeScale 이 남고, 옛 항목은 그대로 읽힌다', () => {
    const log = { v: 1, entries: [{ ...entry('a', 300, 10), type: 'amrap', at: 1, completed: false }] };
    const { log: back, invalid } = parseLog(serializeLog(log));
    expect(invalid).toBe(false);
    expect(back.entries[0].timeScale).toBe(10);
    const old = parseLog(
      JSON.stringify({
        v: 1,
        entries: [{ runId: 'o', at: 1, wodId: 'amrap12', type: 'amrap', mode: 'A', totalLb: 135, points: 90 }],
      }),
    );
    expect('timeScale' in old.log.entries[0]).toBe(false);
  });

  it('조건별 최고 기록 보존(capEntries)도 배속을 따로 센다', () => {
    const entries = [entry('fast', 400, 5)];
    for (let i = 0; i < LOG_CAP + 5; i += 1) entries.push(entry(`r${i}`, 10 + (i % 7)));
    const kept = capEntries(entries);
    expect(kept.some((e) => e.runId === 'fast')).toBe(true);
  });
});
