// 조작 후보 A-2 봇 비교: 이벤트를 처리하는 정도에 따른 12분 WOD 점수를 찍는다(시드 고정, 코어만).
// 기준: 처리 > 늦음 > 무시 순이고, 연타는 처리보다 높지 않으며, 무시도 A 모드 점수에서 크게 벗어나지 않는다.
// 사용: node wod-sim/scripts/a2-compare.mjs
import process from 'node:process';
import { compareA2, A2_BOT_KINDS, SEEDS } from '../src/sim/a2-bots.js';
import { compare } from '../src/sim/bots.js';

const r = compareA2();
const base = compare({ seeds: SEEDS, kinds: ['pace'], modes: ['A'] }).A.pace;
const pad = (v, n) => String(v).padStart(n);
const NAMES = {
  handle: 'handle (이벤트 처리)',
  late: 'late   (반응 늦음)',
  ignore: 'ignore (이벤트 무시)',
  mash: 'mash   (아무 키 연타)',
};

console.log(`12분 WOD, 시드 ${SEEDS.join(', ')} 평균 (후보 A-2, 스페이스는 페이스 봇)\n`);
console.log(
  [
    '봇'.padEnd(22),
    '  평균',
    '  최소',
    '  최대',
    ' SAVE',
    ' SLIP',
    ' CALM',
    ' GASP',
    ' W바닥(초)',
  ].join(' '),
);
console.log(
  [
    'A 모드 pace (기준)'.padEnd(22),
    pad(base.mean.toFixed(1), 6),
    pad(base.min, 6),
    pad(base.max, 6),
    pad('-', 5),
    pad('-', 5),
    pad('-', 5),
    pad('-', 5),
    pad(base.depletedSec.toFixed(0), 9),
  ].join(' '),
);
for (const kind of A2_BOT_KINDS) {
  const x = r[kind];
  console.log(
    [
      NAMES[kind].padEnd(22),
      pad(x.points.toFixed(1), 6),
      pad(x.min, 6),
      pad(x.max, 6),
      pad(x.SAVE.toFixed(1), 5),
      pad(x.SLIP.toFixed(1), 5),
      pad(x.CALM.toFixed(1), 5),
      pad(x.GASP.toFixed(1), 5),
      pad(x.depletedSec.toFixed(0), 9),
    ].join(' '),
  );
}

const p = (k) => r[k].points;
const checks = [
  ['처리 > 늦음', p('handle') > p('late')],
  ['늦음 > 무시', p('late') > p('ignore')],
  ['연타 <= 처리', p('mash') <= p('handle')],
  ['무시가 처리의 85% 이상', p('ignore') >= p('handle') * 0.85],
  ['처리가 A 기준의 90~115%', p('handle') >= base.mean * 0.9 && p('handle') <= base.mean * 1.15],
];
console.log('');
for (const [name, ok] of checks) console.log(`${ok ? '통과' : '미달'}  ${name}`);
process.exit(checks.every((c) => c[1]) ? 0 : 1);
