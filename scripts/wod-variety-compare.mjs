// STEP 26 새 WOD 8종 봇 비교. 조작 S 그대로, 시드 1~5 평균(코어만, 브라우저 없음).
//   WOD 마다 배속 1, 5, 10, 30 x 봇 다섯(정확, 사람, 늦음, 무작위, 연타)의
//   게임 시간, 실제 시간, 실제로 돈 배속, 점수, 노렙, 놓친 EMOM 구간, 보상(원, 첫 판 보너스 뺌), 실제 1분당 원, 완주 수.
// 기준(하나라도 어기면 종료 코드 1):
//   1) 연타는 어느 판, 어느 배속에서도 점수 0.
//   2) 정확 봇 점수가 다른 봇보다 낮지 않다.
//   3) 어느 배속을 골라도 정확과 사람 봇은 포 타임과 EMOM 을 다섯 판 모두 끝낸다(정상 진행. 배속 한도 maxScale 가 이를 지킨다).
//   4) 실시간에서 사람 봇의 실제 시간이 난이도 목표 안이다(입문 30~60초, 일반 60~180초, 도전 180~300초).
//   5) 정의의 playSec(사람, 늦음 봇 실측)이 지금 측정과 1초 넘게 다르지 않다(화면의 예상 시간이 맞다).
//   6) 짧은 판 되풀이로 더 벌지 못한다: 실제 1분당 원이 같은 봇, 같은 배속(판이 실제로 돈 배속)의 amrap12 보다 많지 않다
//      (새 8종과 길이 보정을 붙인 first1, mix2). 반올림 차이(0.5%) 안은 같다고 본다.
//      배속 한도에 걸린 판(예: 10배를 골라도 5배로 도는 판)은 5배 amrap12 와 견준다. 고른 배속이 아니라 도는 배속이 보상을 정한다.
// 12분 WOD 기준선(scripts/beat-compare.mjs)과 새 운동 비교(scripts/exercise-compare.mjs)는 따로 잰다.
// 봇 결과는 진행과 보상 검증일 뿐이다. 재미와 손맛은 사람이 판단한다.

import process from 'node:process';
import { BEAT_BOT_KINDS, simulateBeat } from '../src/sim/beat-bots.js';
import { WOD_IDS, WODS } from '../src/data/wods.js';

for (const id of ['tap12', 'combo45', 'switch2', 'emom3', 'heavy3', 'ladder3', 'fast975', 'all6'])
  if (!WOD_IDS.includes(id)) throw new Error(`${id} 가 WOD 목록에 없다`);
import { TIME_SCALES } from '../src/data/timescale.js';

const SEEDS = [1, 2, 3, 4, 5];
// STEP 26 에 새로 넣은 8종(옛 first1, mix2 도 화면용 난이도를 달았지만 새 판이 아니다)
const NEW_WODS = ['tap12', 'combo45', 'switch2', 'emom3', 'heavy3', 'ladder3', 'fast975', 'all6'];
const REPEAT_LEN = ['first1', 'mix2']; // STEP 26 에 길이 보정(rewardSec)을 붙인 옛 짧은 판
const TIER_REAL = { intro: [30, 60], normal: [60, 180], challenge: [180, 300] };
const REF = 'amrap12';

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const pad = (s, n) => String(s).padStart(n);

let ok = true;
const fail = (msg) => {
  ok = false;
  console.log(`  미달: ${msg}`);
};

function measure(wodId, timeScale, bot) {
  const rs = SEEDS.map((seed) => simulateBeat({ bot, seed, wodId, timeScale }));
  const real = mean(rs.map((r) => r.real));
  const yen = mean(rs.map((r) => r.reward.yen));
  return {
    game: mean(rs.map((r) => r.t)),
    real,
    runScale: rs[0].runScale,
    points: mean(rs.map((r) => r.points)),
    noReps: mean(rs.map((r) => r.noReps)),
    misses: rs[0].misses === null ? null : mean(rs.map((r) => r.misses)),
    yen,
    xp: mean(rs.map((r) => r.reward.xp)),
    ypm: yen / (real / 60),
    done: rs.filter((r) => r.completed).length,
  };
}

const cache = new Map();
const get = (id, sc, bot) => {
  const k = `${id}|${sc}|${bot}`;
  if (!cache.has(k)) cache.set(k, measure(id, sc, bot));
  return cache.get(k);
};

const head = ['봇'.padEnd(6), ' 배속', '  게임s', '  실제s', '  점수', ' 노렙', ' 놓친분', '   보상원', '  원/분', ' 완주'];

for (const id of NEW_WODS) {
  const d = WODS[id];
  console.log(
    `\n${id} ${d.name} | ${d.tier} ${d.type} | 목적: ${d.purpose} | 제한 ${d.timeCapSec}s | 최대 배속 ${d.maxScale ?? '-'} | 추천 ${d.recScale ?? 1}배 | 예상 ${d.playSec?.join('~') ?? '-'}s | 원래 약 ${d.realMin}분`,
  );
  console.log(head.join(' '));
  for (const sc of TIME_SCALES) {
    for (const bot of BEAT_BOT_KINDS) {
      const x = get(id, sc, bot);
      const scale = x.runScale === sc ? `${sc}` : `${sc}>${x.runScale}`;
      console.log(
        [
          bot.padEnd(6),
          pad(scale, 5),
          pad(x.game.toFixed(0), 7),
          pad(x.real.toFixed(1), 7),
          pad(x.points.toFixed(1), 6),
          pad(x.noReps.toFixed(1), 5),
          pad(x.misses === null ? '-' : x.misses.toFixed(1), 7),
          pad(x.yen.toFixed(0), 9),
          pad(x.ypm.toFixed(0), 7),
          pad(`${x.done}/5`, 5),
        ].join(' '),
      );
    }
  }
}

console.log('\n기준 점검');
for (const id of NEW_WODS) {
  const d = WODS[id];
  for (const sc of TIME_SCALES) {
    const exact = get(id, sc, 'exact');
    for (const bot of BEAT_BOT_KINDS) {
      const x = get(id, sc, bot);
      if (bot === 'mash' && x.points !== 0) fail(`${id} x${sc} 연타 점수 ${x.points}`);
      if (x.points > exact.points + 1e-9) fail(`${id} x${sc} ${bot}(${x.points}) 가 정확(${exact.points})보다 높다`);
    }
  }
  if (d.type !== 'amrap') {
    for (const sc of TIME_SCALES) {
      for (const bot of ['exact', 'human']) {
        const x = get(id, sc, bot);
        if (x.done !== SEEDS.length) fail(`${id} x${sc} ${bot} 완주 ${x.done}/${SEEDS.length}`);
      }
    }
  }
  const [lo, hi] = TIER_REAL[d.tier];
  const human = get(id, 1, 'human');
  // 실제 시간은 프레임(1/60초)을 더해 재서 3분 AMRAP 이 180.00001초처럼 나온다. 한 프레임 안은 경계 안으로 본다
  if (human.real < lo - 1 / 60 || human.real > hi + 1 / 60) fail(`${id} 실시간 사람 봇 ${human.real.toFixed(1)}s 가 ${d.tier} 목표 ${lo}~${hi}s 밖`);
  if (Array.isArray(d.playSec)) {
    const late = get(id, 1, 'late');
    if (Math.abs(human.real - d.playSec[0]) > 1 || Math.abs(late.real - d.playSec[1]) > 1)
      fail(`${id} playSec ${d.playSec.join('~')} 이 측정(사람 ${human.real.toFixed(1)}, 늦음 ${late.real.toFixed(1)})과 다르다`);
  }
}

console.log('\n보상 되풀이 점검: 실제 1분당 원(같은 봇, 같은 배속의 amrap12 와 견줌. 괄호는 amrap12 대비 비율)');
console.log(['WOD'.padEnd(9), ' 배속', ...BEAT_BOT_KINDS.map((k) => pad(k, 13))].join(' '));
for (const sc of TIME_SCALES) {
  const ref = Object.fromEntries(BEAT_BOT_KINDS.map((k) => [k, get(REF, sc, k)]));
  console.log([REF.padEnd(9), pad(sc, 5), ...BEAT_BOT_KINDS.map((k) => pad(ref[k].ypm.toFixed(0), 13))].join(' '));
  for (const id of [...NEW_WODS, ...REPEAT_LEN]) {
    const cells = BEAT_BOT_KINDS.map((k) => {
      const x = get(id, sc, k);
      const base = get(REF, x.runScale, k); // 판이 실제로 돈 배속의 amrap12
      const ratio = x.ypm / base.ypm;
      if (ratio > 1.005) fail(`${id} x${sc}(도는 배속 ${x.runScale}) ${k} 1분당 ${x.ypm.toFixed(0)}원이 amrap12(${base.ypm.toFixed(0)})보다 많다`);
      return pad(`${x.ypm.toFixed(0)} (${ratio.toFixed(2)})`, 13);
    });
    console.log([id.padEnd(9), pad(sc, 5), ...cells].join(' '));
  }
}

console.log(ok ? '\n모든 기준 통과' : '\n기준 미달이 있다');
process.exit(ok ? 0 : 1);
