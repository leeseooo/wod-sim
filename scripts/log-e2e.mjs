// STEP 5: 훈련일지와 저장을 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/log-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 끝난 판은 일지에 한 줄 남고 결과 화면에 기록 상태가 나온다
//  2) 정산을 다시 불러도(settled 표시를 지워도) 보상이 두 번 들어가지 않는다
//  3) 새로고침해도 일지, 지갑, 프로필, 바벨 기록이 그대로이고 시작 화면에 내 최고가 보인다
//  4) 연습과 중도 포기는 일지에도 지갑에도 아무것도 남기지 않는다
//  5) 다른 WOD 는 따로 비교한다(첫 기록), 같은 조건의 같은 점수는 신기록이 아니다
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
  wallet: JSON.stringify({
    v: 1,
    yen: 12345,
    xp: 700,
    runs: 4,
    owned: [],
    equipped: {},
  }),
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
const state = () => page.evaluate(() => window.__wodSim.wodState());
const wallet = () => page.evaluate(() => window.__wodSim.wallet());
const log = () => page.evaluate(() => window.__wodSim.trainingLog());
const text = (sel) => page.locator(sel).innerText();
const stored = (key) => page.evaluate((k) => localStorage.getItem(k), key);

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
const w0 = await wallet();
assert.equal(w0.yen, 12345);
assert.equal(w0.xp, 700);
assert.equal((await log()).entries.length, 0);

// 1) 한 판
let firstRunId;
let afterFirst;
{
  await page.evaluate(() => window.__wodSim.start());
  const s = await playOut();
  assert.equal(s.points, 149);
  const l = await log();
  assert.equal(l.entries.length, 1);
  const e = l.entries[0];
  assert.equal(e.wodId, 'amrap12');
  assert.equal(e.wodVersion, 1);
  assert.equal(e.mode, 'A');
  assert.equal(e.totalLb, 135);
  assert.equal(e.points, 149);
  assert.ok(e.runId.length > 3);
  assert.equal(l.lastRecord.kind, 'first');
  assert.equal(await text('#res-best'), '이 조건의 첫 기록');
  afterFirst = await wallet();
  assert.equal(afterFirst.yen, w0.yen + e.yen);
  assert.equal(afterFirst.xp, w0.xp + e.xp);
  assert.equal(afterFirst.runs, w0.runs + 1);
  firstRunId = e.runId;
  ok('한 판', `일지 1줄(${e.runId}), ${e.points}점, 보상 +${e.yen}원, 결과 화면 "첫 기록"`);
}

// 2) 중복 정산
{
  const r = await page.evaluate(() => window.__wodSim.retrySettle());
  const l = await log();
  const w = await wallet();
  assert.equal(r.entries, 1);
  assert.equal(l.entries.length, 1);
  assert.equal(w.yen, afterFirst.yen);
  assert.equal(w.xp, afterFirst.xp);
  assert.equal(w.runs, afterFirst.runs);
  for (let i = 0; i < 3; i += 1) await page.evaluate(() => window.__wodSim.retrySettle());
  assert.equal((await wallet()).yen, afterFirst.yen);
  ok('중복 정산', 'settled 표시를 지우고 4번 다시 불러도 지갑과 일지가 그대로');
}

// 3) 새로고침
{
  const profileBefore = await stored('wod-sim.profile');
  await open();
  const l = await log();
  assert.equal(l.entries.length, 1);
  assert.equal(l.entries[0].runId, firstRunId);
  const w = await wallet();
  assert.equal(w.yen, afterFirst.yen);
  assert.equal(w.xp, afterFirst.xp);
  assert.equal(await stored('wod-sim.profile'), profileBefore);
  const lifts = JSON.parse(await stored('wod-sim.liftHistory'));
  assert.deepEqual(lifts[0], { ex: 'deadlift', lb: 135, done: true });
  assert.ok(lifts.length >= 2, '바벨 기록도 이어서 쌓인다');
  assert.match(await text('#start-log'), /내 최고 149점/);
  assert.match(await text('#start-log'), /12분 AMRAP 149점 \(A, 135 lb\)/);
  ok('새로고침', '일지 1줄, 지갑, 프로필, 바벨 기록 유지, 시작 화면에 "내 최고 149점"');
  await page.screenshot({
    path: new URL('../docs/assets/step5/start-log.png', import.meta.url).pathname,
  });
}

// 4) 연습과 중도 포기
{
  const before = await wallet();
  await page.evaluate(() => window.__wodSim.practice('deadlift'));
  await page.evaluate(async () => {
    await window.__wodSim.botAdvance('rush', 40);
  });
  await page.evaluate(() => window.__wodSim.restart());
  await page.evaluate(() => window.__wodSim.start());
  await page.evaluate(async () => {
    await window.__wodSim.botAdvance('pace', 40);
  });
  assert.equal((await state()).phase, 'run');
  assert.ok((await log()).runId, '도는 판에는 id 가 있다');
  await page.evaluate(() => window.__wodSim.restart()); // 포기
  const l = await log();
  const after = await wallet();
  assert.equal(l.entries.length, 1);
  assert.equal(l.runId, null, '준비 상태로 돌아오면 id 를 비운다');
  assert.deepEqual(after, before);
  ok('연습과 포기', '일지 그대로 1줄, 지갑 그대로');
}

// 5) 다른 WOD, 같은 조건 같은 점수
{
  await page.evaluate(() => window.__wodSim.setWod('fortime3'));
  await page.evaluate(() => window.__wodSim.start());
  const s = await playOut();
  assert.equal(s.result.completed, true);
  let l = await log();
  assert.equal(l.entries.length, 2);
  assert.equal(l.lastRecord.kind, 'first');
  assert.equal(l.entries[1].wodId, 'fortime3');
  assert.ok(l.entries[1].timeSec > 0);
  assert.notEqual(l.entries[1].runId, firstRunId);
  await page.screenshot({
    path: new URL('../docs/assets/step5/fortime-first.png', import.meta.url).pathname,
  });

  await page.evaluate(() => window.__wodSim.restart());
  await page.evaluate(() => window.__wodSim.setWod('amrap12'));
  // 능력치가 자라면 같은 조건이어도 점수가 달라지니(STEP 6), 같은 점수 시험은 능력치를 0 으로 고정한다
  await page.evaluate(() => window.__wodSim.setAthlete({ strength: 0, endurance: 0, skill: 0 }));
  await page.evaluate(() => window.__wodSim.start());
  await playOut();
  l = await log();
  assert.equal(l.entries.length, 3);
  assert.equal(l.lastRecord.kind, null, '같은 점수는 신기록이 아니다');
  assert.equal(await text('#res-best'), '이 조건 최고 149점');
  assert.equal(new Set(l.entries.map((e) => e.runId)).size, 3);
  assert.equal(l.bests.length, 2);
  ok(
    '조건별 비교',
    '포 타임은 첫 기록, 같은 12분 같은 점수는 "이 조건 최고 149점", runId 3개 모두 다름',
  );
  await page.screenshot({
    path: new URL('../docs/assets/step5/same-score.png', import.meta.url).pathname,
  });
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(`FAIL 오류 ${errors.length}건`);
  for (const e of errors.slice(0, 5)) console.log(` ${e}`);
  process.exit(1);
}
console.log('오류 0건');
