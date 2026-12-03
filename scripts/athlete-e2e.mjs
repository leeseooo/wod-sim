// STEP 6: 선수 성장을 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/athlete-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 처음 선수는 능력치 0 이고 기준선 점수(149)가 그대로 나온다
//  2) 한 판이 끝나면 능력치가 오르고 결과 화면에 성장 줄이 나온다
//  3) 정산을 다시 불러도(settled 표시를 지워도) 능력치가 두 번 오르지 않는다
//  4) 새로고침해도 능력치가 이어지고 시작 화면에 능력치 줄이 보인다
//  5) 연습과 중도 포기는 능력치를 올리지 않는다
//  6) 능력치가 높은 선수는 같은 조건에서 점수가 높다(무게, 피로, 바벨 절대 중량은 그대로)
//  7) 깨진 저장값은 0 으로 돌아가고, 지갑과 일지 키는 건드리지 않는다
import assert from 'node:assert/strict';
import process from 'node:process';
import { chromium } from 'playwright-core';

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

// 이미 저장된 데이터가 있는 사람으로 시작한다(처음 한 번만 심는다: 새로고침 때 덮어쓰면 시험이 안 된다)
const SEED = {
  profile: JSON.stringify({ created: true, name: '테스터', sex: 'female' }),
  wallet: JSON.stringify({ v: 1, yen: 1000, xp: 0, runs: 0, owned: [], equipped: {} }),
  lifts: JSON.stringify([{ ex: 'deadlift', lb: 135, done: true }]),
};
await page.addInitScript((seed) => {
  try {
    if (!localStorage.getItem('wod-sim.profile')) {
      localStorage.setItem('wod-sim.profile', seed.profile);
      localStorage.setItem('wod-sim.wallet', seed.wallet);
      localStorage.setItem('wod-sim.liftHistory', seed.lifts);
    }
  } catch {}
}, SEED);

async function open() {
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__wodSim.goto('gym'));
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await page.evaluate(() => window.__wodSim.setManual(true));
}
const athlete = () => page.evaluate(() => window.__wodSim.athlete());
const log = () => page.evaluate(() => window.__wodSim.trainingLog());
const text = (sel) => page.locator(sel).innerText();
const stored = (key) => page.evaluate((k) => localStorage.getItem(k), key);
const stats = (a) => [a.strength, a.endurance, a.skill];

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

await open();

// 1) 처음 선수
let first;
{
  const a = await athlete();
  assert.deepEqual(stats(a), [0, 0, 0]);
  assert.equal(await stored('wod-sim.athlete'), null, '판을 끝내기 전에는 저장 키가 없다');
  assert.match(await text('#start-log'), /능력치 근력 0, 지구력 0, 숙련 0/);
  await page.evaluate(() => window.__wodSim.start());
  const s = await playOut();
  assert.equal(s.points, 149, '능력치 0 이면 기준선 점수가 그대로다');
  first = await athlete();
  ok('처음 선수', `능력치 0, 첫 판 ${s.points}점(기준선 149)`);
}

// 2) 판이 끝나면 오른다
let afterFirst;
{
  for (const v of stats(first)) assert.ok(v > 0, `능력치가 올랐다: ${stats(first)}`);
  for (const v of stats(first)) assert.ok(v <= 3.01, `한 판 상한 이내: ${v}`);
  assert.match(await text('#res-growth'), /^성장 근력 \+\d\.\d, 지구력 \+\d\.\d, 숙련 \+\d\.\d$/);
  const e = (await log()).entries[0];
  assert.deepEqual(stats(e.athlete), [0, 0, 0], '일지에는 그 판을 시작할 때의 능력치가 남는다');
  assert.ok(e.durationSec > 0);
  afterFirst = first;
  await page.screenshot({
    path: new URL('../docs/assets/step6/result-growth.png', import.meta.url).pathname,
  });
  ok(
    '성장',
    `근력 ${first.strength.toFixed(2)}, 지구력 ${first.endurance.toFixed(2)}, 숙련 ${first.skill.toFixed(2)}, 결과 화면 "${await text('#res-growth')}"`,
  );
}

// 3) 중복 정산
{
  for (let i = 0; i < 4; i += 1) await page.evaluate(() => window.__wodSim.retrySettle());
  const a = await athlete();
  assert.deepEqual(stats(a), stats(afterFirst));
  assert.equal((await log()).entries.length, 1);
  ok('중복 정산', 'settled 표시를 지우고 4번 다시 불러도 능력치가 그대로');
}

// 4) 새로고침
{
  const walletBefore = await stored('wod-sim.wallet');
  const logBefore = await stored('wod-sim.trainingLog');
  await open();
  const a = await athlete();
  assert.deepEqual(stats(a), stats(afterFirst));
  assert.equal(await stored('wod-sim.wallet'), walletBefore);
  assert.equal(await stored('wod-sim.trainingLog'), logBefore);
  assert.match(
    await text('#start-log'),
    new RegExp(`능력치 근력 ${Math.floor(afterFirst.strength)},`),
  );
  await page.screenshot({
    path: new URL('../docs/assets/step6/start-athlete.png', import.meta.url).pathname,
  });
  ok('새로고침', '능력치, 지갑, 일지 그대로, 시작 화면에 능력치 줄');
}

// 5) 연습과 중도 포기
{
  const before = await athlete();
  await page.evaluate(() => window.__wodSim.practice('deadlift'));
  await page.evaluate(async () => {
    await window.__wodSim.botAdvance('rush', 40);
  });
  await page.evaluate(() => window.__wodSim.restart());
  await page.evaluate(() => window.__wodSim.start());
  await page.evaluate(async () => {
    await window.__wodSim.botAdvance('pace', 60);
  });
  await page.evaluate(() => window.__wodSim.restart());
  assert.deepEqual(stats(await athlete()), stats(before));
  assert.equal((await log()).entries.length, 1);
  ok('연습과 포기', '능력치 그대로');
}

// 6) 능력치가 높은 선수는 점수가 높고 바벨 절대 중량은 그대로다
{
  await page.evaluate(() =>
    window.__wodSim.setAthlete({ strength: 100, endurance: 100, skill: 100 }),
  );
  assert.deepEqual(stats(await athlete()), [100, 100, 100]);
  const lb = await page.evaluate(() => window.__wodSim.wodState().loadRel);
  await page.evaluate(() => window.__wodSim.start());
  const s = await playOut();
  assert.ok(s.points > 149, `높은 능력치 점수 ${s.points}`);
  assert.ok(s.points < 149 * 1.25, `+25% 미만 ${s.points}`);
  assert.equal(s.loadRel, lb, '바벨의 절대 중량은 능력치와 상관없이 그대로다');
  const a = await athlete();
  assert.ok(stats(a).every((v) => v <= 100));
  const entries = (await log()).entries;
  assert.deepEqual(stats(entries[1].athlete), [100, 100, 100]);
  await page.screenshot({
    path: new URL('../docs/assets/step6/maxed.png', import.meta.url).pathname,
  });
  ok(
    '높은 능력치',
    `149 -> ${s.points}점(+${Math.round((s.points / 149 - 1) * 100)}%), 능력치는 100 에서 멈춤`,
  );
}

// 7) 깨진 저장값
{
  const walletBefore = await stored('wod-sim.wallet');
  const logBefore = await stored('wod-sim.trainingLog');
  // STEP 17: 직전 정상 값(lastGood)이 있으면 되돌린다. 여기서는 백업이 없는 깨짐을 시험한다(되돌림은 recovery-e2e).
  await page.evaluate(() => {
    localStorage.removeItem('wod-sim.lastGood.athlete');
    localStorage.setItem('wod-sim.athlete', '{{깨짐');
  });
  await open();
  assert.deepEqual(stats(await athlete()), [0, 0, 0]);
  await page.evaluate(() =>
    localStorage.setItem('wod-sim.athlete', '{"v":1,"strength":999,"endurance":-3,"skill":"x"}'),
  );
  await open();
  assert.deepEqual(stats(await athlete()), [100, 0, 0]);
  assert.equal(await stored('wod-sim.wallet'), walletBefore);
  assert.equal(await stored('wod-sim.trainingLog'), logBefore);
  ok('깨진 저장값', '깨졌으면 0, 범위 밖은 0..100 으로 고침, 지갑과 일지 키는 그대로');
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(`FAIL 오류 ${errors.length}건`);
  for (const e of errors.slice(0, 5)) console.log(` ${e}`);
  process.exit(1);
}
console.log('오류 0건');
