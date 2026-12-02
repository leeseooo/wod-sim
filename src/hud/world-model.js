// 월드 HUD 모델: 월드 상태에서 화면에 띄울 글과 가림 조건을 정한다. 순수 함수만 있다(DOM 을 모른다).
// 문구는 한국어이고 가운뎃점과 줄표를 쓰지 않는다.

export const PLACE_CHIP = { home: '집', town: '동네' };
export const WALK_HINT = '방향키로 걷기';

// 문 문구("E 박스에 들어가기")를 키 글자와 설명으로 나눈다. 앞에 "E " 가 없으면 키 칸은 비운다.
export function splitPrompt(prompt) {
  const m = /^E\s+(.+)$/.exec(prompt ?? '');
  if (m) return { key: 'E', text: m[1] };
  return { key: '', text: prompt ?? '' };
}

// scene: 'world' | 'gym'. w: 월드 상태(place, near). 월드가 아니면 HUD 를 숨긴다.
export function worldHudModel(w, scene) {
  const visible = scene === 'world';
  const door = visible && w.near ? splitPrompt(w.near.prompt) : null;
  return {
    visible,
    place: PLACE_CHIP[w.place] ?? w.place,
    hint: WALK_HINT,
    door,
    // 문 근처에서는 문 문구가 크게 나오고 걷기 안내는 작게 물러난다
    hintDim: !!door,
  };
}
