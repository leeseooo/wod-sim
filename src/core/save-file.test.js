import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  MAX_SAVE_CHARS,
  MAX_VALUE_CHARS,
  KEY_LABELS,
  REJECT_TEXT,
  SAVE_FORMAT,
  SAVE_KEYS,
  SAVE_VERSION,
  applyImport,
  buildSaveFile,
  confirmText,
  describeSave,
  parseSaveFile,
  isSaveKeyChange,
  planImport,
  rejectMessage,
  saveFileName,
} from './save-file.js';
import { commitPair } from './save-pair.js';
import { createGuardedStorage, lastGoodKeyOf, quarantineKeyOf } from './save-guard.js';
import { createAthlete, serializeAthlete } from './athlete.js';
import { createCareer, serializeCareer } from './competition.js';
import { createDay, serializeDay } from './day.js';
import { createWallet, loadWallet, serializeWallet, summarizeWod } from './economy.js';
import { createBarbell, serializeBarbell } from './plates.js';
import {
  LOG_CAP,
  createLog,
  entryFromWod,
  loadLog,
  serializeLog,
  settleOnce,
} from './training-log.js';
import { loadProfile } from './profile.js';
import { loadLiftHistory } from './wod-weights.js';
import { loadAthlete } from './athlete.js';
import { loadDay } from './day.js';
import { loadCareer } from './competition.js';
import { createWod, startWod, stepWod } from './wod.js';
import { createBeatBot, DT } from '../sim/beat-bots.js';

// localStorage 꼴 저장소. failOn(번호, 키) 가 true 면 그 setItem 에서 던진다(던진 쓰기는 저장소를 바꾸지 않는다).
function memStorage(init = {}, { failOn = () => false } = {}) {
  const m = new Map(Object.entries(init));
  let calls = 0;
  return {
    raw: m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      calls += 1;
      if (failOn(calls, k)) throw new Error('QuotaExceededError');
      m.set(k, String(v));
    },
    removeItem: (k) => {
      m.delete(k);
    },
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

// 가짜 값만 쓴다. 한 판을 정산한 지갑과 일지 쌍을 포함해 모든 허용 키가 채워진 저장소.
function fullStore() {
  const w = playOut();
  const settled = settleOnce(
    createWallet(),
    createLog(),
    'run-1',
    summarizeWod(w),
    ({ wallet, reward }) =>
      entryFromWod(w, { runId: 'run-1', at: 1000, totalLb: 135, reward, level: wallet.level }),
  );
  const init = {
    'wod-sim.profile': JSON.stringify({ created: true, name: '테스터', sex: 'female' }),
    'wod-sim.athlete': serializeAthlete({ ...createAthlete(), strength: 3 }),
    'wod-sim.trainingLog': serializeLog(settled.log),
    'wod-sim.wallet': serializeWallet(settled.wallet),
    'wod-sim.day': serializeDay({ ...createDay(), day: 4 }),
    'wod-sim.career': serializeCareer(createCareer()),
    'wod-sim.liftHistory': JSON.stringify([{ ex: 'deadlift', lb: 135, done: true }]),
    'wod-sim.barbell': serializeBarbell(createBarbell({ plates: ['p45', 'p25'] })),
  };
  return { st: memStorage(init), init, settled };
}

const envelope = (keys, extra = {}) =>
  JSON.stringify({ format: SAVE_FORMAT, version: SAVE_VERSION, keys, ...extra });

describe('허용 목록', () => {
  it('이 게임의 저장 키를 모두 따져 허용 키와 뺀 키를 정했다', () => {
    expect(SAVE_KEYS).toContain('wod-sim.wallet');
    expect(SAVE_KEYS).not.toContain('wod-sim.settings');
    expect(SAVE_KEYS).not.toContain('wod-sim.music');
    expect(new Set(SAVE_KEYS).size).toBe(SAVE_KEYS.length);
    for (const k of SAVE_KEYS) expect(k.startsWith('wod-sim.')).toBe(true);
  });
  it('src 전체의 저장 키 글자(wod-sim.*)를 허용 목록과 명시적 제외 목록으로 모두 설명한다', () => {
    // 병렬 작업이 새 저장 키를 더하면 여기서 실패한다: 허용 목록에 넣을지 제외 목록에 이유와 함께 넣을지 정해야 한다.
    const EXCLUDED = {
      'wod-sim.settings': '이 기기와 브라우저의 취향(소리, 움직임 줄이기, 첫 안내)',
      'wod-sim.music': '듣는 기록(최근 곡, 즐겨찾기, 볼륨)',
      // STEP 17: 읽을 때 지키는 껍데기(core/save-guard.js)가 만드는 파생 키의 접두. 실제 키는 접두 뒤에 원래 키의 이름이 붙는다.
      'wod-sim.quarantine.':
        '깨져서 따로 보관한 원문(키 하나당 최근 1개). 복구용 부산물이라 내보내지 않는다',
      'wod-sim.lastGood.':
        '쓸 때마다 한 칸 남기는 직전 정상 값. 복구용 사본이라 내보내지 않는다(본 값이 파일에 담긴다)',
    };
    const srcDir = join(dirname(fileURLToPath(import.meta.url)), '..');
    const found = new Set();
    const walk = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.(js|mjs)$/.test(e.name) && !/\.test\.js$/.test(e.name)) {
          const text = readFileSync(full, 'utf8');
          for (const m of text.matchAll(/['"`](wod-sim\.[A-Za-z0-9_.-]+)['"`]/g)) found.add(m[1]);
        }
      }
    };
    walk(srcDir);
    expect(found.size).toBeGreaterThan(0);
    const explained = new Set([...SAVE_KEYS, ...Object.keys(EXCLUDED)]);
    expect([...found].filter((k) => !explained.has(k))).toEqual([]);
    // 거꾸로도 맞는다: 허용 목록의 키는 모두 실제 소스에 있는 키다
    expect(SAVE_KEYS.filter((k) => !found.has(k))).toEqual([]);
    for (const k of Object.keys(EXCLUDED)) expect(SAVE_KEYS).not.toContain(k);
  });
  it('허용 키마다 사람이 읽는 이름이 있다', () => {
    for (const k of SAVE_KEYS) expect(KEY_LABELS[k]).toBeTruthy();
    expect(Object.keys(KEY_LABELS).sort()).toEqual([...SAVE_KEYS].sort());
    for (const t of Object.values(KEY_LABELS)) expect(t).not.toMatch(/[·—]/);
  });
  it('다른 창의 storage 이벤트 키가 허용 키이거나 통째로 비운 것이면 저장이 바뀐 것으로 본다', () => {
    for (const k of SAVE_KEYS) expect(isSaveKeyChange(k)).toBe(true);
    expect(isSaveKeyChange(null)).toBe(true);
    expect(isSaveKeyChange('wod-sim.settings')).toBe(false);
    expect(isSaveKeyChange('wod-sim.music')).toBe(false);
    expect(isSaveKeyChange('other-site')).toBe(false);
  });
  it('일지를 지갑보다 먼저 쓴다(저장 쌍 규칙)', () => {
    expect(SAVE_KEYS.indexOf('wod-sim.trainingLog')).toBeLessThan(
      SAVE_KEYS.indexOf('wod-sim.wallet'),
    );
  });
  it('거절 이유마다 사람이 읽는 글이 있고 가운뎃점과 줄표가 없다', () => {
    for (const t of Object.values(REJECT_TEXT)) {
      expect(t.length).toBeGreaterThan(0);
      expect(t).not.toMatch(/[·—]/);
    }
    for (const r of Object.keys(REJECT_TEXT))
      for (const k of SAVE_KEYS) expect(rejectMessage(r, k)).not.toMatch(/[·—]|wod-sim\./);
    expect(rejectMessage('bad-content', 'wod-sim.day')).toBe(
      '파일 안의 저장 내용이 깨져 있어요(날짜)',
    );
    expect(rejectMessage('download')).toBe('파일을 내려받지 못했어요');
    expect(rejectMessage('없는 이유')).toBe('실패했어요');
  });
});

describe('buildSaveFile: 내보내기', () => {
  it('봉투 형식과 버전을 갖고 원문 문자열을 그대로 담는다', () => {
    const { st, init } = fullStore();
    const r = buildSaveFile(st, { exportedAt: '2026-12-03T00:00:00.000Z' });
    expect(r.ok).toBe(true);
    expect(r.file.format).toBe('wod-sim-save');
    expect(r.file.version).toBe(1);
    expect(r.file.exportedAt).toBe('2026-12-03T00:00:00.000Z');
    expect(r.file.keys).toEqual(init);
    expect(r.count).toBe(SAVE_KEYS.length);
    expect(JSON.parse(r.text)).toEqual(r.file);
  });
  it('exportedAt 을 안 넘기면 시각 칸을 빼 둔다(순수 모듈은 시계를 모른다)', () => {
    const { st } = fullStore();
    const r = buildSaveFile(st);
    expect('exportedAt' in r.file).toBe(false);
  });
  it('허용 목록 밖의 키는 담지 않는다(설정, 음악, 모르는 키, 비밀처럼 보이는 키)', () => {
    const { st } = fullStore();
    st.setItem('wod-sim.settings', '{"v":1}');
    st.setItem('wod-sim.music', '{"recent":[]}');
    st.setItem('wod-sim.youtubeKey', 'fake-secret');
    st.setItem('other-site', 'x');
    const r = buildSaveFile(st);
    expect(Object.keys(r.file.keys).sort()).toEqual([...SAVE_KEYS].sort());
    expect(r.text).not.toContain('fake-secret');
    expect(r.text).not.toContain('other-site');
  });
  it('저장이 비었거나 저장소가 없거나 읽다 던지면 거절한다', () => {
    expect(buildSaveFile(memStorage())).toEqual({ ok: false, reason: 'empty' });
    expect(buildSaveFile(null)).toEqual({ ok: false, reason: 'no-storage' });
    const bad = {
      getItem: () => {
        throw new Error('blocked');
      },
    };
    expect(buildSaveFile(bad)).toEqual({ ok: false, reason: 'read' });
  });
  it('자기 산출물을 가져오기와 같은 검사로 확인한다: 깨진 지갑은 내보내지 않는다', () => {
    const { st } = fullStore();
    st.setItem('wod-sim.wallet', '{깨짐');
    const r = buildSaveFile(st);
    expect(r).toEqual({ ok: false, reason: 'broken', key: 'wod-sim.wallet' });
    expect(rejectMessage(r.reason, r.key)).toBe('내보낼 수 없어요(깨진 저장: 지갑)');
  });
  it('이 게임이 모르는 미래 버전 값도 내보내지 않는다(가져올 수 없는 파일이 되므로)', () => {
    const { st } = fullStore();
    st.setItem('wod-sim.trainingLog', '{"v":99,"entries":[]}');
    st.setItem('wod-sim.career', '{"v":99}');
    const r = buildSaveFile(st);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('broken-future'); // 깨진 것과 구분해 알린다
    expect(r.key).toBe('wod-sim.trainingLog'); // 허용 목록 순서에서 먼저 걸리는 것
    expect(rejectMessage(r.reason, r.key)).toBe('내보낼 수 없어요(더 새 버전의 저장: 훈련일지)');
  });
  it('지갑과 일지가 서로 맞지 않는 저장도 내보내지 않는다(쌍 규칙)', () => {
    const { st } = fullStore();
    st.setItem('wod-sim.wallet', serializeWallet(createWallet())); // 일지만 한 판 앞섬이 아니라 2판 이상 차이
    const w = playOut();
    let wallet = createWallet();
    let log = createLog();
    for (let i = 0; i < 3; i += 1) {
      const s2 = settleOnce(wallet, log, `r-${i}`, summarizeWod(w), ({ wallet: nw, reward }) =>
        entryFromWod(w, { runId: `r-${i}`, at: 1000 + i, totalLb: 135, reward, level: nw.level }),
      );
      wallet = s2.wallet;
      log = s2.log;
    }
    st.setItem('wod-sim.trainingLog', serializeLog(log));
    const r = buildSaveFile(st);
    expect(r).toEqual({ ok: false, reason: 'broken', key: 'pair' });
    expect(rejectMessage(r.reason, r.key)).toBe('내보낼 수 없어요(깨진 저장: 지갑과 훈련일지)');
  });
  it('값이 상한을 넘으면 가져올 수 없는 파일이 되므로 내보내지 않는다', () => {
    const st = memStorage({ 'wod-sim.profile': 'x'.repeat(MAX_VALUE_CHARS + 1) });
    expect(buildSaveFile(st)).toEqual({ ok: false, reason: 'too-big' });
  });
  it('가득 찬 일지(300판)도 상한 안에 들어간다', () => {
    const w = playOut();
    let wallet = createWallet();
    let log = createLog();
    for (let i = 0; i < LOG_CAP + 20; i += 1) {
      const s = settleOnce(wallet, log, `run-${i}`, summarizeWod(w), ({ wallet: nw, reward }) =>
        entryFromWod(w, { runId: `run-${i}`, at: 1000 + i, totalLb: 135, reward, level: nw.level }),
      );
      wallet = s.wallet;
      log = s.log;
    }
    const raw = serializeLog(log);
    expect(loadLog(memStorage({ 'wod-sim.trainingLog': raw })).entries.length).toBe(LOG_CAP);
    expect(raw.length).toBeLessThan(MAX_VALUE_CHARS / 2);
  });
});

describe('왕복: 내보내고 비운 저장소에 가져온다', () => {
  it('모든 허용 키가 바이트 단위로 같다', () => {
    const { st, init } = fullStore();
    const out = buildSaveFile(st, { exportedAt: 'x' });
    const empty = memStorage();
    const parsed = parseSaveFile(out.text);
    expect(parsed.ok).toBe(true);
    const r = applyImport(empty, parsed);
    expect(r).toEqual({ ok: true, wrote: SAVE_KEYS.length });
    for (const k of SAVE_KEYS) expect(empty.getItem(k)).toBe(init[k]);
    expect(snapshot(empty)).toEqual(snapshot(st));
  });
  it('가져온 뒤 각 모듈이 같은 상태로 읽는다', () => {
    const { st, settled } = fullStore();
    const empty = memStorage();
    applyImport(empty, parseSaveFile(buildSaveFile(st).text));
    expect(loadWallet(empty)).toEqual(settled.wallet);
    expect(loadLog(empty)).toEqual(settled.log);
    expect(loadProfile(empty).name).toBe('테스터');
    expect(loadAthlete(empty).strength).toBe(3);
    expect(loadDay(empty).day).toBe(4);
    expect(loadCareer(empty).results).toEqual([]);
    expect(loadLiftHistory(empty)).toEqual([{ ex: 'deadlift', lb: 135, done: true }]);
  });
  it('옛 저장(필드가 모자란 프로필과 중량 기록, 일지 없는 지갑)도 그대로 왕복한다', () => {
    const old = {
      'wod-sim.profile': '{"name":"옛날","sex":"male"}', // created 가 없던 때
      'wod-sim.wallet': '{"v":1,"yen":500,"xp":10,"runs":7,"owned":[],"equipped":{}}', // level 이 없던 때, 일지 없음
      'wod-sim.liftHistory': '[{"ex":"deadlift","lb":135}]', // done 이 없던 때
      'wod-sim.barbell': '{"v":1,"bar":"bar45","plates":["p45"]}',
    };
    const src = memStorage(old);
    const parsed = parseSaveFile(buildSaveFile(src).text);
    expect(parsed.ok).toBe(true);
    const dst = memStorage();
    expect(applyImport(dst, parsed).ok).toBe(true);
    expect(snapshot(dst)).toEqual(old);
    expect(loadWallet(dst).runs).toBe(7);
    expect(loadProfile(dst).name).toBe('옛날');
  });
  it('가져온 파일에 없는 허용 키는 지운다(다른 판의 값과 섞이지 않는다)', () => {
    const { st } = fullStore();
    const dst = memStorage({
      'wod-sim.day': serializeDay({ ...createDay(), day: 6 }),
      'wod-sim.career': serializeCareer(createCareer()),
    });
    const parsed = parseSaveFile(envelope({ 'wod-sim.profile': st.getItem('wod-sim.profile') }));
    expect(applyImport(dst, parsed).ok).toBe(true);
    expect(snapshot(dst)).toEqual({ 'wod-sim.profile': st.getItem('wod-sim.profile') });
  });
  it('허용 목록 밖의 키(설정, 음악)는 가져와도 건드리지 않는다', () => {
    const { st } = fullStore();
    const dst = memStorage({ 'wod-sim.settings': '{"v":1,"muted":true}', 'wod-sim.music': '{}' });
    applyImport(dst, parseSaveFile(buildSaveFile(st).text));
    expect(dst.getItem('wod-sim.settings')).toBe('{"v":1,"muted":true}');
    expect(dst.getItem('wod-sim.music')).toBe('{}');
  });
});

describe('parseSaveFile: 잘못된 파일은 거절한다', () => {
  const good = () => JSON.parse(buildSaveFile(fullStore().st).text);
  const reason = (text) => parseSaveFile(text).reason;

  it('JSON 이 아니거나 글이 아니다', () => {
    expect(reason('{깨짐')).toBe('not-json');
    expect(reason('')).toBe('not-json');
    expect(reason(undefined)).toBe('not-json');
    expect(reason(42)).toBe('not-json');
  });
  it('형식 이름이 다르거나 JSON 이 객체가 아니다', () => {
    expect(reason('[]')).toBe('wrong-format');
    expect(reason('null')).toBe('wrong-format');
    expect(reason('"wod-sim-save"')).toBe('wrong-format');
    expect(reason(JSON.stringify({ ...good(), format: 'other-save' }))).toBe('wrong-format');
    expect(reason(JSON.stringify({ version: 1, keys: {} }))).toBe('wrong-format');
  });
  it('미래 버전은 거절하고 버전 값이 이상해도 거절한다', () => {
    expect(reason(JSON.stringify({ ...good(), version: 2 }))).toBe('future-version');
    expect(reason(JSON.stringify({ ...good(), version: 99 }))).toBe('future-version');
    for (const v of [0, -1, 1.5, '1', null]) {
      expect(reason(JSON.stringify({ ...good(), version: v }))).toBe('bad-version');
    }
    const noVersion = good();
    delete noVersion.version;
    expect(reason(JSON.stringify(noVersion))).toBe('bad-version');
  });
  it('keys 가 객체가 아니다', () => {
    for (const keys of [null, [], 'x', 3]) {
      expect(reason(JSON.stringify({ ...good(), keys }))).toBe('bad-keys');
    }
  });
  it('값이 문자열이 아니다(객체, 숫자, null)', () => {
    for (const bad of [{ v: 1 }, 5, null, ['a'], true]) {
      const f = good();
      f.keys['wod-sim.wallet'] = bad;
      const r = parseSaveFile(JSON.stringify(f));
      expect(r.reason).toBe('bad-value');
      expect(r.key).toBe('wod-sim.wallet');
    }
  });
  it('크기 상한을 넘는다(파일 전체, 값 하나)', () => {
    expect(reason('x'.repeat(MAX_SAVE_CHARS + 1))).toBe('too-big');
    const f = good();
    f.keys['wod-sim.profile'] = 'x'.repeat(MAX_VALUE_CHARS + 1);
    expect(reason(JSON.stringify(f))).toBe('bad-value');
  });
  it('가져올 허용 키가 하나도 없다(빈 파일이 저장을 비워 버리지 않게)', () => {
    expect(reason(envelope({}))).toBe('no-data');
    expect(reason(envelope({ 'wod-sim.settings': '{}', unknown: 'x' }))).toBe('no-data');
  });
  it('값이 그 모듈에서 읽히지 않는다(깨진 JSON, 모르는 버전, 모양이 다름)', () => {
    const cases = [
      ['wod-sim.wallet', '{깨짐'],
      ['wod-sim.athlete', '"문자열"'],
      ['wod-sim.day', '[]'],
      ['wod-sim.career', 'null'],
      ['wod-sim.barbell', '12'],
      ['wod-sim.profile', '[]'],
      ['wod-sim.liftHistory', '{}'],
    ];
    for (const [key, value] of cases) {
      const r = parseSaveFile(envelope({ [key]: value }));
      expect(r.ok, key).toBe(false);
      expect(r.reason, key).toBe('bad-content');
      expect(r.key).toBe(key);
    }
  });
  it('모르는 미래 버전 값은 깨진 것과 구분해 future-key 로 거절한다', () => {
    for (const [key, value] of [
      ['wod-sim.wallet', '{"v":99,"yen":1}'],
      ['wod-sim.trainingLog', '{"v":99,"entries":[]}'],
    ]) {
      const r = parseSaveFile(envelope({ [key]: value }));
      expect(r).toEqual({ ok: false, reason: 'future-key', key });
    }
    expect(rejectMessage('future-key', 'wod-sim.wallet')).toBe(
      '더 새 버전에서 만든 저장이 들어 있어서 다룰 수 없어요(지갑)',
    );
  });
  it('허용 목록 밖의 키는 거절하지 않고 무시하며 이름을 알려 준다', () => {
    const f = good();
    f.keys['wod-sim.settings'] = '{"v":1}';
    f.keys.__proto__x = 'x';
    const r = parseSaveFile(JSON.stringify(f));
    expect(r.ok).toBe(true);
    expect(r.ignored.sort()).toEqual(['__proto__x', 'wod-sim.settings']);
    expect(Object.keys(r.keys).sort()).toEqual([...SAVE_KEYS].sort());
  });
  it('__proto__ 키를 담아도 객체 원형을 오염시키지 않는다', () => {
    const text = `{"format":"wod-sim-save","version":1,"keys":{"__proto__":"x","wod-sim.profile":"{}"}}`;
    const r = parseSaveFile(text);
    expect(r.ok).toBe(true);
    expect(r.ignored).toEqual(['__proto__']);
    expect({}.x).toBeUndefined();
  });
  it('쓰는 순서는 파일 안 순서가 아니라 허용 목록 순서다', () => {
    const f = good();
    const rev = Object.fromEntries(Object.entries(f.keys).reverse());
    const r = parseSaveFile(JSON.stringify({ ...f, keys: rev }));
    expect(Object.keys(r.keys)).toEqual([...SAVE_KEYS]);
  });
  it('exportedAt 은 문자열일 때만 읽는다', () => {
    expect(parseSaveFile(JSON.stringify({ ...good(), exportedAt: 'T' })).exportedAt).toBe('T');
    expect(parseSaveFile(JSON.stringify({ ...good(), exportedAt: 5 })).exportedAt).toBe(null);
  });
});

describe('지갑과 일지 쌍', () => {
  const pairFile = (wallet, log) => {
    const keys = {};
    if (wallet !== undefined) keys['wod-sim.wallet'] = serializeWallet(wallet);
    if (log !== undefined) keys['wod-sim.trainingLog'] = serializeLog(log);
    keys['wod-sim.profile'] = '{}';
    return envelope(keys);
  };
  const runsOf = (n) => {
    const w = playOut();
    let wallet = createWallet();
    let log = createLog();
    for (let i = 0; i < n; i += 1) {
      const s = settleOnce(wallet, log, `r${i}`, summarizeWod(w), ({ wallet: nw, reward }) =>
        entryFromWod(w, { runId: `r${i}`, at: 1000 + i, totalLb: 135, reward, level: nw.level }),
      );
      wallet = s.wallet;
      log = s.log;
    }
    return { wallet, log };
  };

  it('맞는 쌍은 그대로 받는다', () => {
    const { wallet, log } = runsOf(3);
    const r = parseSaveFile(pairFile(wallet, log));
    expect(r.ok).toBe(true);
    expect(r.logAhead).toBe(false);
  });
  it('일지가 정확히 한 판 앞서면 받는다(정산 도중 끊긴 꼴이라 불러올 때 reconcile 이 마저 넣는다)', () => {
    const { wallet, log } = runsOf(3);
    const behind = { ...wallet, runs: wallet.runs - 1 };
    const r = parseSaveFile(pairFile(behind, log));
    expect(r.ok).toBe(true);
    expect(r.logAhead).toBe(true);
    expect(planImport(r, memStorage()).logAhead).toBe(true);
  });
  it('일지가 두 판 이상 앞서면 거절한다', () => {
    const { wallet, log } = runsOf(3);
    const r = parseSaveFile(pairFile({ ...wallet, runs: 1 }, log));
    expect(r).toMatchObject({ ok: false, reason: 'pair' });
  });
  it('지갑 없이 일지만 있으면 거절한다(새 지갑에 보정이 보상을 얹지 않게)', () => {
    const { log } = runsOf(2);
    expect(parseSaveFile(pairFile(undefined, log))).toMatchObject({ ok: false, reason: 'pair' });
  });
  it('지갑이 일지보다 앞서거나 일지가 없는 옛 저장은 받는다', () => {
    const { wallet, log } = runsOf(2);
    expect(parseSaveFile(pairFile({ ...wallet, runs: 40 }, log)).ok).toBe(true);
    expect(parseSaveFile(pairFile(wallet, undefined)).ok).toBe(true);
    expect(parseSaveFile(pairFile(undefined, createLog())).ok).toBe(true);
  });
  it('commitPair 로 쓴 쌍을 내보내고 가져와도 그대로다', () => {
    const { wallet, log } = runsOf(2);
    const st = memStorage();
    expect(commitPair(st, wallet, log).ok).toBe(true);
    const dst = memStorage();
    applyImport(dst, parseSaveFile(buildSaveFile(st).text));
    expect(loadWallet(dst)).toEqual(wallet);
    expect(loadLog(dst)).toEqual(log);
  });
});

describe('planImport: 적용 전 미리보기', () => {
  it('더하는 키, 바꾸는 키, 지우는 키, 같은 키를 가른다', () => {
    const { st } = fullStore();
    const parsed = parseSaveFile(
      envelope({
        'wod-sim.profile': st.getItem('wod-sim.profile'), // 같음
        'wod-sim.athlete': st.getItem('wod-sim.athlete'), // 바뀜
        'wod-sim.day': st.getItem('wod-sim.day'), // 더함
      }),
    );
    const cur = memStorage({
      'wod-sim.profile': st.getItem('wod-sim.profile'),
      'wod-sim.athlete': serializeAthlete({ ...createAthlete(), strength: 9 }),
      'wod-sim.career': serializeCareer(createCareer()), // 파일에 없음
    });
    const plan = planImport(parsed, cur);
    const by = Object.fromEntries(plan.changes.map((c) => [c.key, c.action]));
    expect(by).toEqual({
      'wod-sim.profile': 'same',
      'wod-sim.athlete': 'replace',
      'wod-sim.day': 'add',
      'wod-sim.career': 'remove',
    });
  });
  it('planImport 는 저장소를 바꾸지 않는다', () => {
    const { st } = fullStore();
    const before = snapshot(st);
    planImport(parseSaveFile(buildSaveFile(st).text), memStorage({ 'wod-sim.day': '{}' }));
    expect(snapshot(st)).toEqual(before);
  });
  it('지금과 파일의 요약과 확인 글을 만든다', () => {
    const { st, settled } = fullStore();
    const parsed = parseSaveFile(buildSaveFile(st).text);
    const plan = planImport(parsed, memStorage());
    expect(plan.current).toEqual({ runs: 0, yen: 0, hasData: false, hasWallet: false });
    expect(plan.incoming).toEqual({
      runs: settled.wallet.runs,
      yen: settled.wallet.yen,
      hasData: true,
      hasWallet: true,
    });
    const line = confirmText(plan);
    expect(line).toContain('덮어써요');
    expect(line).toContain('비어 있음');
    expect(line).toContain(`${settled.wallet.yen}원`);
    expect(line).not.toMatch(/[·—]/);
    expect(describeSave({})).toEqual({ runs: 0, yen: 0, hasData: false, hasWallet: false });
  });
  it('확인 글에 지워지는 것, 바뀌는 것, 새로 생기는 것을 한글 이름으로 풀어 붙인다', () => {
    const { st } = fullStore();
    const parsed = parseSaveFile(
      envelope({
        'wod-sim.profile': st.getItem('wod-sim.profile'), // 같음
        'wod-sim.athlete': st.getItem('wod-sim.athlete'), // 바뀜
        'wod-sim.day': st.getItem('wod-sim.day'), // 더함
      }),
    );
    const cur = memStorage({
      'wod-sim.profile': st.getItem('wod-sim.profile'),
      'wod-sim.athlete': serializeAthlete({ ...createAthlete(), strength: 9 }),
      'wod-sim.trainingLog': serializeLog(createLog()), // 파일에 없음
      'wod-sim.career': serializeCareer(createCareer()), // 파일에 없음
    });
    const line = confirmText(planImport(parsed, cur));
    expect(line).toContain('지워지는 것: 훈련일지, 대회 기록.');
    expect(line).toContain('바뀌는 것: 능력치.');
    expect(line).toContain('새로 생기는 것: 날짜.');
    expect(line).not.toContain('wod-sim.');
    expect(line).toContain('가져오기 전에 현재 저장을 먼저 내보내세요');
    expect(line).toContain('되돌릴 수 없어요');
    expect(line).not.toMatch(/[·—]/);
  });
  it('바뀌는 것이 없으면 지워지는 것 같은 줄을 만들지 않는다', () => {
    const { st } = fullStore();
    const line = confirmText(planImport(parseSaveFile(buildSaveFile(st).text), st));
    expect(line).not.toContain('지워지는 것');
    expect(line).not.toContain('바뀌는 것');
    expect(line).not.toContain('새로 생기는 것');
  });
  it('지갑이 없고 프로필만 있는 쪽은 0원 저장처럼 읽히지 않는다', () => {
    const only = parseSaveFile(envelope({ 'wod-sim.profile': '{"created":true}' }));
    const cur = memStorage({ 'wod-sim.wallet': serializeWallet({ ...createWallet(), yen: 900 }) });
    const plan = planImport(only, cur);
    expect(plan.incoming).toEqual({ runs: 0, yen: 0, hasData: true, hasWallet: false });
    const line = confirmText(plan);
    expect(line).toContain('파일의 저장(지갑 기록 없음)');
    expect(line).not.toContain('끝낸 판 0번, 0원');
    expect(line).toContain('지워지는 것: 지갑.');
    // 지금 저장 쪽도 같다
    const rev = confirmText(
      planImport(
        parseSaveFile(buildSaveFile(fullStore().st).text),
        memStorage({ 'wod-sim.profile': '{}' }),
      ),
    );
    expect(rev).toContain('지금 저장(지갑 기록 없음)');
  });
  it('저장소가 없어도 미리보기는 만든다', () => {
    const parsed = parseSaveFile(buildSaveFile(fullStore().st).text);
    expect(planImport(parsed, null).current.hasData).toBe(false);
  });
});

describe('applyImport: 전부 아니면 전무', () => {
  const incoming = () => parseSaveFile(buildSaveFile(fullStore().st).text);
  const current = () => ({
    'wod-sim.profile': '{"created":true,"name":"기존","sex":"male"}',
    'wod-sim.wallet': serializeWallet({ ...createWallet(), yen: 777 }),
    'wod-sim.day': serializeDay({ ...createDay(), day: 9 }),
    'wod-sim.settings': '{"v":1,"muted":true}',
  });

  it('저장소가 없으면 거절한다', () => {
    expect(applyImport(null, incoming())).toEqual({ ok: false, reason: 'no-storage' });
  });
  it('쓰기 전 값을 못 읽으면 아무것도 쓰지 않는다', () => {
    const st = memStorage(current());
    const before = snapshot(st);
    let writes = 0;
    const flaky = {
      getItem: (k) => {
        if (k === 'wod-sim.day') throw new Error('blocked');
        return st.getItem(k);
      },
      setItem: (k, v) => {
        writes += 1;
        st.setItem(k, v);
      },
      removeItem: (k) => st.removeItem(k),
    };
    expect(applyImport(flaky, incoming())).toMatchObject({ ok: false, reason: 'read' });
    expect(writes).toBe(0);
    expect(snapshot(st)).toEqual(before);
  });
  it('쓰는 중 어느 키에서 실패해도 쓰기 전 값으로 되돌린다', () => {
    const n = SAVE_KEYS.length;
    for (let failAt = 1; failAt <= n; failAt += 1) {
      const st = memStorage(current(), { failOn: (calls) => calls === failAt });
      const before = snapshot(st);
      const r = applyImport(st, incoming());
      expect(r.ok, `failAt ${failAt}`).toBe(false);
      expect(r.reason).toBe('write');
      expect(snapshot(st), `failAt ${failAt}`).toEqual(before);
    }
  });
  it('지우다 실패해도 되돌린다', () => {
    const st = memStorage(current());
    const realRemove = st.removeItem;
    st.removeItem = () => {
      throw new Error('cannot remove');
    };
    const before = snapshot(st);
    const parsed = parseSaveFile(envelope({ 'wod-sim.profile': '{"name":"새"}' })); // wallet, day 는 지워야 한다
    const r = applyImport(st, parsed);
    expect(r.ok).toBe(false);
    st.removeItem = realRemove;
    expect(snapshot(st)).toEqual(before);
  });
  it('쓴 값을 읽었을 때 다르면(조용히 실패하는 저장소) 되돌린다', () => {
    const st = memStorage(current());
    const realSet = st.setItem;
    st.setItem = (k, v) => {
      if (k === 'wod-sim.wallet' && v.includes('"yen":')) return; // 쓰는 척만 한다
      realSet(k, v);
    };
    const before = snapshot(st);
    const r = applyImport(st, incoming());
    expect(r.ok).toBe(false);
    expect(snapshot(st)).toEqual(before);
  });
  it('되돌리기까지 실패하면 그렇게 알린다', () => {
    const st = memStorage(current(), { failOn: (calls) => calls >= 2 });
    const r = applyImport(st, incoming());
    expect(r).toMatchObject({ ok: false, reason: 'rollback-failed' });
  });
  it('값이 같은 키는 쓰지 않는다', () => {
    const { st } = fullStore();
    const parsed = parseSaveFile(buildSaveFile(st).text);
    expect(applyImport(st, parsed)).toEqual({ ok: true, wrote: 0 });
  });
  it('가져오기에 성공하면 건드린 키의 옛 lastGood 과 quarantine 을 지운다(지워진 키도 포함)', () => {
    const lg = (k) => lastGoodKeyOf(k);
    const q = (k) => quarantineKeyOf(k);
    const st = memStorage({
      ...current(),
      [lg('wod-sim.wallet')]: serializeWallet(createWallet()),
      [q('wod-sim.wallet')]: '{깨짐',
      [lg('wod-sim.day')]: serializeDay(createDay()), // 파일에 day 가 없어 지워지는 키
      [q('wod-sim.day')]: '[깨짐',
      [lg('wod-sim.athlete')]: 'keep-me', // 건드리지 않는 키(현재 값이 없고 파일에도 없다)
    });
    const parsed = parseSaveFile(envelope({ 'wod-sim.wallet': serializeWallet(createWallet()) }));
    const r = applyImport(st, parsed);
    expect(r.ok).toBe(true);
    expect(st.raw.has('wod-sim.day')).toBe(false);
    for (const k of ['wod-sim.wallet', 'wod-sim.day', 'wod-sim.profile']) {
      expect(st.raw.has(lg(k)), lg(k)).toBe(false);
      expect(st.raw.has(q(k)), q(k)).toBe(false);
    }
    expect(st.raw.get(lg('wod-sim.athlete'))).toBe('keep-me');
  });
  it('가져오기에 실패해 되돌릴 때는 lastGood 과 quarantine 을 지우지 않는다', () => {
    const lgKey = lastGoodKeyOf('wod-sim.wallet');
    const qKey = quarantineKeyOf('wod-sim.wallet');
    const st = memStorage(
      { ...current(), [lgKey]: 'old-good', [qKey]: 'old-broken' },
      { failOn: (calls) => calls === 2 },
    );
    const r = applyImport(st, incoming());
    expect(r.ok).toBe(false);
    expect(st.raw.get(lgKey)).toBe('old-good');
    expect(st.raw.get(qKey)).toBe('old-broken');
  });
  it('가져온 저장이 나중에 깨져도 가져오기 전 상태로 되돌아가지 않는다', () => {
    const before = serializeWallet({ ...createWallet(), yen: 111 });
    const st = memStorage({
      'wod-sim.wallet': serializeWallet({ ...createWallet(), yen: 222 }),
      [lastGoodKeyOf('wod-sim.wallet')]: before,
    });
    const imported = serializeWallet({ ...createWallet(), yen: 333 });
    expect(applyImport(st, parseSaveFile(envelope({ 'wod-sim.wallet': imported }))).ok).toBe(true);
    st.raw.set('wod-sim.wallet', '{깨짐');
    const g = createGuardedStorage(st);
    expect(loadWallet(g)).toEqual(createWallet()); // 오래된 111 이 아니라 새로 시작
    expect(g.events()[0].action).toBe('reset');
  });
  it('일지를 지갑보다 먼저 쓴다', () => {
    const order = [];
    const st = memStorage();
    const orig = st.setItem;
    st.setItem = (k, v) => {
      order.push(k);
      orig(k, v);
    };
    applyImport(st, incoming());
    expect(order.indexOf('wod-sim.trainingLog')).toBeLessThan(order.indexOf('wod-sim.wallet'));
  });
  it('거절된 파일은 parse 단계에서 끝나므로 기존 저장이 그대로다(적용 함수를 부르지 않는다)', () => {
    const st = memStorage(current());
    const before = snapshot(st);
    for (const text of [
      '{깨짐',
      envelope({}),
      JSON.stringify({ format: SAVE_FORMAT, version: 9, keys: {} }),
    ]) {
      const parsed = parseSaveFile(text);
      expect(parsed.ok).toBe(false);
    }
    expect(snapshot(st)).toEqual(before);
  });
});

describe('saveFileName', () => {
  it('wod-sim-save-YYYYMMDD.json 꼴이다', () => {
    expect(saveFileName(new Date(2026, 11, 3))).toBe('wod-sim-save-20261203.json');
    expect(saveFileName(new Date(2027, 0, 9))).toBe('wod-sim-save-20270109.json');
  });
});
