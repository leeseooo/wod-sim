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
  // 후속 박(STEP 21-3): 동작이 도는 동안 진행률(0..1) 위에서 치는 박. 창 반폭은 시간(초)으로 정하고, 단위의 actSec 으로
  // 진행률로 바꾼다(온전하고 가벼울 때). 동작이 빠른 운동도 창이 시간으로는 비슷하게 후하다.
  follow: {
    perfectSec: 0.075, // TUNE
    goodSec: 0.15, // TUNE
  },
  // 숙련(0..1)이 창을 넓히는 비율. 숙련 1 이면 창이 이만큼 넓다
  skillWiden: 0.12, // TUNE
  // 콤보(perfect 나 good 이 이어진 수)가 주는 속도 보너스. 배율 = 1 + min(max + skillMax * 숙련, step * 콤보)
  combo: {
    step: 0.004, // TUNE: 콤보 하나당
    max: 0.05, // TUNE: 숙련 0 의 상한(12 콤보에서 닿는다)
    skillMax: 0.03, // TUNE: 숙련 1 이면 상한이 이만큼 더 높다
  },
};

// 단위마다: beatSec 막대가 가득 차는 시간(힘이 온전할 때. 지치면 speedMul 로 길어진다), loadSens 무게 영향(0 이면 무게와 무관),
// actSec 동작 전체(진행률 0..1)가 걸리는 시간(초, 힘이 온전하고 가벼울 때), patterns 후속 박의 자리(동작 진행률 0..1). 반복마다 번갈아 쓴다(nth % 길이). 첫 박은 막대(시간)이고 그 뒤에 이 박들이 온다.
// track 은 코어 상태에서 동작 진행률을 읽는 법: { 단계: [시작, 끝, 읽을 값('progress' | 'pos')] }. 적히지 않은 단계는 앞 값을 유지한다.
export const BEAT_UNITS = {
  // 들어 올리기: 무릎을 지나는 박과 락아웃 박(한 렙에 3박), 가끔 빠른 4박
  lift: {
    ex: 'deadlift',
    beatSec: 0.8,
    actSec: 1.1,
    loadSens: 1,
    patterns: [[0.5, 0.92], [0.34, 0.64, 0.94]],
    track: { lift: [0, 1, 'progress'], lockout: [1, 1, 'progress'] },
  },
  // 내리기: 손 짚기(0.31), 뻗기(0.62), 가슴(1) 순이고 가슴이 닿는 박 하나
  down: {
    ex: 'burpee',
    beatSec: 0.7,
    actSec: 0.8,
    loadSens: 0,
    patterns: [[0.9]],
    track: {
      squat: [0, 0.31, 'progress'],
      plank: [0.31, 0.62, 'progress'],
      chest: [0.62, 1, 'progress'],
    },
  },
  // 점프: 오르는 동안이 0.4 초라 후속 박이 없다(점프 자체가 한 박이다). 버피 한 번은 내리기, 가슴, 점프의 세 박이다
  jump: {
    ex: 'burpee',
    beatSec: 0.65,
    actSec: 0.4,
    loadSens: 0,
    patterns: [[]],
    track: { jump: [0, 1, 'progress'] },
  },
  // 로잉: 드라이브 중간 박과 끝 박, 번갈아 박 하나만 있는 짧은 스트로크
  stroke: {
    ex: 'rowing',
    beatSec: 0.75,
    actSec: 0.9,
    loadSens: 0,
    patterns: [[0.46, 0.86], [0.62]],
    track: { drive: [0, 1, 'pos'], finish: [1, 1, 'pos'] },
  },
  // 스키에르그(STEP 25): 선 채로 두 손잡이를 내려 당긴다. 로잉보다 짧고 빠른 스트로크라 박이 촘촘하고, 당김 끝의 박 하나다
  pole: {
    ex: 'skierg',
    beatSec: 0.6,
    actSec: 0.55,
    loadSens: 0,
    patterns: [[0.72], [0.5, 0.9]],
    track: { drive: [0, 1, 'pos'], finish: [1, 1, 'pos'] },
  },
  // 월볼(STEP 25): 앉은 바닥 박과 던지는 박. 던지는 박의 판정이 공을 얼마나 세게 미는지(노렙 여부)를 정한다
  throw: {
    ex: 'wallball',
    beatSec: 0.75,
    actSec: 1.0,
    loadSens: 0,
    patterns: [[0.43, 0.86]],
    track: { squat: [0, 0.45, 'progress'], drive: [0.45, 1, 'progress'] },
  },
  // 스러스터(STEP 25): 앉은 바닥 박과 락아웃 박, 가끔 다리에서 팔로 넘어가는 박이 끼는 4박. 무게를 데드리프트보다 조금 덜 탄다
  thrust: {
    ex: 'thruster',
    beatSec: 0.85,
    actSec: 1.4,
    loadSens: 0.8,
    patterns: [[0.36, 0.93], [0.36, 0.66, 0.94]],
    track: {
      squat: [0, 0.36, 'progress'],
      drive: [0.36, 1, 'progress'],
      lockout: [1, 1, 'progress'],
    },
  },
};

// S 가 도는 운동(단위가 있는 운동)
export const BEAT_EXERCISES = [...new Set(Object.values(BEAT_UNITS).map((u) => u.ex))];
