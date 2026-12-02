// 월드 HUD 모델: 월드 상태에서 화면에 띄울 글과 가림 조건을 정한다. 순수 함수만 있다(DOM 을 모른다).
// 문구는 한국어이고 가운뎃점과 줄표를 쓰지 않는다.

import { navModel } from './guide-model.js';

export const PLACE_CHIP = { home: '집', town: '동네', box: '박스' };
export const WALK_HINT = '방향키로 걷기, Shift 로 뛰기';
export const MAP_HINT = '방향키로 걷기, Shift 로 뛰기, N 으로 지도';

// 문 문구("E 박스에 들어가기")를 키 글자와 설명으로 나눈다. 앞에 "E " 가 없으면 키 칸은 비운다.
export function splitPrompt(prompt) {
  const m = /^E\s+(.+)$/.exec(prompt ?? '');
  if (m) return { key: 'E', text: m[1] };
  return { key: '', text: prompt ?? '' };
}

// scene: 'world' | 'gym'. w: 월드 상태(place, near, guide). 월드가 아니면 HUD 를 숨긴다.
// nav: 실제 동네를 걸을 때만 있는 이정표 모델(guide-model.js), 아니면 null. 있으면 안내 한 줄, 방향 화살표, 지도가 켜진다.
export function worldHudModel(w, scene) {
  const visible = scene === 'world';
  const door = visible && w.near ? splitPrompt(w.near.prompt) : null;
  const nav = visible && w.guide ? navModel(w.guide) : null;
  return {
    visible,
    place: PLACE_CHIP[w.place] ?? w.place,
    hint: nav ? MAP_HINT : WALK_HINT,
    door,
    nav,
    // 문 근처에서는 문 문구가 크게 나오고 걷기 안내는 작게 물러난다
    hintDim: !!door,
  };
}
