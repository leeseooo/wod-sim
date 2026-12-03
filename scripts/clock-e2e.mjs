// STEP 3: 실시간 시계를 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/clock-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 경쟁 판: 메인 스레드를 몇 초 막아(가려진 탭, 밀린 프레임) 두어도 WOD 시계가 실제 경과 시간을 따라간다
//  2) 타임캡: 막힌 사이 시간 제한을 넘으면 정확히 720초에서 끝나고, 그 뒤 점수가 늘지 않으며 보상은 한 번만 들어간다
//  3) 연습: 같은 식으로 막아도 한 프레임에 조금만 가고, 점수와 지갑에 아무 일도 없다
import assert from 'node:assert/strict';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { skipCreator } from './skip-creator.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/index.html';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle'],
});
const errors = [];

async function session() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      errors.push(`console.error: ${m.text()}`);
  });
  await skipCreator(page);
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__wodSim.goto('gym'));
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  return { ctx, page };
}

// 메인 스레드를 ms 만큼 막는다(rAF 가 멈춘 것과 같다)
const block = (page, ms) =>
  page.evaluate((m) => {
    const end = performance.now() + m;
    while (performance.now() < end);
  }, ms);

const state = (page) => page.evaluate(() => window.__wodSim.wodState());
const results = [];
const ok = (name, detail) => {
  results.push(`PASS ${name}: ${detail}`);
};

// 1) 경쟁 판 실시간
{
  const { ctx, page } = await session();
  await page.evaluate(() => window.__wodSim.start());
  const t0 = Date.now();
  await page.waitForTimeout(2000);
  await block(page, 3000);
  await page.waitForTimeout(1000);
  const s = await state(page);
  const wall = (Date.now() - t0) / 1000;
  assert.equal(s.phase, 'run');
  assert.ok(Math.abs(s.t - wall) < 0.5, `시계 ${s.t.toFixed(2)} 초, 실제 ${wall.toFixed(2)} 초`);
  ok('경쟁 판 실시간', `WOD 시계 ${s.t.toFixed(2)}초, 실제 ${wall.toFixed(2)}초`);
  await ctx.close();
}

// 2) 타임캡
{
  const { ctx, page } = await session();
  const before = await page.evaluate(() => window.__wodSim.wallet());
  await page.evaluate(() => {
    window.__wodSim.start();
    window.__wodSim.advance(716);
    window.__wodSim.press(true); // 스페이스를 누른 채로 막힌다
  });
  await block(page, 8000);
  await page.waitForTimeout(300);
  const a = await state(page);
  assert.equal(a.phase, 'done');
  assert.equal(a.t, 720);
  const reward = await page.evaluate(() => window.__wodSim.lastReward());
  assert.ok(reward, '보상이 결과에 있어야 한다');
  const w1 = await page.evaluate(() => window.__wodSim.wallet());
  await page.waitForTimeout(1500);
  const b = await state(page);
  const w2 = await page.evaluate(() => window.__wodSim.wallet());
  assert.equal(b.points, a.points, '끝난 뒤 점수가 늘면 안 된다');
  assert.equal(b.t, 720);
  assert.deepEqual(w2, w1, '보상이 두 번 들어가면 안 된다');
  assert.notDeepEqual(w1, before, '한 번은 들어가야 한다');
  ok('타임캡', `끝 ${a.t}초, 점수 ${a.points} 유지, 지갑 변화 1회`);
  await ctx.close();
}

// 3) 연습
{
  const { ctx, page } = await session();
  const before = await page.evaluate(() => window.__wodSim.wallet());
  await page.evaluate(() => window.__wodSim.practice('deadlift'));
  const t0 = (await state(page)).t;
  await block(page, 4000);
  await page.waitForTimeout(500);
  const s = await state(page);
  const after = await page.evaluate(() => window.__wodSim.wallet());
  assert.equal(s.phase, 'ready');
  assert.equal(s.points, 0);
  assert.ok(s.t - t0 < 1.5, `연습 시계가 밀린 시간을 다 따라가면 안 된다(${s.t - t0})`);
  assert.deepEqual(after, before, '연습은 지갑에 영향이 없어야 한다');
  ok('연습', `시계 +${(s.t - t0).toFixed(2)}초(4초 막음), 점수 0, 지갑 그대로`);
  await ctx.close();
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(`FAIL 오류 ${errors.length}건`);
  for (const e of errors.slice(0, 5)) console.log(` ${e}`);
  process.exit(1);
}
console.log('오류 0건');
