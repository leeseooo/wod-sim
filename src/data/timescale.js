// 시간 압축 설정(STEP 21-2). 값만 둔다. 계산은 core/timescale.js.
//
// 시간 압축은 판의 시계를 N 배 빠르게 돌리고, 사람이 하는 동작은 그대로 두는 규칙이다.
//   - 시계, 회복, 이동은 게임 시간(실제 시간 x N)으로 간다.
//   - 동작 애니메이션, 입력 판정(막대, 방향키 타이밍)은 실제 시간 그대로다.
//   - 렙 하나(스트로크 하나)가 N 번 한 것으로 센다(점수, 피로).
// 그래서 12분 WOD 가 N 배속에서는 12분 / N 에 끝난다.

export const TIME_SCALES = Object.freeze([1, 5, 10, 30]); // 1 은 기존 실시간 판

export const TIME_SCALE_TUNE = Object.freeze({
  rowMinPhysM: 10, // TUNE: 로잉 한 판에서 실제로 젓는 거리의 바닥(m). 이보다 짧으면 스트로크가 한두 번뿐이다
  // TUNE: 압축 판의 보상 배율(원과 경험치). 실시간 판은 1 이다. 값은 docs/baselines.md v1.2 의 봇 실측으로 정했다.
  reward: Object.freeze({ 1: 1, 5: 0.25, 10: 0.12, 30: 0.07 }),
});
