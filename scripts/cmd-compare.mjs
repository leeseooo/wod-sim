// 조작 후보 C 와 C2 봇 비교: 정확한 봇부터 연타 봇까지 12분 WOD 의 점수와 렙, 기술 점수를 찍는다(시드 고정, 코어만).
// 기준 C(v0, 바꾸지 않는다): 연타(mash)와 무작위(random)가 정확한 봇의 데드리프트 렙의 절반 이하여야 한다.
// 기준 C2(v1): 연타와 무작위는 정확한 봇 점수의 절반 이하, 사람 봇은 95% 이상, 늘 늦는 봇은 80% 이상이다.
// 사용: node scripts/cmd-compare.mjs
import process from 'node:process';
import { compareCmd, practiceCmd, CMD_BOT_KINDS } from '../src/sim/cmd-bots.js';
import { compareHold, practiceHold, HOLD_BOT_KINDS } from '../src/sim/hold-bots.js';

const r = compareCmd();
const pad = (v, n) => String(v).padStart(n);
console.log('12분 WOD, 시드 1~5 평균 (후보 C: 데드리프트만 커맨드, 버피 로잉은 B 막대)\n');
console.log(['봇'.padEnd(8), '  점수', ' 데드리프트', '  노렙', ' 기술점수'].join(' '));
for (const kind of CMD_BOT_KINDS) {
  const x = r[kind];
  console.log(
    [
      kind.padEnd(8),
      pad(x.points.toFixed(1), 6),
      pad(x.deadlift.toFixed(1), 10),
      pad(x.noReps.toFixed(1), 6),
      pad(x.form === null ? '-' : x.form.toFixed(0), 8),
    ].join(' '),
  );
}

console.log('\n연습 2분 데드리프트 렙(체력 없음)');
for (const kind of CMD_BOT_KINDS) {
  const p = practiceCmd({ bot: kind, seed: 1, sec: 120 });
  console.log(`  ${kind.padEnd(8)} ${pad(p.reps, 3)}렙, 기술점수 ${p.form ?? '-'}`);
}

const exact = r.exact.deadlift;
const ok = r.mash.deadlift <= exact * 0.5 && r.random.deadlift <= exact * 0.5;
console.log(
  `\n연타 ${r.mash.deadlift.toFixed(1)}렙, 무작위 ${r.random.deadlift.toFixed(1)}렙, 정확 ${exact.toFixed(1)}렙`,
);
console.log(ok ? '기준(연타와 무작위는 정확의 절반 이하) 통과' : '기준 미달');

// ---------- 조작 C2 (쥐고 갈아 누르기, 기준선 v1) ----------
const h = compareHold();
console.log('\n12분 WOD, 시드 1~5 평균 (조작 C2: 세 운동 모두 쥐고 갈아 누르기)\n');
console.log(['봇'.padEnd(8), '  점수', ' 데드', ' 버피', ' 로잉m', '  노렙', ' 기술점수'].join(' '));
for (const kind of HOLD_BOT_KINDS) {
  const x = h[kind];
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
  const cells = HOLD_BOT_KINDS.map((kind) => {
    const p = practiceHold({ bot: kind, seed: 1, ex, sec: 60 });
    return `${kind} ${p.reps}(${p.form ?? '-'})`;
  });
  console.log(`  ${ex.padEnd(9)} ${cells.join('  ')}`);
}

const hx = h.exact.points;
const ok2 =
  h.mash.points <= hx * 0.5 && h.random.points <= hx * 0.5 && h.human.points >= hx * 0.95 && h.late.points >= hx * 0.8;
console.log(
  `\nC2 연타 ${h.mash.points.toFixed(1)}점, 무작위 ${h.random.points.toFixed(1)}점, 사람 ${h.human.points.toFixed(1)}점, 늦음 ${h.late.points.toFixed(1)}점, 정확 ${hx.toFixed(1)}점`,
);
console.log(ok2 ? 'C2 기준 통과' : 'C2 기준 미달');
process.exit(ok && ok2 ? 0 : 1);
