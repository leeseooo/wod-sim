// 조작 S(스페이스 박자 맞추기)의 값. 순수 데이터다(DOM, 시계, Math.random 을 모른다).
//
// 새 운동을 S 로 돌리려면 이 표에 단위(unit) 한 줄을 더하고, core/rhythm.js 의 readyUnit 과 actionOver 가
// 그 운동의 코어 상태에서 「새 동작을 받을 수 있나」와 「동작이 끝났나」를 알려 주면 된다. 판정과 막대, 판정 글은 그대로 쓴다.

export const BEAT_TUNE = {
  center: 0.72, // TUNE: 완벽 구간의 가운데(막대 길이 대비 0..1)
  perfectHalf: 0.13, // TUNE: 완벽 구간 반폭(온전하고 가벼울 때)
  goodHalf: 0.26, // TUNE: 좋음 구간 반폭(온전하고 가벼울 때). 완벽 구간을 품는다
  restartSec: 0.25, // TUNE: 너무 일찍 눌렀을 때 막대가 다시 차기 전에 멈춰 있는 시간(연타 불이익은 이것뿐이다)
  // 누른 위치에 따른 속도와 힘의 배율. 실패는 없다(느려질 뿐이다)
  q: {
    perfect: 1.12, // TUNE: 완벽 구간
    goodEdge: 0.92, // TUNE: 좋음 구간의 바깥 끝(완벽 구간 쪽 끝은 1)
    late: 0.85, // TUNE: 좋음 구간 뒤에 눌렀을 때(그래도 동작은 나간다)
  },
  // 박 품질이 피로에 주는 영향. 배율 = 1 - fatigueSlope * (평균 q - 1). 완벽(1.12)은 덜 지치고 늦음(0.85)은 더 지친다.
  // 12분 WOD 는 체력이 속도를 맞춰 버려서, 이게 없으면 잘 맞추나 못 맞추나 점수가 비슷해진다.
  fatigueSlope: 3, // TUNE
  // 무게가 창을 줄이는 정도(1 이면 가장 무거울 때 창이 사라진다). 단위의 loadSens 가 곱해진다
  weightNarrow: 0.45, // TUNE
  minHalf: 0.03, // 창 반폭의 바닥(아무리 지치고 무거워도 이만큼은 남는다)
};

// 단위마다: beatSec 막대가 가득 차는 시간(힘이 온전할 때. 지치면 speedMul 로 길어진다), loadSens 무게 영향(0 이면 무게와 무관)
export const BEAT_UNITS = {
  lift: { ex: 'deadlift', beatSec: 0.8, loadSens: 1 },
  down: { ex: 'burpee', beatSec: 0.7, loadSens: 0 },
  jump: { ex: 'burpee', beatSec: 0.65, loadSens: 0 },
  stroke: { ex: 'rowing', beatSec: 0.75, loadSens: 0 },
};

// S 가 도는 운동(단위가 있는 운동)
export const BEAT_EXERCISES = [...new Set(Object.values(BEAT_UNITS).map((u) => u.ex))];
