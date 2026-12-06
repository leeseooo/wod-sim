// STEP 25 새 운동(스키에르그, 월볼, 스러스터) 접촉 스크린샷: 게임 카메라 한 장과 손, 장비 가까이 몇 장을 남자, 여자로 찍는다.
// 사용: node scripts/exercise-shots.mjs <개발 서버 주소> [출력폴더]   기본 출력 docs/assets/step25
// 개발 서버가 떠 있어야 한다. local/ 동네 데이터가 없는 상태에서 찍는다(박스 장면만 찍지만 문서용 원칙을 지킨다).
// 연습 모드에서 exact 봇을 프레임 단위로 돌려 정한 시각의 자세를 만든 뒤 찍는다. 자세마다 probe 로 손과 장비의 거리를 같이 적는다.
// 거리는 손 뼈 원점(손목 쪽)에서 잰다. 손바닥 가운데는 원점에서 약 0.08 m 앞이라 손잡이는 약 0.08, 공은 반지름 0.178 에 그만큼 더한 값이면 닿은 것이다.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/index.html';
const outDir = path.resolve(process.argv[3] ?? 'docs/assets/step25');
fs.mkdirSync(outDir, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// [운동, 연습을 몇 초 돌린 뒤 찍을지 목록, 가까이 볼 카메라(위치, 보는 점)]
const PLAN = [
  [
    'skierg',
    [0.6, 1.1, 1.6, 2.1],
    {
      side: [
        [2.6, 1.4, 0.2],
        [0, 1.2, 0.25],
      ],
    },
  ],
  [
    'wallball',
    [0.6, 1.2, 1.8, 2.4],
    {
      side: [
        [3.4, 1.8, -0.6],
        [0, 1.8, 0.4],
      ],
    },
  ],
  [
    'thruster',
    [0.6, 1.2, 1.8, 2.4],
    {
      side: [
        // 옆에서 보면 바 끝 원판이 손을 가린다. 앞쪽 대각선에서 랙과 머리 위를 같이 본다
        [1.1, 1.7, 2.1],
        [0, 1.55, 0],
      ],
    },
  ],
];

const dist = (a, b) => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : null);
// 손에서 바 축(Grip_L 과 Grip_R 을 잇는 선)까지의 거리. Grip 은 데드리프트 손 폭 표시라서 스러스터(어깨 폭)는 축 방향으로 떨어져 있다
const toAxis = (p, a, b) => {
  if (!p || !a || !b) return null;
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d);
  const u = d.map((v) => v / len);
  const w = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const along = w[0] * u[0] + w[1] * u[1] + w[2] * u[2];
  return Math.hypot(w[0] - along * u[0], w[1] - along * u[1], w[2] - along * u[2]);
};
const fmt = (d) => (d == null ? '-' : d.toFixed(3));

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle'],
});
const notes = [];
const errors = [];
try {
  for (const sex of ['male', 'female']) {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 720 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${sex} pageerror: ${e.message}`));
    await page.addInitScript((s) => {
      try {
        localStorage.clear();
        localStorage.setItem(
          'wod-sim.profile',
          JSON.stringify({ created: true, name: '검수', sex: s }),
        );
        localStorage.setItem('wod-sim.settings', JSON.stringify({ v: 1, introSeen: true }));
      } catch {}
    }, sex);
    await page.goto(url);
    await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
    await page.waitForTimeout(2500);
    const hook = (fn, arg) => page.evaluate(fn, arg);
    await hook(() => window.__wodSim.goto('gym'));
    await page.waitForTimeout(800);
    for (const [ex, times, cams] of PLAN) {
      await hook(() => window.__wodSim.restart());
      await hook(() => window.__wodSim.setManual(true));
      await hook((e) => window.__wodSim.practice(e), ex);
      await page.waitForTimeout(400);
      let at = 0;
      for (const [i, t] of times.entries()) {
        // 봇을 1/60 초씩 돌려 t 초까지 간다(그림도 프레임마다 그린다)
        await hook(
          async ([from, to]) => {
            for (let x = from; x < to - 1e-9; x += 1 / 60)
              await window.__wodSim.botAdvance('pace', 1 / 60);
          },
          [at, t],
        );
        at = t;
        const p = await hook(() => window.__wodSim.probe());
        const s = await hook(() => window.__wodSim.state());
        const gap =
          ex === 'skierg'
            ? `손-손잡이 L ${fmt(dist(p.hand_l, p.Handle_L))} R ${fmt(dist(p.hand_r, p.Handle_R))}`
            : ex === 'wallball'
              ? `공 중심 y ${p.Ball ? p.Ball[1].toFixed(2) : '-'}, 손-공 ${fmt(Math.min(dist(p.hand_l, p.Ball) ?? 9, dist(p.hand_r, p.Ball) ?? 9))}`
              : `손-바 축 L ${fmt(toAxis(p.hand_l, p.Grip_L, p.Grip_R))} R ${fmt(toAxis(p.hand_r, p.Grip_L, p.Grip_R))}`;
        const name = `${ex}-${sex}-${i + 1}`;
        // 게임 카메라 그대로 한 장(첫 자세만), 가까이 한 장
        if (i === 0) {
          await page.screenshot({
            path: path.join(outDir, `${ex}-${sex}-game.jpg`),
            type: 'jpeg',
            quality: 80,
          });
        }
        const [pos, look] = cams.side;
        await hook(([a, b]) => window.__wodSim.setCamera(...a, ...b), [pos, look]);
        await page.waitForTimeout(120);
        await page.screenshot({
          path: path.join(outDir, `${name}.jpg`),
          type: 'jpeg',
          quality: 80,
        });
        notes.push(`| ${name} | ${t.toFixed(1)} 초 | ${s.phase ?? s.ex ?? ''} | ${gap} |`);
      }
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}
fs.writeFileSync(
  path.join(outDir, 'contact.md'),
  [
    '| 장면 | 연습 시각 | 상태 | 접촉 거리(m) |',
    '| --- | --- | --- | --- |',
    ...notes,
    '',
    ...errors,
  ].join('\n') + '\n',
);
console.log(notes.join('\n'));
if (errors.length) {
  console.log(errors.join('\n'));
  process.exitCode = 1;
}
