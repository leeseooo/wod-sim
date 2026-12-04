// 박스 안 화면(시작 화면, 결과 화면, 연습 패널)의 키 안내 문구. 순수 모듈이다(DOM, 시계를 모른다).
// 글자는 표기(mode)를 따른다: 'keyboard'(기본)는 지금까지의 문구 그대로, 'pad' 는 박스 장면의 패드 버튼 이름.
// 버튼 이름은 여기 적지 않는다. 박스(gym) 장면에서 그 키를 보내는 버튼을 core/hints.js 가 PAD_MAPS 에서 찾는다.
import { dirLabel, keyLabel, withReul, withRo } from '../core/hints.js';
import { rewardMulOf, sanitizeTimeScale, timeScaleLabel } from '../core/timescale.js';

const k = (code, mode) => keyLabel(code, 'gym', mode);

// 조작 후보 이름과 설명(model.js 의 MODE_LABEL, MODE_HELP 가 키보드 문구, 여기는 표기에 맞춘 문구)
export function modeLabelOf(modeKey, mode = 'keyboard') {
  if (modeKey === 'A') return `후보 A  ${pressHold(mode)}`;
  if (modeKey === 'B') return '후보 B  리듬 막대';
  if (modeKey === 'C') return `후보 C  ${dirLabel(mode)} 커맨드`;
  if (modeKey === 'C2') return `후보 C2  ${dirLabel(mode)} 쥐고 갈아 누르기`;
  if (modeKey === 'S') return `후보 S  ${startKeyReul(mode)} 박자에 맞춰 누르기`;
  return undefined;
}

// 시작 키에 조사를 붙인 말. 키보드는 「스페이스를」(이 문구들만 한글 이름을 써 왔다), 패드는 「A 를」
const startKeyReul = (mode) => (mode === 'pad' ? withReul(k('Space', mode)) : '스페이스를');
const pressHold = (mode) => `${startKeyReul(mode)} 누르고 있기`;

const HELP_A =
  '데드리프트: 누르고 있다가 락아웃에서 놓는다. 버피: 누르고 가슴이 닿으면 놓고, 일어나 발을 당긴 뒤 다시 누르면 점프. 로잉: 당기고 놓고를 되풀이.';
export function modeHelpOf(modeKey, mode = 'keyboard') {
  if (modeKey === 'A') return HELP_A;
  if (modeKey === 'B') {
    return `막대가 차오를 때 초록 구간에서 ${startKeyReul(mode)} 한 번 누른다. 너무 일찍 누르면 막대가 잠긴다. 버피는 두 박(내리기, 점프), 로잉은 한 번에 한 박.`;
  }
  if (modeKey === 'C2') {
    return `${dirLabel(mode)}: 데드리프트는 위를 쥐고 올리다가 표식이 서면 오른쪽, 다시 위로 갈아 누른다. 버피는 아래를 쥐고 내려가고, 일어나 발을 당긴 뒤 위를 누르면 점프. 로잉은 아래를 쥐고 당기고 놓고를 되풀이.`;
  }
  if (modeKey === 'S') {
    return `막대가 차오를 때 밝은 구간에서 ${startKeyReul(mode)} 한 번 톡 누르면 동작이 시작되고, 동작 중에 뜨는 표시에 맞춰 이어서 톡톡 누른다. 구간을 벗어나도 동작은 나가지만 느려진다. 너무 일찍 누르면 막대가 잠깐 멈췄다 처음부터 찬다. 무겁거나 지치면 구간이 좁아진다.`;
  }
  return undefined;
}

// 첫 WOD(STEP 21-3)가 도는 동안 지금 운동의 조작을 알려 주는 한 줄. 조작 A 와 S 만 있고, 나머지는 undefined(평소 도움말이 나온다).
// 운동마다 한 번 보면 되도록 짧게 쓴다. 키 이름은 표기(keyboard, pad)를 따른다.
export function firstWodTip(ex, modeKey, mode = 'keyboard') {
  const key = startKeyReul(mode);
  if (modeKey === 'A') {
    if (ex === 'deadlift') return `데드리프트: ${key} 꾹 눌러 올리고, 맨 위에서 놓아요.`;
    if (ex === 'burpee')
      return `버피: ${key} 꾹 눌러 내려가고, 닿으면 놓아요. 일어난 뒤 한 번 더 누르면 점프.`;
    if (ex === 'rowing') return `로잉: ${key} 눌러 당기고, 놓고, 다시 당겨요. 박자를 타요.`;
  }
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
  `${k('Tab', mode)}: 조작 후보 A, C2, S 바꾸기`,
  `${k('KeyW', mode)}: WOD 바꾸기`,
  `${k('KeyR', mode)}: 처음부터 다시`,
  `${k('Escape', mode)}: 박스에서 나가기`,
];

// 불러오기가 끝난 뒤 시작 단추 글
export const startCtaText = (mode = 'keyboard') => `${startKeyReul(mode)} 눌러 시작`;

// 결과 화면
export const resultCtaText = (mode = 'keyboard') => `${withRo(k('KeyR', mode))} 다시 하기`;
export const resultKeyLines = (mode = 'keyboard') => [
  `${withRo(k('Tab', mode))} 조작 후보를 바꾼 뒤 다시 해 본다`,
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
