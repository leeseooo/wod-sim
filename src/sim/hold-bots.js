// 조작 C2(쥐고 갈아 누르기) 봇: 렌더 없이 코어만으로 12분을 돌려 점수를 비교한다. 시드 고정, 벽시계 없음.
// 봇은 매 걸음 눌러 둘 키 집합(held)을 정하고, 지난 걸음에 없던 키를 새로 누른 것(keys)으로 넘긴다.
//
//   exact   정확한 봇: 체크포인트 중심에 정확히 갈아 누른다(상한 기준).
//   human   사람 봇: 중심 ±40ms 가우시안 잡음. 반응 지연은 미리 예상해 누르는 것으로 상쇄된다고 본다.
//   late    굼뜬 봇: 늘 0.25 초 늦게 갈아 누른다(BAD 구간).
//   random  무작위 봇: 방향키 넷 중 아무거나 0.35 초마다 한 번 톡 누른다.
//   mash    연타 봇: 그 운동의 시작 키를 4 걸음마다 톡 누른다(쥐지 못한다).

import { cmdTotals, createWod, startPractice, startWod, stepWod, wodScore } from '../core/wod.js';
import { formScore } from '../core/command.js';
import { holdWindow } from '../core/hold.js';
import { HOLD_STEPS } from '../data/commands.js';
import { DT, mulberry32 } from './bots.js';

export const HOLD_BOT_KINDS = ['exact', 'human', 'late', 'random', 'mash'];
const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const MASH_EVERY_STEPS = 4;
const RANDOM_EVERY_SEC = 0.35;
const LATE_SEC = 0.25;
const HUMAN_SIGMA = 0.04;

function gauss(rng) {
  let s = 0;
  for (let i = 0; i < 12; i += 1) s += rng();
  return s - 6;
}

// 연타 봇이 두드리는 키(그 운동의 첫 단계 키)
function startKey(ex) {
  return HOLD_STEPS[ex][0].key;
}

export function createHoldBot(kind, { seed = 1 } = {}) {
  const rng = mulberry32(seed * 104729 + 11);
  let down = new Set();
  let step = 0;
  let nextRandom = 0;
  let target = null; // 이번 신호에서 누를 시각(중심 기준, 초)
  let prevCue = 0;
  let lastEx = null;

  // 상태를 읽고 쥘 키를 정한다(exact, human, late 가 쓴다)
  function decide(w, want) {
    const s = w.cmd;
    const steps = HOLD_STEPS[w.ex];
    const hold = (k) => want.add(k);
    if (s.status === 'lower') return;
    if (s.status === 'idle') {
      hold(steps[0].key);
      return;
    }
    if (s.status === 'move') {
      // 버피는 가슴이 바닥에 닿으면 ↓ 를 놓는다
      if (w.ex === 'burpee' && s.step === 0) {
        const b = w.burpee;
        const down = b.phase === 'squat' || b.phase === 'plank' || (b.phase === 'chest' && b.progress < 1);
        if (!down) return;
      }
      // 로잉은 피니시에 닿으면 ↓ 를 놓고 회복한다
      if (w.ex === 'rowing' && (w.row.phase === 'finish' || w.row.phase === 'recovery')) return;
      // 데드리프트는 s.step 단계의 키, 버피는 내려갈 때 steps[0] 점프할 때 steps[1], 로잉은 steps[0]
      hold(steps[Math.min(s.step, steps.length - 1)].key);
      return;
    }
    // arm: 이전 키를 쥐고 신호를 기다리다 때가 되면 갈아 누른다
    const win = holdWindow(s, w.ex, w.lim);
    const prevKey = w.ex === 'deadlift' ? steps[s.step - 1].key : null;
    const waiting = w.ex === 'deadlift' ? s.lock <= 0 : s.ready && s.lock <= 0;
    if (!waiting) {
      target = null;
      prevCue = 0;
      if (prevKey) hold(prevKey);
      return;
    }
    if (target === null || s.cueT < prevCue) {
      const off = kind === 'late' ? LATE_SEC : kind === 'human' ? gauss(rng) * HUMAN_SIGMA : 0;
      target = win.center + off;
    }
    prevCue = s.cueT;
    if (s.cueT >= target) {
      hold(win.step.key);
      target = null;
    } else if (prevKey) hold(prevKey);
  }

  const bot = {
    kind,
    keys: [], // 이번 걸음에 새로 눌린 키
    held: [], // 이번 걸음에 눌려 있는 키
    think(w) {
      step += 1;
      const want = new Set();
      const idle = w.trans || w.phase === 'done' || w.mode !== 'C2';
      if (w.ex !== lastEx) {
        lastEx = w.ex;
        target = null;
        prevCue = 0;
      }
      if (!idle) {
        if (kind === 'mash') {
          if (step % MASH_EVERY_STEPS === 0) want.add(startKey(w.ex));
        } else if (kind === 'random') {
          if ((w.clock.real ?? w.clock.t) >= nextRandom) {
            want.add(ARROWS[Math.floor(rng() * ARROWS.length)]);
            nextRandom = (w.clock.real ?? w.clock.t) + RANDOM_EVERY_SEC;
          }
        } else {
          decide(w, want);
        }
      }
      bot.keys = [...want].filter((k) => !down.has(k));
      down = want;
      bot.held = [...want];
      return false;
    },
  };
  return bot;
}

function finish(w, kind, seed) {
  const sc = wodScore(w);
  return {
    bot: kind,
    seed,
    t: w.clock.t,
    real: w.clock.real,
    timeScale: w.timeScale,
    points: sc.points,
    rounds: sc.rounds,
    text: sc.text,
    reps: { ...w.reps },
    rowM: Math.floor(w.rowMeters),
    noReps: w.noRepCount,
    form: formScore(cmdTotals(w)),
    stats: cmdTotals(w),
  };
}

// 한 판(12분 WOD)을 돌린다.
export function simulateHold({ bot: kind, seed = 1, wodId, timeScale = 1 } = {}) {
  const w = createWod({ mode: 'C2', wodId, timeScale });
  startWod(w);
  const bot = createHoldBot(kind, { seed });
  let guard = 0;
  while (w.phase === 'run' && guard < 60 * 60 * 20) {
    stepWod(w, bot.think(w), DT, bot.keys, bot.held);
    guard += 1;
  }
  return finish(w, kind, seed);
}

// 연습(체력 없음)에서 일정 시간 동안 한 운동의 렙을 센다. 쥐기만의 손맛을 본다.
export function practiceHold({ bot: kind, seed = 1, ex = 'deadlift', sec = 120 } = {}) {
  const w = createWod({ mode: 'C2' });
  startPractice(w, ex);
  const bot = createHoldBot(kind, { seed });
  let rowTotal = 0; // 로잉 코어는 목표 거리를 채우면 새로 시작하므로 늘어난 스트로크를 따로 쌓는다
  let rowSeen = 0;
  for (let i = 0; i < Math.round(sec / DT); i += 1) {
    bot.think(w);
    stepWod(w, false, DT, bot.keys, bot.held);
    const n = w.row.strokes;
    if (n !== rowSeen) rowTotal += n > rowSeen ? n - rowSeen : n;
    rowSeen = n;
  }
  const reps = ex === 'burpee' ? w.burpee.reps : ex === 'rowing' ? rowTotal : w.dl.reps;
  return { bot: kind, seed, ex, reps, form: formScore(w.cmd.stats), stats: { ...w.cmd.stats } };
}

export function compareHold({ seeds = [1, 2, 3, 4, 5], kinds = HOLD_BOT_KINDS } = {}) {
  const out = {};
  for (const kind of kinds) {
    const runs = seeds.map((seed) => simulateHold({ bot: kind, seed }));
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
