// STEP 1: 바벨 무게가 실제 난이도에 이어지는지 Chrome 으로 본다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/load-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
// 같은 봇, 같은 시드로 45, 135, 225 lb 를 각각 90초 돌려 점수와 피로를 비교하고, 판 도중 무게가 안 바뀌는지 본다.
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
let step = '';

async function session(setup) {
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
  await setup(page);
  return { ctx, page };
}

const results = {};
try {
  for (const lb of [45, 135, 225]) {
    step = `${lb} lb`;
    const { ctx, page } = await session(async (p) => {
      if (lb === 45) await p.evaluate(() => window.__wodSim.setBarbell('bar45', []));
      if (lb === 225) await p.click('.pl-chip[data-target="225"]');
    });
    const total = await page.locator('.pl-total').textContent();
    assert.match(total, new RegExp(`${lb} lb`));
    const ready = await page.evaluate(() => window.__wodSim.wodState());
    await page.evaluate(() => window.__wodSim.setManual(true));
    await page.evaluate(() => window.__wodSim.start());
    // 판 도중 원판을 바꿔도(개발 훅) 시작한 판의 난이도는 그대로여야 한다
    await page.evaluate(() => window.__wodSim.setBarbell('bar45', ['p45', 'p45', 'p45']));
    await page.evaluate(() => window.__wodSim.botAdvance('pace', 90));
    const s = await page.evaluate(() => window.__wodSim.wodState());
    results[lb] = { loadRel: ready.loadRel, runLoadRel: s.loadRel, points: s.points, reps: s.reps };
    await page.screenshot({ path: `docs/assets/step1/step1-${lb}.png` });
    await ctx.close();
  }
  console.table(results);
  step = '비교';
  assert.equal(results[135].loadRel, 0.5);
  assert.equal(results[45].loadRel, 0);
  assert.equal(results[225].loadRel, 1);
  for (const lb of [45, 135, 225]) assert.equal(results[lb].runLoadRel, results[lb].loadRel);
  assert.ok(results[45].points > results[135].points, '가벼우면 더 많이 한다');
  assert.ok(results[135].points > results[225].points, '무거우면 덜 한다');
  assert.equal(errors.length, 0, errors.join('\n'));
  console.log('통과');
} catch (e) {
  console.error(`실패(${step}):`, e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
