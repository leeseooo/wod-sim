// STEP 21-2: WOD 시간 압축을 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/timescale-e2e.mjs [url] [screenshotDir]   기본 http://127.0.0.1:5173/index.html, 스크린샷은 안 찍는다
//  1) T 키로 배속이 실시간 -> 5 -> 10 -> 30 -> 실시간으로 돌고 화면 글과 저장 설정이 따라간다
//  2) 판이 도는 중에는 T 가 안 먹는다
//  3) 10배속 판은 실제 약 72초에 끝나고(게임 시계는 12분), 결과 화면과 일지가 압축 판으로 구분된다
//  4) 실시간 판의 기록 키와 보상은 예전과 같다(압축 판과 따로 쌓인다)
//  5) 연습은 배속이 있어도 정상 속도다
// 스크린샷은 local/ 데이터가 없는 개발 서버(실제 동네 지도가 안 찍히는 곳)에서 찍는다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { skipCreator } from './skip-creator.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/index.html';
const shotDir = process.argv[3] ?? null;
if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle'],
});
const errors = [];
const results = [];
const ok = (name, detail) => results.push(`PASS ${name}: ${detail}`);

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
await page.evaluate(() => window.__wodSim.setManual(true)); // 화면은 직접 그리고, 시간은 hook 으로만 간다

const state = () => page.evaluate(() => window.__wodSim.wodState());
const text = (sel) => page.locator(sel).innerText();
const stored = (key) => page.evaluate((k) => localStorage.getItem(k), key);
const shot = async (name) => {
  if (shotDir) await page.screenshot({ path: path.join(shotDir, `${name}.png`) });
};

// 한 판을 pace 봇으로 끝까지 돌린다
async function playOut() {
  for (let i = 0; i < 400; i += 1) {
    const s = await page.evaluate(async () => {
      await window.__wodSim.botAdvance('pace', 10);
      return window.__wodSim.wodState();
    });
    if (s.phase === 'done') return s;
  }
  throw new Error('판이 끝나지 않았다');
}

// 1) T 키로 배속 돌리기
{
  let s = await state();
  assert.equal(s.timeScale, 1);
  assert.match(await text('#start-scale'), /실시간/);
  assert.equal(await stored('wod-sim.settings') === null || !/timeScale/.test(await stored('wod-sim.settings')), true);
  for (const [n, label] of [[5, '5배속'], [10, '10배속'], [30, '30배속']]) {
    await page.keyboard.press('KeyT');
    s = await state();
    assert.equal(s.timeScale, n);
    assert.match(await text('#start-scale'), new RegExp(label));
    assert.equal(JSON.parse(await stored('wod-sim.settings')).timeScale, n);
  }
  await page.keyboard.press('KeyT');
  s = await state();
  assert.equal(s.timeScale, 1);
  assert.match(await text('#start-scale'), /실시간/);
  assert.equal(/timeScale/.test((await stored('wod-sim.settings')) ?? ''), false); // 기본값은 저장에 안 붙는다
  ok('T 키', '실시간 -> 5 -> 10 -> 30 -> 실시간, 화면 글과 저장 설정이 따라간다');
}

// 2) 실시간 판을 먼저 돌려 기록 키와 보상을 잡아 둔다(압축 판과 비교용)
let plain;
{
  await page.evaluate(() => window.__wodSim.start());
  const s = await playOut();
  assert.equal(s.timeScale, 1);
  assert.equal(await page.locator('#res-scale').isHidden(), true); // 실시간 판 결과는 예전 그대로다
  plain = {
    yen: (await text('#res-reward')).trim(),
    log: JSON.parse(await stored('wod-sim.trainingLog')),
  };
  const last = plain.log.entries?.at(-1) ?? plain.log.at?.(-1);
  assert.ok(last, '실시간 판이 일지에 남는다');
  assert.equal(last.timeScale, undefined);
  ok('실시간 판', `보상 "${plain.yen}", 일지에 timeScale 칸이 없다`);
}

// 3) 10배속 판
{
  await page.evaluate(() => window.__wodSim.restart());
  await page.keyboard.press('KeyT'); // 5
  await page.keyboard.press('KeyT'); // 10
  let s = await state();
  assert.equal(s.timeScale, 10);
  assert.match(await text('#start-scale'), /10배속/);
  await shot('scale-start');
  await page.evaluate(() => window.__wodSim.start());
  // 실제 10초를 돌리면 게임 시계는 100초 간다(12:00 -> 10:20)
  await page.evaluate(() => window.__wodSim.botAdvance('pace', 10));
  s = await state();
  assert.ok(s.real > 9.9 && s.real < 10.2, `실제 시간 ${s.real}`);
  assert.ok(s.t > 99 && s.t < 102, `게임 시계 ${s.t}`);
  assert.match(await text('#timer'), /^10:[12]\d$/);
  assert.equal(await page.locator('#tscale').isHidden(), false);
  assert.match(await text('#tscale'), /10/);
  await shot('scale-run');
  // 2) 도는 중에는 T 가 안 먹는다
  await page.keyboard.press('KeyT');
  s = await state();
  assert.equal(s.timeScale, 10);
  ok('도는 중 T', '배속이 그대로다(10배속 유지)');
  s = await playOut();
  assert.ok(s.real > 71 && s.real < 76, `실제 시간 ${s.real}`);
  assert.ok(s.t >= 719.9, `게임 시계 ${s.t}`);
  assert.equal(await page.locator('#res-scale').isHidden(), false);
  assert.match(await text('#res-scale'), /10배속/);
  const yen = (await text('#res-reward')).trim();
  assert.notEqual(yen, plain.yen, '압축 판 보상은 실시간 판과 다르다');
  await shot('scale-result');
  const log = JSON.parse(await stored('wod-sim.trainingLog'));
  const entries = log.entries ?? log;
  const last = entries.at(-1);
  assert.equal(last.timeScale, 10); // 기록 키의 |x10 구분은 일지 항목의 이 칸에서 계산한다(core/training-log.js, 단위 테스트가 잡는다)
  ok('10배속 판', `실제 ${s.real.toFixed(1)}초, 게임 ${s.t.toFixed(0)}초, 보상 "${yen}", 일지 timeScale 10`);
}

// 4) 다시 실시간으로: 압축 판 기록과 섞이지 않는다
{
  await page.evaluate(() => window.__wodSim.restart());
  for (let i = 0; i < 4; i += 1) {
    if ((await state()).timeScale === 1) break;
    await page.keyboard.press('KeyT');
  }
  assert.equal((await state()).timeScale, 1);
  await page.evaluate(() => window.__wodSim.start());
  await playOut();
  assert.equal(await page.locator('#res-scale').isHidden(), true);
  const log = JSON.parse(await stored('wod-sim.trainingLog'));
  const entries = log.entries ?? log;
  assert.equal(entries.filter((e) => e.timeScale === 10).length, 1, '압축 기록이 하나 남아 있다');
  assert.equal(entries.filter((e) => e.timeScale === undefined).length, 2, '실시간 기록이 둘이다');
  ok('실시간 복귀', '결과에 압축 안내가 없고, 압축 기록은 따로 남아 있다');
}

// 5) 연습은 정상 속도
{
  await page.evaluate(() => window.__wodSim.restart());
  await page.evaluate(() => window.__wodSim.setTimeScale(30));
  await page.evaluate(() => window.__wodSim.practice('deadlift'));
  await page.evaluate(() => window.__wodSim.advance(2));
  const s = await state();
  assert.ok(s.t < 2.1, `연습 시계 ${s.t}`); // 30배속이면 60초가 흘렀을 것이다
  ok('연습', `30배속이 저장돼 있어도 연습 시계는 ${s.t.toFixed(1)}초(정상 속도)`);
  await page.evaluate(() => window.__wodSim.setTimeScale(1));
}

// 6) 성장도 같은 배율로 덜 큰다. 저장이 빈 새 탭 둘에서 실시간과 10배속을 한 판씩 돌려 능력치 합을 견준다
{
  const growthSum = async (timeScale) => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await skipCreator(p);
    await p.goto(url);
    await p.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
    await p.waitForTimeout(1200);
    await p.evaluate(() => window.__wodSim.goto('gym'));
    await p.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
    await p.evaluate(() => window.__wodSim.setManual(true));
    await p.evaluate((ts) => window.__wodSim.setTimeScale(ts), timeScale);
    await p.evaluate(() => window.__wodSim.start());
    for (let i = 0; i < 400; i += 1) {
      const done = await p.evaluate(async () => {
        await window.__wodSim.botAdvance('pace', 10);
        return window.__wodSim.wodState().phase === 'done';
      });
      if (done) break;
    }
    const a = JSON.parse(await p.evaluate(() => localStorage.getItem('wod-sim.athlete')));
    await c.close();
    return Object.values(a.stats ?? a).filter((v) => typeof v === 'number').reduce((x, y) => x + y, 0);
  };
  const plainSum = await growthSum(1);
  const packedSum = await growthSum(10);
  assert.ok(plainSum > 0, `실시간 성장 ${plainSum}`);
  assert.ok(packedSum > 0 && packedSum <= plainSum * 0.25, `10배속 성장 ${packedSum} 는 실시간 ${plainSum} 의 25% 이하`);
  ok('성장 배율', `실시간 +${plainSum.toFixed(1)}, 10배속 +${packedSum.toFixed(1)}`);
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(`\n콘솔 오류 ${errors.length}건`);
  for (const e of errors) console.log(`  ${e}`);
  process.exit(1);
}
console.log(`\n시간 압축 E2E ${results.length}개 통과`);
