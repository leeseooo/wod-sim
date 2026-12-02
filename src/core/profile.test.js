import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROFILE,
  NAME_MAX,
  STORAGE_KEY,
  createProfile,
  loadProfile,
  normalizeProfile,
  saveProfile,
  updateProfile,
} from './profile.js';

const memoryStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    m,
  };
};

describe('프로필 기본값과 정리', () => {
  it('기본은 이름 없음, 남성이다', () => {
    expect(DEFAULT_PROFILE).toEqual({ name: '', sex: 'male' });
    expect(createProfile()).toEqual({ name: '', sex: 'male' });
  });

  it('틀린 값은 기본값으로, 모르는 칸은 버린다', () => {
    expect(normalizeProfile(null)).toEqual(DEFAULT_PROFILE);
    expect(normalizeProfile([1])).toEqual(DEFAULT_PROFILE);
    expect(normalizeProfile({ name: 3, sex: 'x', extra: 1 })).toEqual(DEFAULT_PROFILE);
    expect(normalizeProfile({ name: ' 영 ', sex: 'female' })).toEqual({
      name: '영',
      sex: 'female',
    });
  });

  it('이름은 상한을 넘으면 자른다', () => {
    expect(normalizeProfile({ name: 'a'.repeat(50) }).name).toHaveLength(NAME_MAX);
  });
});

describe('프로필 고치기', () => {
  it('원본을 안 바꾸고 새 프로필을 돌려준다', () => {
    const p = createProfile({ name: 'A' });
    const n = updateProfile(p, { sex: 'female' });
    expect(n).toEqual({ name: 'A', sex: 'female' });
    expect(p.sex).toBe('male');
  });

  it('틀린 값은 지금 값을 지킨다', () => {
    const p = createProfile({ name: 'A', sex: 'female' });
    expect(updateProfile(p, { sex: 'robot', name: 9 })).toEqual(p);
    expect(updateProfile(p, undefined)).toEqual(p);
  });
});

describe('프로필 저장', () => {
  it('저장하고 다시 읽으면 같다', () => {
    const st = memoryStorage();
    const p = createProfile({ name: '영', sex: 'female' });
    expect(saveProfile(st, p)).toBe(true);
    expect(st.m.has(STORAGE_KEY)).toBe(true);
    expect(loadProfile(st)).toEqual(p);
  });

  it('없거나 깨졌거나 막혀 있으면 기본값이다', () => {
    expect(loadProfile(memoryStorage())).toEqual(DEFAULT_PROFILE);
    expect(loadProfile(memoryStorage({ [STORAGE_KEY]: '{깨짐' }))).toEqual(DEFAULT_PROFILE);
    expect(loadProfile(null)).toEqual(DEFAULT_PROFILE);
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadProfile(throwing)).toEqual(DEFAULT_PROFILE);
    expect(saveProfile(throwing, createProfile())).toBe(false);
    expect(saveProfile(null, createProfile())).toBe(false);
  });

  it('저장값의 틀린 칸은 읽을 때 고쳐진다', () => {
    const st = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ name: 'B', sex: 'zzz' }) });
    expect(loadProfile(st)).toEqual({ name: 'B', sex: 'male' });
  });
});
