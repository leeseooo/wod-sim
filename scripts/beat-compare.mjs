// 조작 S(스페이스 박자 맞추기) 봇 비교: 정확한 봇부터 연타 봇까지 12분 WOD 의 점수와 렙, 기술 점수를 찍는다(시드 고정, 코어만).
// 기준선 v1.3(S 여러 박, STEP 21-3): 연타는 0점, 노렙은 어떤 봇에도 없다. 무작위는 정확의 90% 이하, 사람은 80% 이상 93% 미만(v1.1 은 93% 이상),
// 늦음은 60% 이상 85% 미만, 기술 점수는 사람이 무작위보다 20점 이상 높다. 바뀐 근거는 docs/baselines.md v1.3.
// 12분 WOD 는 체력이 한계라 박을 못 맞춰도 점수가 크게 깎이지 않는다(대폭 쉬워진 조작). 그래서 무작위 상한을 0.5 가 아닌 0.9 로 둔다.
// 실력 차이는 박 품질이 피로에 들어가는 길(BEAT_TUNE.fatigueSlope)에서 난다.
// A, B, C, C2 의 기준선(scripts/bot-compare.mjs, cmd-compare.mjs)은 그대로 두고 따로 잰다.

import process from 'node:process';
import { BEAT_BOT_KINDS, compareBeat, practiceBeat } from '../src/sim/beat-bots.js';

const pad = (s, n) => String(s).padStart(n);
const r = compareBeat();

console.log('12분 WOD, 시드 1~5 평균 (조작 S: 스페이스 박자 맞추기)\n');
console.log(['봇'.padEnd(8), '  점수', ' 데드', ' 버피', ' 로잉m', '  노렙', ' 기술점수'].join(' '));
for (const kind of BEAT_BOT_KINDS) {
  const x = r[kind];
  console.log(
    [
      kind.padEnd(8),
      pad(x.points.toFixed(1), 6),
      pad(x.reps.deadlift.toFixed(1), 5),
      pad(x.reps.burpee.toFixed(1), 5),
      pad(x.reps.rowM.toFixed(0), 6),
      pad(x.noReps.toFixed(1), 6),
      pad(x.form === null ? '-' : x.form.toFixed(0), 8),
    ].join(' '),
  );
}

console.log('\n연습 1분 렙(체력 없음, 로잉은 스트로크)');
for (const ex of ['deadlift', 'burpee', 'rowing']) {
  const cells = BEAT_BOT_KINDS.map((kind) => {
    const p = practiceBeat({ bot: kind, seed: 1, ex, sec: 60 });
    return `${kind} ${p.reps}(${p.form ?? '-'})`;
  });
  console.log(`  ${ex.padEnd(9)} ${cells.join('  ')}`);
}

const x = r.exact.points;
const noRepFree = BEAT_BOT_KINDS.every((kind) => r[kind].noReps === 0);
const ok =
  noRepFree &&
  r.mash.points === 0 &&
  r.random.points <= x * 0.9 &&
  r.human.points >= x * 0.8 &&
  r.human.points < x * 0.93 &&
  r.human.form - r.random.form >= 20 &&
  r.late.points >= x * 0.6 &&
  r.late.points < x * 0.85;
console.log(
  `\nS 연타 ${r.mash.points.toFixed(1)}점, 무작위 ${r.random.points.toFixed(1)}점, 사람 ${r.human.points.toFixed(1)}점, 늦음 ${r.late.points.toFixed(1)}점, 정확 ${x.toFixed(1)}점`,
);
console.log(ok ? 'S 기준 통과' : 'S 기준 미달');
process.exit(ok ? 0 : 1);
