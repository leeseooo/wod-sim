// STEP 25 새 운동(스키에르그, 월볼, 스러스터) 봇 비교. 조작 S 그대로, 시드 1~5 평균(코어만).
//   1) 연습 1분: 운동마다 정확, 사람, 늦음, 무작위, 연타 봇의 렙(스키는 스트로크), 노렙, 기술 점수.
//   2) 검증 WOD mix2(월볼 6, 스러스터 5, 스키 100m 를 2라운드): 봇마다 점수, 렙, 노렙, 걸린 시간.
//   3) 지친 채로 mix2: 모든 부위 피로 0.9 에서 시작한다. 월볼 노렙이 「지침 + 늦은 박」에서만 나는지 본다.
// 기준: 연타는 연습과 WOD 모두 0. 정확이 연습과 WOD 에서 다른 봇보다 낮지 않다. 온전할 때 노렙은 어떤 봇에도 없다.
//   지쳤을 때 정확은 노렙 0, 늦음은 월볼 노렙이 생긴다(노렙 길이 살아 있다).
// 12분 WOD 기준선(scripts/beat-compare.mjs)은 따로 잰다. 이 스크립트는 그 수치를 바꾸지 않는다.

import process from 'node:process';
import { BEAT_BOT_KINDS, practiceBeat, simulateBeat } from '../src/sim/beat-bots.js';
import { NEW_EXERCISES } from '../src/data/exercises.js';

const SEEDS = [1, 2, 3, 4, 5];
const pad = (s, n) => String(s).padStart(n);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const fmt = (v, d = 1) => (v === null || Number.isNaN(v) ? '-' : v.toFixed(d));
const formMean = (rs) => {
  const xs = rs.map((r) => r.form).filter((f) => f !== null);
  return xs.length ? mean(xs) : null;
};

let ok = true;
const fail = (msg) => {
  ok = false;
  console.log(`  미달: ${msg}`);
};

console.log('연습 1분, 시드 1~5 평균 (체력 없음, 스키에르그는 스트로크)\n');
console.log(['운동'.padEnd(9), ...BEAT_BOT_KINDS.map((k) => pad(k, 16))].join(' '));
const practice = {};
for (const ex of NEW_EXERCISES) {
  practice[ex] = {};
  const cells = [];
  for (const kind of BEAT_BOT_KINDS) {
    const rs = SEEDS.map((seed) => practiceBeat({ bot: kind, seed, ex, sec: 60 }));
    const x = {
      reps: mean(rs.map((r) => r.reps)),
      noReps: mean(rs.map((r) => r.noReps)),
      form: formMean(rs),
    };
    practice[ex][kind] = x;
    cells.push(pad(`${fmt(x.reps)} n${fmt(x.noReps)} f${fmt(x.form, 0)}`, 16));
  }
  console.log([ex.padEnd(9), ...cells].join(' '));
}
console.log('  (렙 n노렙 f기술점수)');

for (const ex of NEW_EXERCISES) {
  const p = practice[ex];
  if (p.mash.reps !== 0) fail(`${ex} 연습에서 연타가 ${p.mash.reps} 렙`);
  for (const kind of BEAT_BOT_KINDS) {
    if (p[kind].reps > p.exact.reps) fail(`${ex} 연습에서 ${kind}(${p[kind].reps}) 가 정확(${p.exact.reps})보다 많다`);
    if (p[kind].noReps !== 0) fail(`${ex} 연습에서 ${kind} 노렙 ${p[kind].noReps}`);
  }
}

function wodTable(title, opts) {
  console.log(`\n${title}\n`);
  console.log(
    ['봇'.padEnd(8), '  점수', ' 월볼', ' 스러', ' 스키m', ' 월볼노렙', ' 노렙합', '  시간s', ' 기술점수'].join(' '),
  );
  const out = {};
  for (const kind of BEAT_BOT_KINDS) {
    const rs = SEEDS.map((seed) => simulateBeat({ bot: kind, seed, wodId: 'mix2', ...opts }));
    const x = {
      points: mean(rs.map((r) => r.points)),
      wallball: mean(rs.map((r) => r.reps.wallball ?? 0)),
      thruster: mean(rs.map((r) => r.reps.thruster ?? 0)),
      skiM: mean(rs.map((r) => r.skiM)),
      wbNoReps: mean(rs.map((r) => r.noRepsBy.wallball ?? 0)),
      noReps: mean(rs.map((r) => r.noReps)),
      sec: mean(rs.map((r) => r.t)),
      form: formMean(rs),
    };
    out[kind] = x;
    console.log(
      [
        kind.padEnd(8),
        pad(fmt(x.points), 6),
        pad(fmt(x.wallball), 5),
        pad(fmt(x.thruster), 5),
        pad(fmt(x.skiM, 0), 6),
        pad(fmt(x.wbNoReps), 9),
        pad(fmt(x.noReps), 7),
        pad(fmt(x.sec, 0), 7),
        pad(fmt(x.form, 0), 8),
      ].join(' '),
    );
  }
  return out;
}

const fresh = wodTable('검증 WOD mix2(월볼 6, 스러스터 5, 스키 100m x 2라운드), 시드 1~5 평균', {});
if (fresh.mash.points !== 0) fail(`mix2 에서 연타가 ${fresh.mash.points} 점`);
for (const kind of BEAT_BOT_KINDS) {
  if (fresh[kind].points > fresh.exact.points + 1e-9) fail(`mix2 에서 ${kind} 가 정확보다 점수가 높다`);
  if (fresh[kind].noReps !== 0) fail(`온전한 mix2 에서 ${kind} 노렙 ${fresh[kind].noReps}`);
}

const tired = wodTable('지친 채로(모든 부위 피로 0.9) mix2, 시드 1~5 평균', { fatigue: 0.9 });
if (tired.exact.wbNoReps !== 0) fail(`지친 mix2 에서 정확 봇 월볼 노렙 ${tired.exact.wbNoReps}`);
if (!(tired.late.wbNoReps > 0)) fail('지친 mix2 에서 늦음 봇 월볼 노렙이 없다(노렙 길이 죽었다)');
if (tired.mash.points !== 0) fail(`지친 mix2 에서 연타가 ${tired.mash.points} 점`);

// STEP 25-1: 노렙이 이어지면 HUD 가 「손을 떼고 쉬어요」 를 띄운다(core/norep-rest.js). 그 안내를 따르면 다시 되는지 본다.
// 판정과 힘은 그대로다. 쉬어서 풀린 피로만으로 진행되어야 한다.
const rested = wodTable('지친 채로(피로 0.9) mix2, 노렙이 이어지면 안내대로 쉰다, 시드 1~5 평균', { fatigue: 0.9, heedRest: true });
const WB_TOTAL = 12; // mix2 월볼 6 x 2라운드
if (!(rested.late.wallball >= WB_TOTAL)) fail(`쉬어도 지친 늦음 봇이 월볼을 다 못 한다(${rested.late.wallball}/${WB_TOTAL})`);
if (!(rested.late.points > tired.late.points)) fail('쉬라는 안내를 따라도 지친 늦음 봇 점수가 늘지 않는다');
for (const kind of ['exact', 'human', 'late', 'random']) {
  if (rested[kind].points + 1e-9 < tired[kind].points) fail(`쉬라는 안내를 따르면 ${kind} 점수가 준다`);
  if (rested[kind].wbNoReps > tired[kind].wbNoReps + 1e-9) fail(`쉬라는 안내를 따르면 ${kind} 월볼 노렙이 는다`);
}
if (rested.mash.points !== 0) fail(`쉬는 안내를 따른 mix2 에서 연타가 ${rested.mash.points} 점`);

console.log(ok ? '\n새 운동 기준 통과' : '\n새 운동 기준 미달');
process.exit(ok ? 0 : 1);
