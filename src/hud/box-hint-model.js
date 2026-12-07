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

// 운동마다 한 줄 안내(STEP 21-3, 25, 25-1). 판이 돌거나 연습하는 동안 도움말 자리에 늘 나온다.
// 크로스핏을 몰라도 알게 네 가지를 이 순서로 쓴다: 이름, 몸으로 하는 동작(전문 용어 없이), 언제 누르는지, 무엇이 1회(또는 끝)인지.
// 누르는 수는 data/beats.js 의 박 자리와 맞다(시작 박 하나 + 동작 중 표시). 틀린 까닭과 고치는 법은 판정 이유 줄이 말한다.
// 키 이름은 표기(keyboard, pad)를 따른다. 조작 S 가 아니거나 모르는 운동이면 undefined(평소 도움말이 나온다).
export function exerciseTip(ex, modeKey, mode = 'keyboard') {
  if (modeKey !== 'S') return undefined;
  const key = startKeyReul(mode);
  switch (ex) {
    case 'deadlift':
      return `데드리프트: 바닥의 바벨을 들고 일어서요. 밝은 구간에서 ${key} 톡, 올라가는 동안 표시마다 톡. 끝까지 서면 1회.`;
    case 'burpee':
      return `버피: 엎드렸다 일어나 점프해요. ${key} 세 번 톡(엎드릴 때, 가슴 닿을 때, 점프할 때). 점프하면 1회.`;
    case 'rowing':
      return `로잉: 앉아서 손잡이를 몸쪽으로 당겨요. 당길 때 ${key} 톡, 표시가 오면 한두 번 더. 거리(m)를 채우면 끝.`;
    case 'skierg':
      return `스키에르그: 서서 위의 손잡이를 양손으로 끌어내려요. 당길 때 ${key} 톡, 표시가 오면 한두 번 더. 거리(m)를 채우면 끝.`;
    case 'wallball':
      return `월볼: 공을 안고 앉았다 일어서며 벽 위 표적에 던져요. ${key} 톡, 앉은 바닥에서 톡, 던질 때 톡. 표적에 닿아야 1회.`;
    case 'thruster':
      return `스러스터: 어깨의 바벨을 앉았다 일어서며 머리 위로 밀어요. ${key} 톡, 앉은 바닥과 다 밀 때 표시에 맞춰 톡. 팔을 다 펴야 1회.`;
    default:
      return undefined;
  }
}

// 시작 화면 WOD 목록을 펴고 고르는 키(STEP 27). 박스 장면의 패드는 십자키 위아래(왼쪽 스틱 위아래도 같다)가 방향키를 보낸다
export const listKeyText = (mode = 'keyboard') => (mode === 'pad' ? '십자키 ↑ ↓' : '↑ ↓');

// 목록을 폈을 때 맨 위 한 줄
export const listHeadText = (mode = 'keyboard') =>
  `WOD 목록: ${listKeyText(mode)} 로 고르고 ${mode === 'pad' ? withRo(k('Space', mode)) : '스페이스로'} 시작`;

// 시작 화면 아래 키 안내(여러 줄)
export const startKeyLines = (mode = 'keyboard') => [
  `${listKeyText(mode)}: WOD 목록에서 고르기`,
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

// 연습 패널: 운동 단추 옆 키 글자(데드리프트, 버피, 로잉, 스키에르그, 월볼, 스러스터)와 아래 안내.
// 새 운동(STEP 25)은 키보드 8 9 0 이다. 패드는 버튼이 남지 않아 짝 운동 버튼을 두 번 누른다(LB 두 번 등, STEP 25-1).
export const practiceKeys = (mode = 'keyboard') => [
  k('Digit1', mode),
  k('Digit2', mode),
  k('Digit3', mode),
  k('Digit8', mode),
  k('Digit9', mode),
  k('Digit0', mode),
];
export const sideNoteText = (mode = 'keyboard') =>
  `WOD 도중에는 못 바꿔요. ${withRo(k('KeyR', mode))} 처음부터. ${withRo(k('KeyM', mode))} 외침 소리 끄기.`;

// 시작 화면의 시간 압축 줄(STEP 21-2). 배속을 고르는 키는 키보드 T, 패드 Y(STEP 23, 전에는 도움말에서만 바꿨다).
// run: 이 WOD 가 실제로 도는 배속(STEP 26 배속 한도). 고른 배속과 다를 때만 그 배속과 보상 배율을 따로 적는다
export function scaleLineOf(scale, mode = 'keyboard', run = scale) {
  const s = sanitizeTimeScale(scale);
  const r = sanitizeTimeScale(run);
  const how = `${k('KeyT', mode)} 로`;
  if (r < s) {
    const runText = r === 1 ? '실시간으로 돌아요' : `${r}배속까지만 줄여요, 보상 ×${rewardMulOf(r)}`;
    return `시간: ${s}배속을 골랐지만 이 WOD 는 ${runText} (${how} 바꾸기)`;
  }
  if (s === 1) return `시간: 실시간 (${how} 압축 배속 바꾸기)`;
  return `시간: ${s}배속 압축, 보상 ×${rewardMulOf(s)} (${how} 바꾸기)`;
}

// 결과 화면의 한 줄. 실시간 판에는 없다(null).
export function resultScaleText(scale) {
  const s = sanitizeTimeScale(scale);
  return s === 1 ? null : `${timeScaleLabel(s)} 압축 판 기록입니다. 실시간 기록과 따로 쌓여요`;
}
