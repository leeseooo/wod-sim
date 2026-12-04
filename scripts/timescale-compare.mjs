// 시간 압축(STEP 21-2) 봇 비교: 같은 12분 WOD 를 1, 5, 10, 30 배속으로 돌려 점수, 실제 걸린 시간, 실제 1분당 점수와 보상을 찍는다.
// 코어만 돈다(시드 1~5 평균). 조작 S 의 정확 봇(exact)과 사람 봇(human) 두 가지를 잰다(조작이 S 하나로 줄었다, STEP 21-4).
// 기준선 v1.3: 1 배속 정확 봇은 S 기준선(162)과 같아야 한다. 압축 판은 실제 시간이 12분/N 이라 실제 1분당 점수가 오른다.
// 보상 배율(TIME_SCALE_TUNE.reward)은 실제 1분당 원이 1 배속의 0.5~1.5배 안에 들도록 정했다(너무 빨리 벌지 않게).

import process from 'node:process';
import { computeReward } from '../src/core/economy.js';
import { TIME_SCALES, TIME_SCALE_TUNE } from '../src/data/timescale.js';
import { simulateBeat } from '../src/sim/beat-bots.js';

const SEEDS = [1, 2, 3, 4, 5];
const RUNNERS = {
  정확: (seed, timeScale) => simulateBeat({ bot: 'exact', seed, timeScale }),
  사람: (seed, timeScale) => simulateBeat({ bot: 'human', seed, timeScale }),
};

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const pad = (s, n) => String(s).padStart(n);

// 배율 없이(1) 계산한 보상과, 배율을 곱한 보상을 둘 다 낸다
function rewardOf(r, timeScale) {
  const base = {
    points: r.points,
    rounds: r.rounds,
    noReps: r.noReps,
    form: r.form ?? null,
    timeScale,
  };
  return { raw: computeReward({ ...base, timeScale: 1 }), got: computeReward(base) };
}

const table = {};
for (const [name, run] of Object.entries(RUNNERS)) {
  table[name] = {};
  for (const ts of TIME_SCALES) {
    const runs = SEEDS.map((seed) => run(seed, ts));
    const points = mean(runs.map((r) => r.points));
    const real = mean(runs.map((r) => r.real));
    const rewards = runs.map((r) => rewardOf(r, ts));
    table[name][ts] = {
      points,
      real,
      noReps: mean(runs.map((r) => r.noReps)),
      perMin: points / (real / 60),
      yenRaw: mean(rewards.map((x) => x.raw.yen)),
      yen: mean(rewards.map((x) => x.got.yen)),
      yenPerMin: mean(rewards.map((x) => x.got.yen)) / (real / 60),
    };
  }
}

console.log('12분 WOD, 시드 1~5 평균. 실제 시간은 12분 / 배속이다.\n');
let ok = true;
const notes = [];
for (const [name, rows] of Object.entries(table)) {
  console.log(`조작 ${name}`);
  console.log(
    ['배속', '  점수', ' 1배속 대비', ' 실제초', ' 실제1분당점수', ' 노렙', ' 원(배율전)', ' 원(받는)', ' 실제1분당원', ' 1배속 대비'].join(' '),
  );
  const base = rows[1];
  for (const ts of TIME_SCALES) {
    const x = rows[ts];
    console.log(
      [
        pad(`${ts}x`, 4),
        pad(x.points.toFixed(1), 6),
        pad(`${((x.points / base.points) * 100).toFixed(0)}%`, 10),
        pad(x.real.toFixed(0), 6),
        pad(x.perMin.toFixed(1), 12),
        pad(x.noReps.toFixed(1), 5),
        pad(x.yenRaw.toFixed(0), 9),
        pad(x.yen.toFixed(0), 8),
        pad(x.yenPerMin.toFixed(0), 10),
        pad(`${((x.yenPerMin / base.yenPerMin) * 100).toFixed(0)}%`, 9),
      ].join(' '),
    );
  }
  console.log('');
  // 기준: 압축 판의 실제 1분당 원이 1 배속의 0.5~1.5 배 안, 점수는 1 배속의 20% 이상(30 배속은 효율이 떨어지는 게 정상이라 이만큼만 본다)
  for (const ts of TIME_SCALES.filter((t) => t !== 1)) {
    const x = rows[ts];
    const ratio = x.yenPerMin / base.yenPerMin;
    if (ratio < 0.5 || ratio > 1.5) {
      ok = false;
      notes.push(`${name} ${ts}x 실제 1분당 원이 1 배속의 ${(ratio * 100).toFixed(0)}%`);
    }
    if (x.points < base.points * 0.2) {
      ok = false;
      notes.push(`${name} ${ts}x 점수가 1 배속의 ${((x.points / base.points) * 100).toFixed(0)}%`);
    }
  }
}

// 1 배속은 S 기준선과 같아야 한다(정확 봇 162)
const a1 = table.정확[1].points;
const baseOk = Math.abs(a1 - 162) < 0.5;
if (!baseOk) {
  ok = false;
  notes.push(`정확 봇 1배속이 기준선 162 와 다르다(${a1.toFixed(1)})`);
}
console.log(`현재 보상 배율: ${JSON.stringify(TIME_SCALE_TUNE.reward)}`);
for (const n of notes) console.log(`  미달: ${n}`);
console.log(ok ? '시간 압축 기준 통과' : '시간 압축 기준 미달');
process.exit(ok ? 0 : 1);
