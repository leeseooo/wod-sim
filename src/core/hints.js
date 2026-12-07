// 화면 안내 글자 표기(STEP 18): 같은 안내를 키보드 글자나 패드 버튼 이름으로 보여 준다. 순수 로직이다.
// DOM, three.js, 시계, Math.random 을 모른다.
//
// 키 코드와 장면(world, gym, menu)으로 패드 버튼 이름을 찾는 표는 새로 만들지 않는다.
// 패드가 보내는 키는 gamepad.js 의 PAD_MAPS 가 정하고(docs/gamepad-mapping.md 표와 같다), 여기서는 그 표를 거꾸로 읽는다.
// 그래서 매핑이 바뀌면 안내 글자도 같이 바뀌고, 둘이 어긋날 수 없다.
//
// 표기 방식(mode): 'keyboard'(기본, 지금까지의 글자) | 'pad'(버튼 이름)
// 설정(pref): 'auto'(마지막에 쓴 입력 장치를 따른다) | 'keyboard' | 'pad'
import { PAD_CTX, PAD_MAPS, practicePairFirstOf } from './gamepad.js';

export const HINT_MODES = Object.freeze(['keyboard', 'pad']);

// 지금 어느 표기를 쓸까. device 는 마지막으로 눌린 입력 장치('keyboard' | 'pad').
export function hintModeOf(pref, device) {
  if (pref === 'keyboard' || pref === 'pad') return pref;
  return device === 'pad' ? 'pad' : 'keyboard';
}

// 키보드 안내에 쓰던 글자. 여기 없는 코드는 코드 이름 그대로 보인다.
export const KEY_LABEL = Object.freeze({
  KeyE: 'E',
  KeyT: 'T',
  KeyN: 'N',
  KeyH: 'H',
  KeyR: 'R',
  KeyW: 'W',
  KeyM: 'M',
  KeyB: 'B',
  Space: 'Space',
  Tab: 'Tab',
  Escape: 'Esc',
  Enter: 'Enter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  Digit1: '1',
  Digit2: '2',
  Digit3: '3',
  Digit4: '4',
  Digit5: '5',
  Digit6: '6',
  Digit8: '8',
  Digit9: '9',
  Digit0: '0',
});

// 패드 버튼이 화면에 보일 이름
export const PAD_LABEL = Object.freeze({
  a: 'A',
  b: 'B',
  x: 'X',
  y: 'Y',
  lb: 'LB',
  rb: 'RB',
  lt: 'LT',
  rt: 'RT',
  back: 'Back',
  start: 'Start',
  l3: 'L3',
  r3: 'R3',
});

// 방향키 자리에 보일 글자
export const DIR_LABEL = Object.freeze({ keyboard: '방향키', pad: '왼쪽 스틱' });

// 받침이 있어서 조사가 으로, 을 로 붙는 글자(나머지는 로, 를). 키보드 글자와 패드 이름을 함께 센다.
const FINAL_CONSONANT = new Set(['N', 'M', 'Tab', '3', '6', '0', 'Back', DIR_LABEL.pad]);

// 장면 ctx 에서 코드 code 를 보내는 패드 버튼 이름(a, b, ...). 같은 코드를 여러 버튼이 보내면 표에서 먼저 나온 것. 없으면 null.
export function padButtonOf(code, ctx) {
  const map = PAD_MAPS[ctx];
  if (!map) return null;
  for (const [btn, c] of Object.entries(map)) if (c === code && PAD_LABEL[btn]) return btn;
  return null;
}

// 박스 연습의 짝 운동(STEP 25-1): 그 짝의 첫 운동 버튼을 두 번 누른다. 그 버튼(없으면 null)
function pairButtonOf(code, ctx) {
  if (ctx !== PAD_CTX.gym) return null;
  const first = practicePairFirstOf(code);
  return first ? padButtonOf(first, ctx) : null;
}

// 패드로 누를 수 있는가(그 장면의 표에 있거나, 박스 연습의 짝 운동이라 같은 버튼을 두 번 누르면 되는가)
export const padCanPress = (code, ctx) =>
  padButtonOf(code, ctx) !== null || pairButtonOf(code, ctx) !== null;

// 안내에 보일 글자 하나. 패드 표기인데 그 장면에 패드 버튼이 없으면 키보드 글자를 그대로 둔다(패드로는 못 누르는 키).
export function keyLabel(code, ctx, mode = 'keyboard') {
  if (mode === 'pad') {
    const btn = padButtonOf(code, ctx);
    if (btn) return PAD_LABEL[btn];
    const pair = pairButtonOf(code, ctx);
    if (pair) return `${PAD_LABEL[pair]} 두 번`;
  }
  return KEY_LABEL[code] ?? code;
}

// 패드 표기인데 그 장면에 패드 버튼이 없는 키는 「키보드 B」처럼 적는다(패드의 B 버튼과 헷갈리지 않게).
// 키보드 표기이거나 패드 버튼이 있으면 keyLabel 과 같다.
export function keyLabelStrict(code, ctx, mode = 'keyboard') {
  if (mode === 'pad' && !padCanPress(code, ctx)) return `키보드 ${keyLabel(code, ctx, mode)}`;
  return keyLabel(code, ctx, mode);
}

// 여러 키를 한 칸에 적는다. 키보드는 [a, b] 를 sep 로 이어 붙인다(기본 공백).
export function keyLabels(codes, ctx, mode = 'keyboard', sep = ' ') {
  return codes.map((c) => keyLabel(c, ctx, mode)).join(sep);
}

// 걷기 방향 글자(키보드 방향키, 패드 왼쪽 스틱)
export const dirLabel = (mode = 'keyboard') => DIR_LABEL[mode === 'pad' ? 'pad' : 'keyboard'];

// 방향 글자에 조사가 붙은 말(방향키로, 왼쪽 스틱으로). 안내 문구는 이 글자에 바로 붙여 쓴다.
export const dirRo = (mode = 'keyboard') => {
  const label = dirLabel(mode);
  return `${label}${FINAL_CONSONANT.has(label) ? '으로' : '로'}`;
};

// 글자 뒤에 붙는 조사. 「E 로」 「N 으로」처럼 글자와 한 칸 띄운다(기존 안내 문구 모양).
export const withRo = (label) => `${label} ${FINAL_CONSONANT.has(label) ? '으로' : '로'}`;
// 「A 를」 「Back 을」
export const withReul = (label) => `${label} ${FINAL_CONSONANT.has(label) ? '을' : '를'}`;

// 패드가 만든 가짜 keydown 을 가려내는 표시. 패드가 이벤트를 보내는 동안만 켜 두고, 끝나면 이전 값으로 되돌린다
// (emit 안에서 또 emit 이 일어나도 안쪽이 바깥 표시를 꺼 버리지 않는다).
export function createEmitGuard() {
  let emitting = false;
  return {
    isEmitting: () => emitting,
    run(fn) {
      const prev = emitting;
      emitting = true;
      try {
        return fn();
      } finally {
        emitting = prev;
      }
    },
  };
}

// 마우스 움직임이 「마우스를 쓰는 중」으로 칠 만큼인지 가린다. 책상 진동 같은 작은 떨림이 표기를 키보드로
// 튀게 하지 않도록, 짧은 시간(windowMs) 안에 움직인 거리 합이 문턱(threshold px)을 넘을 때만 true 다.
// 시계는 모른다: 움직임의 시각(ms)을 바깥이 넣어 준다. 키 입력과 클릭은 이 문턱을 거치지 않고 바로 반영한다.
export function createMouseGate({ threshold = 3, windowMs = 250 } = {}) {
  let sum = 0;
  let last = -Infinity;
  return {
    feed(dx, dy, t) {
      const move = Math.abs(Number.isFinite(dx) ? dx : 0) + Math.abs(Number.isFinite(dy) ? dy : 0);
      if (move === 0) return false;
      const now = Number.isFinite(t) ? t : 0;
      if (now - last > windowMs) sum = 0;
      last = now;
      sum += move;
      if (sum < threshold) return false;
      sum = 0;
      return true;
    },
  };
}
