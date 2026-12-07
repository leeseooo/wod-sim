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
//   7) 첫 판은 되풀이 판보다 첫 판 보너스(3000원, 200 XP, 배속 배율을 곱한 값)만큼만 더 받는다(STEP 26-1).
//      어느 WOD, 어느 봇, 어느 배속이든. 첫날 첫 WOD(first1)만 예외로 첫 판에 짧은 판 배율을 안 쓴다(온보딩 보상).
//   8) 짧은 판 되풀이로 XP 도 더 벌지 못한다: 실제 1분당 XP 가 같은 봇, 같은 도는 배속의 amrap12 보다 많지 않다(6번과 같은 판).
//      XP 는 수가 작아 한 판에 1 XP 안의 반올림은 같다고 보고, 그 덕에 넘은 판은 따로 적는다.
// 보상 표(STEP 26-1): WOD 마다 첫 판과 되풀이 판의 원과 XP, 새 8종 첫 판을 빈 지갑에서 잇달아 했을 때의 누적 원, XP, 레벨,
//   16종 모두의 되풀이 1분당 원과 XP(옛 판 포함, 참고), 연타 봇이 첫 판 보너스만 모으는 길의 수익.
// 12분 WOD 기준선(scripts/beat-compare.mjs)과 새 운동 비교(scripts/exercise-compare.mjs)는 따로 잰다.
// 봇 결과는 진행과 보상 검증일 뿐이다. 재미와 손맛은 사람이 판단한다.

import process from 'node:process';
import { BEAT_BOT_KINDS, simulateBeat } from '../src/sim/beat-bots.js';
import { FIRST_WOD_ID, WOD_IDS, WODS } from '../src/data/wods.js';

for (const id of ['tap12', 'combo45', 'switch2', 'emom3', 'heavy3', 'ladder3', 'fast975', 'all6'])
  if (!WOD_IDS.includes(id)) throw new Error(`${id} 가 WOD 목록에 없다`);
import { TIME_SCALES } from '../src/data/timescale.js';
import { ECON, levelForXp } from '../src/core/economy.js';
import { rewardMulOf } from '../src/core/timescale.js';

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
    xpm: mean(rs.map((r) => r.reward.xp)) / (real / 60),
    firstYen: mean(rs.map((r) => r.firstReward.yen)),
    firstXp: mean(rs.map((r) => r.firstReward.xp)),
    // 한 판 안에서 첫 판이 되풀이 판보다 더 받는 몫의 가장 큰 값(첫 판 보너스를 넘으면 배율이 빠진 것이다)
    firstGapYen: Math.max(...rs.map((r) => r.firstReward.yen - r.reward.yen)),
    firstGapXp: Math.max(...rs.map((r) => r.firstReward.xp - r.reward.xp)),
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

const xpRoundNotes = [];
console.log('\n보상 되풀이 점검: 실제 1분당 XP(같은 봇, 같은 배속의 amrap12 와 견줌. 괄호는 amrap12 대비 비율)');
console.log(['WOD'.padEnd(9), ' 배속', ...BEAT_BOT_KINDS.map((k) => pad(k, 13))].join(' '));
for (const sc of TIME_SCALES) {
  console.log([REF.padEnd(9), pad(sc, 5), ...BEAT_BOT_KINDS.map((k) => pad(get(REF, sc, k).xpm.toFixed(1), 13))].join(' '));
  for (const id of [...NEW_WODS, ...REPEAT_LEN]) {
    const cells = BEAT_BOT_KINDS.map((k) => {
      const x = get(id, sc, k);
      const base = get(REF, x.runScale, k);
      const ratio = x.xpm / base.xpm;
      // XP 는 원보다 수가 작아 반올림이 비율로 크게 보인다(45초 판의 기본 몫 60 x 45/720 = 3.75 가 4 가 된다).
      // 한 판에 1 XP 안의 반올림은 같다고 보고, 그 덕에 넘은 판은 따로 적는다
      const roundSlack = 1 / (x.real / 60);
      const why = `${id} x${sc}(도는 배속 ${x.runScale}) ${k} 1분당 ${x.xpm.toFixed(2)}XP, amrap12 ${base.xpm.toFixed(2)}XP`;
      if (x.xpm > base.xpm * 1.005 + roundSlack) fail(`${why} 보다 많다`);
      else if (ratio > 1.005) xpRoundNotes.push(`${why}(한 판 ${x.xp.toFixed(2)}XP, 반올림 1 XP 안)`);
      return pad(`${x.xpm.toFixed(1)} (${ratio.toFixed(2)})`, 13);
    });
    console.log([id.padEnd(9), pad(sc, 5), ...cells].join(' '));
  }
}
if (xpRoundNotes.length) console.log(`  반올림 덕에 amrap12 를 넘은 판(실패로 안 친다):\n    ${xpRoundNotes.join('\n    ')}`);

// 7) 첫 판과 되풀이 판의 차이는 첫 판 보너스뿐이다(first1 의 첫 판만 예외)
for (const id of WOD_IDS) {
  if (id === FIRST_WOD_ID) continue;
  for (const sc of TIME_SCALES) {
    for (const bot of BEAT_BOT_KINDS) {
      const x = get(id, sc, bot);
      const mul = rewardMulOf(x.runScale);
      const capYen = Math.round(ECON.yenFirstRun * mul) + 1; // 항목 합을 반올림하는 차이 1 안은 같다고 본다
      const capXp = Math.round(ECON.xpFirstRun * mul) + 1;
      if (x.firstGapYen > capYen || x.firstGapXp > capXp)
        fail(`${id} x${sc} ${bot} 첫 판이 되풀이보다 ${x.firstGapYen}원 ${x.firstGapXp}XP 더 받는다(보너스 ${capYen - 1}원 ${capXp - 1}XP 넘음)`);
    }
  }
}

console.log('\n첫 판과 되풀이 판(사람 봇, 1배속, 시드 1~5 평균. 첫 판은 보너스 3000원과 200 XP 포함)');
console.log(['WOD'.padEnd(9), '  실제s', '  첫판원', ' 되풀이원', '   차이', ' 첫판XP', ' 되풀이XP', ' 차이', ' 되풀이원/분', ' 되풀이XP/분'].join(' '));
for (const id of WOD_IDS) {
  const x = get(id, 1, 'human');
  console.log(
    [
      id.padEnd(9),
      pad(x.real.toFixed(0), 7),
      pad(x.firstYen.toFixed(0), 8),
      pad(x.yen.toFixed(0), 8),
      pad((x.firstYen - x.yen).toFixed(0), 7),
      pad(x.firstXp.toFixed(0), 7),
      pad(x.xp.toFixed(0), 8),
      pad((x.firstXp - x.xp).toFixed(0), 5),
      pad(x.ypm.toFixed(0), 11),
      pad(x.xpm.toFixed(1), 11),
    ].join(' '),
  );
}

console.log('\n새 8종 첫 판을 빈 지갑에서 잇달아(사람 봇, 1배속, 시드 1~5 평균)');
{
  let yen = 0;
  let xp = 0;
  let real = 0;
  for (const id of NEW_WODS) {
    const x = get(id, 1, 'human');
    yen += x.firstYen;
    xp += x.firstXp;
    real += x.real;
    console.log(`  ${id.padEnd(8)} +${x.firstYen.toFixed(0).padStart(5)}원 +${x.firstXp.toFixed(0).padStart(4)}XP  누적 ${yen.toFixed(0).padStart(6)}원 ${xp.toFixed(0).padStart(5)}XP 레벨 ${levelForXp(xp)}  실제 누적 ${(real / 60).toFixed(1)}분`);
  }
  const ref = get(REF, 1, 'human');
  console.log(`  견줌: amrap12 첫 판 ${ref.firstYen.toFixed(0)}원 ${ref.firstXp.toFixed(0)}XP, 되풀이 ${ref.yen.toFixed(0)}원 ${ref.xp.toFixed(0)}XP(12분)`);
}

console.log('\n연타 봇이 첫 판 보너스만 모으는 길(16종 첫 판, 시드 1~5 평균. 배속마다)');
console.log([' 배속', '   합계원', ' 합계XP', '  실제분', '  원/분', ' XP/분', '  레벨'].join(' '));
for (const sc of TIME_SCALES) {
  let yen = 0;
  let xp = 0;
  let real = 0;
  for (const id of WOD_IDS) {
    const x = get(id, sc, 'mash');
    yen += x.firstYen;
    xp += x.firstXp;
    real += x.real;
  }
  console.log([pad(sc, 5), pad(yen.toFixed(0), 9), pad(xp.toFixed(0), 7), pad((real / 60).toFixed(1), 8), pad((yen / (real / 60)).toFixed(0), 7), pad((xp / (real / 60)).toFixed(1), 6), pad(levelForXp(xp), 6)].join(' '));
}
{
  const ref = get(REF, 1, 'human');
  console.log(`  견줌: 사람 봇 amrap12 되풀이 실제 1분당 ${ref.ypm.toFixed(0)}원 ${ref.xpm.toFixed(1)}XP. 첫 판 보너스는 WOD 마다 한 번뿐이다`);
}

console.log('\n참고: 옛 판을 포함한 16종 되풀이 실제 1분당 원(같은 봇, 1배속. 괄호는 amrap12 대비. 기준 6, 8 은 새 8종과 first1, mix2 만 본다)');
console.log(['WOD'.padEnd(9), ...BEAT_BOT_KINDS.map((k) => pad(k, 13))].join(' '));
for (const id of WOD_IDS) {
  const cells = BEAT_BOT_KINDS.map((k) => {
    const x = get(id, 1, k);
    const base = get(REF, 1, k);
    return pad(`${x.ypm.toFixed(0)} (${(x.ypm / base.ypm).toFixed(2)})`, 13);
  });
  console.log([id.padEnd(9), ...cells].join(' '));
}

console.log(ok ? '\n모든 기준 통과' : '\n기준 미달이 있다');
process.exit(ok ? 0 : 1);
