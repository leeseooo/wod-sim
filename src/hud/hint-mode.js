// 지금 화면 안내를 어느 표기(키보드, 패드)로 보여 줄지 들고 있는 작은 저장소. DOM 을 만지지 않는다.
// main.js 가 설정(pref)과 마지막 입력 장치(device)를 알려 주고, 안내를 그리는 화면 모듈들이 읽고 구독한다.
// 표기는 hintModeOf(pref, device) 로 정한다(core/hints.js). 바뀔 때만 구독자를 부른다.
import { hintModeOf } from '../core/hints.js';

let pref = 'auto';
let device = 'keyboard';
const subs = new Set();

export const getHintMode = () => hintModeOf(pref, device);
export const getHintDevice = () => device;

function change(apply) {
  const before = getHintMode();
  apply();
  const after = getHintMode();
  if (after === before) return;
  for (const fn of [...subs]) {
    try {
      fn(after);
    } catch {
      // 한 화면이 던져도 나머지는 바뀐다
    }
  }
}

export const setHintPref = (next) => change(() => (pref = next));
export const setHintDevice = (next) => change(() => (device = next === 'pad' ? 'pad' : 'keyboard'));

// 표기가 바뀔 때 부를 함수를 등록한다. 해제 함수를 돌려준다.
export function onHintMode(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
