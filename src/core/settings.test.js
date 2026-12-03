import { describe, expect, it } from 'vitest';
import {
  createSettings,
  loadSettings,
  motionLabel,
  motionReduced,
  nextReduceMotion,
  parseSettings,
  patchSettings,
  sanitizeSettings,
  saveSettings,
  serializeSettings,
  SETTINGS_KEY,
  soundLabel,
} from './settings.js';

const memStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    raw: m,
  };
};

describe('설정 기본값과 고치기', () => {
  it('기본값: OS 설정을 따르고, 소리 켬, 첫 안내 전', () => {
    expect(createSettings()).toEqual({ v: 1, reduceMotion: null, muted: false, introSeen: false });
  });
  it('이상한 값은 기본값으로 돌아간다', () => {
    expect(sanitizeSettings(null)).toEqual(createSettings());
    expect(sanitizeSettings('x')).toEqual(createSettings());
    expect(sanitizeSettings({ reduceMotion: 'yes', muted: 1, introSeen: 'true' })).toEqual(
      createSettings(),
    );
  });
  it('맞는 값은 그대로 둔다', () => {
    const s = sanitizeSettings({ reduceMotion: true, muted: true, introSeen: true });
    expect(s).toMatchObject({ reduceMotion: true, muted: true, introSeen: true });
  });
  it('patchSettings 는 원래 설정을 바꾸지 않는다', () => {
    const a = createSettings();
    const b = patchSettings(a, { muted: true });
    expect(a.muted).toBe(false);
    expect(b.muted).toBe(true);
    expect(patchSettings(a, { reduceMotion: 'x' }).reduceMotion).toBeNull();
  });
});

describe('저장과 읽기', () => {
  it('저장한 것을 그대로 읽는다', () => {
    const st = memStorage();
    const s = { v: 1, reduceMotion: false, muted: true, introSeen: true };
    expect(saveSettings(st, s)).toBe(true);
    expect(loadSettings(st)).toEqual(s);
    expect(st.raw.has(SETTINGS_KEY)).toBe(true);
  });
  it('저장이 없거나 깨졌거나 버전이 다르면 기본값', () => {
    expect(loadSettings(memStorage())).toEqual(createSettings());
    expect(loadSettings(null)).toEqual(createSettings());
    const st = memStorage();
    st.setItem(SETTINGS_KEY, '{not json');
    expect(loadSettings(st)).toEqual(createSettings());
    st.setItem(SETTINGS_KEY, JSON.stringify({ v: 99, muted: true }));
    expect(loadSettings(st)).toEqual(createSettings());
    expect(parseSettings('[]').invalid).toBe(true);
  });
  it('저장소가 던져도 게임은 그대로 돈다', () => {
    const boom = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadSettings(boom)).toEqual(createSettings());
    expect(saveSettings(boom, createSettings())).toBe(false);
    expect(saveSettings(null, createSettings())).toBe(false);
  });
  it('직렬화는 알려진 필드만 담는다', () => {
    const raw = serializeSettings({ muted: true, extra: 1 });
    expect(JSON.parse(raw)).toEqual({ v: 1, reduceMotion: null, muted: true, introSeen: false });
  });
});

describe('움직임 줄이기', () => {
  it('null 이면 OS 설정을 따른다', () => {
    expect(motionReduced(createSettings(), true)).toBe(true);
    expect(motionReduced(createSettings(), false)).toBe(false);
    expect(motionReduced(createSettings(), undefined)).toBe(false);
  });
  it('직접 정했으면 OS 설정보다 우선한다', () => {
    expect(motionReduced({ reduceMotion: false }, true)).toBe(false);
    expect(motionReduced({ reduceMotion: true }, false)).toBe(true);
  });
  it('토글은 지금 상태를 뒤집는다', () => {
    expect(nextReduceMotion(createSettings(), false)).toBe(true);
    expect(nextReduceMotion(createSettings(), true)).toBe(false);
    expect(nextReduceMotion({ reduceMotion: true }, false)).toBe(false);
  });
  it('문구', () => {
    expect(motionLabel(createSettings(), true)).toBe('줄임 (기기 설정)');
    expect(motionLabel(createSettings(), false)).toBe('그대로 (기기 설정)');
    expect(motionLabel({ reduceMotion: true }, false)).toBe('줄임');
    expect(motionLabel({ reduceMotion: false }, true)).toBe('그대로');
    expect(soundLabel({ muted: true })).toBe('끔');
    expect(soundLabel(createSettings())).toBe('켬');
  });
});
