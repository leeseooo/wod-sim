import { describe, expect, it } from 'vitest';
import {
  MAX_COPY_CHARS,
  NOTICE_ACTIONS,
  QUARANTINE_PREFIX,
  LASTGOOD_PREFIX,
  createGuardedStorage,
  lastGoodKeyOf,
  listQuarantined,
  quarantineKeyOf,
  recoveryNotice,
} from './save-guard.js';
import { SAVE_KEYS, buildSaveFile, isSaveKeyChange, parseSaveFile } from './save-file.js';
import {
  commitPair,
  needsRetry,
  pairFailNote,
  reconcileWallet,
  walletIsInvalid,
} from './save-pair.js';
import { SCHEMAS } from './save-schema.js';
import {
  addYen,
  createWallet,
  loadWallet,
  saveWallet,
  serializeWallet,
  summarizeWod,
  WALLET_KEY,
} from './economy.js';
import {
  createLog,
  entryFromWod,
  loadLog,
  LOG_CAP,
  LOG_KEY,
  saveLog,
  serializeLog,
  settleOnce,
} from './training-log.js';
import { createAthlete, loadAthlete, saveAthlete, ATHLETE_KEY } from './athlete.js';
import { loadSettings, saveSettings } from './settings.js';
import { createWod, startWod, stepWod } from './wod.js';
import { createBeatBot, DT } from '../sim/beat-bots.js';

// localStorage 꼴 저장소. failOn(번호, 키) 가 true 면 그 setItem 에서 던진다(던진 쓰기는 저장소를 바꾸지 않는다).
function memStorage(init = {}, { failOn = () => false, failGet = () => false } = {}) {
  const m = new Map(Object.entries(init));
  let calls = 0;
  return {
    raw: m,
    getItem: (k) => {
      if (failGet(k)) throw new Error('blocked');
      return m.has(k) ? m.get(k) : null;
    },
    setItem: (k, v) => {
      calls += 1;
      if (failOn(calls, k)) throw new Error('QuotaExceededError');
      m.set(k, String(v));
    },
    removeItem: (k) => void m.delete(k),
  };
}
const snapshot = (st) => Object.fromEntries([...st.raw.entries()].sort());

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

const WALLET_A = serializeWallet(addYen(createWallet(), 500));
const WALLET_B = serializeWallet(addYen(createWallet(), 900));
const LASTGOOD_WALLET = lastGoodKeyOf(WALLET_KEY);
const QUAR_WALLET = quarantineKeyOf(WALLET_KEY);

describe('파생 키 이름', () => {
  it('wod-sim. 을 뺀 이름을 접두 뒤에 붙인다', () => {
    expect(quarantineKeyOf('wod-sim.wallet')).toBe('wod-sim.quarantine.wallet');
    expect(lastGoodKeyOf('wod-sim.trainingLog')).toBe('wod-sim.lastGood.trainingLog');
    expect(QUARANTINE_PREFIX).toBe('wod-sim.quarantine.');
    expect(LASTGOOD_PREFIX).toBe('wod-sim.lastGood.');
  });
  it('파생 키는 파일 내보내기 허용 목록에도, 다른 창 변경 감지에도 들어가지 않는다', () => {
    for (const k of SAVE_KEYS) {
      expect(SAVE_KEYS).not.toContain(quarantineKeyOf(k));
      expect(SAVE_KEYS).not.toContain(lastGoodKeyOf(k));
      expect(isSaveKeyChange(quarantineKeyOf(k))).toBe(false);
      expect(isSaveKeyChange(lastGoodKeyOf(k))).toBe(false);
      expect(quarantineKeyOf(k)).not.toBe(lastGoodKeyOf(k));
    }
    expect(
      new Set([...SAVE_KEYS, ...SAVE_KEYS.map(quarantineKeyOf), ...SAVE_KEYS.map(lastGoodKeyOf)])
        .size,
    ).toBe(SAVE_KEYS.length * 3);
  });
  it('저장소에 파생 키가 있어도 내보내기는 허용 키만 담는다', () => {
    const st = memStorage({
      [WALLET_KEY]: WALLET_A,
      [QUAR_WALLET]: '{깨짐',
      [LASTGOOD_WALLET]: WALLET_B,
    });
    const r = buildSaveFile(st);
    expect(r.ok).toBe(true);
    expect(Object.keys(r.file.keys)).toEqual([WALLET_KEY]);
    // 가져오기 파일에 파생 키가 섞여도 무시한다(저장소에 쓰지 않는다)
    const text = JSON.stringify({
      format: 'wod-sim-save',
      version: 1,
      keys: { [WALLET_KEY]: WALLET_A, [QUAR_WALLET]: 'x', [LASTGOOD_WALLET]: 'y' },
    });
    const p = parseSaveFile(text);
    expect(p.ok).toBe(true);
    expect(Object.keys(p.keys)).toEqual([WALLET_KEY]);
    expect(p.ignored.sort()).toEqual([LASTGOOD_WALLET, QUAR_WALLET].sort());
  });
});

describe('정상 저장은 바이트 단위로 그대로다', () => {
  it('껍데기 없이 쓴 저장소와 껍데기로 쓴 저장소의 본 키 값이 같다', () => {
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'r1', w);
    const second = settle(first.wallet, first.log, 'r2', w);
    const plain = memStorage();
    const wrapped = memStorage();
    const g = createGuardedStorage(wrapped);
    for (const st of [plain, g]) {
      commitPair(st, first.wallet, first.log);
      commitPair(st, second.wallet, second.log);
      saveAthlete(st, { ...createAthlete(), strength: 3 });
    }
    for (const k of [WALLET_KEY, LOG_KEY, ATHLETE_KEY])
      expect(wrapped.raw.get(k)).toBe(plain.raw.get(k));
  });
  it('읽으면 저장소의 원문이 그대로 나오고, 읽기만으로는 아무 키도 생기지 않는다', () => {
    const st = memStorage({ [WALLET_KEY]: WALLET_A, [LOG_KEY]: serializeLog(createLog()) });
    const before = snapshot(st);
    const g = createGuardedStorage(st);
    expect(g.getItem(WALLET_KEY)).toBe(WALLET_A);
    expect(g.getItem(LOG_KEY)).toBe(before[LOG_KEY]);
    expect(g.getItem('wod-sim.day')).toBeNull();
    expect(snapshot(st)).toEqual(before);
    expect(g.events()).toEqual([]);
  });
  it('첫 저장은 백업이 없고, 값이 바뀌는 저장마다 직전 값이 lastGood 에 한 칸 남는다', () => {
    const st = memStorage();
    const g = createGuardedStorage(st);
    g.setItem(WALLET_KEY, WALLET_A);
    expect(st.raw.has(LASTGOOD_WALLET)).toBe(false);
    g.setItem(WALLET_KEY, WALLET_B);
    expect(st.raw.get(LASTGOOD_WALLET)).toBe(WALLET_A);
    g.setItem(WALLET_KEY, WALLET_B); // 같은 값을 다시 쓰면 백업이 바뀌지 않는다
    expect(st.raw.get(LASTGOOD_WALLET)).toBe(WALLET_A);
    g.setItem(WALLET_KEY, WALLET_A);
    expect(st.raw.get(LASTGOOD_WALLET)).toBe(WALLET_B);
    expect(st.raw.get(WALLET_KEY)).toBe(WALLET_A);
  });
  it('깨진 값 위에 쓸 때는 깨진 값을 lastGood 으로 백업하지 않는다', () => {
    const st = memStorage({ [WALLET_KEY]: '{깨짐', [LASTGOOD_WALLET]: WALLET_A });
    const g = createGuardedStorage(st);
    g.setItem(WALLET_KEY, WALLET_B);
    expect(st.raw.get(LASTGOOD_WALLET)).toBe(WALLET_A);
  });
  it('보호 대상이 아닌 키(설정, 음악)는 그대로 통과하고 백업도 만들지 않는다', () => {
    const st = memStorage();
    const g = createGuardedStorage(st);
    saveSettings(g, { v: 1, reduceMotion: null, muted: true, introSeen: true });
    saveSettings(g, { v: 1, reduceMotion: null, muted: false, introSeen: true });
    g.setItem('wod-sim.music', '{}');
    g.setItem('wod-sim.music', '{"a":1}');
    expect([...st.raw.keys()].sort()).toEqual(['wod-sim.music', 'wod-sim.settings']);
    expect(loadSettings(g).muted).toBe(false);
    g.setItem('wod-sim.settings', '{깨짐');
    expect(g.getItem('wod-sim.settings')).toBe('{깨짐'); // 설정은 이 껍데기가 손대지 않는다
    expect(g.events()).toEqual([]);
  });
  it('저장소가 없으면 껍데기도 없다(null)', () => {
    expect(createGuardedStorage(null)).toBeNull();
    expect(createGuardedStorage(undefined)).toBeNull();
  });
  it('일지 상한(300개)의 일지도 한 벌이 복사본 상한 아래라 3벌이 들어간다', () => {
    const w = playOut();
    const one = settle(createWallet(), createLog(), 'r0', w).entry;
    const entries = Array.from({ length: LOG_CAP }, (_, i) => ({
      ...one,
      runId: `run-${i}`,
      points: i,
      wodId: `w${i % 7}`,
    }));
    const raw = serializeLog({ v: 1, entries });
    expect(JSON.parse(raw).entries.length).toBe(LOG_CAP);
    expect(raw.length).toBeLessThan(MAX_COPY_CHARS);
    expect(raw.length * 3).toBeLessThan(1_500_000); // localStorage 한도(보통 5MB)의 한참 아래
    const st = memStorage();
    const g = createGuardedStorage(st);
    saveLog(g, { v: 1, entries: entries.slice(0, 299) });
    saveLog(g, { v: 1, entries });
    expect(st.raw.get(lastGoodKeyOf(LOG_KEY))).toBeTruthy();
  });
});

describe('깨진 값 복구', () => {
  it('깨진 지갑 + lastGood: 깨진 원문을 보관하고 lastGood 으로 되돌린다', () => {
    const st = memStorage({ [WALLET_KEY]: '{깨짐', [LASTGOOD_WALLET]: WALLET_A });
    const g = createGuardedStorage(st);
    const wallet = loadWallet(g);
    expect(wallet.yen).toBe(500);
    expect(st.raw.get(QUAR_WALLET)).toBe('{깨짐'); // 원문 그대로
    expect(st.raw.get(WALLET_KEY)).toBe(WALLET_A); // 저장소의 본 값도 되돌렸다
    expect(walletIsInvalid(g)).toBe(false);
    expect(g.events()).toEqual([
      { key: WALLET_KEY, action: 'restored', reason: 'not-json', quarantined: true },
    ]);
  });
  it('lastGood 이 없으면 새 지갑으로 시작하고, 지갑 보정(reconcile)은 건너뛴다', () => {
    const w = playOut();
    const settled = settle(createWallet(), createLog(), 'r1', w);
    const st = memStorage({ [WALLET_KEY]: '{"v":1,"yen":', [LOG_KEY]: serializeLog(settled.log) });
    const g = createGuardedStorage(st);
    const wallet = loadWallet(g);
    const log = loadLog(g);
    expect(wallet).toEqual(createWallet());
    expect(log.entries.length).toBe(1);
    expect(walletIsInvalid(g)).toBe(true);
    const fixed = reconcileWallet(wallet, log, { walletInvalid: walletIsInvalid(g) });
    expect(fixed.repaired).toBe(false);
    expect(fixed.wallet.yen).toBe(0); // 일지의 보상을 엉뚱하게 얹지 않는다
    expect(st.raw.get(QUAR_WALLET)).toBe('{"v":1,"yen":');
    expect(g.events()).toEqual([
      { key: WALLET_KEY, action: 'reset', reason: 'not-json', quarantined: true },
    ]);
  });
  it('reset 뒤 첫 저장이 깨진 값을 덮어도, 보관한 원문은 남는다', () => {
    const st = memStorage({ [WALLET_KEY]: '{깨짐' });
    const g = createGuardedStorage(st);
    loadWallet(g);
    expect(saveWallet(g, addYen(createWallet(), 100))).toBe(true);
    expect(JSON.parse(st.raw.get(WALLET_KEY)).yen).toBe(100);
    expect(st.raw.get(QUAR_WALLET)).toBe('{깨짐');
    expect(st.raw.has(LASTGOOD_WALLET)).toBe(false); // 깨진 값은 백업하지 않는다
  });
  it('lastGood 도 깨졌으면 새 값으로 시작한다(restored 가 아니라 reset)', () => {
    const st = memStorage({ [WALLET_KEY]: '{깨짐', [LASTGOOD_WALLET]: '{"v":99}' });
    const g = createGuardedStorage(st);
    expect(loadWallet(g)).toEqual(createWallet());
    expect(g.events()[0].action).toBe('reset');
    expect(st.raw.get(LASTGOOD_WALLET)).toBe('{"v":99}'); // 건드리지 않는다
  });
  it('모양이 틀린 값(JSON 은 맞지만 지갑이 아님)도 깨진 것으로 본다', () => {
    const st = memStorage({ [WALLET_KEY]: '[1,2,3]', [LASTGOOD_WALLET]: WALLET_A });
    const g = createGuardedStorage(st);
    expect(loadWallet(g).yen).toBe(500);
    expect(st.raw.get(QUAR_WALLET)).toBe('[1,2,3]');
  });
  it('일지가 깨져도 불러오기는 빈 일지로 돌고, lastGood 이 있으면 되돌린다', () => {
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'r1', w);
    const second = settle(first.wallet, first.log, 'r2', w);
    const st = memStorage();
    const g = createGuardedStorage(st);
    saveLog(g, first.log);
    saveLog(g, second.log);
    st.raw.set(LOG_KEY, '깨진 일지');
    const g2 = createGuardedStorage(st); // 새로고침
    expect(loadLog(g2).entries.length).toBe(1); // 직전 정상 값(1판)
    expect(st.raw.get(quarantineKeyOf(LOG_KEY))).toBe('깨진 일지');
    const st2 = memStorage({ [LOG_KEY]: '깨진 일지' });
    expect(loadLog(createGuardedStorage(st2)).entries).toEqual([]);
  });
  it('여러 키가 동시에 깨져도 키마다 따로 처리한다', () => {
    const st = memStorage({
      [WALLET_KEY]: '{깨짐',
      [LASTGOOD_WALLET]: WALLET_A,
      [ATHLETE_KEY]: 'zzz',
    });
    const g = createGuardedStorage(st);
    loadWallet(g);
    loadAthlete(g);
    expect(g.events().map((e) => `${e.key}:${e.action}`)).toEqual([
      `${WALLET_KEY}:restored`,
      `${ATHLETE_KEY}:reset`,
    ]);
    expect(g.quarantined().map((q) => q.key)).toEqual(
      [ATHLETE_KEY, WALLET_KEY].sort((a, b) => SAVE_KEYS.indexOf(a) - SAVE_KEYS.indexOf(b)),
    );
  });
  it('같은 키를 여러 번 읽어도 이벤트와 보관은 한 번이다', () => {
    const st = memStorage({ [WALLET_KEY]: '{깨짐', [LASTGOOD_WALLET]: WALLET_A });
    const g = createGuardedStorage(st);
    for (let i = 0; i < 5; i += 1) {
      loadWallet(g);
      walletIsInvalid(g);
    }
    expect(g.events().length).toBe(1);
    const st2 = memStorage({ [WALLET_KEY]: '{깨짐' });
    const g2 = createGuardedStorage(st2);
    for (let i = 0; i < 5; i += 1) {
      loadWallet(g2);
      walletIsInvalid(g2);
    }
    expect(g2.events().length).toBe(1);
  });
  it('보관은 키 하나당 최근 1개다(새로 깨지면 이전 보관본을 대신한다)', () => {
    const st = memStorage({ [WALLET_KEY]: '첫 번째 깨짐' });
    loadWallet(createGuardedStorage(st));
    st.raw.set(WALLET_KEY, '두 번째 깨짐');
    loadWallet(createGuardedStorage(st));
    expect(st.raw.get(QUAR_WALLET)).toBe('두 번째 깨짐');
    expect([...st.raw.keys()].filter((k) => k.startsWith('wod-sim.quarantine.'))).toEqual([
      QUAR_WALLET,
    ]);
  });
  it('너무 큰 깨진 값은 보관하지 못하고 그 사실을 이벤트에 남긴다(복구는 된다)', () => {
    const big = 'x'.repeat(MAX_COPY_CHARS + 1);
    const st = memStorage({ [WALLET_KEY]: big, [LASTGOOD_WALLET]: WALLET_A });
    const g = createGuardedStorage(st);
    expect(loadWallet(g).yen).toBe(500);
    expect(st.raw.has(QUAR_WALLET)).toBe(false);
    expect(g.events()[0]).toMatchObject({ action: 'restored', quarantined: false });
    expect(recoveryNotice(g.events())).toContain('보관하지 못했어요');
  });
  it('보관 쓰기가 용량 부족으로 실패해도 복구와 시작은 막지 않는다', () => {
    const st = memStorage(
      { [WALLET_KEY]: '{깨짐', [LASTGOOD_WALLET]: WALLET_A },
      { failOn: (_n, k) => k === QUAR_WALLET },
    );
    const g = createGuardedStorage(st);
    expect(loadWallet(g).yen).toBe(500);
    expect(g.events()[0]).toMatchObject({ action: 'restored', quarantined: false });
  });
  it('되돌려 쓰기가 실패해도 이번 방문은 되돌린 값으로 돈다', () => {
    const st = memStorage(
      { [WALLET_KEY]: '{깨짐', [LASTGOOD_WALLET]: WALLET_A },
      { failOn: (_n, k) => k === WALLET_KEY },
    );
    const g = createGuardedStorage(st);
    expect(loadWallet(g).yen).toBe(500);
    expect(st.raw.get(WALLET_KEY)).toBe('{깨짐'); // 저장소는 아직 깨진 채(다음 저장이 덮는다), 원문은 보관됨
    expect(st.raw.get(QUAR_WALLET)).toBe('{깨짐');
  });
  it('읽기가 던지면(접근 차단) 그대로 던져서 모듈이 기본값으로 돈다', () => {
    const st = memStorage({}, { failGet: () => true });
    const g = createGuardedStorage(st);
    expect(() => g.getItem(WALLET_KEY)).toThrow();
    expect(loadWallet(g)).toEqual(createWallet());
    expect(g.events()).toEqual([]);
  });
});

describe('모르는 미래 버전', () => {
  const FUTURE = '{"v":99,"yen":123456}';
  it('덮어쓰지 않는다: 원문 보관, 잠금, 쓰기는 실패, 읽기는 새 지갑', () => {
    const st = memStorage({ [WALLET_KEY]: FUTURE, [LASTGOOD_WALLET]: WALLET_A });
    const g = createGuardedStorage(st);
    expect(loadWallet(g)).toEqual(createWallet()); // lastGood 으로도 되돌리지 않는다
    expect(g.isLocked(WALLET_KEY)).toBe(true);
    expect(walletIsInvalid(g)).toBe(true);
    expect(st.raw.get(QUAR_WALLET)).toBe(FUTURE);
    expect(saveWallet(g, addYen(createWallet(), 50))).toBe(false);
    expect(() => g.removeItem(WALLET_KEY)).toThrow();
    expect(st.raw.get(WALLET_KEY)).toBe(FUTURE); // 그대로
    expect(st.raw.get(LASTGOOD_WALLET)).toBe(WALLET_A);
    expect(g.events()).toEqual([
      { key: WALLET_KEY, action: 'future', version: 99, quarantined: true },
    ]);
  });
  it('잠긴 것은 그 키뿐이고 다른 키는 평소처럼 저장된다', () => {
    const st = memStorage({ [WALLET_KEY]: FUTURE });
    const g = createGuardedStorage(st);
    loadWallet(g);
    expect(saveAthlete(g, { ...createAthlete(), strength: 2 })).toBe(true);
    expect(st.raw.has(ATHLETE_KEY)).toBe(true);
  });
  it('지갑이 잠겼으면 묶음 저장은 아무것도 쓰지 않고 locked 로 돌려준다(다시 쓰기 대상이 아니다)', () => {
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'r1', w);
    const prevLog = serializeLog(first.log);
    const st = memStorage({ [WALLET_KEY]: FUTURE, [LOG_KEY]: prevLog });
    const g = createGuardedStorage(st);
    loadWallet(g);
    const r = commitPair(g, first.wallet, createLog());
    expect(r).toEqual({ ok: false, reason: 'locked', key: WALLET_KEY, walletSaved: false });
    expect(needsRetry(r)).toBe(false);
    expect(st.raw.get(LOG_KEY)).toBe(prevLog); // 일지도 그대로
    expect(st.raw.get(WALLET_KEY)).toBe(FUTURE);
    expect(pairFailNote(r)).toContain('지갑이 더 새 버전');
    expect(pairFailNote(r)).not.toContain('공간');
  });
  it('일지만 잠겼으면 지갑은 따로 저장하고 locked 로 돌려준다(다시 쓰기 대상이 아니다)', () => {
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'r1', w);
    const FUTURE_LOG = '{"v":99,"entries":[]}';
    const st = memStorage({ [LOG_KEY]: FUTURE_LOG });
    const g = createGuardedStorage(st);
    loadLog(g);
    expect(g.isLocked(LOG_KEY)).toBe(true);
    const r = commitPair(g, first.wallet, first.log);
    expect(r).toEqual({ ok: false, reason: 'locked', key: LOG_KEY, walletSaved: true });
    expect(needsRetry(r)).toBe(false);
    expect(st.raw.get(LOG_KEY)).toBe(FUTURE_LOG); // 새 버전 일지는 그대로
    expect(st.raw.get(WALLET_KEY)).toBe(serializeWallet(first.wallet));
    expect(pairFailNote(r)).toContain('훈련 기록');
    expect(pairFailNote(r)).not.toContain('공간');
    // 다음에 불러와도 어긋남으로 보지 않는다(지갑이 앞선 꼴이고, 새 버전 일지는 빈 일지로 읽힌다)
    const again = createGuardedStorage(st);
    const rec = reconcileWallet(loadWallet(again), loadLog(again));
    expect(rec.repaired).toBe(false);
    expect(rec.wallet.runs).toBe(first.wallet.runs);
  });
  it('일지가 잠겼고 지갑 쓰기도 실패하면 wallet 로 돌려주고 다시 쓰기 대상이다', () => {
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'r1', w);
    const st = memStorage(
      { [LOG_KEY]: '{"v":99,"entries":[]}' },
      { failOn: (_n, k) => k === WALLET_KEY },
    );
    const g = createGuardedStorage(st);
    loadLog(g);
    const r = commitPair(g, first.wallet, first.log);
    expect(r).toMatchObject({ ok: false, reason: 'wallet', walletSaved: false });
    expect(needsRetry(r)).toBe(true);
    expect(pairFailNote(r)).toContain('공간');
  });
  it('저장 공간 부족은 locked 가 아니라 log 와 wallet 이유이고 공간 글이 붙는다', () => {
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'r1', w);
    const noLog = memStorage({}, { failOn: (_n, k) => k === LOG_KEY });
    const r1 = commitPair(createGuardedStorage(noLog), first.wallet, first.log);
    expect(r1).toEqual({ ok: false, reason: 'log' });
    expect(pairFailNote(r1)).toContain('공간');
    const noWallet = memStorage({}, { failOn: (_n, k) => k === WALLET_KEY });
    const r2 = commitPair(createGuardedStorage(noWallet), first.wallet, first.log);
    expect(r2).toEqual({ ok: false, reason: 'wallet' });
    expect(noWallet.raw.has(LOG_KEY)).toBe(false); // 일지는 되돌아간다
    expect(needsRetry(r2)).toBe(true);
    expect(pairFailNote({ ok: true })).toBe('');
    expect(pairFailNote({ ok: false, reason: 'no-storage' })).toBe('');
  });
  it('지갑이 잠겼다는 안내에는 훈련 기록도 저장하지 않는다는 말이 붙는다', () => {
    const walletOnly = recoveryNotice([
      { key: WALLET_KEY, action: 'future', version: 99, quarantined: true },
    ]);
    expect(walletOnly).toContain('훈련 기록');
    const logOnly = recoveryNotice([
      { key: LOG_KEY, action: 'future', version: 99, quarantined: true },
    ]);
    expect(logOnly).not.toContain('지갑이 잠겨');
  });
});

describe('쓰기 실패와 백업', () => {
  it('본 쓰기가 실패하면 던지고(모듈은 false), 백업과 본 값은 그대로다', () => {
    const st = memStorage(
      { [WALLET_KEY]: WALLET_A, [LASTGOOD_WALLET]: WALLET_B },
      { failOn: (_n, k) => k === WALLET_KEY },
    );
    const g = createGuardedStorage(st);
    expect(saveWallet(g, addYen(createWallet(), 1))).toBe(false);
    expect(st.raw.get(WALLET_KEY)).toBe(WALLET_A);
    expect(st.raw.get(LASTGOOD_WALLET)).toBe(WALLET_B);
  });
  it('백업 쓰기가 실패해도 본 쓰기는 성공이다', () => {
    const st = memStorage({ [WALLET_KEY]: WALLET_A }, { failOn: (_n, k) => k === LASTGOOD_WALLET });
    const g = createGuardedStorage(st);
    expect(saveWallet(g, addYen(createWallet(), 1))).toBe(true);
    expect(JSON.parse(st.raw.get(WALLET_KEY)).yen).toBe(1);
  });
  it('복사본 상한을 넘는 직전 값은 백업하지 않는다', () => {
    const st = memStorage({ [WALLET_KEY]: WALLET_A });
    const g = createGuardedStorage(st, {
      schemas: {
        ...SCHEMAS,
        [WALLET_KEY]: { ...SCHEMAS[WALLET_KEY], accept: () => true },
      },
    });
    st.raw.set(WALLET_KEY, JSON.stringify({ v: 1, pad: 'x'.repeat(MAX_COPY_CHARS) }));
    g.setItem(WALLET_KEY, WALLET_B);
    expect(st.raw.has(LASTGOOD_WALLET)).toBe(false);
  });
  it('직전 값을 백업하지 못하면 더 옛날의 lastGood 은 지운다(두 번 전으로 되돌리지 않게)', () => {
    const st = memStorage(
      { [WALLET_KEY]: WALLET_A, [LASTGOOD_WALLET]: WALLET_B },
      { failOn: (_n, k) => k === LASTGOOD_WALLET },
    );
    const g = createGuardedStorage(st);
    expect(saveWallet(g, addYen(createWallet(), 1))).toBe(true);
    expect(st.raw.has(LASTGOOD_WALLET)).toBe(false);
  });
  it('직전 값이 너무 커서 백업하지 못할 때도 옛 lastGood 은 지운다', () => {
    const st = memStorage({ [WALLET_KEY]: WALLET_A, [LASTGOOD_WALLET]: WALLET_B });
    const g = createGuardedStorage(st, {
      schemas: { ...SCHEMAS, [WALLET_KEY]: { ...SCHEMAS[WALLET_KEY], accept: () => true } },
    });
    st.raw.set(WALLET_KEY, JSON.stringify({ v: 1, pad: 'x'.repeat(MAX_COPY_CHARS) }));
    g.setItem(WALLET_KEY, WALLET_A);
    expect(st.raw.has(LASTGOOD_WALLET)).toBe(false);
  });
  it('값이 같아 백업할 일이 없으면 옛 lastGood 은 그대로 둔다', () => {
    const st = memStorage({ [WALLET_KEY]: WALLET_A, [LASTGOOD_WALLET]: WALLET_B });
    const g = createGuardedStorage(st);
    g.setItem(WALLET_KEY, WALLET_A);
    expect(st.raw.get(LASTGOOD_WALLET)).toBe(WALLET_B);
  });
  it('commitPair 는 껍데기를 거쳐도 같은 결과이고 두 키 모두 lastGood 이 한 칸 남는다', () => {
    const w = playOut();
    const first = settle(createWallet(), createLog(), 'r1', w);
    const second = settle(first.wallet, first.log, 'r2', w);
    const st = memStorage();
    const g = createGuardedStorage(st);
    expect(commitPair(g, first.wallet, first.log).ok).toBe(true);
    expect(commitPair(g, second.wallet, second.log).ok).toBe(true);
    expect(st.raw.get(LASTGOOD_WALLET)).toBe(serializeWallet(first.wallet));
    expect(st.raw.get(lastGoodKeyOf(LOG_KEY))).toBe(serializeLog(first.log));
  });
});

describe('옛 버전 이전(읽을 때)', () => {
  const FAKE = 'wod-sim.fake';
  const schemas = {
    [FAKE]: {
      label: '가짜',
      current: 1,
      versionOf: (d) =>
        d !== null && typeof d === 'object' ? (Number.isInteger(d.v) ? d.v : 0) : undefined,
      accept: (raw) => Number.isFinite(JSON.parse(raw).coins),
      migrations: { 0: (d) => ({ v: 1, coins: d.money }) },
    },
  };
  it('v0 값을 읽으면 v1 로 올려 저장소에 다시 쓰고, 옛 값은 lastGood 으로 남긴다', () => {
    const st = memStorage({ [FAKE]: '{"money":7}' });
    const g = createGuardedStorage(st, { schemas });
    expect(g.getItem(FAKE)).toBe('{"v":1,"coins":7}');
    expect(st.raw.get(FAKE)).toBe('{"v":1,"coins":7}');
    expect(st.raw.get(lastGoodKeyOf(FAKE))).toBe('{"money":7}');
    expect(g.events()).toEqual([{ key: FAKE, action: 'migrated', from: 0 }]);
    expect(recoveryNotice(g.events(), schemas)).toBe(''); // 조용히 올린다(알릴 일이 아니다)
    expect(g.getItem(FAKE)).toBe('{"v":1,"coins":7}');
    expect(g.events().length).toBe(1);
  });
  it('올려 쓰다 실패해도 이번 방문은 올린 값으로 읽는다', () => {
    const st = memStorage({ [FAKE]: '{"money":7}' }, { failOn: (_n, k) => k === FAKE });
    const g = createGuardedStorage(st, { schemas });
    expect(g.getItem(FAKE)).toBe('{"v":1,"coins":7}');
    expect(st.raw.get(FAKE)).toBe('{"money":7}');
  });
  it('이전 함수가 없는 옛 값은 깨진 값처럼 보관하고 새로 시작한다', () => {
    const st = memStorage({ [FAKE]: '{"money":7}' });
    const g = createGuardedStorage(st, {
      schemas: { [FAKE]: { ...schemas[FAKE], migrations: {} } },
    });
    expect(g.getItem(FAKE)).toBe('{"money":7}');
    expect(g.events()[0]).toMatchObject({ action: 'reset', reason: 'no-migration' });
    expect(st.raw.get(quarantineKeyOf(FAKE))).toBe('{"money":7}');
  });
  it('lastGood 이 옛 버전이어도 올려서 되돌린다', () => {
    const st = memStorage({ [FAKE]: '{깨짐', [lastGoodKeyOf(FAKE)]: '{"money":3}' });
    const g = createGuardedStorage(st, { schemas });
    expect(g.getItem(FAKE)).toBe('{"v":1,"coins":3}');
    expect(st.raw.get(FAKE)).toBe('{"v":1,"coins":3}');
    expect(g.events()[0].action).toBe('restored');
  });
});

describe('보관된 원문 보기', () => {
  it('목록은 키와 사람이 읽는 이름과 글자 수를 준다', () => {
    const st = memStorage({
      [QUAR_WALLET]: '{깨짐',
      [quarantineKeyOf(LOG_KEY)]: 'abcdef',
      [quarantineKeyOf('wod-sim.settings')]: 'ignored',
    });
    expect(listQuarantined(st)).toEqual([
      { key: LOG_KEY, label: '훈련일지', chars: 6 },
      { key: WALLET_KEY, label: '지갑', chars: 3 },
    ]);
    const g = createGuardedStorage(st);
    expect(g.quarantined().length).toBe(2);
    expect(g.quarantineText(WALLET_KEY)).toBe('{깨짐');
    expect(g.quarantineText('wod-sim.settings')).toBeNull();
    expect(g.quarantineText(ATHLETE_KEY)).toBeNull();
  });
  it('removeQuarantine 은 보관본만 지우고 본 값과 lastGood 은 건드리지 않는다', () => {
    const st = memStorage({
      [WALLET_KEY]: WALLET_A,
      [LASTGOOD_WALLET]: WALLET_B,
      [QUAR_WALLET]: '{깨짐',
    });
    const g = createGuardedStorage(st);
    expect(g.removeQuarantine(WALLET_KEY)).toBe(true);
    expect(st.raw.has(QUAR_WALLET)).toBe(false);
    expect(st.raw.get(WALLET_KEY)).toBe(WALLET_A);
    expect(st.raw.get(LASTGOOD_WALLET)).toBe(WALLET_B);
    expect(g.removeQuarantine('wod-sim.settings')).toBe(false); // 허용 키가 아니다
  });
  it('저장소가 막혀 있으면 빈 목록이다', () => {
    expect(listQuarantined(null)).toEqual([]);
    const st = memStorage({}, { failGet: () => true });
    expect(listQuarantined(st)).toEqual([]);
  });
});

describe('안내 글', () => {
  const ev = (key, action, extra = {}) => ({ key, action, quarantined: true, ...extra });
  it('알릴 일이 없으면 빈 글이다', () => {
    expect(recoveryNotice([])).toBe('');
    expect(recoveryNotice([{ key: WALLET_KEY, action: 'migrated', from: 0 }])).toBe('');
  });
  it('되돌렸을 때, 새로 시작했을 때, 새 버전일 때 각각 이름을 넣어 알린다', () => {
    const a = recoveryNotice([ev(WALLET_KEY, 'restored'), ev(LOG_KEY, 'restored')]);
    expect(a).toContain('저장 일부(지갑, 훈련일지)가 깨져서 이전 저장으로 되돌렸어요');
    expect(a).toContain('깨진 저장은 따로 보관했어요');
    const b = recoveryNotice([ev(WALLET_KEY, 'reset')]);
    expect(b).toContain('저장 일부(지갑)가 깨져서 새로 시작했어요');
    const c = recoveryNotice([ev(WALLET_KEY, 'future', { version: 9 })]);
    expect(c).toContain('더 새 버전에서 만든 저장(지갑)');
    expect(c).toContain('저장되지 않아요');
  });
  it('보관하지 못한 것이 있으면 보관했다고 말하지 않는다', () => {
    const t = recoveryNotice([ev(WALLET_KEY, 'reset', { quarantined: false })]);
    expect(t).toContain('보관하지 못했어요');
    expect(t).not.toContain('따로 보관했어요');
  });
  it('가운뎃점과 줄표와 저장 키 이름을 쓰지 않는다', () => {
    const t = recoveryNotice(
      SAVE_KEYS.flatMap((k) => [
        ev(k, 'restored'),
        ev(k, 'reset'),
        ev(k, 'future', { version: 2 }),
      ]),
    );
    expect(t).not.toMatch(/[·—]/);
    expect(t).not.toMatch(/wod-sim\./);
    expect(NOTICE_ACTIONS).toEqual(['restored', 'reset', 'future']);
  });
});
