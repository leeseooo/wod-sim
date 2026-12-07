// WOD 정의 데이터. 판이 시작될 때 코어에 주입하고, 판이 도는 동안은 바뀌지 않는다.
// 새 WOD 는 여기에 한 항목을 더하면 된다(운동 목록은 data/exercises.js).
//
//   version     점수 규칙이나 목표를 바꾸면 올린다(훈련일지에 같이 남아 옛 기록과 구분한다)
//   type        'amrap' 시간 안에 최대한 많이 | 'fortime' 정해진 라운드를 가장 빨리
//   timeCapSec  시간 제한(초). fortime 에서는 이 안에 못 끝내면 CAP 으로 기록한다
//   rounds      fortime 의 라운드 수(amrap 은 쓰지 않는다)
//   movements   한 라운드의 순서. target 은 렙 운동은 회, 거리 운동(rowing, skierg)은 m
//   rowMetersPerPoint  거리 운동 몇 m 에 1점인가(이름은 예전 그대로다. 스키에르그도 같은 값을 쓴다)
//
// STEP 26 에 더한 것(없으면 예전 판과 같다):
//   type 'emom'  1분(intervalSec)마다 movements 를 다 하고 남은 시간은 쉰다. rounds 는 구간 수, timeCapSec 은 rounds x intervalSec
//   movements[].targets  라운드마다 다른 목표(예: [9, 6, 3]). 마지막 값이 그 뒤 라운드에도 쓰인다
//   movements[].grow     AMRAP 에서 라운드마다 목표가 이만큼 는다(처음은 target)
//   maxScale     이 판이 받는 가장 큰 시간 압축 배속(없으면 제한 없음). 짧은 판은 더 빨리 돌리면 할 일이 없어진다
//   rewardSec    보상의 고정 몫(기본, 라운드, 기술 점수, 최소)을 이 길이(초) / 720 만큼만 준다(짧은 판 반복 악용 막기)
//   pointsPerMin 이 판에서 사람 봇이 실제 1분에 내는 점수(봇 실측). 12분 AMRAP 보다 빠르게 점수가 쌓이는 판은
//                보상의 점수 몫을 REWARD_REF_PPM / pointsPerMin 만큼만 준다. 두 칸 모두 그 WOD 를 처음 하는 판에는 쓰지 않는다
// 화면 표시용(규칙에는 안 쓴다):
//   tier     'intro' 입문 | 'normal' 일반 | 'challenge' 도전 | 'full' 정식 길이(예전 판)
//   purpose  이 판의 목적 한 마디, goal 전문 용어 없는 목표, needs 필요한 능력
//   playSec  1배속에서 예상 실제 플레이 시간 [짧게, 길게](초). 봇 실측으로 정했다(docs/baselines.md v2)
//   recScale 추천 배속, realMin 줄이기 전 원래 운동 길이(분)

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
    // 화면 표시용(STEP 26). 규칙에는 안 쓴다
    tier: 'full',
    purpose: '12분 도전',
    goal: '12분 동안 세 운동을 돌며 최대한 많이 해요',
    needs: '체력과 박자',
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
    // 화면 표시용(STEP 26). 규칙에는 안 쓴다
    tier: 'full',
    purpose: '짧은 AMRAP',
    goal: '5분 동안 세 운동을 돌며 최대한 많이 해요',
    needs: '박자',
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
    // 화면 표시용(STEP 26). 규칙에는 안 쓴다
    tier: 'full',
    purpose: '포 타임 맛보기',
    goal: '세 운동을 3번 돌고 끝내요. 빨리 끝낼수록 좋아요',
    needs: '속도',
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
    // 화면 표시용(STEP 26). 규칙에는 안 쓴다
    tier: 'full',
    purpose: '빠른 페이스',
    goal: '8분 동안 세 운동을 빠르게 돌며 최대한 많이 해요',
    needs: '속도와 체력',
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
    // 화면 표시용(STEP 26). 규칙에는 안 쓴다
    tier: 'full',
    purpose: '긴 포 타임',
    goal: '세 운동을 5번 돌고 끝내요. 15분 안에 끝내야 해요',
    needs: '지구력',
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
    // 화면 표시용(STEP 26). 규칙에는 안 쓴다
    tier: 'full',
    purpose: '한 번에 몰아 하기',
    goal: '큰 횟수를 순서대로 한 번에 끝내요',
    needs: '지구력',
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
    // STEP 26: 짧은 판이라 두 번째 판부터 보상을 길이에 맞춘다(처음 하는 판은 예전 그대로). 봇 실측 docs/baselines.md v2
    rewardSec: 32,
    pointsPerMin: 19.4,
    // 화면 표시용(STEP 26). 규칙에는 안 쓴다
    tier: 'intro',
    purpose: '세 운동 맛보기',
    goal: '세 운동을 한 번씩 해 보면 끝나요',
    needs: '박자 맞추기',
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
    // STEP 26: 짧은 판이라 두 번째 판부터 보상을 길이에 맞춘다(처음 하는 판은 예전 그대로). 봇 실측 docs/baselines.md v2
    rewardSec: 122,
    pointsPerMin: 19.5,
    // 화면 표시용(STEP 26). 규칙에는 안 쓴다
    tier: 'normal',
    purpose: '새 운동 맛보기',
    goal: '월볼, 스러스터, 스키에르그를 두 번씩 돌아요',
    needs: '운동마다 다른 박자',
  }),

  // ---------- STEP 26: 짧은 판 8개(입문 3, 일반 3, 도전 2) ----------
  // 기존 판의 길이, 목표, 순서는 그대로 두고 맨 뒤에 더한다(W 로 돌리면 첫 WOD, 새 운동 맛보기 다음에 나온다).
  // 판마다 목적이 다르다. playSec 은 1배속 사람 봇(human)과 늦음 봇(late)의 실제 시간으로 정했다(scripts/wod-variety-compare.mjs).

  // 입문 1: 운동 하나만 박자에 맞춰 12번. 끝이 정해져 있어 실패 부담이 없다
  tap12: Object.freeze({
    id: 'tap12',
    version: 1,
    name: '박자 첫걸음',
    short: '박자 첫걸음',
    type: 'fortime',
    timeCapSec: 120,
    rounds: 1,
    rowMetersPerPoint: 10,
    movements: Object.freeze([Object.freeze({ ex: 'deadlift', target: 12 })]),
    tier: 'intro',
    purpose: '조작 익히기',
    goal: '박자에 맞춰 누르는 법만 익혀요. 데드리프트 12번을 하면 끝나요',
    needs: '박자 맞추기',
    playSec: Object.freeze([39, 45]),
    recScale: 1,
    realMin: 2,
    maxScale: 5,
    rewardSec: 35,
    pointsPerMin: 18.5,
  }),
  // 입문 2: 45초 동안 월볼 하나만. 박을 놓치지 않고 이어 갈수록 많이 한다
  combo45: Object.freeze({
    id: 'combo45',
    version: 1,
    name: '45초 콤보',
    short: '45초 콤보',
    type: 'amrap',
    timeCapSec: 45,
    rowMetersPerPoint: 10,
    movements: Object.freeze([Object.freeze({ ex: 'wallball', target: 10 })]),
    tier: 'intro',
    purpose: '콤보 유지',
    goal: '45초 동안 월볼을 끊기지 않게 이어 던져요. 박을 놓치지 않을수록 많이 해요',
    needs: '박자 이어 가기',
    playSec: Object.freeze([45, 45]),
    recScale: 1,
    realMin: 3,
    maxScale: 5,
    rewardSec: 45,
    pointsPerMin: 21.3,
  }),
  // 입문 3: 두 운동을 두 번 오간다. 운동이 바뀔 때 누르는 법이 달라지는 것을 익힌다
  switch2: Object.freeze({
    id: 'switch2',
    version: 1,
    name: '운동 바꾸기',
    short: '운동 바꾸기',
    type: 'fortime',
    timeCapSec: 150,
    rounds: 2,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'burpee', target: 3 }),
      Object.freeze({ ex: 'skierg', target: 50 }),
    ]),
    tier: 'intro',
    purpose: '운동 바꾸기 익히기',
    goal: '버피와 스키에르그를 두 번씩 번갈아 해요. 운동이 바뀌면 누르는 법도 바뀌어요',
    needs: '운동마다 다른 박자',
    playSec: Object.freeze([50, 60]),
    recScale: 1,
    realMin: 6,
    maxScale: 5,
    rewardSec: 49,
    pointsPerMin: 19.2,
  }),
  // 일반 1: 1분마다 정해진 만큼 하고 남은 시간은 쉰다. 서두를 필요는 없지만 매분 시간 안에 끝내야 한다
  emom3: Object.freeze({
    id: 'emom3',
    version: 1,
    name: '1분마다 3번',
    short: '1분마다 3번',
    type: 'emom',
    intervalSec: 60,
    rounds: 3,
    timeCapSec: 180,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'deadlift', target: 6 }),
      Object.freeze({ ex: 'burpee', target: 4 }),
    ]),
    tier: 'normal',
    purpose: '꾸준한 페이스 유지',
    goal: '1분마다 데드리프트 6번과 버피 4번을 하고 남은 시간은 쉬어요. 3분 동안 세 번 모두 1분 안에 끝내면 성공',
    needs: '일정한 속도',
    // 마지막 1분도 다 쉬고 3분에 끝난다(STEP 26-1). 봇 다섯 모두 180초
    playSec: Object.freeze([180, 180]),
    recScale: 1,
    realMin: 10,
    // 1분마다 하고 쉬는 박자가 이 판의 뜻이라 줄이지 않는다(5배면 1분이 실제 12초라 사람 봇도 한 구간을 놓친다)
    maxScale: 1,
    // 둘 다 봇 실측이다. 마지막 1분도 쉬고 180초에 끝나게 되어(STEP 26-1) 다시 쟀다(예전 154초, 1분당 11.4점)
    rewardSec: 180,
    pointsPerMin: 10,
  }),
  // 일반 2: 무거운 바벨을 적게. 라운드마다 횟수가 준다
  heavy3: Object.freeze({
    id: 'heavy3',
    version: 1,
    name: '무거운 바벨 3라운드',
    short: '무거운 바벨',
    type: 'fortime',
    timeCapSec: 240,
    rounds: 3,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'deadlift', target: 5, targets: Object.freeze([5, 4, 3]) }),
      Object.freeze({ ex: 'thruster', target: 4, targets: Object.freeze([4, 3, 2]) }),
    ]),
    tier: 'normal',
    purpose: '중량 도전',
    goal: '무거운 바벨로 적은 횟수를 해요. 라운드마다 횟수가 줄어요. 시작 전에 무게를 올려 보세요',
    needs: '근력',
    playSec: Object.freeze([74, 92]),
    recScale: 1,
    realMin: 8,
    maxScale: 5,
    rewardSec: 68,
    pointsPerMin: 17.0,
  }),
  // 일반 3: 라운드마다 2번씩 는다. 앞에서 서두르면 뒤에서 지친다
  ladder3: Object.freeze({
    id: 'ladder3',
    version: 1,
    name: '늘어나는 3분',
    short: '늘어나는 3분',
    type: 'amrap',
    timeCapSec: 180,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'wallball', target: 4, grow: 2 }),
      Object.freeze({ ex: 'burpee', target: 2, grow: 2 }),
    ]),
    tier: 'normal',
    purpose: '체력 관리',
    goal: '3분 동안 월볼과 버피를 돌아요. 라운드마다 2번씩 늘어나니 처음부터 서두르지 마세요',
    needs: '힘 나눠 쓰기',
    playSec: Object.freeze([180, 180]),
    recScale: 1,
    realMin: 10,
    maxScale: 5,
    rewardSec: 180,
    pointsPerMin: 15.7,
  }),
  // 도전 1: 정해진 양을 가장 빨리. 9-7-5 로 라운드마다 준다
  fast975: Object.freeze({
    id: 'fast975',
    version: 1,
    name: '9-7-5 빨리 끝내기',
    short: '9-7-5',
    type: 'fortime',
    timeCapSec: 360,
    rounds: 3,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'thruster', target: 9, targets: Object.freeze([9, 7, 5]) }),
      Object.freeze({ ex: 'burpee', target: 9, targets: Object.freeze([9, 7, 5]) }),
    ]),
    tier: 'challenge',
    purpose: '빠른 완주',
    goal: '스러스터와 버피를 9번, 7번, 5번 하고 끝내요. 시간이 짧을수록 좋은 기록이에요',
    needs: '속도와 체력',
    playSec: Object.freeze([234, 308]),
    recScale: 1,
    realMin: 8,
    maxScale: 10,
    rewardSec: 222,
    pointsPerMin: 10.8,
  }),
  // 도전 2: 여섯 운동을 한 번씩 이어서. 운동마다 다른 박자를 끝까지 지킨다
  all6: Object.freeze({
    id: 'all6',
    version: 1,
    name: '여섯 운동 한 바퀴',
    short: '여섯 운동',
    type: 'fortime',
    timeCapSec: 420,
    rounds: 1,
    rowMetersPerPoint: 10,
    movements: Object.freeze([
      Object.freeze({ ex: 'deadlift', target: 10 }),
      Object.freeze({ ex: 'burpee', target: 8 }),
      Object.freeze({ ex: 'rowing', target: 150 }),
      Object.freeze({ ex: 'wallball', target: 10 }),
      Object.freeze({ ex: 'thruster', target: 8 }),
      Object.freeze({ ex: 'skierg', target: 150 }),
    ]),
    tier: 'challenge',
    purpose: '여섯 운동 이어 하기',
    goal: '여섯 운동을 한 번씩 차례로 해요. 운동마다 누르는 법이 달라요. 끝까지 가면 완주',
    needs: '모든 운동의 박자',
    playSec: Object.freeze([241, 282]),
    recScale: 1,
    realMin: 20,
    maxScale: 10,
    rewardSec: 206,
    pointsPerMin: 16.4,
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

// 라운드 round(0부터)에서 운동 하나의 목표(회, m). targets 가 있으면 그 라운드 값(넘치면 마지막 값), grow 가 있으면 라운드마다 는다.
export function targetAt(m, round = 0) {
  const r = Math.max(0, Math.floor(round) || 0);
  if (Array.isArray(m.targets) && m.targets.length) return m.targets[Math.min(r, m.targets.length - 1)];
  return m.target + (m.grow ?? 0) * r;
}

// 한 라운드의 점수(렙 + 거리 m / rowMetersPerPoint). round 를 안 주면 첫 라운드다(라운드마다 같은 판은 늘 같다).
export function roundPointsOf(def, round = 0) {
  return def.movements.reduce((sum, m) => {
    const t = targetAt(m, round);
    return sum + (isMeterEx(m.ex) ? t / def.rowMetersPerPoint : t);
  }, 0);
}

// 판 전체 점수(fortime 과 emom 만, amrap 은 끝이 없어 null)
export function totalPointsOf(def) {
  if (def.type !== 'fortime' && def.type !== 'emom') return null;
  let sum = 0;
  for (let r = 0; r < def.rounds; r += 1) sum += roundPointsOf(def, def.type === 'emom' ? 0 : r);
  return sum;
}

// 짧은 판 보상의 고정 몫 배율(STEP 26). rewardSec 이 없는 판(예전 판)은 1 이다.
export const REWARD_REF_SEC = 720;
export const rewardLenMulOf = (def) =>
  Number.isFinite(def?.rewardSec) ? Math.min(1, Math.max(0, def.rewardSec / REWARD_REF_SEC)) : 1;
// 점수 몫의 기준: 12분 AMRAP 에서 사람 봇이 1분에 내는 점수(docs/baselines.md v1.11 의 human 139.4 / 12분)
export const REWARD_REF_PPM = 11.6;
// 짧은 판 보상의 점수 몫 배율(STEP 26). 기준보다 빨리 점수가 쌓이는 판만 줄인다. pointsPerMin 이 없는 판은 1 이다.
export const rewardPointMulOf = (def) =>
  Number.isFinite(def?.pointsPerMin) && def.pointsPerMin > 0 ? Math.min(1, REWARD_REF_PPM / def.pointsPerMin) : 1;

// 이 판이 받는 시간 압축 배속. 고른 배속이 이 판의 한도(maxScale)를 넘으면 한도 안에서 가장 큰 배속으로 돈다.
export function scaleForWod(def, scale, scales = [1, 5, 10, 30]) {
  const max = def?.maxScale;
  if (!Number.isFinite(max) || scale <= max) return scale;
  return scales.filter((s) => s <= max).at(-1) ?? 1;
}
