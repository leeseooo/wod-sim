// 조작 후보 A-2(버티기 이벤트). 지금은 자리만 있다(스페이스 그대로 통과).
//
// A 계열 변형 계층의 규칙(A-1 과 같다):
//   - 스페이스(raw)는 여전히 당김 신호다. 동작이 끊기지 않는 것이 A 의 장점이므로 계층은 동작을 멈추지 않는다.
//   - 코어는 이 계층을 모른다. 계층은 limits(속도, 힘), 출력 배율(powerMul), 피로 배율(fatigueMul)만 바꾼다.
//   - 시계, DOM, Math.random 을 모른다. 시간은 dt 로만 받는다.
// input: { raw: 스페이스, keys: 이번 걸음에 새로 눌린 키 코드 배열, held: 지금 누르고 있는 키 코드 배열,
//          st: 체력 상태(W, fatigue 4부위, depleted. 읽기만 한다), practice: 연습 중인가(연습은 체력이 늘 가득이다) }
//   keys 와 held 에 들어오는 키는 main.js 의 ASSIST_KEYS 에 있는 것뿐이다(방향키, KeyG, KeyH).
// 돌려주는 값: { signal, limits, powerMul, fatigueMul, events, extra }
//   events: HUD 와 소리가 읽는 사건 이름 배열(코어 사건처럼 세지 않는다)
//   extra:  코어 사건처럼 세는 것('noRep' 등). 점수와 피로에 들어간다.

export function createA2() {
  return {};
}

export function stepA2(s, ex, core, input, lim, dt) {
  void s;
  void ex;
  void core;
  void dt;
  return { signal: !!input.raw, limits: lim, powerMul: 1, fatigueMul: 1, events: [], extra: [] };
}
