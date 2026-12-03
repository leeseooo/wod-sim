// 저장 파일(내보내기와 가져오기)의 순수 규칙. DOM, 시계, 파일 대화상자를 모른다(저장소와 시각은 부르는 쪽이 넘긴다).
//
// 봉투: { format: 'wod-sim-save', version: 1, exportedAt?, keys: { '<저장 키>': '<localStorage 에 있던 원문 문자열>' } }
//  - 값은 각 모듈이 저장한 원문 그대로 담는다(직렬화 형식을 다시 만들지 않는다). 그래서 모듈의 옛 형식 읽기가 그대로 이어진다.
//  - 어떤 키를 담을지는 SAVE_KEYS(허용 목록)로 고정한다. 목록에 없는 키는 내보내지도, 가져오지도 않는다.
//
// 가져오기 정책(문서 STEP 16):
//  - 파일 전체를 먼저 검증하고(형식, 버전, 크기, 값이 문자열인지, 각 값이 그 모듈에서 읽히는지, 지갑과 일지 쌍),
//    하나라도 어긋나면 저장을 전혀 건드리지 않고 거절한다.
//  - 허용 목록 밖의 키는 거절하지 않고 무시한다(같은 버전 봉투에 키가 더해져도 읽을 수 있게). 무시한 이름은
//    parseSaveFile 결과의 ignored 에 담아 돌려주지만, 화면(확인 문구)에는 아직 보이지 않는다.
//  - 적용은 「덮어쓰기」다: 허용 키는 파일에 있으면 쓰고 없으면 지운다. 다른 판의 지갑과 일지가 섞이지 않게 하려는 것이다.
//    허용 목록 밖의 키(설정, 음악)는 건드리지 않는다.
//  - 쓰다가 하나라도 실패하거나 읽어 보니 다르면 쓰기 전 값으로 되돌린다(전부 아니면 전무).
//  - 모르는 미래 버전은 거절한다. 옛 버전은 core/save-schema.js 의 이전 틀로 읽을 수 있으면 받아들이고(STEP 17), 손상 복구는 core/save-guard.js 가 읽을 때 한다.

import { ATHLETE_KEY } from './athlete.js';
import { CAREER_KEY } from './competition.js';
import { DAY_KEY } from './day.js';
import { WALLET_KEY, parseWallet } from './economy.js';
import { STORAGE_KEY as PROFILE_KEY } from './profile.js';
import { lastGoodKeyOf, quarantineKeyOf } from './save-guard.js';
import { checkRaw, labelOfKey } from './save-schema.js';
import { LOG_KEY, parseLog } from './training-log.js';
import { HISTORY_KEY } from './wod-weights.js';
// 원판 구성의 저장 키는 그 모델(DOM 을 모르는 순수 파일)이 갖고 있다.
import { STORAGE_KEY as BARBELL_KEY } from '../hud/plates-model.js';

export const SAVE_FORMAT = 'wod-sim-save';
export const SAVE_VERSION = 1;
export const MAX_SAVE_CHARS = 2_000_000; // 파일 글자 수 상한
export const MAX_VALUE_CHARS = 500_000; // 키 하나의 값 글자 수 상한(일지는 300판에서 잘리니 한참 아래다)

// 허용 목록. 쓰는 순서이기도 하다: 훈련일지를 지갑보다 먼저 쓴다(core/save-pair.js 와 같은 규칙).
// 담는 것: 게임 진행(프로필, 선수 능력치, 일지, 지갑, 하루, 대회, 지난 중량 기록)과 원판 구성.
// 뺀 것: wod-sim.settings(소리, 움직임 줄이기, 첫 안내)는 이 기기와 브라우저의 취향이라 옮기지 않는다.
//        wod-sim.music(최근 곡, 즐겨찾기, 볼륨)은 듣는 기록이라 옮기지 않는다.
//        음악 검색 키와 local/ 의 동네 데이터는 localStorage 에 없고, 이 목록에도 없다.
// 키 이름은 각 모듈이 가진 상수를 가져다 쓴다(이름을 여기서 다시 적지 않는다).
export const SAVE_KEYS = Object.freeze([
  PROFILE_KEY,
  ATHLETE_KEY,
  LOG_KEY,
  WALLET_KEY,
  DAY_KEY,
  CAREER_KEY,
  HISTORY_KEY,
  BARBELL_KEY,
]);
const KEY_SET = new Set(SAVE_KEYS);
const K = Object.freeze({ profile: PROFILE_KEY, log: LOG_KEY, wallet: WALLET_KEY });

// 허용 키를 사람이 읽는 이름으로(확인 문구와 오류 글에 쓴다)
// 이름은 core/save-schema.js 의 키별 형식 정의가 갖고 있다(STEP 17).
export const KEY_LABELS = Object.freeze(
  Object.fromEntries(SAVE_KEYS.map((k) => [k, labelOfKey(k)])),
);
const labelOf = (key) => (key === 'pair' ? '지갑과 훈련일지' : (KEY_LABELS[key] ?? key));

// 다른 창의 'storage' 이벤트가 이 게임의 저장을 바꾼 것인지(key 가 null 이면 저장소를 통째로 비운 것)
export function isSaveKeyChange(key) {
  return key === null || KEY_SET.has(key);
}

// 거절 이유와 화면에 띄울 짧은 글
export const REJECT_TEXT = Object.freeze({
  'no-storage': '이 브라우저에서는 저장소를 쓸 수 없어요',
  read: '지금 저장을 읽지 못했어요',
  empty: '내보낼 저장이 아직 없어요',
  'too-big': '파일이 너무 커요',
  'not-json': '저장 파일이 아니에요(JSON 이 아니에요)',
  'wrong-format': '이 게임의 저장 파일이 아니에요',
  'bad-version': '파일의 버전 값이 올바르지 않아요',
  'future-version': '더 새 버전에서 만든 파일이라 읽을 수 없어요',
  'bad-keys': '파일 안의 저장 목록이 올바르지 않아요',
  'bad-value': '파일 안의 저장 값이 올바르지 않아요',
  'no-data': '파일에 가져올 저장이 없어요',
  broken: '내보낼 수 없어요(깨진 저장)',
  'broken-future': '내보낼 수 없어요(더 새 버전의 저장)',
  download: '파일을 내려받지 못했어요',
  'bad-content': '파일 안의 저장 내용이 깨져 있어요',
  'future-key': '더 새 버전에서 만든 저장이 들어 있어서 다룰 수 없어요',
  pair: '파일의 지갑과 훈련일지가 서로 맞지 않아요',
  busy: '지금은 가져올 수 없어요(판이 도는 중이에요)',
  write: '저장하지 못해서 원래대로 되돌렸어요',
  'rollback-failed': '저장하다 실패했고 되돌리지도 못했어요',
});

// 거절 이유 하나를 화면 글로. 어느 저장이 문제인지 알면 이름을 붙인다(예: 내보낼 수 없어요(깨진 저장: 지갑)).
export function rejectMessage(reason, key) {
  const base = REJECT_TEXT[reason] ?? '실패했어요';
  if (!key) return base;
  if (reason === 'broken') return `내보낼 수 없어요(깨진 저장: ${labelOf(key)})`;
  if (reason === 'broken-future') return `내보낼 수 없어요(더 새 버전의 저장: ${labelOf(key)})`;
  if (reason === 'bad-content' || reason === 'bad-value' || reason === 'future-key')
    return `${base}(${labelOf(key)})`;
  return base;
}

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function safeGet(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return undefined; // 읽지 못함(없음 null 과 구별한다)
  }
}

// 날짜 하나에서 파일 이름. 시각은 부르는 쪽이 넘긴다(예: wod-sim-save-20261203.json).
export function saveFileName(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `wod-sim-save-${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}.json`;
}

// ---------- 내보내기 ----------

// 저장소의 허용 키를 봉투로 만든다. opts.exportedAt 은 부르는 쪽이 넘긴 문자열(ISO 시각 등)이고 없으면 빼 둔다.
// 만든 글은 가져오기와 같은 검사(parseSaveFile)를 한 번 거친다. 이 기기의 저장이 깨져 있으면 가져올 수 없는 파일을
// 내려받게 하지 않고 어느 저장이 문제인지 알린다.
// 돌려주는 값: { ok: true, file, text, count } | { ok: false, reason: 'no-storage' | 'read' | 'empty' | 'too-big' | 'broken' | 'broken-future', key? }
// (broken-future: 이 기기의 저장 중 하나가 더 새 버전에서 만든 것이라 내보내지 않는다. 깨진 것과 구분해 알린다)
export function buildSaveFile(storage, opts = {}) {
  if (!storage) return { ok: false, reason: 'no-storage' };
  const keys = {};
  for (const key of SAVE_KEYS) {
    const raw = safeGet(storage, key);
    if (raw === undefined) return { ok: false, reason: 'read' };
    if (raw === null) continue;
    if (typeof raw !== 'string') return { ok: false, reason: 'read' };
    keys[key] = raw;
  }
  const count = Object.keys(keys).length;
  if (count === 0) return { ok: false, reason: 'empty' };
  const file = { format: SAVE_FORMAT, version: SAVE_VERSION };
  if (typeof opts.exportedAt === 'string') file.exportedAt = opts.exportedAt;
  file.keys = keys;
  const text = JSON.stringify(file, null, 2);
  const tooBig =
    text.length > MAX_SAVE_CHARS || Object.values(keys).some((v) => v.length > MAX_VALUE_CHARS);
  if (tooBig) return { ok: false, reason: 'too-big' };
  const check = parseSaveFile(text);
  if (!check.ok)
    return {
      ok: false,
      reason: check.reason === 'future-key' ? 'broken-future' : 'broken',
      key: check.key ?? (check.reason === 'pair' ? 'pair' : undefined),
    };
  return { ok: true, file, text, count };
}

// ---------- 가져오기: 검증 ----------

// 키마다 「지금 코드가 이 값을 읽을 수 있는가」(그대로 읽히거나 옛 버전을 올릴 수 있는가)는 core/save-schema.js 의
// 판정을 쓴다. 읽을 때(core/save-guard.js)와 같은 판정이라 파일 검사와 불러올 때의 검사가 어긋나지 않는다.
// 올릴 수 있는 옛 값은 원문 그대로 저장소에 쓰고, 다음에 읽을 때 올린다.

// 파일 글자를 검증한다. 하나라도 어긋나면 { ok: false, reason, key? }.
// 통과하면 { ok: true, keys, ignored, exportedAt }: keys 는 허용 키만 모은 새 객체(원문 그대로), ignored 는 무시한 키 이름.
export function parseSaveFile(text) {
  if (typeof text !== 'string') return { ok: false, reason: 'not-json' };
  if (text.length > MAX_SAVE_CHARS) return { ok: false, reason: 'too-big' };
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not-json' };
  }
  if (!isPlain(data) || data.format !== SAVE_FORMAT) return { ok: false, reason: 'wrong-format' };
  const v = data.version;
  if (!Number.isInteger(v) || v < 1) return { ok: false, reason: 'bad-version' };
  if (v > SAVE_VERSION) return { ok: false, reason: 'future-version' };
  if (!isPlain(data.keys)) return { ok: false, reason: 'bad-keys' };

  const keys = {};
  const ignored = [];
  for (const name of Object.keys(data.keys)) {
    if (!KEY_SET.has(name)) {
      ignored.push(name);
      continue;
    }
    const raw = data.keys[name];
    if (typeof raw !== 'string' || raw.length > MAX_VALUE_CHARS)
      return { ok: false, reason: 'bad-value', key: name };
    keys[name] = raw;
  }
  // 허용 목록 순서로 다시 모은다(파일 안 순서와 상관없이 쓰는 순서가 같다)
  const ordered = {};
  for (const name of SAVE_KEYS) if (name in keys) ordered[name] = keys[name];
  if (Object.keys(ordered).length === 0) return { ok: false, reason: 'no-data', ignored };

  // 지갑과 일지 쌍은 지금 형식으로 올린 원문으로 견준다
  const readable = {};
  for (const [name, raw] of Object.entries(ordered)) {
    const c = checkRaw(name, raw);
    if (c.status === 'future') return { ok: false, reason: 'future-key', key: name };
    if (c.status !== 'ok' && c.status !== 'migrated')
      return { ok: false, reason: 'bad-content', key: name };
    readable[name] = c.status === 'ok' ? raw : c.raw;
  }
  const pair = checkPair(readable);
  if (!pair.ok) return { ok: false, reason: 'pair' };
  return {
    ok: true,
    keys: ordered,
    ignored,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null,
    logAhead: pair.logAhead,
  };
}

// 지갑과 일지 쌍 점검. core/save-pair.js 의 규칙과 부딪히지 않는지만 본다.
//  - 일지는 있는데 지갑이 없으면: 새 지갑에 일지 한 판짜리 보정(reconcileWallet)이 보상을 얹어 버리니 거절한다.
//  - 일지가 지갑의 끝낸 판 수보다 2판 이상 앞서면: 정상 저장에서는 생기지 않는 꼴이라 거절한다.
//  - 정확히 한 판 앞서면: 정산 도중 끊긴 저장과 같은 꼴이다. 불러올 때 reconcileWallet 이 마저 넣으니 받아들인다(logAhead).
//  - 지갑이 더 앞서거나 일지가 없으면: 일지가 생기기 전의 옛 저장이나 300판에서 잘린 일지의 정상 꼴이다.
function checkPair(keys) {
  const rawLog = keys[K.log];
  if (rawLog === undefined) return { ok: true, logAhead: false };
  const entries = parseLog(rawLog).log.entries.length;
  const rawWallet = keys[K.wallet];
  if (rawWallet === undefined) return entries === 0 ? { ok: true, logAhead: false } : { ok: false };
  const ahead = entries - parseWallet(rawWallet).wallet.runs;
  if (ahead >= 2) return { ok: false };
  return { ok: true, logAhead: ahead === 1 };
}

// ---------- 가져오기: 적용 전 미리보기 ----------

// 저장 한 벌(키 → 원문)에서 화면에 보일 요약: 끝낸 판 수와 가진 원. 지갑이 없으면 hasWallet 이 false 다(0판 0원과 다르다).
export function describeSave(keys) {
  const raw = keys[K.wallet];
  const hasData = Object.keys(keys).length > 0;
  if (raw === undefined) return { runs: 0, yen: 0, hasData, hasWallet: false };
  const w = parseWallet(raw).wallet;
  return { runs: w.runs, yen: w.yen, hasData: true, hasWallet: true };
}

// 적용하면 무엇이 바뀌는지. parsed 는 parseSaveFile 의 ok 결과, storage 는 지금 저장소.
// 돌려주는 값: { changes: [{ key, action: 'add' | 'replace' | 'remove' | 'same' }], current, incoming, ignored, logAhead }
export function planImport(parsed, storage) {
  const now = {};
  for (const key of SAVE_KEYS) {
    const raw = storage ? safeGet(storage, key) : null;
    if (typeof raw === 'string') now[key] = raw;
  }
  const changes = SAVE_KEYS.map((key) => {
    const had = key in now;
    const has = key in parsed.keys;
    let action = 'same';
    if (has && !had) action = 'add';
    else if (has && had && parsed.keys[key] !== now[key]) action = 'replace';
    else if (!has && had) action = 'remove';
    return { key, action };
  }).filter((c) => c.action !== 'same' || c.key in parsed.keys);
  return {
    changes,
    current: describeSave(now),
    incoming: describeSave(parsed.keys),
    ignored: parsed.ignored ?? [],
    logAhead: parsed.logAhead === true,
  };
}

// 확인 단계에 띄울 글. 양쪽 요약, 지워지거나 바뀌는 저장 이름, 되돌릴 수 없다는 말, 먼저 내보내 두라는 안내.
export function confirmText(plan) {
  const side = (s) => {
    if (!s.hasData) return '비어 있음';
    if (!s.hasWallet) return '지갑 기록 없음';
    return `끝낸 판 ${s.runs}번, ${s.yen}원`;
  };
  const names = (action) =>
    plan.changes
      .filter((c) => c.action === action)
      .map((c) => labelOf(c.key))
      .join(', ');
  const parts = [
    `지금 저장(${side(plan.current)})을 파일의 저장(${side(plan.incoming)})으로 덮어써요.`,
  ];
  const removed = names('remove');
  const replaced = names('replace');
  const added = names('add');
  if (removed) parts.push(`지워지는 것: ${removed}.`);
  if (replaced) parts.push(`바뀌는 것: ${replaced}.`);
  if (added) parts.push(`새로 생기는 것: ${added}.`);
  parts.push('되돌릴 수 없어요. 가져오기 전에 현재 저장을 먼저 내보내세요.');
  return parts.join(' ');
}

// ---------- 가져오기: 적용 ----------

// parseSaveFile 이 통과시킨 키들을 저장소에 쓴다. 허용 키 중 파일에 없는 것은 지운다.
// 먼저 쓰기 전 값을 모두 읽어 두고(하나라도 못 읽으면 아무것도 안 쓰고 거절), 쓰는 중 실패하거나
// 쓴 값을 다시 읽어 다르면 쓴 만큼 쓰기 전 값으로 되돌린다. 값이 같은 키는 쓰지 않는다.
// 돌려주는 값: { ok: true, wrote } | { ok: false, reason: 'no-storage' | 'read' | 'write' | 'rollback-failed', key? }
export function applyImport(storage, parsed) {
  if (!storage) return { ok: false, reason: 'no-storage' };
  const prev = {};
  for (const key of SAVE_KEYS) {
    const raw = safeGet(storage, key);
    if (raw === undefined || (raw !== null && typeof raw !== 'string'))
      return { ok: false, reason: 'read', key };
    prev[key] = raw;
  }
  const touched = [];
  let failedKey = null;
  try {
    for (const key of SAVE_KEYS) {
      const next = key in parsed.keys ? parsed.keys[key] : null;
      if (next === prev[key]) continue;
      failedKey = key;
      touched.push(key);
      if (next === null) storage.removeItem(key);
      else storage.setItem(key, next);
      if (storage.getItem(key) !== next) throw new Error('verify');
    }
    // 성공했으면 건드린 키의 옛 백업(lastGood)과 보관본(quarantine)은 가져오기 전 저장의 것이라 지운다.
    // 남겨 두면 가져온 저장이 나중에 깨질 때 가져오기 전 상태로 되돌려 버린다. 롤백했을 때는 지우지 않는다.
    for (const key of touched) {
      for (const d of [lastGoodKeyOf(key), quarantineKeyOf(key)]) {
        try {
          storage.removeItem(d);
        } catch {
          // 지우지 못했다
        }
      }
    }
    return { ok: true, wrote: touched.length };
  } catch {
    let restored = true;
    for (const key of [...touched].reverse()) {
      try {
        if (prev[key] === null) storage.removeItem(key);
        else storage.setItem(key, prev[key]);
        if (storage.getItem(key) !== prev[key]) restored = false;
      } catch {
        restored = false;
      }
    }
    return { ok: false, reason: restored ? 'write' : 'rollback-failed', key: failedKey };
  }
}
