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
  DEADZONES,
  HINT_PREFS,
  deadzoneLabel,
  deadzoneOf,
  hintPrefLabel,
  hintPrefOf,
  nextDeadzone,
  nextHintPref,
  padEnabledLabel,
  padEnabledOf,
  nextTimeScaleSetting,
  timeScaleOf,
  rumbleEnabledOf,
  rumbleLabel,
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

describe('컨트롤러 설정(STEP 18)', () => {
  const OLD = '{"v":1,"reduceMotion":null,"muted":false,"introSeen":false}';
  it('기본값이면 저장 바이트가 옛날과 똑같다(새 칸이 안 붙는다)', () => {
    expect(serializeSettings(createSettings())).toBe(OLD);
    expect(
      serializeSettings({
        ...createSettings(),
        hintMode: 'auto',
        padEnabled: true,
        deadzone: 'normal',
      }),
    ).toBe(OLD);
    expect(serializeSettings({ v: 1, reduceMotion: true, muted: true, introSeen: true })).toBe(
      '{"v":1,"reduceMotion":true,"muted":true,"introSeen":true}',
    );
  });
  it('옛 저장은 그대로 읽히고 컨트롤러 값은 기본이다', () => {
    const s = loadSettings({ getItem: () => OLD });
    expect(s).toEqual(createSettings());
    expect(hintPrefOf(s)).toBe('auto');
    expect(padEnabledOf(s)).toBe(true);
    expect(deadzoneOf(s)).toBe('normal');
    const kept = loadSettings({
      getItem: () => '{"v":1,"reduceMotion":true,"muted":true,"introSeen":true}',
    });
    expect(kept).toEqual({ v: 1, reduceMotion: true, muted: true, introSeen: true });
  });
  it('바꾼 값만 새 칸으로 저장되고 되읽힌다', () => {
    const s = patchSettings(createSettings(), {
      hintMode: 'pad',
      padEnabled: false,
      deadzone: 'large',
    });
    expect(JSON.parse(serializeSettings(s))).toEqual({
      v: 1,
      reduceMotion: null,
      muted: false,
      introSeen: false,
      hintMode: 'pad',
      padEnabled: false,
      deadzone: 'large',
    });
    const m = memStorage();
    expect(saveSettings(m, s)).toBe(true);
    const back = loadSettings(m);
    expect(hintPrefOf(back)).toBe('pad');
    expect(padEnabledOf(back)).toBe(false);
    expect(deadzoneOf(back)).toBe('large');
    expect(back.introSeen).toBe(false);
  });
  it('기존 칸을 바꿔도 컨트롤러 값이 남고, 반대도 같다', () => {
    let s = patchSettings(createSettings(), { deadzone: 'small' });
    s = patchSettings(s, { muted: true });
    expect(deadzoneOf(s)).toBe('small');
    expect(s.muted).toBe(true);
    s = patchSettings(s, { deadzone: 'normal' });
    expect('deadzone' in s).toBe(false);
  });
  it('이상한 값은 기본으로 돌아간다', () => {
    const s = sanitizeSettings({ hintMode: 'x', padEnabled: 'no', deadzone: 3 });
    expect(hintPrefOf(s)).toBe('auto');
    expect(padEnabledOf(s)).toBe(true);
    expect(deadzoneOf(s)).toBe('normal');
  });
  it('돌려 가며 고르기와 문구', () => {
    expect(HINT_PREFS).toEqual(['auto', 'keyboard', 'pad']);
    expect(DEADZONES).toEqual(['small', 'normal', 'large']);
    expect(nextHintPref(createSettings())).toBe('keyboard');
    expect(nextHintPref({ hintMode: 'keyboard' })).toBe('pad');
    expect(nextHintPref({ hintMode: 'pad' })).toBe('auto');
    expect(nextDeadzone(createSettings())).toBe('large');
    expect(nextDeadzone({ deadzone: 'large' })).toBe('small');
    expect(nextDeadzone({ deadzone: 'small' })).toBe('normal');
    expect(hintPrefLabel(createSettings())).toBe('자동');
    expect(hintPrefLabel({ hintMode: 'keyboard' })).toBe('항상 키보드');
    expect(hintPrefLabel({ hintMode: 'pad' })).toBe('항상 패드');
    expect(padEnabledLabel(createSettings())).toBe('켬');
    expect(padEnabledLabel({ padEnabled: false })).toBe('끔');
    expect(deadzoneLabel({ deadzone: 'small' })).toBe('작게');
    expect(deadzoneLabel(createSettings())).toBe('보통');
    expect(deadzoneLabel({ deadzone: 'large' })).toBe('크게');
  });
});

describe('시간 압축 설정(STEP 21-2)', () => {
  const OLD = '{"v":1,"reduceMotion":null,"muted":false,"introSeen":false}';

  it('기본(실시간)이면 저장 바이트가 옛날과 똑같다', () => {
    expect(timeScaleOf(createSettings())).toBe(1);
    expect(serializeSettings({ ...createSettings(), timeScale: 1 })).toBe(OLD);
    expect(serializeSettings(createSettings())).toBe(OLD);
  });

  it('바꾼 배속만 저장되고 되읽힌다', () => {
    const s = patchSettings(createSettings(), { timeScale: 10 });
    expect(timeScaleOf(s)).toBe(10);
    const back = loadSettings({ getItem: () => serializeSettings(s) });
    expect(timeScaleOf(back)).toBe(10);
    expect(JSON.parse(serializeSettings(s)).timeScale).toBe(10);
  });

  it('옛 저장은 실시간으로 읽고, 이상한 값도 실시간이다', () => {
    expect(timeScaleOf(loadSettings({ getItem: () => OLD }))).toBe(1);
    expect(timeScaleOf(sanitizeSettings({ timeScale: 7 }))).toBe(1);
    expect('timeScale' in sanitizeSettings({ timeScale: 'x' })).toBe(false);
  });

  it('다음 배속으로 돌린다(1, 5, 10, 30, 다시 1)', () => {
    let s = createSettings();
    const seen = [];
    for (let i = 0; i < 5; i += 1) {
      s = patchSettings(s, { timeScale: nextTimeScaleSetting(s) });
      seen.push(timeScaleOf(s));
    }
    expect(seen).toEqual([5, 10, 30, 1, 5]);
  });
});

describe('패드 진동 설정(STEP 24)', () => {
  const OLD = '{"v":1,"reduceMotion":null,"muted":false,"introSeen":false}';

  it('기본(켬)이면 저장 바이트가 옛날과 똑같다', () => {
    expect(rumbleEnabledOf(createSettings())).toBe(true);
    expect(serializeSettings({ ...createSettings(), rumble: true })).toBe(OLD);
    expect(loadSettings({ getItem: () => OLD })).toEqual(createSettings());
  });

  it('끄면 rumble 칸만 붙고 되읽힌다', () => {
    const s = patchSettings(createSettings(), { rumble: false });
    expect(serializeSettings(s)).toBe(
      '{"v":1,"reduceMotion":null,"muted":false,"introSeen":false,"rumble":false}',
    );
    const m = memStorage();
    saveSettings(m, s);
    expect(rumbleEnabledOf(loadSettings(m))).toBe(false);
    const on = patchSettings(s, { rumble: true });
    expect('rumble' in on).toBe(false);
    expect(serializeSettings(on)).toBe(OLD);
  });

  it('다른 칸과 같이 있어도 순서는 기존 칸 뒤다', () => {
    const s = patchSettings(createSettings(), { padEnabled: false, timeScale: 5, rumble: false });
    expect(Object.keys(JSON.parse(serializeSettings(s)))).toEqual([
      'v',
      'reduceMotion',
      'muted',
      'introSeen',
      'padEnabled',
      'timeScale',
      'rumble',
    ]);
  });

  it('이상한 값은 켬으로 본다', () => {
    for (const v of ['no', 0, null, 1, 'false']) expect(rumbleEnabledOf({ rumble: v })).toBe(true);
  });

  it('문구', () => {
    expect(rumbleLabel(createSettings())).toBe('켬');
    expect(rumbleLabel({ rumble: false })).toBe('끔');
  });
});
