import { describe, expect, it } from 'vitest';
import { SAVE_KEYS, KEY_LABELS } from './save-file.js';
import { SCHEMAS, checkRaw, isSchemaKey, labelOfKey } from './save-schema.js';
import { createAthlete, serializeAthlete } from './athlete.js';
import { createCareer, serializeCareer } from './competition.js';
import { createDay, serializeDay } from './day.js';
import { createWallet, serializeWallet } from './economy.js';
import { createBarbell, serializeBarbell } from './plates.js';
import { createLog, serializeLog } from './training-log.js';

// 모든 키에 대해 지금 코드가 쓰는 정상 값(가짜 값)
const GOOD = {
  'wod-sim.profile': JSON.stringify({ created: true, name: '테스터', sex: 'female' }),
  'wod-sim.athlete': serializeAthlete(createAthlete()),
  'wod-sim.trainingLog': serializeLog(createLog()),
  'wod-sim.wallet': serializeWallet(createWallet()),
  'wod-sim.day': serializeDay(createDay()),
  'wod-sim.career': serializeCareer(createCareer()),
  'wod-sim.liftHistory': JSON.stringify([{ ex: 'deadlift', lb: 135, done: true }]),
  'wod-sim.barbell': serializeBarbell(createBarbell({ plates: ['p45'] })),
};

describe('키별 형식 정의', () => {
  it('허용 목록(SAVE_KEYS)의 모든 키가 정의를 갖고, 이름도 그 정의에서 온다', () => {
    expect(Object.keys(SCHEMAS).sort()).toEqual([...SAVE_KEYS].sort());
    for (const k of SAVE_KEYS) {
      expect(isSchemaKey(k)).toBe(true);
      expect(KEY_LABELS[k]).toBe(SCHEMAS[k].label);
      expect(labelOfKey(k)).toBe(SCHEMAS[k].label);
    }
  });
  it('지금은 모든 키가 v1 이고 이전 함수가 비어 있다', () => {
    for (const k of SAVE_KEYS) {
      expect(SCHEMAS[k].current).toBe(1);
      expect(Object.keys(SCHEMAS[k].migrations)).toEqual([]);
    }
  });
  it('모듈이 쓰는 정상 값은 모두 그대로 읽힌다(ok)', () => {
    for (const k of SAVE_KEYS) expect(checkRaw(k, GOOD[k])).toEqual({ status: 'ok' });
  });
  it('v 를 쓰는 키는 정의의 current 와 실제로 쓰는 v 가 같다', () => {
    for (const k of [
      'wod-sim.athlete',
      'wod-sim.trainingLog',
      'wod-sim.wallet',
      'wod-sim.day',
      'wod-sim.career',
      'wod-sim.barbell',
    ]) {
      expect(JSON.parse(GOOD[k]).v).toBe(SCHEMAS[k].current);
    }
  });
  it('모르는 키는 손대지 않는다(unknown)', () => {
    expect(checkRaw('wod-sim.settings', '{}')).toEqual({ status: 'unknown' });
    expect(checkRaw('constructor', '{}')).toEqual({ status: 'unknown' });
    expect(checkRaw('__proto__', '{}')).toEqual({ status: 'unknown' });
    expect(labelOfKey('wod-sim.settings')).toBe('wod-sim.settings');
  });
});

describe('깨진 값(invalid)', () => {
  it('JSON 이 아니거나 문자열이 아니면 깨진 것이다', () => {
    for (const k of SAVE_KEYS) {
      expect(checkRaw(k, '{깨짐')).toEqual({ status: 'invalid', reason: 'not-json' });
      expect(checkRaw(k, null).status).toBe('invalid');
      expect(checkRaw(k, 42).status).toBe('invalid');
    }
  });
  it('모양이 틀리면 깨진 것이다', () => {
    for (const k of [
      'wod-sim.athlete',
      'wod-sim.trainingLog',
      'wod-sim.wallet',
      'wod-sim.day',
      'wod-sim.career',
    ]) {
      expect(checkRaw(k, '[]').status).toBe('invalid');
      expect(checkRaw(k, '"x"').status).toBe('invalid');
      expect(checkRaw(k, 'null').status).toBe('invalid');
      expect(checkRaw(k, '{}').status).toBe('invalid'); // v 가 없다
      expect(checkRaw(k, '{"v":"1"}').status).toBe('invalid');
    }
    expect(checkRaw('wod-sim.liftHistory', '{"a":1}').status).toBe('invalid');
    expect(checkRaw('wod-sim.profile', '[]').status).toBe('invalid');
    expect(checkRaw('wod-sim.barbell', '[]').status).toBe('invalid');
  });
  it('음수나 소수 버전은 깨진 것이다', () => {
    expect(checkRaw('wod-sim.wallet', '{"v":-1}').status).toBe('invalid');
    expect(checkRaw('wod-sim.wallet', '{"v":1.5}').status).toBe('invalid');
  });
});

describe('모르는 미래 버전(future)', () => {
  it('지금 코드보다 새 버전이면 깨짐이 아니라 future 다', () => {
    for (const k of [
      'wod-sim.athlete',
      'wod-sim.trainingLog',
      'wod-sim.wallet',
      'wod-sim.day',
      'wod-sim.career',
      'wod-sim.barbell',
      'wod-sim.profile',
    ]) {
      expect(checkRaw(k, '{"v":99}')).toEqual({ status: 'future', version: 99 });
    }
  });
  it('v 를 쓰지 않던 키는 v 가 없으면 v1 로 본다', () => {
    expect(checkRaw('wod-sim.profile', '{"name":"a"}').status).toBe('ok');
    expect(checkRaw('wod-sim.liftHistory', '[]').status).toBe('ok');
  });
});

// 가짜 옛 형식: v0 은 { money }, v1 은 { v: 1, coins }, v2 는 { v: 2, coins, level }
const FAKE = 'wod-sim.fake';
const isObj = (d) => d !== null && typeof d === 'object' && !Array.isArray(d);
function fakeSchemas(overrides = {}) {
  return {
    [FAKE]: {
      label: '가짜',
      current: 1,
      versionOf: (d) => (isObj(d) ? (Number.isInteger(d.v) ? d.v : 0) : undefined),
      accept: (raw) => Number.isFinite(JSON.parse(raw).coins),
      migrations: { 0: (d) => ({ v: 1, coins: d.money }) },
      ...overrides,
    },
  };
}

describe('버전 이전 틀(가짜 형식은 이 시험 안에서만 등록한다)', () => {
  it('v0 -> v1 로 올리고 올린 원문을 돌려준다', () => {
    const r = checkRaw(FAKE, '{"money":7}', fakeSchemas());
    expect(r).toEqual({ status: 'migrated', raw: '{"v":1,"coins":7}', from: 0 });
  });
  it('이미 지금 형식이면 올리지 않는다(ok, 원문 그대로)', () => {
    const raw = '{"v":1,"coins":3}';
    expect(checkRaw(FAKE, raw, fakeSchemas())).toEqual({ status: 'ok' });
  });
  it('여러 단계도 한 단계씩 거친다(v0 -> v1 -> v2)', () => {
    const s = fakeSchemas({
      current: 2,
      accept: (raw) => JSON.parse(raw).level >= 1,
      migrations: {
        0: (d) => ({ v: 1, coins: d.money }),
        1: (d) => ({ v: 2, coins: d.coins, level: 1 }),
      },
    });
    expect(checkRaw(FAKE, '{"money":5}', s)).toEqual({
      status: 'migrated',
      raw: '{"v":2,"coins":5,"level":1}',
      from: 0,
    });
    expect(checkRaw(FAKE, '{"v":1,"coins":5}', s).from).toBe(1);
  });
  it('이전 함수가 없으면 깨진 것으로 본다', () => {
    const s = fakeSchemas({ migrations: {} });
    expect(checkRaw(FAKE, '{"money":7}', s)).toEqual({ status: 'invalid', reason: 'no-migration' });
  });
  it('이전 함수가 던지면 깨진 것으로 본다', () => {
    const s = fakeSchemas({
      migrations: {
        0: () => {
          throw new Error('x');
        },
      },
    });
    expect(checkRaw(FAKE, '{"money":7}', s)).toEqual({
      status: 'invalid',
      reason: 'migration-failed',
    });
  });
  it('버전이 안 올라가는 이전 함수는 깨진 것으로 본다(무한 반복 없음)', () => {
    const s = fakeSchemas({ migrations: { 0: (d) => ({ ...d, v: 0 }) } });
    expect(checkRaw(FAKE, '{"money":7}', s).status).toBe('invalid');
  });
  it('올린 결과를 지금 코드가 못 읽으면 깨진 것으로 본다', () => {
    const s = fakeSchemas({ migrations: { 0: () => ({ v: 1, coins: 'x' }) } });
    expect(checkRaw(FAKE, '{"money":7}', s)).toEqual({ status: 'invalid', reason: 'bad-content' });
  });
  it('미래 버전은 이전하지 않고 future 로 둔다', () => {
    expect(checkRaw(FAKE, '{"v":5,"coins":1}', fakeSchemas())).toEqual({
      status: 'future',
      version: 5,
    });
  });
  it('기본 정의는 건드리지 않는다(시험용 정의는 인자로만 넘어간다)', () => {
    expect(isSchemaKey(FAKE)).toBe(false);
    expect(Object.isFrozen(SCHEMAS)).toBe(true);
  });
});
