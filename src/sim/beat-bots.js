// 조작 S(스페이스 박자 맞추기) 봇: 렌더 없이 코어만으로 12분을 돌려 점수를 비교한다. 시드 고정, 벽시계 없음.
// 봇은 막대(w.cmd)를 읽고 스페이스를 톡 누른다(TAP_STEPS 걸음 쥐었다 뗀다). 동작이 시작되면 후속 박(STEP 21-3)도 읽고 같은 방식으로 친다.
//
//   exact   정확한 봇: 막대와 후속 박이 완벽 구간 가운데에 닿을 때 누른다(상한 기준).
//   human   사람 봇: 가운데에서 ±60ms 가우시안 잡음. 반응 지연은 미리 예상해 누르는 것으로 상쇄된다고 본다.
//   late    굼뜬 봇: 늘 좋음 구간의 끝자락에서 누른다(느리지만 동작은 나간다).
//   random  무작위 봇: 막대를 보지 않고 0.3~1.3 초 사이 아무 때나 한 번 톡 누른다(후속 박은 우연히만 맞는다).
//   mash    연타 봇: 4 걸음마다 톡 누른다(늘 일찍이라 렙이 없다).

import {
  cmdTotals,
  createWod,
  currentCore,
  runTimeScale,
  startPractice,
  startWod,
  stepWod,
  wodScore,
} from '../core/wod.js';
import { formScore } from '../core/beat.js';
import { computeReward, summarizeWod } from '../core/economy.js';
import { restLeftOf } from '../core/norep-rest.js';
import { PARTS } from '../core/stamina.js';
import { isMeterEx } from '../data/exercises.js';

export const DT = 1 / 60;

// 시드 고정 난수. 봇은 Math.random 을 쓰지 않는다.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const BEAT_BOT_KINDS = ['exact', 'human', 'late', 'random', 'mash'];
const TAP_STEPS = 3; // 한 번 톡: 이 걸음 동안 쥔다
const MASH_EVERY_STEPS = 4;
const RANDOM_MIN_SEC = 0.3; // 무작위 봇의 누름 간격(고르게 뽑는다)
const RANDOM_SPAN_SEC = 1.0;
const HUMAN_SIGMA_SEC = 0.06;
const LATE_MAX = 0.97; // 늦는 봇이 누르는 막대 위치의 상한(막대 끝에서 놓쳐 miss 가 나지 않게)

function gauss(rng) {
  let s = 0;
  for (let i = 0; i < 12; i += 1) s += rng();
  return s - 6;
}

export function createBeatBot(kind, { seed = 1 } = {}) {
  const rng = mulberry32(seed * 104729 + 23);
  let step = 0;
  let holdLeft = 0; // 쥐고 있을 남은 걸음
  let fired = false; // 이번 막대에서 이미 눌렀는가
  let target = null; // 이번 막대에서 누를 위치(0..1)
  let prevFill = 0;
  let nextRandom = 0;
  let noteKey = ''; // 이번에 노리는 후속 박(동작 번호:박 번호)
  let noteTarget = 0;
  let lastPos = 0; // 진행률 속도를 재려고 지난 걸음의 위치를 기억한다
  let posRate = 0.9;

  function pickTarget(b) {
    if (kind === 'late') return Math.min(LATE_MAX, b.win.goodEnd + 0.01);
    const off = kind === 'human' ? gauss(rng) * HUMAN_SIGMA_SEC * b.rate : 0;
    return Math.min(0.99, Math.max(0.1, b.win.center + off));
  }

  // 후속 박을 누를 진행률 위치. 잡음은 시간(초)으로 정해 진행률 속도를 곱한다.
  function pickNoteTarget(b, n) {
    if (kind === 'late') return Math.min(0.995, b.win.goodEnd - 0.02);
    const off = kind === 'human' ? gauss(rng) * HUMAN_SIGMA_SEC * Math.max(0.3, posRate) : 0;
    return n.at + off;
  }

  const bot = {
    kind,
    think(w) {
      step += 1;
      const idle = w.trans || w.phase === 'done' || w.mode !== 'S';
      let raw = false;
      if (holdLeft > 0) {
        holdLeft -= 1;
        raw = true;
      } else if (!idle) {
        if (kind === 'mash') {
          raw = step % MASH_EVERY_STEPS === 0;
        } else if (kind === 'random') {
          if ((w.clock.real ?? w.clock.t) >= nextRandom) {
            raw = true;
            holdLeft = TAP_STEPS - 1;
            nextRandom = (w.clock.real ?? w.clock.t) + RANDOM_MIN_SEC + rng() * RANDOM_SPAN_SEC;
          }
        } else if (w.cmd.state === 'act') {
          const b = w.cmd;
          if (b.pos > lastPos) posRate = (b.pos - lastPos) / DT;
          lastPos = b.pos;
          const n = b.notes[b.ni];
          if (n && b.win) {
            const key = `${b.nth}:${b.ni}`;
            if (key !== noteKey) {
              noteKey = key;
              noteTarget = pickNoteTarget(b, n);
            }
            if (b.pos >= noteTarget) {
              raw = true;
              holdLeft = TAP_STEPS - 1;
            }
          }
        } else {
          lastPos = 0;
          const b = w.cmd;
          if (b.state !== 'bar' || b.fill < prevFill) {
            fired = false;
            target = null;
          }
          prevFill = b.state === 'bar' ? b.fill : 0;
          if (b.state === 'bar' && b.win) {
            if (target === null) target = pickTarget(b);
            if (!fired && b.fill >= target) {
              raw = true;
              holdLeft = TAP_STEPS - 1;
              fired = true;
            }
          }
        }
      }
      return raw;
    },
  };
  return bot;
}

function finish(w, kind, seed) {
  const sc = wodScore(w);
  const summary = summarizeWod(w);
  return {
    bot: kind,
    seed,
    t: w.clock.t,
    real: w.clock.real,
    timeScale: w.timeScale,
    runScale: runTimeScale(w), // 판이 실제로 돈 배속(고른 배속이 이 판의 한도를 넘으면 한도 안의 배속, STEP 26)
    completed: !!sc.completed,
    misses: w.emom ? w.emom.misses : null, // EMOM 에서 못 끝낸 구간 수(STEP 26)
    reward: computeReward(summary), // 첫 판 보너스를 뺀 보상(원, 경험치)
    firstReward: computeReward({ ...summary, firstRun: true }), // 그 WOD 를 처음 한 판이라면 받을 보상(첫 판 보너스 포함, STEP 26-1 비교용)
    points: sc.points,
    rounds: sc.rounds,
    text: sc.text,
    reps: { ...w.reps },
    rowM: Math.floor(w.rowMeters),
    skiM: Math.floor(w.skiMeters),
    noRepsBy: { ...w.noReps },
    noReps: w.noRepCount,
    form: formScore(cmdTotals(w)),
    stats: cmdTotals(w),
  };
}

// 한 판(12분 WOD)을 돌린다.
// loadRel, athlete, condition 은 createWod 로 그대로 넘긴다(안 주면 기본값).
// fatigue(0..1)를 주면 모든 부위가 그만큼 지친 채로 시작한다(STEP 25: 지친 월볼의 노렙을 보려는 비교용. 안 주면 기존과 같다).
// heedRest 가 true 면 노렙이 이어진 뒤 쉬라는 안내 동안 누르지 않는다(STEP 25-1: 쉬면 다시 되는지 보는 비교용. 안 주면 기존과 같다).
export function simulateBeat({
  bot: kind,
  seed = 1,
  wodId,
  timeScale = 1,
  loadRel,
  athlete,
  condition,
  fatigue,
  heedRest = false,
} = {}) {
  const w = createWod({ wodId, timeScale, loadRel, athlete, condition });
  if (typeof fatigue === 'number') for (const p of PARTS) w.st.fatigue[p] = fatigue;
  startWod(w);
  const bot = createBeatBot(kind, { seed });
  let guard = 0;
  while (w.phase === 'run' && guard < 60 * 60 * 20) {
    // heedRest: HUD 의 「손을 떼고 쉬어요」 안내(core/norep-rest.js)를 따라 그동안 누르지 않는다(STEP 25-1)
    const press = bot.think(w);
    stepWod(w, heedRest && restLeftOf(w) > 0 ? false : press, DT);
    guard += 1;
  }
  return finish(w, kind, seed);
}

// 연습(체력 없음)에서 일정 시간 동안 한 운동의 렙을 센다. 박자만의 손맛을 본다.
export function practiceBeat({ bot: kind, seed = 1, ex = 'deadlift', sec = 120 } = {}) {
  const w = createWod();
  startPractice(w, ex);
  const bot = createBeatBot(kind, { seed });
  // 거리 운동(로잉, 스키에르그) 코어는 목표 거리를 채우면 새로 시작하므로 늘어난 스트로크를 따로 쌓는다
  let strokeTotal = 0;
  let strokeSeen = 0;
  for (let i = 0; i < Math.round(sec / DT); i += 1) {
    stepWod(w, bot.think(w), DT);
    if (!isMeterEx(ex)) continue;
    const n = currentCore(w).strokes;
    if (n !== strokeSeen) strokeTotal += n > strokeSeen ? n - strokeSeen : n;
    strokeSeen = n;
  }
  const core = currentCore(w);
  const reps = isMeterEx(ex) ? strokeTotal : core.reps;
  return {
    bot: kind,
    seed,
    ex,
    reps,
    noReps: core.noReps ?? 0,
    form: formScore(w.cmd.stats),
    stats: { ...w.cmd.stats },
  };
}

export function compareBeat({ seeds = [1, 2, 3, 4, 5], kinds = BEAT_BOT_KINDS } = {}) {
  const out = {};
  for (const kind of kinds) {
    const runs = seeds.map((seed) => simulateBeat({ bot: kind, seed }));
    const mean = (f) => runs.reduce((a, r) => a + f(r), 0) / runs.length;
    const forms = runs.map((r) => r.form).filter((f) => f !== null);
    out[kind] = {
      points: mean((r) => r.points),
      reps: {
        deadlift: mean((r) => r.reps.deadlift ?? 0),
        burpee: mean((r) => r.reps.burpee ?? 0),
        rowM: mean((r) => r.rowM),
      },
      noReps: mean((r) => r.noReps),
      form: forms.length ? forms.reduce((a, b) => a + b, 0) / forms.length : null,
      runs,
    };
  }
  return out;
}
