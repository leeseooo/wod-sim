// WOD 정의 데이터. 판이 시작될 때 코어에 주입하고, 판이 도는 동안은 바뀌지 않는다.
// 새 WOD 는 여기에 한 항목을 더하면 된다(운동 목록은 data/exercises.js).
//
//   version     점수 규칙이나 목표를 바꾸면 올린다(훈련일지에 같이 남아 옛 기록과 구분한다)
//   type        'amrap' 시간 안에 최대한 많이 | 'fortime' 정해진 라운드를 가장 빨리
//   timeCapSec  시간 제한(초). fortime 에서는 이 안에 못 끝내면 CAP 으로 기록한다
//   rounds      fortime 의 라운드 수(amrap 은 쓰지 않는다)
//   movements   한 라운드의 순서. target 은 렙 운동은 회, 거리 운동(rowing, skierg)은 m
//   rowMetersPerPoint  거리 운동 몇 m 에 1점인가(이름은 예전 그대로다. 스키에르그도 같은 값을 쓴다)

import { isMeterEx } from './exercises.js';

export const DEFAULT_WOD_ID = 'amrap12';
// 처음 하는 사람의 첫 WOD(STEP 21-3). 1라운드를 채우면 끝나는 짧은 판이다.
export const FIRST_WOD_ID = 'first1';

export const WODS = Object.freeze({
  // 기존 판. 점수와 순서를 회귀 기준으로 삼는다(바꾸지 않는다)
  amrap12: Object.freeze({
    id: 'amrap12',
    version: 1,
    name: '12분 AMRAP',
    short: '12분 AMRAP',
    type: 'amrap',
    timeCapSec: 720,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'deadlift', target: 10 }),
      Object.freeze({ ex: 'burpee', target: 10 }),
      Object.freeze({ ex: 'rowing', target: 200 }),
    ]),
  }),
  // 입문용 짧은 판: 한 라운드가 절반이고 5분이다
  intro5: Object.freeze({
    id: 'intro5',
    version: 1,
    name: '입문 5분 AMRAP',
    short: '입문 5분',
    type: 'amrap',
    timeCapSec: 300,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'deadlift', target: 5 }),
      Object.freeze({ ex: 'burpee', target: 5 }),
      Object.freeze({ ex: 'rowing', target: 100 }),
    ]),
  }),
  // 완주 시간으로 겨루는 판: 3라운드, 10분 안에 끝내야 한다
  fortime3: Object.freeze({
    id: 'fortime3',
    version: 1,
    name: '3라운드 포 타임',
    short: '3라운드 포 타임',
    type: 'fortime',
    timeCapSec: 600,
    rounds: 3,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'deadlift', target: 5 }),
      Object.freeze({ ex: 'burpee', target: 5 }),
      Object.freeze({ ex: 'rowing', target: 100 }),
    ]),
  }),
  // 짧고 빠른 판: 8분, 한 라운드는 5분판보다 조금 크다
  sprint8: Object.freeze({
    id: 'sprint8',
    version: 1,
    name: '스프린트 8분 AMRAP',
    short: '스프린트 8분',
    type: 'amrap',
    timeCapSec: 480,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'deadlift', target: 8 }),
      Object.freeze({ ex: 'burpee', target: 8 }),
      Object.freeze({ ex: 'rowing', target: 150 }),
    ]),
  }),
  // 오래 가는 포 타임: 5라운드, 15분 안에 끝내야 한다
  fortime5: Object.freeze({
    id: 'fortime5',
    version: 1,
    name: '5라운드 포 타임',
    short: '5라운드 포 타임',
    type: 'fortime',
    timeCapSec: 900,
    rounds: 5,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'deadlift', target: 5 }),
      Object.freeze({ ex: 'burpee', target: 5 }),
      Object.freeze({ ex: 'rowing', target: 100 }),
    ]),
  }),
  // 한 번에 몰아 하는 판(칩퍼): 한 라운드에 큰 목표를 순서대로 끝낸다
  chipper: Object.freeze({
    id: 'chipper',
    version: 1,
    name: '칩퍼 포 타임',
    short: '칩퍼',
    type: 'fortime',
    timeCapSec: 720,
    rounds: 1,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'deadlift', target: 20 }),
      Object.freeze({ ex: 'burpee', target: 20 }),
      Object.freeze({ ex: 'rowing', target: 400 }),
    ]),
  }),
  // 첫 WOD: 세 운동을 한 번씩 맛보는 1라운드 완수형. 30~60초면 끝나고 시간 제한이 넉넉해 실패 부담이 없다.
  // 기존 AMRAP 들은 이후 훈련 콘텐츠로 그대로 남는다.
  first1: Object.freeze({
    id: 'first1',
    version: 1,
    name: '첫 WOD',
    short: '첫 WOD',
    type: 'fortime',
    timeCapSec: 180,
    rounds: 1,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'deadlift', target: 3 }),
      Object.freeze({ ex: 'burpee', target: 3 }),
      Object.freeze({ ex: 'rowing', target: 50 }),
    ]),
  }),
  // 새 운동 맛보기(STEP 25): 월볼, 스러스터, 스키에르그를 2라운드 돈다. 새 운동 사이의 전환과 라운드 전환을 함께 본다.
  // 기존 판의 점수와 순서는 건드리지 않고 맨 뒤에 더한다.
  mix2: Object.freeze({
    id: 'mix2',
    version: 1,
    name: '새 운동 맛보기',
    short: '새 운동 맛보기',
    type: 'fortime',
    timeCapSec: 480,
    rounds: 2,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'wallball', target: 6 }),
      Object.freeze({ ex: 'thruster', target: 5 }),
      Object.freeze({ ex: 'skierg', target: 100 }),
    ]),
  }),
});

export const WOD_IDS = Object.freeze(Object.keys(WODS));

// 알 수 없는 id 는 기본 WOD 로 돌린다(저장된 값이 낡았을 때 죽지 않게)
export function getWod(id) {
  return WODS[id] ?? WODS[DEFAULT_WOD_ID];
}

export function isWodId(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(WODS, id);
}

// 다음 WOD id(키로 돌려 가며 고를 때)
export function nextWodId(id) {
  const i = WOD_IDS.indexOf(id);
  return WOD_IDS[(i + 1) % WOD_IDS.length];
}

// 한 라운드의 점수(렙 + 거리 m / rowMetersPerPoint)
export function roundPointsOf(def) {
  return def.movements.reduce(
    (sum, m) => sum + (isMeterEx(m.ex) ? m.target / def.rowMetersPerPoint : m.target),
    0,
  );
}

// 판 전체 점수(fortime 만, amrap 은 끝이 없어 null)
export function totalPointsOf(def) {
  return def.type === 'fortime' ? roundPointsOf(def) * def.rounds : null;
}
