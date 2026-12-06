// 운동 목록(STEP 25). 순수 데이터다(DOM, 시계, Math.random 을 모른다).
// 새 운동은 여기에 한 줄, core/ 에 상태 기계 하나, data/beats.js 에 박 단위 하나, core/wod.js 의 CORES 에 한 줄을 더한다.
//
//   core     wod 상태에서 이 운동의 코어가 들어 있는 칸(w.dl, w.burpee, ...). 예전 칸 이름을 그대로 쓴다(개발 훅과 봇이 읽는다)
//   stamina  stamina.TUNE.load 의 키(부위별 피로)
//   meter    거리(m)로 세는 운동인가. 거리 운동은 rowMetersPerPoint(m)마다 1점이다
//   board    HUD 진행 표시와 화이트보드의 영문 이름
//   name     한국어 이름(시작 화면 설명, 연습 패널, 결과 카드)
//   barbell  바벨을 쓰는가(무게가 속도와 피로에 들어간다)

export const EXERCISES = Object.freeze({
  deadlift: Object.freeze({
    core: 'dl',
    stamina: 'deadlift',
    meter: false,
    board: 'DEADLIFT',
    barbell: true,
    name: '데드리프트',
  }),
  burpee: Object.freeze({
    core: 'burpee',
    stamina: 'burpee',
    meter: false,
    board: 'BURPEE',
    barbell: false,
    name: '버피',
  }),
  rowing: Object.freeze({
    core: 'row',
    stamina: 'row',
    meter: true,
    board: 'ROW',
    barbell: false,
    name: '로잉',
  }),
  skierg: Object.freeze({
    core: 'ski',
    stamina: 'ski',
    meter: true,
    board: 'SKI',
    barbell: false,
    name: '스키에르그',
  }),
  wallball: Object.freeze({
    core: 'wb',
    stamina: 'wallball',
    meter: false,
    board: 'WALL BALL',
    barbell: false,
    name: '월볼',
  }),
  thruster: Object.freeze({
    core: 'th',
    stamina: 'thruster',
    meter: false,
    board: 'THRUSTER',
    barbell: true,
    name: '스러스터',
  }),
});

// 월볼 공 무게(lb). 표준 남 20, 여 14. 화면 글에만 쓰고 속도와 피로는 운동 코어가 정한다
export const WALLBALL_LB = Object.freeze({ male: 20, female: 14 });

export const EXERCISE_IDS = Object.freeze(Object.keys(EXERCISES));
// STEP 25 에 더한 운동(연습 패널과 검수 WOD 가 쓴다)
export const NEW_EXERCISES = Object.freeze(['skierg', 'wallball', 'thruster']);

export const isExerciseId = (ex) =>
  typeof ex === 'string' && Object.prototype.hasOwnProperty.call(EXERCISES, ex);
export const isMeterEx = (ex) => !!EXERCISES[ex]?.meter;
export const isBarbellEx = (ex) => !!EXERCISES[ex]?.barbell;
export const exNameOf = (ex) => EXERCISES[ex]?.name ?? ex;
export const exBoardOf = (ex) => EXERCISES[ex]?.board ?? String(ex).toUpperCase();
