// 설정: 소리, 움직임 줄이기, 첫 안내를 봤는가. 순수 로직이다.
// DOM, three.js, 시계, Math.random 을 모른다. OS 설정(prefers-reduced-motion)은 호출하는 쪽이 값으로 넘긴다.
//   reduceMotion: true(줄인다) | false(그대로) | null(OS 설정을 따른다)
//   muted: 렙 외침 소리를 껐는가
//   introSeen: 첫 도움말을 한 번 봤는가(다시 자동으로 띄우지 않는다)
// 저장 키는 새로 만든다(wod-sim.settings). 기존 키는 건드리지 않는다.

export const SETTINGS_VERSION = 1;
export const SETTINGS_KEY = 'wod-sim.settings';

export function createSettings() {
  return { v: SETTINGS_VERSION, reduceMotion: null, muted: false, introSeen: false };
}

// 이상한 값이 들어와도 쓸 수 있는 설정으로 고친다
export function sanitizeSettings(s) {
  const out = createSettings();
  if (s && typeof s === 'object') {
    if (typeof s.reduceMotion === 'boolean') out.reduceMotion = s.reduceMotion;
    out.muted = s.muted === true;
    out.introSeen = s.introSeen === true;
  }
  return out;
}

export function parseSettings(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  if (
    data === null ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    data.v !== SETTINGS_VERSION
  )
    return { settings: createSettings(), invalid: true };
  return { settings: sanitizeSettings(data), invalid: false };
}

export function serializeSettings(settings) {
  const s = sanitizeSettings(settings);
  return JSON.stringify({
    v: SETTINGS_VERSION,
    reduceMotion: s.reduceMotion,
    muted: s.muted,
    introSeen: s.introSeen,
  });
}

export function loadSettings(storage) {
  let raw;
  try {
    raw = storage?.getItem(SETTINGS_KEY) ?? null;
  } catch {
    raw = null;
  }
  return raw === null ? createSettings() : parseSettings(raw).settings;
}

// 저장에 성공하면 true. 저장소가 없거나 막혀 있으면 false(게임은 그대로 돈다).
export function saveSettings(storage, settings) {
  try {
    if (!storage) return false;
    storage.setItem(SETTINGS_KEY, serializeSettings(settings));
    return true;
  } catch {
    return false;
  }
}

// 설정 하나를 바꾼 새 설정(원래 것은 그대로)
export function patchSettings(settings, patch) {
  return sanitizeSettings({ ...sanitizeSettings(settings), ...patch });
}

// 지금 움직임을 줄여야 하는가. 설정이 null 이면 OS 설정을 따른다.
export function motionReduced(settings, osPrefers) {
  const s = sanitizeSettings(settings);
  return s.reduceMotion === null ? osPrefers === true : s.reduceMotion;
}

// 움직임 줄이기 토글이 다음에 가질 값. OS 가 줄이라는데 null 이면 한 번 누르면 그대로(false), 아니면 줄임(true).
export function nextReduceMotion(settings, osPrefers) {
  return !motionReduced(settings, osPrefers);
}

// 화면용 문구
export function motionLabel(settings, osPrefers) {
  const s = sanitizeSettings(settings);
  if (s.reduceMotion === null)
    return osPrefers === true ? '줄임 (기기 설정)' : '그대로 (기기 설정)';
  return s.reduceMotion ? '줄임' : '그대로';
}

export const soundLabel = (settings) => (sanitizeSettings(settings).muted ? '끔' : '켬');
