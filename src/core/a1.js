// 조작 후보 A-1(페이스 다이얼). 지금은 자리만 있다(스페이스 그대로 통과).
// 계층 규칙은 a2.js 머리말과 같다.

export function createA1() {
  return {};
}

// input: { raw, keys, held } / 돌려주는 값: { signal, limits, powerMul, fatigueMul, events, extra }
export function stepA1(s, ex, core, input, lim, dt) {
  void s;
  void ex;
  void core;
  void dt;
  return { signal: !!input.raw, limits: lim, powerMul: 1, fatigueMul: 1, events: [], extra: [] };
}
