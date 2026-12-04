// 박스 안 화면(시작 화면, 결과 화면, 연습 패널)의 키 안내 문구. 순수 모듈이다(DOM, 시계를 모른다).
// 글자는 표기(mode)를 따른다: 'keyboard'(기본)는 지금까지의 문구 그대로, 'pad' 는 박스 장면의 패드 버튼 이름.
// 버튼 이름은 여기 적지 않는다. 박스(gym) 장면에서 그 키를 보내는 버튼을 core/hints.js 가 PAD_MAPS 에서 찾는다.
import { keyLabel, withReul, withRo } from '../core/hints.js';
import { rewardMulOf, sanitizeTimeScale, timeScaleLabel } from '../core/timescale.js';

const k = (code, mode) => keyLabel(code, 'gym', mode);

// 조작 이름과 설명(model.js 의 MODE_LABEL, MODE_HELP 가 키보드 문구, 여기는 표기에 맞춘 문구).
// 조작은 S 하나다(STEP 21-4). 예전 저장의 A, B, C, C2 는 그릴 일이 없어 undefined 를 돌려준다.
export function modeLabelOf(modeKey, mode = 'keyboard') {
  if (modeKey === 'S') return `조작  ${startKeyReul(mode)} 박자에 맞춰 누르기`;
  return undefined;
}

// 시작 키에 조사를 붙인 말. 키보드는 「스페이스를」(이 문구들만 한글 이름을 써 왔다), 패드는 「A 를」
const startKeyReul = (mode) => (mode === 'pad' ? withReul(k('Space', mode)) : '스페이스를');

export function modeHelpOf(modeKey, mode = 'keyboard') {
  if (modeKey === 'S') {
    return `막대가 차오를 때 밝은 구간에서 ${startKeyReul(mode)} 한 번 톡 누르면 동작이 시작되고, 동작 중에 뜨는 표시에 맞춰 이어서 톡톡 누른다. 구간을 벗어나도 동작은 나가지만 느려진다. 너무 일찍 누르면 막대가 잠깐 멈췄다 처음부터 찬다. 무겁거나 지치면 구간이 좁아진다.`;
  }
  return undefined;
}

// 첫 WOD(STEP 21-3)가 도는 동안 지금 운동의 조작을 알려 주는 한 줄. 모르는 운동이면 undefined(평소 도움말이 나온다).
// 운동마다 한 번 보면 되도록 짧게 쓴다. 키 이름은 표기(keyboard, pad)를 따른다.
export function firstWodTip(ex, modeKey, mode = 'keyboard') {
  const key = startKeyReul(mode);
  if (modeKey === 'S') {
    if (ex === 'deadlift')
      return `데드리프트: 밝은 구간에서 ${key} 톡. 올라가는 동안 뜨는 표시에 맞춰 톡톡.`;
    if (ex === 'burpee')
      return `버피: 세 번 톡. 내려가기, 일어나기, 점프 때 표시에 맞춰 ${key} 눌러요.`;
    if (ex === 'rowing') return `로잉: 당길 때 ${key} 톡, 이어서 한두 번 더 톡. 박자를 타요.`;
  }
  return undefined;
}

// 시작 화면 아래 키 안내(여러 줄)
export const startKeyLines = (mode = 'keyboard') => [
  `${k('KeyW', mode)}: WOD 바꾸기`,
  `${k('KeyR', mode)}: 처음부터 다시`,
  `${k('Escape', mode)}: 박스에서 나가기`,
];

// 불러오기가 끝난 뒤 시작 단추 글
export const startCtaText = (mode = 'keyboard') => `${startKeyReul(mode)} 눌러 시작`;

// 결과 화면
export const resultCtaText = (mode = 'keyboard') => `${withRo(k('KeyR', mode))} 다시 하기`;
export const resultKeyLines = (mode = 'keyboard') => [
  `${k('Escape', mode)}: 박스에서 나가기`,
];

// 연습 패널: 운동 단추 옆 키 글자(데드리프트, 버피, 로잉)와 아래 안내
export const practiceKeys = (mode = 'keyboard') => [
  k('Digit1', mode),
  k('Digit2', mode),
  k('Digit3', mode),
];
export const sideNoteText = (mode = 'keyboard') =>
  `WOD 도중에는 못 바꿔요. ${withRo(k('KeyR', mode))} 처음부터. ${withRo(k('KeyM', mode))} 외침 소리 끄기.`;

// 시작 화면의 시간 압축 줄(STEP 21-2). 배속을 고르는 키는 키보드 T, 패드는 도움말(Start)에서 바꾼다.
export function scaleLineOf(scale, mode = 'keyboard') {
  const s = sanitizeTimeScale(scale);
  const how = mode === 'pad' ? `${k('KeyH', mode)} 도움말에서` : `${keyLabel('KeyT', 'gym', mode)} 로`;
  if (s === 1) return `시간: 실시간 (${how} 압축 배속 바꾸기)`;
  return `시간: ${s}배속 압축, 보상 ×${rewardMulOf(s)} (${how} 바꾸기)`;
}

// 결과 화면의 한 줄. 실시간 판에는 없다(null).
export function resultScaleText(scale) {
  const s = sanitizeTimeScale(scale);
  return s === 1 ? null : `${timeScaleLabel(s)} 압축 판 기록입니다. 실시간 기록과 따로 쌓여요`;
}
