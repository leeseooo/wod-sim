import { describe, expect, it } from 'vitest';
import { commitPair, needsRetry, reconcileWallet, walletIsInvalid } from './save-pair.js';
import { createWallet, loadWallet, saveWallet, summarizeWod, WALLET_KEY } from './economy.js';
import {
  createLog,
  entryFromWod,
  loadLog,
  LOG_KEY,
  parseLog,
  saveLog,
  settleOnce,
} from './training-log.js';
import { createWod, startWod, stepWod } from './wod.js';
import { createBeatBot, DT } from '../sim/beat-bots.js';

function playOut() {
  const w = createWod({ wodId: 'amrap12' });
  startWod(w);
  const b = createBeatBot('exact', { seed: 1 });
  for (let i = 0; i < 60 * 900 && w.phase === 'run'; i += 1) stepWod(w, b.think(w), DT);
  return w;
}

const settle = (wallet, log, runId, w) =>
  settleOnce(wallet, log, runId, summarizeWod(w), ({ wallet: next, reward }) =>
    entryFromWod(w, { runId, at: 1000, totalLb: 135, reward, level: next.level }),
  );

// localStorage 꼴 저장소. failOn(번호, 키) 가 true 면 그 setItem 에서 던진다(용량 초과를 흉내 낸다).
// 던진 쓰기는 저장소를 바꾸지 않는다(브라우저의 QuotaExceededError 와 같다).
function memStorage({ failOn = () => false } = {}) {
  const m = new Map();
  let calls = 0;
  return {
    raw: m,
    get calls() {
      return calls;
    },
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      calls += 1;
      if (failOn(calls, k)) throw new Error('QuotaExceededError');
      m.set(k, String(v));
    },
    removeItem: (k) => m.delete(k),
  };
}

// 정산 한 번을 저장소에 반영하기 전 상태(직전의 맞는 쌍)를 만든다
function seeded(storage) {
  const w = playOut();
  const first = settle(createWallet(), createLog(), 'run-1', w);
  expect(commitPair(storage, first.wallet, first.log).ok).toBe(true);
  return { w, wallet: first.wallet, log: first.log };
}

describe('commitPair: 지갑과 일지를 같이 저장한다', () => {
  it('둘 다 성공하면 두 키에 새 값이 들어간다', () => {
    const st = memStorage();
    const { w, wallet, log } = seeded(st);
    const next = settle(wallet, log, 'run-2', w);
    expect(commitPair(st, next.wallet, next.log)).toEqual({ ok: true });
    expect(loadWallet(st).runs).toBe(2);
    expect(loadLog(st).entries).toHaveLength(2);
  });

  it('지갑 쓰기가 실패하면 일지의 played 도 직전 값으로 돌아간다(STEP 27)', () => {
    const st = memStorage({ failOn: (n, k) => n > 2 && k === WALLET_KEY });
    const { w, wallet, log } = seeded(st);
    const before = st.getItem(LOG_KEY);
    expect(JSON.parse(before).played).toEqual(['amrap12']);
    const tap = createWod({ wodId: 'tap12' });
    startWod(tap);
    const b = createBeatBot('mash', { seed: 1 });
    for (let i = 0; i < 60 * 900 && tap.phase === 'run'; i += 1) stepWod(tap, b.think(tap), DT);
    const next = settle(wallet, log, 'run-2', tap);
    expect(next.log.played).toEqual(['amrap12', 'tap12']);
    expect(commitPair(st, next.wallet, next.log)).toEqual({ ok: false, reason: 'wallet' });
    expect(st.getItem(LOG_KEY)).toBe(before);
    expect(loadLog(st).played).toEqual(['amrap12']);
    expect(w.def.id).toBe('amrap12');
  });

  it('저장 키 이름과 값 형식은 그대로다(고정 글자와 비교한다)', () => {
    const st = memStorage();
    const wallet = {
      ...createWallet(),
      yen: 1500,
      xp: 120,
      runs: 2,
      owned: ['a', 'b'],
      equipped: { top: 'a' },
    };
    // 일지는 STEP 27 에서 v2 로 올렸다(played 를 더함, 옛 v1 은 save-schema 가 올린다). 지갑 형식은 그대로다
    const log = { v: 2, entries: [{ runId: 'r1', at: 5 }], played: ['first1'] };
    expect(commitPair(st, wallet, log).ok).toBe(true);
    expect(st.getItem(WALLET_KEY)).toBe(
      '{"v":1,"yen":1500,"xp":120,"runs":2,"owned":["a","b"],"equipped":{"top":"a"}}',
    );
    expect(st.getItem(LOG_KEY)).toBe('{"v":2,"entries":[{"runId":"r1","at":5}],"played":["first1"]}');
    expect([...st.raw.keys()].sort()).toEqual(['wod-sim.trainingLog', 'wod-sim.wallet']);
  });

  it('일지 항목의 칸 이름 집합이 그대로다(옛 저장을 읽어 다시 써도 같다)', () => {
    const old = JSON.stringify({
      v: 1,
      entries: [
        { runId: 'o', at: 1, wodId: 'amrap12', type: 'amrap', mode: 'A', totalLb: 135, points: 9 },
      ],
    });
    const e = parseLog(old).log.entries[0];
    expect(Object.keys(e).sort()).toEqual(
      [
        'athlete',
        'at',
        'burpee',
        'completed',
        'condition',
        'day',
        'deadlift',
        'durationSec',
        'form',
        'level',
        'mode',
        'noReps',
        'points',
        'rounds',
        'rowM',
        'runId',
        'timeSec',
        'totalLb',
        'type',
        'wodId',
        'wodVersion',
        'xp',
        'yen',
      ].sort(),
    );
  });

  it('일지 쓰기가 실패하면 아무것도 안 바뀐다(지갑도 쓰지 않는다)', () => {
    const st = memStorage({ failOn: (n, k) => n > 2 && k === LOG_KEY });
    const { w, wallet, log } = seeded(st);
    const before = [...st.raw.entries()];
    const next = settle(wallet, log, 'run-2', w);
    const r = commitPair(st, next.wallet, next.log);
    expect(r).toEqual({ ok: false, reason: 'log' });
    expect(needsRetry(r)).toBe(true);
    expect([...st.raw.entries()]).toEqual(before);
    expect(loadWallet(st).runs).toBe(1);
    expect(loadLog(st).entries).toHaveLength(1);
  });

  it('지갑 쓰기가 실패하면 일지를 직전 값으로 되돌려 둘이 어긋나지 않는다', () => {
    const st = memStorage({ failOn: (n, k) => n > 2 && k === WALLET_KEY });
    const { w, wallet, log } = seeded(st);
    const before = [...st.raw.entries()];
    const next = settle(wallet, log, 'run-2', w);
    const r = commitPair(st, next.wallet, next.log);
    expect(r).toEqual({ ok: false, reason: 'wallet' });
    expect(needsRetry(r)).toBe(true);
    expect([...st.raw.entries()]).toEqual(before);
    // 보상도 기록도 둘 다 직전 그대로
    expect(loadWallet(st).runs).toBe(loadLog(st).entries.length);
    expect(loadWallet(st).yen).toBe(wallet.yen);
  });

  it('처음 저장(일지 키가 없던 상태)에서 지갑이 실패하면 일지 키를 다시 지운다', () => {
    const st = memStorage({ failOn: (n, k) => k === WALLET_KEY });
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'run-1', w);
    const r = commitPair(st, first.wallet, first.log);
    expect(r).toEqual({ ok: false, reason: 'wallet' });
    expect(needsRetry(r)).toBe(true);
    expect(st.getItem(LOG_KEY)).toBeNull();
    expect(st.getItem(WALLET_KEY)).toBeNull();
  });

  it('되돌리기까지 실패하면 일지만 새 값으로 남고, 불러올 때 알아챈다(다음 저장이 덮어쓴다)', () => {
    // 3번째(일지 새 값)는 되고, 4번째(지갑)와 5번째(일지 되돌리기)가 실패한다
    const st = memStorage({ failOn: (n) => n >= 4 });
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'run-1', w);
    saveWallet(st, first.wallet); // 1
    saveLog(st, first.log); // 2
    const next = settle(first.wallet, first.log, 'run-2', w);
    const r = commitPair(st, next.wallet, next.log); // 3 일지 성공, 4 지갑 실패, 5 되돌리기 실패
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('wallet');
    expect(loadLog(st).entries).toHaveLength(2); // 일지가 새 값으로 남았다
    expect(loadWallet(st).runs).toBe(1);
    // 어긋난 채로 읽어도 reconcileWallet 이 일지가 한 판 앞선 것을 알아챈다
    const fixed = reconcileWallet(loadWallet(st), loadLog(st));
    expect(fixed.repaired).toBe(true);
    expect(fixed.wallet.runs).toBe(2);
  });

  it('실패한 저장은 다음 저장에서 다시 시도해 성공하면 맞는 쌍이 된다', () => {
    let full = true; // 저장소가 가득 찼다가 비는 상황
    const st = memStorage({ failOn: (n, k) => full && n > 2 && k === WALLET_KEY });
    const { w, wallet, log } = seeded(st);
    const next = settle(wallet, log, 'run-2', w);
    expect(commitPair(st, next.wallet, next.log).ok).toBe(false);
    expect(loadLog(st).entries).toHaveLength(1);
    full = false;
    expect(commitPair(st, next.wallet, next.log).ok).toBe(true);
    expect(loadWallet(st).runs).toBe(2);
    expect(loadLog(st).entries).toHaveLength(2);
  });

  it('저장소가 없거나 모든 접근이 막혀도 던지지 않는다', () => {
    const w = playOut();
    const r = settle(createWallet(), createLog(), 'run-1', w);
    const none = commitPair(null, r.wallet, r.log);
    expect(none).toEqual({ ok: false, reason: 'no-storage' });
    expect(needsRetry(none)).toBe(false); // 저장소가 없으면 다시 써 볼 필요가 없다(조용히 둔다)
    expect(needsRetry({ ok: true })).toBe(false);
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const res = commitPair(blocked, r.wallet, r.log);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('log');
  });

  it('되돌리기(removeItem)가 던져도 던지지 않고, 남은 일지는 불러올 때 알아챈다', () => {
    const st = memStorage({ failOn: (n, k) => k === WALLET_KEY });
    st.removeItem = () => {
      throw new Error('blocked');
    };
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'run-1', w);
    const r = commitPair(st, first.wallet, first.log);
    expect(r).toEqual({ ok: false, reason: 'wallet' });
    expect(st.getItem(LOG_KEY)).not.toBeNull(); // 지우지 못해 새 일지가 남았다
    expect(st.getItem(WALLET_KEY)).toBeNull();
    const fixed = reconcileWallet(loadWallet(st), loadLog(st));
    expect(fixed.repaired).toBe(true);
    expect(fixed.wallet.runs).toBe(1);
  });

  it('getItem 이 던져 직전 값을 모르는 채 지갑이 실패하면 되돌리지 못하고 던지지 않는다', () => {
    const st = memStorage({ failOn: (n, k) => k === WALLET_KEY });
    const realGet = st.getItem;
    let blockGet = false;
    st.getItem = (k) => {
      if (blockGet) throw new Error('blocked');
      return realGet(k);
    };
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'run-1', w);
    saveLog(st, first.log);
    const next = settle(first.wallet, first.log, 'run-2', w);
    blockGet = true;
    const r = commitPair(st, next.wallet, next.log);
    expect(r).toEqual({ ok: false, reason: 'wallet' });
    blockGet = false;
    expect(loadLog(st).entries).toHaveLength(2); // 직전 값을 몰라 되돌리지 못했다
    expect(st.getItem(WALLET_KEY)).toBeNull();
  });

  it('예전에 저장된 지갑과 일지(옛 형식, wodVersion 없음)에 이어서 저장해도 읽힌다', () => {
    const st = memStorage();
    st.setItem(
      LOG_KEY,
      JSON.stringify({
        v: 1,
        entries: [
          {
            runId: 'old',
            at: 1,
            wodId: 'amrap12',
            type: 'amrap',
            mode: 'A',
            totalLb: 135,
            points: 100,
            yen: 500,
            xp: 50,
          },
        ],
      }),
    );
    st.setItem(WALLET_KEY, JSON.stringify({ v: 1, yen: 500, xp: 50, runs: 1 }));
    const wallet = loadWallet(st);
    const log = loadLog(st);
    expect(reconcileWallet(wallet, log).repaired).toBe(false);
    const w = playOut();
    const next = settle(wallet, log, 'run-new', w);
    expect(next.ok).toBe(true);
    expect(commitPair(st, next.wallet, next.log).ok).toBe(true);
    expect(loadLog(st).entries.map((e) => e.runId)).toEqual(['old', 'run-new']);
    expect(loadWallet(st).runs).toBe(2);
  });
});

describe('walletIsInvalid: 깨진 지갑은 어긋남으로 치지 않는다', () => {
  it('없으면 false, 정상이면 false, 깨졌거나 모르는 버전이면 true', () => {
    const st = memStorage();
    expect(walletIsInvalid(st)).toBe(false);
    expect(walletIsInvalid(null)).toBe(false);
    saveWallet(st, createWallet());
    expect(walletIsInvalid(st)).toBe(false);
    st.setItem(WALLET_KEY, '{깨짐');
    expect(walletIsInvalid(st)).toBe(true);
    st.setItem(WALLET_KEY, JSON.stringify({ v: 99, yen: 5 }));
    expect(walletIsInvalid(st)).toBe(true);
    expect(
      walletIsInvalid({
        getItem: () => {
          throw new Error('x');
        },
      }),
    ).toBe(false);
  });

  it('일지 1개와 깨진 지갑(새 지갑으로 대신함)이면 보상을 넣지 않는다', () => {
    const w = playOut();
    const one = settle(createWallet(), createLog(), 'a', w);
    const st = memStorage();
    st.setItem(WALLET_KEY, '{깨짐');
    saveLog(st, one.log);
    const invalid = walletIsInvalid(st);
    expect(invalid).toBe(true);
    const wallet = loadWallet(st); // 새 지갑(runs 0)
    const out = reconcileWallet(wallet, loadLog(st), { walletInvalid: invalid });
    expect(out.repaired).toBe(false);
    expect(out.wallet).toBe(wallet);
    // 같은 모양이라도 지갑이 그냥 없던 것이면(첫 판 도중 끊김) 마저 넣는다
    expect(reconcileWallet(createWallet(), one.log, { walletInvalid: false }).repaired).toBe(true);
  });
});

describe('reconcileWallet: 불러올 때 어긋남을 알아챈다', () => {
  it('맞는 쌍이면 건드리지 않는다', () => {
    const w = playOut();
    const r = settle(createWallet(), createLog(), 'a', w);
    const out = reconcileWallet(r.wallet, r.log);
    expect(out.repaired).toBe(false);
    expect(out.wallet).toBe(r.wallet);
  });

  it('일지가 지갑보다 한 판 앞서면 그 판의 보상을 지갑에 마저 넣는다', () => {
    const w = playOut();
    const r1 = settle(createWallet(), createLog(), 'a', w);
    const r2 = settle(r1.wallet, r1.log, 'b', w);
    // 일지는 2판, 지갑은 1판만 저장된 상태
    const out = reconcileWallet(r1.wallet, r2.log);
    expect(out.repaired).toBe(true);
    expect(out.wallet.runs).toBe(2);
    expect(out.wallet.yen).toBe(r2.wallet.yen);
    expect(out.wallet.xp).toBe(r2.wallet.xp);
    expect(out.wallet.level).toBe(r2.wallet.level);
    expect(out.wallet.owned).toEqual(r1.wallet.owned);
    // 한 번 고친 쌍은 다시 고치지 않는다
    expect(reconcileWallet(out.wallet, r2.log).repaired).toBe(false);
  });

  it('판 수 차이가 한 판이 아니면(지갑이 새로 만들어진 경우 등) 건드리지 않는다', () => {
    const w = playOut();
    let wallet = createWallet();
    let log = createLog();
    for (const id of ['a', 'b', 'c']) {
      const r = settle(wallet, log, id, w);
      wallet = r.wallet;
      log = r.log;
    }
    expect(reconcileWallet(createWallet(), log).repaired).toBe(false);
  });

  it('옛 지갑(일지보다 판 수가 많다)이나 빈 일지는 건드리지 않는다', () => {
    const old = { ...createWallet(), runs: 12, yen: 9000 };
    expect(reconcileWallet(old, createLog()).repaired).toBe(false);
    expect(reconcileWallet(old, { v: 1, entries: [] }).wallet).toBe(old);
  });
});
