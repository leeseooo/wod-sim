// 월드 HUD 모델: 월드 상태에서 화면에 띄울 글과 가림 조건을 정한다. 순수 함수만 있다(DOM 을 모른다).
// 문구는 한국어이고 가운뎃점과 줄표를 쓰지 않는다.

import { navModel } from './guide-model.js';
import { SKIP_CODE } from '../world/walk-skip.js';
import { dirRo, keyLabel, withRo } from '../core/hints.js';

export const PLACE_CHIP = { home: '집', town: '동네', box: '박스' };

// 걷기 안내 문구. 글자는 표기(mode)를 따른다: 키보드는 지금까지의 문구, 패드는 버튼 이름.
export const walkHint = (mode = 'keyboard') =>
  `${dirRo(mode)} 걷기, ${withRo(keyLabel('ShiftLeft', 'world', mode))} 뛰기`;
export const mapHint = (mode = 'keyboard') =>
  `${walkHint(mode)}, ${withRo(keyLabel('KeyN', 'world', mode))} 지도`;
export const skipHint = (mode = 'keyboard') =>
  `, ${withRo(keyLabel(SKIP_CODE, 'world', mode))} 건너뛰기`;
export const WALK_HINT = walkHint('keyboard');
export const MAP_HINT = mapHint('keyboard');

// 문 문구("E 박스에 들어가기")를 키 글자와 설명으로 나눈다. 앞에 "E " 가 없으면 키 칸은 비운다.
// 문구 안의 E 는 월드 장면의 E 키라서 패드 표기에서는 그 키를 보내는 버튼 이름으로 바뀐다.
export function splitPrompt(prompt, mode = 'keyboard') {
  const m = /^E\s+(.+)$/.exec(prompt ?? '');
  if (m) return { key: keyLabel('KeyE', 'world', mode), text: m[1] };
  return { key: '', text: prompt ?? '' };
}

// scene: 'world' | 'gym'. w: 월드 상태(place, near, guide). 월드가 아니면 HUD 를 숨긴다.
// nav: 실제 동네를 걸을 때만 있는 이정표 모델(guide-model.js), 아니면 null. 있으면 안내 한 줄, 방향 화살표, 지도가 켜진다.
// skip: 걷기 건너뛰기 계획(walk-skip.js 의 skipPlan 값) 또는 null. 있으면 단추와 안내 문구에 건너뛰기가 붙는다.
// day: 날짜 글(여러 줄 가능) 또는 빈 글. 월드가 보일 때 칩 아래에 뜬다.
// prompts: 스테이션 id 별로 안내 문구를 바꿔 끼운다(예: 대회 접수판은 지금 조건에 따라 문구가 다르다).
// mode: 안내 글자 표기('keyboard' 기본 | 'pad').
export function worldHudModel(w, scene, skip = null, day = '', prompts = {}, mode = 'keyboard') {
  const visible = scene === 'world';
  // 문이 먼저, 그다음 스테이션(옷장). 둘 다 같은 안내 칸에 뜬다.
  const spot = w.near ?? w.station ?? null;
  const door = visible && spot ? splitPrompt(prompts[spot.id] ?? spot.prompt, mode) : null;
  const nav = visible && w.guide ? navModel(w.guide) : null;
  // 문 앞에서는 건너뛰기를 숨긴다(문 안내와 자리가 겹치고 이미 문 앞이다)
  const canSkip = visible && !!skip && !door;
  return {
    visible,
    place: PLACE_CHIP[w.place] ?? w.place,
    day: visible ? day : '',
    hint: (nav ? mapHint(mode) : walkHint(mode)) + (canSkip ? skipHint(mode) : ''),
    skip: canSkip ? { key: keyLabel(SKIP_CODE, 'world', mode), text: skip.text } : null,
    door,
    nav,
    // 문 근처에서는 문 문구가 크게 나오고 걷기 안내는 작게 물러난다
    hintDim: !!door,
  };
}
