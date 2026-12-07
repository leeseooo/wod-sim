// WOD 엔진: 정의(data/wods.js)대로 운동들을 한 라운드로 돌린다. 기본은 12분 AMRAP(데드리프트 10, 버피 10, 로잉 200m).
// 운동은 data/exercises.js 의 여섯 가지다(STEP 25 에 스키에르그, 월볼, 스러스터를 더했다). 운동마다 코어 하나가 CORES 에 있다.
// AMRAP 은 시간 끝까지 라운드를 반복하고, 포 타임은 정해진 라운드를 끝내면 완주로 끝난다.
// EMOM(STEP 26)은 구간(intervalSec)마다 운동을 다 하고 남은 시간은 쉰다. 시간 안에 못 끝낸 구간은 미달로 센다.
// 라운드마다 목표가 다른 판(targets, grow)은 data/wods.js 의 targetAt 이 그 라운드의 목표를 준다.
// DOM, 시계, Math.random 을 모른다. 바깥 틀이 dt 만 넣는다.
//
// 쓰는 순서: w = createWod() -> startWod(w) -> 매 걸음 stepWod(w, raw, dt)
//   raw 는 스페이스를 누르고 있는지(boolean). 조작은 S(스페이스 박자 맞추기) 하나다(STEP 21-4).
//   beat.js 가 박 판정을 코어 입력(press/pull)으로 바꿔 준다.
// 체력(stamina.js)은 이 엔진이 소유한다. 매 걸음 limits() 를 코어에 넘기고, 코어가 내는 power 를 spend 에 넘긴다.
//
// 점수: 완료한 횟수의 합. 렙 운동은 1회 1점, 거리 운동(로잉, 스키에르그)은 rowMetersPerPoint(m)마다 1점. noRep 은 점수에 안 든다.
// 기록 표기는 "라운드 + 그 라운드에서 모은 점수"(예: "3 + 14").

import { createClock, tickClock } from './clock.js';
import { DEFAULT_WOD_ID, getWod, roundPointsOf, scaleForWod, targetAt, totalPointsOf } from '../data/wods.js';
import { createDeadlift, stepDeadlift } from './deadlift.js';
import { createBurpee, stepBurpee } from './burpee.js';
import { createRowing, stepRowing } from './rowing.js';
import { createSki, stepSki } from './ski.js';
import { createWallball, stepWallball } from './wallball.js';
import { createThruster, stepThruster } from './thruster.js';
import { EXERCISES, EXERCISE_IDS, isExerciseId, isMeterEx } from '../data/exercises.js';
import {
  addFatigue,
  createStamina,
  limits as staminaLimits,
  restStep,
  spend,
  TUNE as STAMINA_TUNE,
} from './stamina.js';
import { effectsOf, MAX_STAT, sanitizeAthlete } from './athlete.js';
import { applyCondition, sanitizeCondition } from './day.js';
import { createBeat, stepBeat, takeFatigueMul } from './beat.js';
import { BEAT_EXERCISES } from '../data/beats.js';
import { repPlan, repWeightAt, rowPlan, sanitizeTimeScale } from './timescale.js';
import { TIME_SCALES } from '../data/timescale.js';

export const TUNE = {
  // 기본 WOD(amrap12)의 값. 실제 판은 w.def(data/wods.js)를 읽는다. 연습과 기존 테스트가 기본값을 본다.
  timeCapSec: 720, // 12분
  order: ['deadlift', 'burpee', 'rowing'],
  // 운동별 기본 목표(회 또는 m). 앞의 셋은 기본 WOD 의 값이고, 뒤의 셋(STEP 25)은 연습에서 쓰는 값이다
  target: { deadlift: 10, burpee: 10, rowing: 200, skierg: 200, wallball: 10, thruster: 10 },
  transitionSec: 0.8, // TUNE: 운동 사이 이동 시간(시계는 간다)
  walkPower: 140, // TUNE: 이동 중 내는 출력(W). CP 보다 약하면 W 가 조금 찬다
  powerMul: 1, // TUNE: 코어가 내는 출력에 곱해 W 에서 빼는 배율(크면 더 빨리 지친다)
  restPower: 100, // TUNE: 코어가 내는 출력이 이 이하면 쉬는 걸음으로 본다(부위 피로도 풀린다)
  loadRel: 0.5, // TUNE: 데드리프트 상대 중량(코어 loadRel)
  rowMetersPerPoint: 10, // TUNE: 거리 운동 몇 m 에 1점인가
  // 반복(스트로크) 한 번의 피로에 쓰는 rel(선택 중량 대 능력). stamina.addFatigue 로 넘긴다
  rel: { deadlift: 0.6, burpee: 0.35, rowing: 0.35, skierg: 0.35, wallball: 0.4, thruster: 0.6 }, // TUNE
  // 바벨 운동(데드리프트, 스러스터)의 rel 은 loadRel 에 따라 움직인다: rel = rel[운동] + (loadRel - loadRel 기본값) * relPerLoad.
  // loadRel 0.5(기본 135 lb)에서 기존 값 0.6 과 같고, 0 이면 0.2, 1 이면 1.0 이다.
  relPerLoad: 0.8, // TUNE
  relMin: 0.05, // 피로 rel 의 바닥(0 이면 아예 안 지친다)
};

const clamp01 = (x) => Math.min(1, Math.max(0, x));

// 상대 중량으로 쓸 수 있는 값으로 고친다. 숫자가 아니면 기본값, 범위 밖은 끝값.
export function sanitizeLoadRel(x) {
  return typeof x === 'number' && Number.isFinite(x) ? clamp01(x) : TUNE.loadRel;
}

// 반복 한 번의 피로 rel. 바벨 운동(데드리프트, 스러스터)만 중량을 따라가고 나머지 운동은 고정이다.
// 중량 효과는 속도(deadlift.js, thruster.js)와 피로(여기) 두 곳에만 들어가고, 한 곳에서 두 번 세지 않는다.
export function fatigueRelOf(ex, loadRel = TUNE.loadRel) {
  if (!EXERCISES[ex]?.barbell) return TUNE.rel[ex];
  const rel = TUNE.rel[ex] + (sanitizeLoadRel(loadRel) - TUNE.loadRel) * TUNE.relPerLoad;
  return Math.max(TUNE.relMin, rel);
}

// 한 라운드의 점수(데드리프트 + 버피 + 로잉)
export const ROUND_POINTS =
  TUNE.target.deadlift + TUNE.target.burpee + TUNE.target.rowing / TUNE.rowMetersPerPoint;

// 목표를 정하는 라운드(0부터). 이동 중에는 막 끝낸 운동의 라운드이고, EMOM 은 구간마다 같아서 늘 0 이다.
// 포 타임은 완주 뒤에도 마지막 라운드를 넘지 않는다. 라운드마다 목표가 같은 판(예전 판)은 이 값과 상관없다.
function roundFor(w) {
  if (w.emom) return 0;
  const r = w.trans && Number.isFinite(w.trans.round) ? w.trans.round : w.round;
  return w.def.type === 'fortime' ? Math.min(r, w.def.rounds - 1) : r;
}

// 이 판에서 운동의 목표(회, m). 정의에 없는 운동(연습)은 기본값이다.
function targetOf(w, ex) {
  const m = w.def.movements.find((mv) => mv.ex === ex);
  return m ? targetAt(m, roundFor(w)) : TUNE.target[ex];
}

// 이 판의 운동 순서(정의에 있는 운동만)
function orderOf(w) {
  return w.def.movements.map((m) => m.ex);
}

// 기록 판이 실제로 도는 배속. 고른 배속(w.timeScale)이 이 판의 한도(def.maxScale)를 넘으면 한도 안에서 가장 큰 배속이다(STEP 26).
// 예전 판은 한도가 없어 고른 배속 그대로다. 보상, 일지, 결과 글이 이 값을 읽는다.
export const runTimeScale = (w) => scaleForWod(w.def, sanitizeTimeScale(w.timeScale), TIME_SCALES);
// 지금 이 판의 시간 배속. 점수가 걸린 판(run)만 압축하고, 연습과 자유 모드는 실제 시간 그대로다.
const scaleOf = (w) => (w.practice || w.free ? 1 : runTimeScale(w));
// 지금 이 판에 적용되는 시간 압축 배속(연습과 자유 모드는 늘 1). HUD 와 main.js 가 읽는다.
export const wodTimeScale = scaleOf;
const repPlanOf = (w, ex) => repPlan(targetOf(w, ex), scaleOf(w));
// 거리 운동의 압축 계획(timescale.rowPlan 은 이름만 로잉이고 거리 운동 모두에 쓴다)
const meterPlanOf = (w, ex) => rowPlan(targetOf(w, ex), scaleOf(w));
// 코어가 실제로 해야 하는 횟수와 거리(압축 판은 줄어든다)
const physTargetOf = (w, ex) => (isMeterEx(ex) ? meterPlanOf(w, ex).physM : repPlanOf(w, ex).phys);
// 코어 한 번(렙, 스트로크 한 번의 피로)이 센 무게. 1 배속은 1 이다.
const weightOf = (w, ex) => (isMeterEx(ex) ? meterPlanOf(w, ex).ratio : repPlanOf(w, ex).k);
// 이 운동의 코어(w.dl, w.burpee, w.row, w.ski, w.wb, w.th)
const coreOf = (w, ex) => w[EXERCISES[ex].core];
// 거리 운동으로 간 게임 거리(m). 실제 거리에 비율을 곱한다.
const meterGameM = (w, ex) => {
  const c = coreOf(w, ex);
  return c.done ? targetOf(w, ex) : c.distance * meterPlanOf(w, ex).ratio;
};
// 거리 운동마다 지금 코어에서 이미 센 점수의 칸과, 판 전체 거리를 쌓는 칸. 로잉은 예전 이름 그대로다
const METER = {
  rowing: { pts: 'rowPts', meters: 'rowMeters' },
  skierg: { pts: 'skiPts', meters: 'skiMeters' },
};

const LOG_CAP = 20000;

// 운동마다 코어를 만들고 한 걸음 돌리는 법. signal 은 조작 S 가 만든 누름(press/pull), lim 은 그 걸음의 limits 다.
const CORES = {
  deadlift: {
    make: (w) => createDeadlift({ loadRel: effLoadOf(w) }),
    step: (c, signal, lim, dt) => stepDeadlift(c, { pull: signal, fatigue: lim.level, limits: lim }, dt),
  },
  burpee: {
    make: () => createBurpee(),
    step: (c, signal, lim, dt) => stepBurpee(c, { press: signal, limits: lim }, dt),
  },
  rowing: {
    make: (w) => createRowing({ targetM: physTargetOf(w, 'rowing') }),
    step: (c, signal, lim, dt) => stepRowing(c, { pull: signal, limits: lim }, dt),
  },
  skierg: {
    make: (w) => createSki({ targetM: physTargetOf(w, 'skierg') }),
    step: (c, signal, lim, dt) => stepSki(c, { pull: signal, limits: lim }, dt),
  },
  wallball: {
    make: () => createWallball(),
    step: (c, signal, lim, dt) => stepWallball(c, { press: signal, limits: lim }, dt),
  },
  thruster: {
    make: (w) => createThruster({ loadRel: effLoadOf(w) }),
    step: (c, signal, lim, dt) => stepThruster(c, { press: signal, limits: lim }, dt),
  },
};

// 조작은 S 하나다. 일지와 결과에 남는 조작 이름이라 값으로 둔다(예전 저장에는 A, B, C, C2 가 남아 있다).
export const CONTROL_MODE = 'S';

export function createWod({
  loadRel = TUNE.loadRel,
  wodId = DEFAULT_WOD_ID,
  athlete = null,
  condition = 1,
  timeScale = 1,
} = {}) {
  loadRel = sanitizeLoadRel(loadRel);
  const def = getWod(wodId);
  const w = {
    def, // 이 판의 정의(data/wods.js). 판이 도는 동안 바뀌지 않는다
    mode: CONTROL_MODE, // 'S' 스페이스 박자 맞추기(core/beat.js)
    timeScale: sanitizeTimeScale(timeScale), // 시간 압축 배속(1, 5, 10, 30). 1 은 기존 실시간 판. 연습과 자유 모드는 늘 1 처럼 돈다(core/timescale.js)
    phase: 'ready', // ready(시작 대기) | run | done
    free: false, // 개발용: ready 에서도 운동만 자유롭게 돈다(시계만 간다, 체력과 점수 없음)
    practice: false, // 연습: 옆 패널에서 운동 하나를 골라 점수 없이 해 본다
    loadRel, // 바벨의 절대 상대 중량(포즈와 HUD 가 읽는다). 코어와 피로는 능력치를 뺀 effLoad 를 쓴다
    athlete: sanitizeAthlete(athlete), // 선수 능력치(판이 도는 동안 바뀌지 않는다)
    fx: effectsOf(athlete), // 능력치가 판에 주는 배율(core/athlete.js)
    condition: sanitizeCondition(condition), // 오늘의 컨디션 0.3..1(core/day.js). 시작 체력에 반영한다
    clock: createClock(def.timeCapSec),
    st: applyCondition(createStamina(), condition),
    lim: null,
    cmd: createBeat(), // 박 판정 상태(옛 이름 cmd)
    cmdBank: { perfect: 0, good: 0, bad: 0, miss: 0, wrong: 0, early: 0, idle: 0 }, // 이미 끝난 구간의 판정 합(운동이 바뀔 때 쌓는다)
    ex: 'deadlift', // 아래에서 정의의 첫 운동으로 바꾼다
    dl: null,
    burpee: null,
    row: null,
    ski: null, // 스키에르그(STEP 25)
    wb: null, // 월볼(STEP 25)
    th: null, // 스러스터(STEP 25)
    trans: null, // { left, next, round } 운동 사이 이동 중(round 는 막 끝낸 운동의 라운드)
    // EMOM 판의 구간 상태(STEP 26). 다른 판은 null 이다. interval 지금 구간(0부터), resting 이 구간을 끝내고 쉬는 중, misses 못 끝낸 구간 수
    emom: def.type === 'emom' ? { interval: 0, resting: false, misses: 0 } : null,
    rowPts: 0, // 지금 로잉에서 이미 센 점수
    skiPts: 0, // 지금 스키에르그에서 이미 센 점수
    round: 0, // 끝낸 라운드 수(EMOM 은 시간 안에 끝낸 구간 수)
    roundPoints: 0, // 지금 라운드에서 모은 점수
    points: 0, // 전체 점수
    reps: { deadlift: 0, burpee: 0, wallball: 0, thruster: 0 },
    rowMeters: 0, // 로잉으로 간 거리(m)
    skiMeters: 0, // 스키에르그로 간 거리(m)
    noReps: { deadlift: 0, burpee: 0, wallball: 0, thruster: 0 },
    noRepCount: 0,
    noRepStreak: 0, // 지금 운동에서 렙 없이 이어진 노렙 수(렙이 나거나 운동이 바뀌면 0). HUD 가 쉬라는 안내에 쓴다(STEP 25-1)
    noRepAt: -1, // 마지막 노렙이 난 판 시각(초, 게임 시간). 없으면 -1
    call: null, // 옆 사람이 외치는 소리: { id, kind: 'rep'|'last'|'noRep'|'meter', ex, n, target }(HUD 와 소리가 읽는다)
    callSeq: 0,
    strokes: 0,
    minW: 1, // 지나온 W 비율의 최소(밸런스 확인용)
    depletedSec: 0, // W 가 바닥나 있던 시간
    log: [],
    started: false,
    result: null, // 끝난 뒤 기록: { completed, timeSec }(포 타임 완주면 completed true)
  };
  // 개발 훅(setExercise, patchState)이 어느 운동이든 바로 만지도록 코어를 모두 만들어 둔다
  for (const ex of EXERCISE_IDS) freshCore(w, ex);
  // 첫 운동은 정의의 첫 운동이다(기존 WOD 는 모두 데드리프트로 시작해서 전과 같다. STEP 25 의 mix2 는 월볼)
  enterExercise(w, def.movements[0]?.ex ?? 'deadlift');
  return w;
}

function logEvent(w, type, extra = {}) {
  if (w.log.length < LOG_CAP) w.log.push({ t: w.clock.t, type, ...extra });
}

// 선수가 실제로 느끼는 중량: 근력이 늘수록 같은 바벨이 가벼워진다(능력치 0 이면 w.loadRel 그대로)
export const effLoadOf = (w) => w.loadRel * w.fx.loadMul;
// 선수의 숙련(0..1). 조작 S 의 창과 콤보 상한이 이만큼 후하다(STEP 21-3)
export const skillOf = (w) => (w.athlete?.skill ?? 0) / MAX_STAT;

function freshCore(w, ex) {
  w[EXERCISES[ex].core] = CORES[ex].make(w);
  if (METER[ex]) w[METER[ex].pts] = 0;
}

// 바벨 코어들이 지금 중량(effLoad)을 쓰게 한다
function syncLoad(w) {
  w.dl.loadRel = effLoadOf(w);
  w.th.loadRel = effLoadOf(w);
}

function enterExercise(w, ex) {
  w.ex = ex;
  w.noRepStreak = 0;
  w.noRepAt = -1;
  freshCore(w, ex);
  renewCommand(w);
}

// 개발용: 규칙(이동, 점수)을 거치지 않고 지금 운동을 바꾼다(포즈 확인용)
// 박 상태를 새로 만든다. 지금까지의 판정은 cmdBank 에 쌓아 두어 판 전체 기술 점수에 반영한다.
function renewCommand(w) {
  for (const k of Object.keys(w.cmdBank)) w.cmdBank[k] += w.cmd.stats[k];
  w.cmd = createBeat();
}

// 이 판에서 받은 판정 합(끝난 구간 + 지금 구간)
export function cmdTotals(w) {
  const t = {};
  for (const k of Object.keys(w.cmdBank)) t[k] = w.cmdBank[k] + w.cmd.stats[k];
  return t;
}

export function selectExercise(w, ex) {
  if (!isExerciseId(ex)) throw new Error(`알 수 없는 운동: ${ex}`);
  w.ex = ex;
  renewCommand(w);
}

// 연습: 운동 하나를 점수와 체력 없이 해 본다. WOD 도중에는 못 바꾼다(false 를 돌려준다).
// 끝난 판(done)에서는 처음 상태로 돌린 뒤 시작한다.
export function startPractice(w, ex) {
  if (!isExerciseId(ex)) throw new Error(`알 수 없는 운동: ${ex}`);
  if (w.phase === 'run') return false;
  if (w.phase === 'done') resetWod(w);
  w.practice = true;
  w.clock = createClock(w.def.timeCapSec);
  enterExercise(w, ex);
  return true;
}

export function currentCore(w) {
  return coreOf(w, w.ex);
}

// 바벨 중량(상대 0..1)을 정한다. 판이 도는 중(run)에는 못 바꾼다(false). 시작 대기, 연습, 끝난 뒤에는 바꾼다.
// 시작한 판의 중량은 w.loadRel 이 그대로 스냅샷이다(운동 전환, 재시작 때도 이 값으로 새 코어를 만든다).
export function setWodLoad(w, loadRel) {
  if (w.phase === 'run') return false;
  const v = sanitizeLoadRel(loadRel);
  w.loadRel = v;
  syncLoad(w);
  return true;
}

// 오늘의 컨디션을 바꾼다. 판이 도는 중(run)에는 못 바꾼다(false). 체력을 새로 만들어 컨디션을 입힌다.
export function setWodCondition(w, condition) {
  if (w.phase === 'run') return false;
  w.condition = sanitizeCondition(condition);
  // 끝난 판의 체력은 결과 화면이 읽으니 건드리지 않는다. 다음 reset 이 새 컨디션을 입힌다.
  if (w.phase !== 'done') w.st = applyCondition(createStamina(), w.condition);
  return true;
}

// 선수 능력치를 바꾼다. 판이 도는 중(run)에는 못 바꾼다(false).
export function setWodAthlete(w, athlete) {
  if (w.phase === 'run') return false;
  w.athlete = sanitizeAthlete(athlete);
  w.fx = effectsOf(w.athlete);
  syncLoad(w);
  return true;
}

// 시간 압축 배속을 바꾼다(1, 5, 10, 30). 판이 도는 중(run)에는 못 바꾼다(false).
// 거리 운동 코어는 배속마다 실제로 갈 거리가 다르니 다시 만든다(끝난 판의 상태는 건드리지 않는다).
export function setWodTimeScale(w, timeScale) {
  if (w.phase === 'run') return false;
  w.timeScale = sanitizeTimeScale(timeScale);
  if (w.phase !== 'done' && !w.practice) for (const ex of Object.keys(METER)) freshCore(w, ex);
  return true;
}

// 기록이 걸린 판이 돌고 있는가(연습과 자유 모드는 아니다). 이때만 시계가 실제 경과 시간을 따라간다.
export function isRealtimeRun(w) {
  return w.phase === 'run' && !w.practice && !w.free;
}

export function startWod(w) {
  w.phase = 'run';
  w.started = true;
  logEvent(w, 'start', { mode: w.mode });
}

// 처음 상태로(R 키).
export function resetWod(w) {
  const fresh = createWod({
    loadRel: w.loadRel,
    wodId: w.def.id,
    athlete: w.athlete,
    condition: w.condition,
    timeScale: w.timeScale,
  });
  fresh.free = w.free;
  Object.assign(w, fresh);
}

// S 는 스페이스 한 번(박)으로 도는 조작이라 raw 만 쓴다. 박 표가 없는 운동이면 raw 를 코어에 그대로 준다.
function usesBeat(w) {
  return BEAT_EXERCISES.includes(w.ex);
}

function stepCore(w, signal, lim, dt) {
  return CORES[w.ex].step(currentCore(w), signal, lim, dt);
}

// 체력 한 걸음. 쉬는 시간은 게임 시간(scale 배)으로 회복하고, 힘쓰는 시간은 workScale 배로 쓴다.
// workScale 은 코어 한 번이 센 무게(weightOf)라서, 렙 k 번 한 것과 같은 힘을 쓴다. 1 배속은 둘 다 1 이다.
function spendStamina(w, power, dt, scale = 1, workScale = scale) {
  if (power <= TUNE.restPower) restStep(w.st, dt * scale);
  else spend(w.st, power * TUNE.powerMul * w.fx.powerMul, dt * workScale);
}

function addScore(w, n) {
  w.points += n;
  w.roundPoints += n;
}

const ROW_CALL_M = 50; // 거리 운동은 이 거리마다 외쳐 준다

// 노렙이 이어진 수와 시각(쉬라는 안내가 읽는다). 렙이 나면 handleEvents, callPractice 가 0 으로 돌린다
function markNoRep(w) {
  w.noRepStreak += 1;
  w.noRepAt = w.clock.t;
}

function callOut(w, kind, ex, n, target) {
  w.callSeq += 1;
  w.call = { id: w.callSeq, kind, ex, n, target };
}

// 코어가 낸 사건을 점수, 피로, 로그에 옮긴다. 이 운동이 끝났으면 true.
function handleEvents(w, events) {
  let finished = false;
  const ex = w.ex;
  const key = EXERCISES[ex].stamina;
  const rel = fatigueRelOf(ex, effLoadOf(w)) * w.fx.fatigueMul;
  // 렙, 스트로크에 든 박의 품질이 피로를 줄이거나 늘린다(잘 맞춘 박은 덜 지친다)
  const relOf = () => (usesBeat(w) ? rel * takeFatigueMul(w.cmd) : rel);
  // 시간 압축 판: 코어 한 번이 여러 번 한 것으로 센다(1 배속은 plan.k 가 1 이라 기존과 같다)
  const plan = isMeterEx(ex) ? null : repPlanOf(w, ex);
  const weight = weightOf(w, ex);
  for (const e of events) {
    if (e === 'rep') {
      // 이번 운동에서 센 횟수는 코어의 reps 다(운동마다 새 코어로 시작한다)
      const n = currentCore(w).reps;
      const wt = repWeightAt(plan, n);
      w.reps[ex] += wt;
      addScore(w, wt);
      addFatigue(w.st, key, relOf(), wt);
      logEvent(w, 'rep', { ex });
      w.noRepStreak = 0;
      if (n >= plan.phys) finished = true;
      callOut(w, finished ? 'last' : 'rep', ex, Math.min(targetOf(w, ex), (n - 1) * plan.k + wt), targetOf(w, ex));
    } else if (e === 'noRep') {
      w.noReps[ex] += 1;
      w.noRepCount += 1;
      markNoRep(w);
      addFatigue(w.st, key, relOf(), weight); // 실패한 시도도 힘은 쓴다
      logEvent(w, 'noRep', { ex });
      callOut(w, 'noRep', ex, Math.min(targetOf(w, ex), currentCore(w).reps * plan.k), targetOf(w, ex));
    } else if (e === 'stroke') {
      w.strokes += 1;
      addFatigue(w.st, key, relOf(), weight);
      logEvent(w, 'stroke', { ex });
    } else if (e === 'done') {
      finished = true;
    }
  }
  const meter = METER[ex];
  if (meter) {
    const pts = Math.floor(meterGameM(w, ex) / w.def.rowMetersPerPoint + 1e-9);
    while (w[meter.pts] < pts) {
      w[meter.pts] += 1;
      addScore(w, 1);
      logEvent(w, 'rep', { ex });
      const m = w[meter.pts] * w.def.rowMetersPerPoint;
      if (m >= targetOf(w, ex)) callOut(w, 'last', ex, m, targetOf(w, ex));
      else if (m % ROW_CALL_M === 0) callOut(w, 'meter', ex, m, targetOf(w, ex));
    }
  }
  return finished;
}

function finishExercise(w) {
  const order = orderOf(w);
  const idx = order.indexOf(w.ex);
  const next = order[(idx + 1) % order.length];
  const round = roundFor(w); // 막 끝낸 운동의 라운드(이동 중 목표 표시가 읽는다)
  const last = idx === order.length - 1;
  if (METER[w.ex]) w[METER[w.ex].meters] += meterGameM(w, w.ex);
  if (last) {
    w.round += 1;
    w.roundPoints = 0;
  }
  // 포 타임: 마지막 라운드의 마지막 운동을 끝내면 완주다(이동 없이 바로 끝난다)
  if (w.def.type === 'fortime' && last && w.round >= w.def.rounds) {
    endWod(w, true);
    return;
  }
  // EMOM: 이 구간의 운동을 다 했다. 다음 구간이 올 때까지 쉰다(입력은 막는다).
  // 마지막 구간도 바로 끝나지 않고 남은 시간을 쉰 뒤 시간 제한(emom3 는 180초)에 끝난다(STEP 26-1). 끝내는 일은 emomTick 이 한다
  if (w.emom && last) {
    w.emom.resting = true;
    logEvent(w, 'emomRest', { interval: w.emom.interval });
    // 운동이 하나뿐이거나 마지막 구간이면 제자리에서 쉰다(다음 구간이 없으니 첫 운동으로 걸어갈 까닭이 없다)
    if (order.length === 1 || w.emom.interval >= w.def.rounds - 1) return;
  }
  w.trans = { left: TUNE.transitionSec, next, round };
  logEvent(w, 'switch', { from: w.ex, to: next });
}

// EMOM 구간 경계와 시간 제한(STEP 26). 쉬던 판은 다음 구간을 시작하고, 운동을 다 못 한 구간은 미달로 센 뒤 다음 구간을 시작한다.
// 다음 구간은 늘 첫 운동부터 새로 한다(못 끝낸 운동의 남은 횟수는 넘어가지 않는다). 사건이 있으면 그 목록을 돌려준다.
function emomTick(w) {
  const sec = w.def.intervalSec;
  const n = w.def.rounds;
  if (w.clock.done) {
    // 시간 제한에서만 끝난다(STEP 26-1). 지금 구간은 쉬는 중(다 했다)이 아니면 미달이고,
    // 한 걸음이 끝까지 건너뛰어 들어가 보지도 못한 구간도 미달이다. 그래서 성공 구간(round) + 미달 구간 = 구간 수다.
    // 쉬는 중이면 거리 운동의 거리는 finishExercise 가 이미 쌓았으니 다시 더하지 않는다
    const rested = w.emom.resting;
    if (!rested) w.emom.misses += 1;
    w.emom.misses += n - 1 - w.emom.interval;
    endWod(w, w.emom.misses === 0, rested);
    return ['end'];
  }
  const idx = Math.min(n - 1, Math.floor(w.clock.t / sec + 1e-9));
  if (idx <= w.emom.interval) return null;
  const ok = w.emom.resting;
  if (!ok) {
    w.emom.misses += 1;
    // 하다 만 거리 운동의 거리는 판 전체 거리에 남긴다(endWod 와 같은 규칙)
    if (METER[w.ex] && !w.trans) w[METER[w.ex].meters] += meterGameM(w, w.ex);
  }
  // 아주 큰 한 걸음이 구간을 통째로 건너뛰면 그 구간도 미달이다
  w.emom.misses += idx - w.emom.interval - 1;
  w.emom.interval = idx;
  w.emom.resting = false;
  w.roundPoints = 0;
  w.trans = null;
  enterExercise(w, orderOf(w)[0]);
  logEvent(w, 'emomNext', { interval: idx, ok });
  callOut(w, ok ? 'emomOk' : 'emomMiss', w.ex, idx + 1, n);
  return ['emomNext'];
}

// EMOM 의 지금 구간 정보(HUD 용). EMOM 이 아니면 null.
// { interval 1부터, of 구간 수, resting, left 이 구간의 남은 게임 시간(초), misses }
export function emomInfo(w) {
  if (!w.emom) return null;
  const sec = w.def.intervalSec;
  const left = Math.max(0, sec - (w.clock.t - w.emom.interval * sec));
  return { interval: w.emom.interval + 1, of: w.def.rounds, resting: w.emom.resting, left, misses: w.emom.misses };
}

// completed: 포 타임을 시간 제한 안에 끝냈는가(EMOM 은 모든 구간을 시간 안에 끝냈는가).
// metersCounted: 마지막 거리 운동의 거리를 finishExercise 가 이미 더했는가(운동을 끝내고 끝난 판).
function endWod(w, completed = false, metersCounted = completed) {
  w.phase = 'done';
  if (METER[w.ex] && !w.trans && !metersCounted) w[METER[w.ex].meters] += meterGameM(w, w.ex);
  w.result = { completed, timeSec: w.clock.t };
  logEvent(w, 'end', { points: w.points, completed });
}

function trackStamina(w, dt) {
  const ratio = w.st.W / STAMINA_TUNE.wMax;
  if (ratio < w.minW) w.minW = ratio;
  if (w.st.depleted) w.depletedSec += dt;
}

// 연습에서도 렙과 노렙, 거리 운동의 거리를 외쳐 준다(점수는 없다)
function callPractice(w, events) {
  if (!w.practice) return;
  const ex = w.ex;
  const core = currentCore(w);
  for (const e of events) {
    if (e === 'rep') {
      const last = core.reps >= targetOf(w, ex);
      w.noRepStreak = 0;
      callOut(w, last ? 'last' : 'rep', ex, core.reps, targetOf(w, ex));
    } else if (e === 'noRep') {
      markNoRep(w);
      callOut(w, 'noRep', ex, core.reps, targetOf(w, ex));
    }
  }
  const meter = METER[ex];
  if (meter) {
    const pts = Math.floor(core.distance / w.def.rowMetersPerPoint + 1e-9);
    while (w[meter.pts] < pts) {
      w[meter.pts] += 1;
      const m = w[meter.pts] * w.def.rowMetersPerPoint;
      if (m >= targetOf(w, ex)) callOut(w, 'last', ex, m, targetOf(w, ex));
      else if (m % ROW_CALL_M === 0) callOut(w, 'meter', ex, m, targetOf(w, ex));
    }
  }
}

// 자유 모드와 연습: 시계만 가고 체력, 점수, 이동은 없다(포즈와 코어 확인용). 박자(S)는 그대로 돈다.
function stepFree(w, raw, dt) {
  tickClock(w.clock, dt);
  if (w.clock.done) {
    // 연습과 자유 모드는 끝이 없다. 시간 제한에 닿으면 시계만 처음으로 돌린다(멈춰 버리지 않게).
    w.clock = createClock(w.def.timeCapSec);
    // 쉬라는 안내는 옛 시계의 시각을 잰다. 시계가 처음으로 돌면 지난 노렙도 잊는다(STEP 25-1)
    w.noRepStreak = 0;
    w.noRepAt = -1;
    // 시계가 도는 걸음에도 운동은 이 걸음만큼 간다. 여기서 멈추면 그 프레임에 자세가 튄다(STEP 27)
  }
  const lim = { ...staminaLimits(createStamina()), level: 0 };
  let events;
  const out = [];
  if (usesBeat(w)) {
    const b = stepBeat(w.cmd, w.ex, currentCore(w), !!raw, lim, dt, {
      loadRel: effLoadOf(w),
      skill: skillOf(w),
    });
    out.push(...b.events);
    events = stepCore(w, b.signal, b.limits, dt);
  } else {
    events = stepCore(w, !!raw, lim, dt);
  }
  out.push(...events);
  callPractice(w, events);
  // 연습 중 거리 운동의 목표를 채우면 처음부터 다시 해 볼 수 있게 한다
  // 새 코어는 캐치 자세에서 시작한다. 젓던 몸이 튀지 않게 이어 주는 일은 그리는 쪽(render/pose-carry.js)이 한다(STEP 27)
  if (w.practice && isMeterEx(w.ex) && currentCore(w).done) enterExercise(w, w.ex);
  return out;
}

// 한 걸음. raw: 스페이스를 누르고 있는가. 돌려주는 값은 이번 걸음의 사건 목록(코어 사건, 박 사건 포함).
export function stepWod(w, raw, dt) {
  if (w.phase === 'done') return [];
  if (w.phase === 'ready') return w.free || w.practice ? stepFree(w, raw, dt) : [];

  // 시간 압축: 시계, 회복, 이동은 게임 시간(dt x scale)으로 가고, 코어와 조작 판정은 실제 dt 로 간다
  const scale = scaleOf(w);
  tickClock(w.clock, dt, scale);
  if (w.emom) {
    const ev = emomTick(w);
    if (ev) return ev;
  } else if (w.clock.done) {
    endWod(w);
    return ['end'];
  }

  const lim = staminaLimits(w.st);
  w.lim = lim;
  trackStamina(w, dt * scale);

  // 이동 중: 입력은 막고, 끝난 운동의 코어는 입력 없이 마저 돈다(착지, 내림)
  if (w.trans) {
    stepCore(w, false, lim, dt);
    spendStamina(w, TUNE.walkPower, dt, scale);
    w.trans.left -= dt * scale;
    if (w.trans.left <= 0) {
      const next = w.trans.next;
      w.trans = null;
      enterExercise(w, next);
      return ['switch'];
    }
    return [];
  }

  // EMOM 에서 이 구간을 끝내고 쉬는 중: 입력과 박 판정은 막고(놓침도 세지 않는다), 체력은 쉬는 걸음으로 돈다
  if (w.emom?.resting) {
    stepCore(w, false, lim, dt);
    spendStamina(w, 0, dt, scale);
    return [];
  }

  const core = currentCore(w);
  let signal = !!raw;
  let coreLim = lim;
  const out = [];
  if (usesBeat(w)) {
    const b = stepBeat(w.cmd, w.ex, core, !!raw, lim, dt, {
      loadRel: effLoadOf(w),
      skill: skillOf(w),
    });
    signal = b.signal;
    coreLim = b.limits;
    out.push(...b.events);
  }
  const events = stepCore(w, signal, coreLim, dt);
  spendStamina(w, core.power, dt, scale, weightOf(w, w.ex));
  const finished = handleEvents(w, events);
  out.push(...events);
  if (finished) finishExercise(w);
  if (w.phase === 'done') out.push('end'); // 포 타임 완주
  return out;
}

// 점수 요약: { points, rounds, extra, text }
export function wodScore(w) {
  if (w.emom) {
    // EMOM: 시간 안에 끝낸 구간 수가 기록이다. 모든 구간을 끝내야 완주다
    const n = w.def.rounds;
    return {
      points: w.points,
      rounds: w.round,
      extra: w.roundPoints,
      intervals: n,
      misses: w.emom.misses,
      completed: w.phase === 'done' && !!w.result?.completed,
      timeSec: null,
      text: `${w.round}/${n} 성공`,
    };
  }
  if (w.def.type === 'fortime') {
    const done = w.result?.completed;
    return {
      points: w.points,
      rounds: w.round,
      extra: w.roundPoints,
      completed: !!done,
      timeSec: done ? w.result.timeSec : null,
      text: done
        ? clockStr(w.result.timeSec)
        : w.phase === 'done'
          ? `CAP ${w.points}점`
          : `${w.round} + ${w.roundPoints}`,
    };
  }
  return {
    points: w.points,
    rounds: w.round,
    extra: w.roundPoints,
    text: `${w.round} + ${w.roundPoints}`,
  };
}

function clockStr(sec) {
  const t = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

// 이 판이 정한 점수 만점(포 타임만, 아니면 null)
export const totalPointsOfWod = (w) => totalPointsOf(w.def);
export const roundPointsOfWod = (w) => roundPointsOf(w.def, roundFor(w));

// 판이 정해진 WOD 로 바꾼다. 도는 중에는 못 바꾼다(false). 조작과 중량은 그대로 둔다.
export function setWodDef(w, wodId) {
  if (w.phase === 'run') return false;
  const fresh = createWod({
    loadRel: w.loadRel,
    wodId,
    athlete: w.athlete,
    condition: w.condition,
    timeScale: w.timeScale,
  });
  fresh.free = w.free;
  Object.assign(w, fresh);
  return true;
}

// HUD 용 "시간 mm:ss" (남은 시간)
export function timeLeftText(w) {
  const left = Math.max(0, w.clock.timeCapSec - w.clock.t);
  const m = Math.floor(left / 60);
  const s = Math.floor(left % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// HUD 시계 글: AMRAP 은 남은 시간, 포 타임은 지난 시간, EMOM 은 이 구간의 남은 시간(연습은 HUD 가 따로 글을 쓴다)
export function clockText(w) {
  if (w.emom && !w.practice && !w.free) {
    if (w.phase === 'done') return clockStr(w.result?.timeSec ?? w.clock.t);
    return clockStr(emomInfo(w).left);
  }
  if (w.def.type !== 'fortime') return timeLeftText(w);
  return clockStr(w.phase === 'done' && w.result?.completed ? w.result.timeSec : w.clock.t);
}

// 지금 운동의 진행 표시: { label, done, target, unit }
export function progressOf(w) {
  if (isMeterEx(w.ex)) {
    return {
      label: EXERCISES[w.ex].board,
      done: Math.floor(meterGameM(w, w.ex)),
      target: targetOf(w, w.ex),
      unit: 'm',
    };
  }
  const c = currentCore(w);
  return {
    label: EXERCISES[w.ex].board,
    done: Math.min(targetOf(w, w.ex), c.reps * repPlanOf(w, w.ex).k),
    target: targetOf(w, w.ex),
    unit: '',
  };
}
