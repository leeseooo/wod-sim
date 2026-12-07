// 저장 키별 형식 버전과 이전(마이그레이션) 틀. 순수 모듈이다(DOM, three.js, 시계, Math.random 을 모른다).
//
// 각 저장 키는 「지금 형식의 버전(current)」과 「그 키의 값이 어떤 버전인지 읽는 법(versionOf)」,
// 「지금 형식으로 읽을 수 있는 값인가(accept)」, 「옛 버전을 한 단계 위로 올리는 함수(migrations)」를 가진다.
// 훈련일지만 v2 이고(STEP 27, v1 -> v2 이전 하나), 나머지 키는 v1 이라 migrations 가 비어 있다. 형식을 바꿀 때는 그 키의 current 를 올리고
// migrations[옛 버전] 에 「옛 데이터(JSON 으로 읽은 값) -> 다음 버전 데이터」 함수를 하나 더한다.
//
// checkRaw(key, raw) 는 저장소에서 읽은 원문 한 줄을 판정한다:
//   { status: 'ok' }                              지금 형식 그대로 읽힌다
//   { status: 'migrated', raw, from }             옛 버전이라 올렸다(raw 가 올린 뒤 원문). 쓰는 일은 부르는 쪽이 한다
//   { status: 'future', version }                 지금 코드보다 새 버전이다(건드리면 안 된다)
//   { status: 'invalid', reason }                 깨졌다(JSON 이 아님, 모양이 틀림, 이전 함수가 없거나 던짐 등)
//   { status: 'unknown' }                         이 틀이 모르는 키다(손대지 않는다)
// STEP 16 의 save-file.js 는 같은 판정(checkRaw)을 가져다 써서 파일 값 검사와 읽을 때의 검사가 어긋나지 않게 한다.
// (save-file.js 의 SAVE_VERSION 은 파일 봉투의 버전이고, 여기는 키 값 하나하나의 버전이다. 서로 다른 것이다.)

import { ATHLETE_KEY, ATHLETE_VERSION, parseAthlete } from './athlete.js';
import { CAREER_KEY, CAREER_VERSION, parseCareer } from './competition.js';
import { DAY_KEY, DAY_VERSION, parseDay } from './day.js';
import { WALLET_KEY, WALLET_VERSION, parseWallet } from './economy.js';
import { parseBarbell } from './plates.js';
import { STORAGE_KEY as PROFILE_KEY } from './profile.js';
import { LOG_KEY, LOG_VERSION, migrateLogV1, parseLog } from './training-log.js';
import { HISTORY_KEY } from './wod-weights.js';
import { STORAGE_KEY as BARBELL_KEY } from '../hud/plates-model.js';

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function jsonOrNull(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// 값의 버전 읽는 법 둘
//  strictV: 객체의 v 만 본다. v 가 없으면 버전을 모른다(undefined -> 깨짐). 지갑, 일지 등 v 를 늘 쓰는 키.
//  looseV: v 가 정수면 그 값, 없으면 1. v 를 쓰지 않던 키(프로필, 들어올린 기록 배열, 바벨)
const strictV = (data) => (isPlain(data) ? data.v : undefined);
const looseV = (data) => (isPlain(data) && Number.isInteger(data.v) ? data.v : 1);
const arrayV = (data) => (Array.isArray(data) ? 1 : undefined);

// 키 -> 형식 정의. 모듈이 깨졌다고 알리는 값(invalid)은 새 값으로 갈아엎기 전에 막는다.
// 프로필은 모듈이 너그럽게 고쳐 읽으니 JSON 객체인지만, 들어올린 기록은 JSON 배열인지만 본다.
export const SCHEMAS = Object.freeze({
  [PROFILE_KEY]: {
    label: '캐릭터',
    current: 1,
    versionOf: looseV,
    accept: (raw) => isPlain(jsonOrNull(raw)),
    migrations: {},
  },
  [ATHLETE_KEY]: {
    label: '능력치',
    current: ATHLETE_VERSION,
    versionOf: strictV,
    accept: (raw) => !parseAthlete(raw).invalid,
    migrations: {},
  },
  [LOG_KEY]: {
    label: '훈련일지',
    current: LOG_VERSION,
    versionOf: strictV,
    accept: (raw) => !parseLog(raw).invalid,
    // v1 -> v2(STEP 27): 첫 판 보너스를 일지 길이와 따로 기억하는 played 를 더한다
    migrations: { 1: migrateLogV1 },
  },
  [WALLET_KEY]: {
    label: '지갑',
    current: WALLET_VERSION,
    versionOf: strictV,
    accept: (raw) => !parseWallet(raw).invalid,
    migrations: {},
  },
  [DAY_KEY]: {
    label: '날짜',
    current: DAY_VERSION,
    versionOf: strictV,
    accept: (raw) => !parseDay(raw).invalid,
    migrations: {},
  },
  [CAREER_KEY]: {
    label: '대회 기록',
    current: CAREER_VERSION,
    versionOf: strictV,
    accept: (raw) => !parseCareer(raw).invalid,
    migrations: {},
  },
  [HISTORY_KEY]: {
    label: '들어올린 기록',
    current: 1,
    versionOf: arrayV,
    accept: (raw) => Array.isArray(jsonOrNull(raw)),
    migrations: {},
  },
  [BARBELL_KEY]: {
    label: '원판 구성',
    current: 1,
    versionOf: looseV,
    accept: (raw) => !parseBarbell(raw).invalid,
    migrations: {},
  },
});

export const isSchemaKey = (key, schemas = SCHEMAS) =>
  Object.prototype.hasOwnProperty.call(schemas, key);

export function checkRaw(key, raw, schemas = SCHEMAS) {
  if (!isSchemaKey(key, schemas)) return { status: 'unknown' };
  const schema = schemas[key];
  if (typeof raw !== 'string') return { status: 'invalid', reason: 'not-string' };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { status: 'invalid', reason: 'not-json' };
  }
  let v = schema.versionOf(data);
  if (!Number.isInteger(v) || v < 0) return { status: 'invalid', reason: 'bad-version' };
  if (v > schema.current) return { status: 'future', version: v };
  if (v === schema.current)
    return schema.accept(raw) ? { status: 'ok' } : { status: 'invalid', reason: 'bad-content' };

  // 옛 버전: 한 단계씩 올린다. 이전 함수가 없거나 던지거나 버전이 안 올라가면 깨진 것으로 본다.
  const from = v;
  while (v < schema.current) {
    const step = schema.migrations?.[v];
    if (typeof step !== 'function') return { status: 'invalid', reason: 'no-migration' };
    try {
      data = step(data);
    } catch {
      return { status: 'invalid', reason: 'migration-failed' };
    }
    const next = schema.versionOf(data);
    if (!Number.isInteger(next) || next <= v)
      return { status: 'invalid', reason: 'migration-failed' };
    v = next;
  }
  if (v !== schema.current) return { status: 'invalid', reason: 'migration-failed' };
  let out;
  try {
    out = JSON.stringify(data);
  } catch {
    return { status: 'invalid', reason: 'migration-failed' };
  }
  if (typeof out !== 'string' || !schema.accept(out))
    return { status: 'invalid', reason: 'bad-content' };
  return { status: 'migrated', raw: out, from };
}

// 사람이 읽는 이름(키 이름 대신 화면에 쓴다)
export const labelOfKey = (key, schemas = SCHEMAS) => schemas[key]?.label ?? key;
