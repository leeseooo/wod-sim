// STEP 7: 하루 생활 루프를 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/day-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 첫날은 1일차 월요일, 컨디션 100%, 집 화면에 날짜와 오늘의 훈련이 보인다
//  2) 침대 앞에서 E 안내가 뜨고, 자면 다음 날이 되며 저장된다
//  3) 집 -> 박스 -> 훈련 -> 집 -> 잠 을 3일 이어 간다(훈련일 3판, 휴식일, 훈련일 2판)
//     훈련한 날은 컨디션이 닳고 쉰 날은 더 많이 돌아온다. 컨디션이 낮으면 시작 체력이 낮고 점수가 낮다
//  4) 일지에 날짜와 시작 컨디션이 남는다
//  5) 새로고침해도 날짜와 컨디션이 이어진다
//  6) 연습과 중도 포기는 컨디션을 깎지 않는다
//  7) 깨진 저장값은 첫날로 돌아가고, 지갑과 일지와 능력치 키는 건드리지 않는다
import assert from 'node:assert/strict';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { afterRun, createDay, sleep, TUNE } from '../src/core/day.js';
import { applyMorningEvent } from '../src/core/day-events.js';
import { TUNE as STAMINA } from '../src/core/stamina.js';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/index.html';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BED = { x: -1.5, z: 0.15 }; // src/world/map.js 집 침대 발치
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle'],
});
const errors = [];
const results = [];
const ok = (name, detail) => results.push(`PASS ${name}: ${detail}`);
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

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

const SHOT = (name) => new URL(`../docs/assets/step7/${name}.png`, import.meta.url).pathname;
const hook = (fn, arg) => page.evaluate(fn, arg);
const day = () => hook(() => window.__wodSim.day());
const log = () => hook(() => window.__wodSim.trainingLog());
const text = (sel) => page.locator(sel).innerText();
const stored = (key) => page.evaluate((k) => localStorage.getItem(k), key);

// 집에서 시작한다(새로 열면 월드 집 침대 옆)
async function openHome() {
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  await hook(() => window.__wodSim.goto('home'));
}
// manual 은 시험용 수동 시계다. 켜면 자유 훈련(wod.free)이 되어 잠잘 때 WOD 가 안 바뀌므로, 판을 돌릴 때만 켠다.
async function toGym(manual = true) {
  await hook(() => window.__wodSim.goto('gym'));
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await hook((m) => window.__wodSim.setManual(m), manual);
}
// 박스에서 나와 집 침대 발치까지 가서 E 로 잔다(걷기는 건너뛰고 침대 앞으로 바로 선다)
async function goHomeAndSleep() {
  await hook(() => window.__wodSim.leaveGym());
  await hook(() => window.__wodSim.goto('home'));
  await hook((b) => window.__wodSim.teleport(b.x, b.z), BED);
  assert.equal(await text('#w-door-text'), '자고 다음 날로');
  await hook(() => window.__wodSim.interact());
  assert.equal(await hook(() => window.__wodSim.scene()), 'world');
}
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
// 한 판을 시작해 끝까지 돌린다. 능력치를 0 으로 고정해서 컨디션만 다르게 만든다.
async function runOnce() {
  await hook(() => window.__wodSim.setAthlete({ strength: 0, endurance: 0, skill: 0 }));
  const startW = (await hook(() => window.__wodSim.wodState())).W;
  const startCondition = (await day()).condition;
  await hook(() => window.__wodSim.start());
  const s = await playOut();
  await hook(() => window.__wodSim.restart());
  return { points: s.points, startW, startCondition, wodId: s.wodId };
}

await openHome();

// 1) 첫날
{
  const d = await day();
  assert.deepEqual([d.day, d.condition, d.runs], [1, 1, 0]);
  // STEP 21-3: 일지가 비어 있으면(처음 하는 사람) 요일 계획 대신 입문 1라운드(first1)를 권한다
  assert.equal(d.plan.wodId, 'first1');
  assert.equal(d.plan.intro, true);
  assert.equal(await stored('wod-sim.day'), null, '아무것도 안 했으면 저장 키가 없다');
  const hud = await text('#w-day');
  assert.match(hud, /1일차 월요일 컨디션 최상 100%/);
  assert.match(hud, /오늘의 훈련 첫 WOD, 1분이면 끝나요/);
  await page.waitForTimeout(900); // 막이 걷힌 뒤에 찍는다
  await page.screenshot({ path: SHOT('home-day') });
  ok('첫날', `"${hud.replace('\n', ' / ')}"`);
}

// 2) 침대
{
  await hook((b) => window.__wodSim.teleport(b.x, b.z), BED);
  assert.equal(await text('#w-door-text'), '자고 다음 날로');
  await page.waitForTimeout(700); // 안내가 톡 튀는 움직임이 끝난 뒤에 찍는다
  await page.screenshot({ path: SHOT('bed-prompt') });
  await hook(() => window.__wodSim.interact());
  const d = await day();
  assert.deepEqual([d.day, d.runs], [2, 0]);
  assert.equal(d.condition, 1, '쉰 날은 컨디션이 가득이다');
  // STEP 21-3: 한 판도 안 한 채 자면 일지가 그대로 비어 있어서 2일차에도 첫 WOD 를 권한다
  //   (예전 기대값은 컨디션과 요일로 정한 intro5 였다. 일지가 채워진 뒤의 요일 계획은 아래 3일 루프가 그대로 잡는다)
  assert.equal(d.plan.wodId, 'first1');
  assert.equal(
    await hook(() => window.__wodSim.wodState().wodId),
    'first1',
    '잠을 자면 오늘의 훈련으로 WOD 가 바뀐다',
  );
  assert.match(await text('#w-day'), /2일차 화요일/);
  assert.ok(await stored('wod-sim.day'), '잠을 자면 저장된다');
  // 날짜를 첫날로 돌려 놓고 3일 루프를 시작한다
  await hook(() => window.__wodSim.setDay({ day: 1, condition: 1, runs: 0 }));
  await hook(() => window.__wodSim.setWod('amrap12'));
  ok('침대', '안내 "E 자고 다음 날로", 자면 2일차 화요일 컨디션 가득, 저장됨');
}

// 3) 3일 루프: 훈련일(3판), 휴식일(0판), 훈련일(1판)
const plan = [3, 0, 2];
const runs = []; // { day, points, startW, startCondition, wodId }
const mornings = []; // 아침 컨디션
let expected = createDay();
for (let d = 1; d <= 3; d += 1) {
  const today = await day();
  assert.equal(today.day, d);
  mornings.push(today.condition);
  assert.ok(near(today.condition, expected.condition), `${d}일차 아침 컨디션이 규칙과 같다`);
  await toGym(plan[d - 1] > 0);
  if (d > 1) {
    const wodNow = await hook(() => window.__wodSim.wodState().wodId);
    assert.equal(
      wodNow,
      today.plan.wodId,
      `${d}일차는 오늘의 훈련(${today.plan.wodId})으로 열린다`,
    );
  }
  for (let i = 0; i < plan[d - 1]; i += 1) {
    const r = await runOnce();
    runs.push({ day: d, ...r });
    const entry = (await log()).entries.at(-1);
    expected = afterRun(expected, entry);
    const after = await day();
    assert.ok(near(after.condition, expected.condition), `판 뒤 컨디션 ${after.condition}`);
    assert.equal(after.runs, i + 1);
    // 시작 체력은 그 판의 컨디션이 정한다
    assert.ok(
      near(r.startW, STAMINA.wMax * (TUNE.startW + (1 - TUNE.startW) * r.startCondition), 1e-3),
      `시작 W ${r.startW}`,
    );
  }
  await goHomeAndSleep();
  expected = applyMorningEvent(sleep(expected)); // STEP 10: 아침 이벤트가 컨디션을 조금 바꾼다
  const next = await day();
  assert.equal(next.day, d + 1);
  assert.equal(next.runs, 0);
  assert.ok(near(next.condition, expected.condition));
}
{
  const [m1, m2, m3, m4] = [...mornings, (await day()).condition];
  assert.equal(m1, 1);
  assert.ok(m2 < 1, `훈련한 날 다음 아침은 덜 회복한다: ${m2}`);
  assert.ok(m3 > m2, `쉰 날 다음 아침은 더 회복한다: ${m3} > ${m2}`);
  assert.equal(m3, 1);
  assert.ok(m4 >= TUNE.minCondition && m4 <= 1, `컨디션은 범위 안이다: ${m4}`);
  // 같은 WOD(12분)로 한 날의 첫 판과 셋째 판: 지친 판은 시작 체력과 점수가 낮다
  const day1 = runs.filter((r) => r.day === 1);
  assert.equal(day1.length, 3);
  assert.equal(day1[0].points, 149, '컨디션 가득, 능력치 0 이면 기준선 점수');
  assert.ok(day1[2].startCondition < day1[0].startCondition);
  assert.ok(day1[2].startW < day1[0].startW, '지친 판은 시작 W 가 낮다');
  assert.ok(day1[2].points < day1[0].points, `지친 판 ${day1[2].points} < ${day1[0].points}`);
  assert.ok(day1[2].points > day1[0].points * 0.65, '그래도 바닥이 있다(-35% 이내)');
  ok(
    '3일 루프',
    `아침 컨디션 ${[m1, m2, m3, m4].map((c) => Math.round(c * 100)).join('% -> ')}%, 첫 판 ${day1[0].points}점 -> 셋째 판 ${day1[2].points}점`,
  );
}

// 4) 일지
{
  const entries = (await log()).entries;
  assert.equal(entries.length, 5);
  assert.deepEqual(
    entries.map((e) => e.day),
    [1, 1, 1, 3, 3],
  );
  assert.ok(near(entries[0].condition, 1));
  assert.ok(entries[2].condition < entries[1].condition);
  ok(
    '일지',
    `날짜 ${entries.map((e) => e.day)}, 시작 컨디션 ${entries.map((e) => Math.round(e.condition * 100))}`,
  );
}

// 5) 새로고침
{
  const before = await day();
  const walletBefore = await stored('wod-sim.wallet');
  const logBefore = await stored('wod-sim.trainingLog');
  await openHome();
  const d = await day();
  assert.deepEqual([d.day, d.condition, d.runs], [before.day, before.condition, before.runs]);
  assert.equal(await stored('wod-sim.wallet'), walletBefore);
  assert.equal(await stored('wod-sim.trainingLog'), logBefore);
  assert.match(await text('#w-day'), new RegExp(`${before.day}일차`));
  await toGym();
  const s = await hook(() => window.__wodSim.wodState());
  assert.ok(near(s.W, STAMINA.wMax * (TUNE.startW + (1 - TUNE.startW) * d.condition), 1e-3));
  assert.match(
    await text('#start-log'),
    new RegExp(`${d.day}일차 .요일 컨디션 .+ ${Math.round(d.condition * 100)}%`),
  );
  assert.match(await text('#start-log'), /오늘의 훈련|컨디션이 낮아요|쉬는 날/);
  await page.waitForTimeout(700);
  await page.screenshot({ path: SHOT('start-day') });
  ok(
    '새로고침',
    `${d.day}일차 컨디션 ${Math.round(d.condition * 100)}% 그대로, 시작 체력과 시작 화면 줄도 반영`,
  );
}

// 6) 연습과 중도 포기
{
  const before = await day();
  const logLen = (await log()).entries.length;
  await hook(() => window.__wodSim.practice('deadlift'));
  await hook(async () => {
    await window.__wodSim.botAdvance('rush', 30);
  });
  await hook(() => window.__wodSim.restart());
  await hook(() => window.__wodSim.start());
  await hook(async () => {
    await window.__wodSim.botAdvance('pace', 60);
  });
  await hook(() => window.__wodSim.restart());
  const after = await day();
  assert.deepEqual(
    [after.day, after.condition, after.runs],
    [before.day, before.condition, before.runs],
  );
  assert.equal((await log()).entries.length, logLen);
  ok('연습과 포기', '날짜, 컨디션, 한 판 수 그대로');
}

// 7) 깨진 저장값
{
  const walletBefore = await stored('wod-sim.wallet');
  const logBefore = await stored('wod-sim.trainingLog');
  const athleteBefore = await stored('wod-sim.athlete');
  for (const raw of ['{{깨짐', '{"v":99,"day":9}', 'null']) {
    // STEP 17: 직전 정상 값(lastGood)이 있으면 되돌린다. 여기서는 백업이 없는 깨짐을 시험한다(되돌림은 recovery-e2e).
    await page.evaluate((v) => {
      localStorage.removeItem('wod-sim.lastGood.day');
      localStorage.setItem('wod-sim.day', v);
    }, raw);
    await openHome();
    const d = await day();
    assert.deepEqual([d.day, d.condition, d.runs], [1, 1, 0], raw);
  }
  await page.evaluate(() =>
    localStorage.setItem('wod-sim.day', '{"v":1,"day":-5,"condition":7,"runs":"x"}'),
  );
  await openHome();
  assert.deepEqual((({ day: a, condition: b, runs: c }) => [a, b, c])(await day()), [1, 1, 0]);
  await page.evaluate(() =>
    localStorage.setItem('wod-sim.day', '{"v":1,"day":9,"condition":0,"runs":2}'),
  );
  await openHome();
  const d = await day();
  assert.deepEqual([d.day, d.condition, d.runs], [9, TUNE.minCondition, 2]);
  assert.equal(await stored('wod-sim.wallet'), walletBefore);
  assert.equal(await stored('wod-sim.trainingLog'), logBefore);
  assert.equal(await stored('wod-sim.athlete'), athleteBefore);
  ok('깨진 저장값', '깨졌으면 첫날, 범위 밖은 고침(컨디션 0 은 바닥 0.3), 다른 키는 그대로');
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(`FAIL 오류 ${errors.length}건`);
  for (const e of errors.slice(0, 5)) console.log(` ${e}`);
  process.exit(1);
}
console.log('오류 0건');
