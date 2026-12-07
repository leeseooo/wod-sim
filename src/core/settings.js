// 설정: 소리, 움직임 줄이기, 첫 안내를 봤는가, 컨트롤러 항목. 순수 로직이다.
// DOM, three.js, 시계, Math.random 을 모른다. OS 설정(prefers-reduced-motion)은 호출하는 쪽이 값으로 넘긴다.
//   reduceMotion: true(줄인다) | false(그대로) | null(OS 설정을 따른다)
//   muted: 렙 외침 소리를 껐는가
//   introSeen: 첫 도움말을 한 번 봤는가(다시 자동으로 띄우지 않는다)
// 컨트롤러 항목(STEP 18)은 기본값이면 저장에 쓰지 않고 설정 객체에도 넣지 않는다(없으면 기본값).
// 그래서 키보드만 쓰던 사람의 저장은 바이트까지 그대로다. 값은 아래 hintPrefOf 같은 함수로 꺼낸다.
//   hintMode: 'auto'(기본, 입력 장치를 따른다) | 'keyboard' | 'pad'   화면 안내 글자 표기
//   padEnabled: 패드를 쓰는가(기본 true, false 면 패드 입력을 무시한다)
//   deadzone: 'small' | 'normal'(기본, 기존 값) | 'large'   왼쪽 스틱 데드존 크기
// 시간 압축 배속(STEP 21-2)도 기본(1, 실시간)이면 저장에 쓰지 않는다.
//   timeScale: 1(기본) | 5 | 10 | 30   WOD 가 흘러가는 배속
// 패드 진동(STEP 24)도 기본(켬)이면 저장에 쓰지 않는다.
//   rumble: 판정과 렙에 맞춰 패드를 떨게 하는가(기본 true, false 면 떨지 않는다)
// 저장 키는 새로 만든다(wod-sim.settings). 기존 키는 건드리지 않는다.

export const SETTINGS_VERSION = 1;
export const SETTINGS_KEY = 'wod-sim.settings';

import { nextTimeScale, sanitizeTimeScale } from './timescale.js';

export const HINT_PREFS = Object.freeze(['auto', 'keyboard', 'pad']);
export const DEADZONES = Object.freeze(['small', 'normal', 'large']);
const HINT_DEFAULT = 'auto';
const DEADZONE_DEFAULT = 'normal';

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
    // 컨트롤러 항목: 기본값이 아닐 때만 넣는다
    if (HINT_PREFS.includes(s.hintMode) && s.hintMode !== HINT_DEFAULT) out.hintMode = s.hintMode;
    if (s.padEnabled === false) out.padEnabled = false;
    if (DEADZONES.includes(s.deadzone) && s.deadzone !== DEADZONE_DEFAULT)
      out.deadzone = s.deadzone;
    if (sanitizeTimeScale(s.timeScale) !== 1) out.timeScale = sanitizeTimeScale(s.timeScale);
    if (s.rumble === false) out.rumble = false;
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
  // 기존 네 칸은 그대로 두고, 컨트롤러 칸은 기본값이 아닐 때만 뒤에 붙는다
  const out = {
    v: SETTINGS_VERSION,
    reduceMotion: s.reduceMotion,
    muted: s.muted,
    introSeen: s.introSeen,
  };
  if ('hintMode' in s) out.hintMode = s.hintMode;
  if ('padEnabled' in s) out.padEnabled = s.padEnabled;
  if ('deadzone' in s) out.deadzone = s.deadzone;
  if ('timeScale' in s) out.timeScale = s.timeScale;
  if ('rumble' in s) out.rumble = s.rumble;
  return JSON.stringify(out);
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

// ---- 컨트롤러 항목 (STEP 18) ----
export const hintPrefOf = (settings) => sanitizeSettings(settings).hintMode ?? HINT_DEFAULT;
export const padEnabledOf = (settings) => sanitizeSettings(settings).padEnabled !== false;
export const deadzoneOf = (settings) => sanitizeSettings(settings).deadzone ?? DEADZONE_DEFAULT;

const nextOf = (list, cur) => list[(list.indexOf(cur) + 1) % list.length];
export const nextHintPref = (settings) => nextOf(HINT_PREFS, hintPrefOf(settings));
export const nextDeadzone = (settings) => nextOf(DEADZONES, deadzoneOf(settings));

const HINT_LABEL = { auto: '자동', keyboard: '항상 키보드', pad: '항상 패드' };
const DEADZONE_LABEL = { small: '작게', normal: '보통', large: '크게' };
export const hintPrefLabel = (settings) => HINT_LABEL[hintPrefOf(settings)];
export const padEnabledLabel = (settings) => (padEnabledOf(settings) ? '켬' : '끔');
export const rumbleEnabledOf = (settings) => sanitizeSettings(settings).rumble !== false;
export const rumbleLabel = (settings) => (rumbleEnabledOf(settings) ? '켬' : '끔');
export const deadzoneLabel = (settings) => DEADZONE_LABEL[deadzoneOf(settings)];

// ---- 시간 압축 (STEP 21-2) ----
export const timeScaleOf = (settings) => sanitizeTimeScale(sanitizeSettings(settings).timeScale);
export const nextTimeScaleSetting = (settings) => nextTimeScale(timeScaleOf(settings));
