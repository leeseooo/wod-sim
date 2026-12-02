// 조작 후보 A-1(페이스 다이얼) 봇 비교: 고정 강도 3종과 적응형이 12분 WOD 에서 낸 점수를 찍는다(시드 고정, 코어만).
// 기준: 고정 전력과 고정 편하게가 적응형을 압도하지 않고(적응형 대비 +3% 이하), 적응형이 고정 중 최고의 -3% 이상이다.
//       그리고 A 모드 rush, pace 점수와 크게 벗어나지 않는다(±25%).
// 사용: node scripts/a1-compare.mjs
import process from 'node:process';
import { compareA1, referenceA, A1_BOT_KINDS, A1_SEEDS } from '../src/sim/a1-bots.js';

const NAMES = {
  fixed0: 'fixed0   (항상 편하게)',
  fixed1: 'fixed1   (항상 가운데)',
  fixed2: 'fixed2   (항상 전력)',
  adaptive: 'adaptive (체력 보고 조절)',
};
const pad = (v, n) => String(v).padStart(n);

const ref = referenceA();
const r = compareA1();
console.log(
  `12분 WOD, 시드 ${A1_SEEDS.join(', ')} 평균 (스페이스는 A 봇이 누르고 강도 키만 이 봇이 맡는다)\n`,
);
console.log(`기준 A: rush ${ref.rush.toFixed(1)}점, pace ${ref.pace.toFixed(1)}점\n`);

let ok = true;
for (const base of Object.keys(r)) {
  console.log(`[바탕 ${base}]`);
  console.log(
    [
      '봇'.padEnd(26),
      '  평균',
      '  최소',
      '  최대',
      '  노렙',
      ' W바닥(초)',
      ' 편하게/가운데/전력(초)',
    ].join(' '),
  );
  for (const kind of A1_BOT_KINDS) {
    const x = r[base][kind];
    console.log(
      [
        NAMES[kind].padEnd(26),
        pad(x.mean.toFixed(1), 6),
        pad(x.min, 6),
        pad(x.max, 6),
        pad(x.noReps.toFixed(1), 6),
        pad(x.depletedSec.toFixed(0), 9),
        '  ' + x.secAt.map((s) => pad(s.toFixed(0), 4)).join(' '),
      ].join(' '),
    );
  }
  const ad = r[base].adaptive.mean;
  const fixedBest = Math.max(...['fixed0', 'fixed1', 'fixed2'].map((k) => r[base][k].mean));
  const c1 = ad >= fixedBest * 0.97;
  const c2 = r[base].fixed2.mean <= ad * 1.03 && r[base].fixed0.mean <= ad * 1.03;
  console.log(
    `  적응형 ${ad.toFixed(1)} / 고정 최고 ${fixedBest.toFixed(1)}: ${c1 ? '통과' : '미달'}(적응형이 고정 최고의 97% 이상), 고정 전력 편하게 ${c2 ? '압도 안 함' : '압도함'}\n`,
  );
  ok = ok && c1 && c2;
}
const refBase = { rush: ref.rush, pace: ref.pace };
for (const base of Object.keys(r)) {
  const ad = r[base].adaptive.mean;
  const near = Math.abs(ad - refBase[base]) / refBase[base] <= 0.25;
  console.log(
    `A ${base} ${refBase[base].toFixed(1)} 대 적응형 ${ad.toFixed(1)}: ${near ? '±25% 안' : '±25% 밖'}`,
  );
  ok = ok && near;
}
console.log(ok ? '\n전체 기준 통과' : '\n기준 미달');
process.exit(ok ? 0 : 1);
