// 읽을 때 깨진 저장을 지키는 저장소 껍데기. 순수 모듈이다(DOM, 시계, Math.random 을 모른다. 저장소는 부르는 쪽이 넘긴다).
//
// createGuardedStorage(base) 는 localStorage 꼴({ getItem, setItem, removeItem }) 을 감싸 같은 꼴로 돌려준다.
// 각 모듈의 load/save 함수는 이 껍데기를 저장소로 받으면 코드를 바꾸지 않고도 아래 보호를 받는다.
//
// 읽을 때(getItem, 키마다 한 번 판정하고 결과를 기억한다):
//  - 정상: 그대로 돌려준다.
//  - 옛 버전: core/save-schema.js 의 이전 함수로 올려 저장소에 다시 쓰고(옛 값은 lastGood 으로 남는다) 올린 값을 돌려준다.
//  - 깨짐(invalid): 원문을 wod-sim.quarantine.<키> 에 그대로 보관한 뒤(키 하나당 최근 1개), wod-sim.lastGood.<키> 가
//    정상이면 그 값을 되돌려 쓰고 돌려준다(restored). lastGood 이 없거나 깨졌으면 깨진 원문을 그대로 돌려줘서
//    모듈이 새 값으로 시작하게 한다(reset). 이때 저장소의 깨진 원문은 다음 저장이 덮을 때까지 그대로 있다(보관은 이미 끝났다).
//  - 모르는 미래 버전(future): 보관해 두고, 이 방문에서는 그 키에 쓰지 못하게 잠근다(새 버전의 저장을 옛 형식으로 덮지 않는다).
//    모듈에는 원문을 돌려줘서 새 값으로 시작하게 한다.
// 쓸 때(setItem): 쓰기를 그대로 통과시키고(값은 바이트 단위로 같다), 성공하면 직전 정상 값을 wod-sim.lastGood.<키> 에 한 칸
//  백업한다. 백업은 덤이라 실패해도(용량 부족 등) 쓰기를 실패로 만들지 않는다. 본 쓰기가 실패하면 던진다(모듈이 false 로 받는다).
//
// 용량: 키마다 최대 3벌(본 값, lastGood, quarantine)이 생긴다. 한 벌이 MAX_COPY_CHARS 를 넘으면 백업과 보관을 건너뛴다
// (일지는 300판 상한이라 한참 아래다). 건너뛴 보관은 이벤트의 quarantined 가 false 로 남는다.
// 키 이름: wod-sim.quarantine.<키에서 wod-sim. 을 뺀 이름>, wod-sim.lastGood.<같은 이름>. 이 둘은 파일 내보내기 허용
//  목록(SAVE_KEYS)에 없는 파생 키다(내보내기와 가져오기는 만지지 않는다).

import { WALLET_KEY } from './economy.js';
import { SCHEMAS, checkRaw, isSchemaKey, labelOfKey } from './save-schema.js';

export const QUARANTINE_PREFIX = 'wod-sim.quarantine.';
export const LASTGOOD_PREFIX = 'wod-sim.lastGood.';
export const MAX_COPY_CHARS = 300_000;

const baseName = (key) => (key.startsWith('wod-sim.') ? key.slice('wod-sim.'.length) : key);
export const quarantineKeyOf = (key) => QUARANTINE_PREFIX + baseName(key);
export const lastGoodKeyOf = (key) => LASTGOOD_PREFIX + baseName(key);

// 원문 하나의 이벤트 종류
//  restored: 깨져서 lastGood 으로 되돌렸다 | reset: 깨졌고 되돌릴 값도 없어 새 값으로 시작한다
//  future: 모르는 미래 버전이라 잠갔다 | migrated: 옛 버전을 올렸다(화면에 알리지 않는다)
export const NOTICE_ACTIONS = Object.freeze(['restored', 'reset', 'future']);

export function createGuardedStorage(base, { schemas = SCHEMAS } = {}) {
  if (!base) return null;
  const events = [];
  const resolved = new Map(); // 키 -> { raw(저장소에 있던 원문), result(돌려준 원문) }
  const locked = new Set();

  const guarded = (key) => typeof key === 'string' && isSchemaKey(key, schemas);

  function tryGet(key) {
    try {
      const v = base.getItem(key);
      return typeof v === 'string' ? v : null;
    } catch {
      return null;
    }
  }
  function trySet(key, value) {
    try {
      base.setItem(key, value);
      return base.getItem(key) === value;
    } catch {
      return false;
    }
  }

  function tryRemove(key) {
    try {
      base.removeItem(key);
    } catch {
      // 지우지 못했다
    }
  }

  function quarantine(key, raw) {
    if (raw.length > MAX_COPY_CHARS) return false;
    const qKey = quarantineKeyOf(key);
    if (tryGet(qKey) === raw) return true;
    return trySet(qKey, raw);
  }

  function resolve(key, raw) {
    const check = checkRaw(key, raw, schemas);
    if (check.status === 'ok' || check.status === 'unknown') return raw;
    if (check.status === 'migrated') {
      // 올린 값을 쓴다. 옛 값은 lastGood 으로 남긴다(쓰기가 실패해도 올린 값은 이번 방문의 메모리에서 쓴다).
      try {
        writeThrough(key, check.raw, raw);
      } catch {
        // 쓰지 못했다
      }
      events.push({ key, action: 'migrated', from: check.from });
      return check.raw;
    }
    if (check.status === 'future') {
      const stored = quarantine(key, raw);
      locked.add(key);
      events.push({ key, action: 'future', version: check.version, quarantined: stored });
      return raw;
    }
    // invalid
    const stored = quarantine(key, raw);
    const good = tryGet(lastGoodKeyOf(key));
    const lg = good === null ? null : checkRaw(key, good, schemas);
    if (lg && (lg.status === 'ok' || lg.status === 'migrated')) {
      const back = lg.status === 'ok' ? good : lg.raw;
      trySet(key, back); // 실패해도 이번 방문은 되돌린 값으로 돈다. 저장소의 깨진 원문은 다음 저장이 덮는다.
      events.push({ key, action: 'restored', reason: check.reason, quarantined: stored });
      return back;
    }
    events.push({ key, action: 'reset', reason: check.reason, quarantined: stored });
    return raw;
  }

  // 값을 쓰고, 성공하면 직전 값(정상일 때만)을 lastGood 으로 백업한다. 본 쓰기가 실패하면 던진다.
  // 직전 값이 정상인데 백업하지 못하면(너무 크거나 용량 부족) 더 옛날의 lastGood 은 지운다.
  // 남겨 두면 나중에 깨졌을 때 두 번 이상 전 상태로 되돌려 버리기 때문이다(없으면 reset 으로 새로 시작한다).
  function writeThrough(key, value, prev) {
    base.setItem(key, value);
    if (typeof prev !== 'string' || prev === value) return;
    const s = checkRaw(key, prev, schemas).status;
    if (s !== 'ok' && s !== 'migrated') return;
    const lg = lastGoodKeyOf(key);
    if (prev.length > MAX_COPY_CHARS || !trySet(lg, prev)) tryRemove(lg);
  }

  return {
    getItem(key) {
      const raw = base.getItem(key);
      if (!guarded(key) || typeof raw !== 'string') {
        if (guarded(key)) resolved.delete(key);
        return raw;
      }
      const seen = resolved.get(key);
      if (seen && seen.raw === raw) return seen.result;
      const result = resolve(key, raw);
      resolved.set(key, { raw, result });
      return result;
    },
    setItem(key, value) {
      if (!guarded(key)) return base.setItem(key, value);
      if (locked.has(key)) throw new Error('save-locked');
      const prev = tryGet(key);
      writeThrough(key, value, prev);
      resolved.delete(key);
    },
    removeItem(key) {
      if (guarded(key) && locked.has(key)) throw new Error('save-locked');
      resolved.delete(key);
      return base.removeItem(key);
    },
    // 이 방문에서 일어난 일(화면 안내와 개발 훅이 읽는다). 복사본을 돌려준다.
    events: () => events.map((e) => ({ ...e })),
    // 보관돼 있는 깨진 원문 목록: [{ key, label, chars }]
    quarantined: () => listQuarantined(base, schemas),
    // 보관된 원문 하나(없으면 null)
    quarantineText: (key) => (guarded(key) ? tryGet(quarantineKeyOf(key)) : null),
    isLocked: (key) => locked.has(key),
    // 보관된 깨진 원문 하나를 지운다(허용 키만). 지웠으면 true
    removeQuarantine(key) {
      if (!guarded(key)) return false;
      try {
        base.removeItem(quarantineKeyOf(key));
        return true;
      } catch {
        return false;
      }
    },
  };
}

export function listQuarantined(base, schemas = SCHEMAS) {
  const out = [];
  if (!base) return out;
  for (const key of Object.keys(schemas)) {
    let raw;
    try {
      const v = base.getItem(quarantineKeyOf(key));
      raw = typeof v === 'string' ? v : null;
    } catch {
      raw = null;
    }
    if (raw !== null) out.push({ key, label: labelOfKey(key, schemas), chars: raw.length });
  }
  return out;
}

// 이 방문의 이벤트를 화면 안내 글 하나로. 알릴 일이 없으면 ''. 키 이름 대신 사람이 읽는 이름을 쓴다.
export function recoveryNotice(events, schemas = SCHEMAS) {
  const pick = (action) =>
    [
      ...new Set(events.filter((e) => e.action === action).map((e) => labelOfKey(e.key, schemas))),
    ].join(', ');
  const restored = pick('restored');
  const reset = pick('reset');
  const future = pick('future');
  const parts = [];
  if (restored)
    parts.push(
      `저장 일부(${restored})가 깨져서 이전 저장으로 되돌렸어요. 마지막 변경이 빠졌을 수 있어요.`,
    );
  if (reset) parts.push(`저장 일부(${reset})가 깨져서 새로 시작했어요.`);
  if (future) {
    let text = `더 새 버전에서 만든 저장(${future})이라 이 버전에서는 건드리지 않아요. 이 항목은 저장되지 않아요.`;
    if (events.some((e) => e.action === 'future' && e.key === WALLET_KEY))
      text += ' 지갑이 잠겨 있는 동안은 훈련 기록도 새로 저장하지 않아요.';
    parts.push(text);
  }
  if (parts.length === 0) return '';
  const hurt = events.filter((e) => NOTICE_ACTIONS.includes(e.action));
  if (hurt.every((e) => e.quarantined))
    parts.push('깨진 저장은 따로 보관했어요. 도움말(H)에서 내려받을 수 있어요.');
  else parts.push('깨진 저장 일부는 너무 커서 보관하지 못했어요.');
  return parts.join(' ');
}
