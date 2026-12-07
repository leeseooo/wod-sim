// STEP 4: WOD 정의(data/wods.js)대로 판이 도는지 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/wod-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 시작 화면에서 W 키로 WOD 를 바꾸면 설명과 시계가 따라 바뀐다
//  2) 12분 AMRAP 은 기존과 같은 점수(조작 S 정확 봇 162)다
//  3) 입문 5분 AMRAP 이 5분에 끝나고 결과와 보상이 나온다
//  4) 3라운드 포 타임이 완주 시간으로 끝나고 결과 화면이 시간을 보여 준다
//  5) 연습은 WOD 를 바꿔도 점수와 보상이 없다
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

// 1) W 키
{
  await page.keyboard.press('KeyW');
  let s = await state();
  assert.equal(s.wodId, 'intro5');
  assert.match(await text('#start-desc'), /5분 AMRAP/);
  assert.match(await text('#start-wod'), /입문 5분/);
  assert.equal(await text('#timer'), '05:00');
  await page.keyboard.press('KeyW');
  s = await state();
  assert.equal(s.wodId, 'fortime3');
  assert.match(await text('#start-desc'), /3라운드 포 타임/);
  assert.equal(await text('#round'), 'ROUND 1 / 3');
  // STEP 10 에서 WOD 가 늘었다: 스프린트 8분, 5라운드 포 타임, 칩퍼를 지나 12분으로 돌아온다
  // STEP 21-3: 맨 끝에 첫 WOD(first1)가 하나 더 생겨 칩퍼 다음에 들렀다가 12분으로 돌아온다
  // STEP 25: 새 운동 맛보기(mix2)가 맨 끝에 더해졌다
  // STEP 26: 새 WOD 8종(입문 3, 일반 3, 도전 2)이 맨 끝에 더해졌다
  for (const id of [
    'sprint8', 'fortime5', 'chipper', 'first1', 'mix2',
    'tap12', 'combo45', 'switch2', 'emom3', 'heavy3', 'ladder3', 'fast975', 'all6',
    'amrap12',
  ]) {
    await page.keyboard.press('KeyW');
    s = await state();
    assert.equal(s.wodId, id);
  }
  assert.equal(await text('#timer'), '12:00');
  ok(
    'W 키',
    '12분 → 입문 5분 → 포 타임 → 스프린트 → 5라운드 → 칩퍼 → 첫 WOD → 새 운동 맛보기 → 새 WOD 8종 → 12분으로 돈다, 설명과 시계가 따라 바뀜',
  );
}

// 2) 12분 AMRAP 회귀
{
  await page.evaluate(() => window.__wodSim.start());
  const s = await playOut();
  assert.equal(s.points, 162);
  assert.equal(s.text, '4 + 2');
  assert.equal(s.t, 720);
  ok('12분 AMRAP', `${s.points}점 (${s.text}), STEP 21-4 의 S 기준선(정확 봇 162)과 같음`);
}

// 3) 입문 5분
{
  await page.evaluate(() => window.__wodSim.restart());
  assert.equal(await page.evaluate(() => window.__wodSim.setWod('intro5')), true);
  const before = await page.evaluate(() => window.__wodSim.wallet());
  await page.evaluate(() => window.__wodSim.start());
  const s = await playOut();
  assert.equal(s.t, 300);
  assert.ok(s.points > 20, `점수 ${s.points}`);
  assert.equal(await page.locator('#result').isVisible(), true);
  assert.match(await text('#res-rounds'), /^\d+ \+ \d+$/);
  const after = await page.evaluate(() => window.__wodSim.wallet());
  assert.ok(after.yen > before.yen, '보상이 들어가야 한다');
  assert.ok((await text('#res-reward')).length > 0);
  ok('입문 5분', `${s.points}점 (${s.text}), 300초에 끝, 보상 +${after.yen - before.yen}원`);
  await page.screenshot({
    path: new URL('../docs/assets/step4/intro5-result.png', import.meta.url).pathname,
  });
}

// 4) 포 타임
{
  await page.evaluate(() => window.__wodSim.restart());
  assert.equal(await page.evaluate(() => window.__wodSim.setWod('fortime3')), true);
  const before = await page.evaluate(() => window.__wodSim.wallet());
  await page.evaluate(() => window.__wodSim.start());
  const mid = await page.evaluate(async () => {
    await window.__wodSim.botAdvance('pace', 60);
    return window.__wodSim.wodState();
  });
  assert.match(await text('#timer'), /^0\d:\d\d$/); // 지난 시간(60초대)
  assert.ok(mid.t > 59 && mid.t < 61);
  assert.match(await text('#round'), /^ROUND \d \/ 3$/);
  const s = await playOut();
  assert.equal(s.result.completed, true);
  assert.equal(s.points, 60);
  assert.equal(s.round, 3);
  assert.ok(s.t < 600);
  assert.equal(await page.locator('#result').isVisible(), true);
  assert.match(await text('#res-rounds'), /^\d\d:\d\d$/);
  const after = await page.evaluate(() => window.__wodSim.wallet());
  assert.ok(after.yen > before.yen, '보상이 들어가야 한다');
  ok(
    '포 타임',
    `완주 ${s.text} (${s.t.toFixed(1)}초), 60점, 결과 화면 시간 표시, 보상 +${after.yen - before.yen}원`,
  );
  await page.screenshot({
    path: new URL('../docs/assets/step4/fortime3-result.png', import.meta.url).pathname,
  });
}

// 5) 연습
{
  await page.evaluate(() => window.__wodSim.restart());
  await page.evaluate(() => window.__wodSim.setWod('fortime3'));
  const before = await page.evaluate(() => window.__wodSim.wallet());
  await page.evaluate(() => window.__wodSim.practice('deadlift'));
  await page.evaluate(async () => {
    await window.__wodSim.botAdvance('rush', 40);
  });
  const s = await state();
  const after = await page.evaluate(() => window.__wodSim.wallet());
  assert.equal(s.points, 0);
  assert.deepEqual(after, before);
  assert.equal(s.wodId, 'fortime3');
  ok('연습', '포 타임 정의에서도 점수 0, 지갑 그대로');
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(`FAIL 오류 ${errors.length}건`);
  for (const e of errors.slice(0, 5)) console.log(` ${e}`);
  process.exit(1);
}
console.log('오류 0건');
