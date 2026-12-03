// STEP 9: 첫 대회(박스 오픈)를 Chrome 에서 처음부터 끝까지 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/comp-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 조건이 모자라면 접수판 안내에 이유가 뜨고 E 가 먹지 않는다
//  2) 조건을 채우면 예선에 나갈 수 있다(접수판 E -> 운동 장면, 135 lb 로 맞춰진다)
//  3) 예선에서 떨어지면 보너스가 없고 다시 도전할 수 있다. 붙으면 보너스가 한 번 나가고 본선이 열린다
//  4) 본선 금메달: 보너스가 나가고, 같은 메달로 다시 나가도 보너스가 없다
//  5) 같은 판을 다시 정산해도 순위와 보너스가 한 번만 반영된다
//  6) 135 lb 미만이면 순위에 안 든다(훈련 기록만 남는다). 박스에서 나가면 접수가 취소된다
//  7) 새로고침해도 기록이 그대로이고, 깨진 저장은 빈 기록으로 돈다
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

const SHOT = (name) => new URL(`../docs/assets/step9/${name}.png`, import.meta.url).pathname;
const hook = (fn, arg) => page.evaluate(fn, arg);
const text = (sel) => page.locator(sel).textContent();
const stored = (key) => page.evaluate((k) => localStorage.getItem(k), key);
const career = () => hook(() => window.__wodSim.career());
const wallet = () => hook(() => window.__wodSim.wallet());
const scene = () => hook(() => window.__wodSim.scene());

async function open() {
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
}
// 판이 끝날 때까지 봇으로 돌린다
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
// 아무 입력 없이 시간만 보내 끝낸다(점수가 거의 없는 판)
async function idleOut() {
  await hook(() => window.__wodSim.advance(800));
  const s = await hook(() => window.__wodSim.wodState());
  assert.equal(s.phase, 'done');
  return s;
}
const fresh = () => hook(() => window.__wodSim.setDay({ condition: 1 }));
// 박스 접수판 앞으로 가서 안내가 뜨게 한다
async function toBoard() {
  await hook(() => window.__wodSim.goto('box', 'entry'));
  await page.waitForTimeout(200);
  await hook(() => window.__wodSim.teleport(2.0, 3.0));
  await hook(() => window.__wodSim.walk({}, 0.05));
  await page.waitForTimeout(300);
}
const board = async () => ({
  hud: (await text('#w-door-text')).trim(),
  doorHidden: await page.locator('#w-door').evaluate((el) => el.hidden),
});
async function backToWorld() {
  await hook(() => window.__wodSim.restart());
  await hook(() => window.__wodSim.leaveGym());
  await page.waitForTimeout(300);
}
// 접수판에서 E 를 눌러 대회 판을 시작하고 끝까지 돈다
async function runCompetition(play = playOut) {
  await toBoard();
  await hook(() => window.__wodSim.interact());
  assert.equal(await scene(), 'gym', '접수판 E 로 운동 장면에 들어간다');
  await fresh();
  await hook(() => window.__wodSim.setAthlete({ strength: 0, endurance: 0, skill: 0 }));
  await hook(() => window.__wodSim.start());
  return play();
}

await open();
await hook(() => window.__wodSim.setAthlete({ strength: 0, endurance: 0, skill: 0 }));

// 1) 처음에는 못 나간다
{
  const c = await career();
  assert.equal(c.eligible, false);
  assert.equal(c.stage, 'qualifier');
  assert.equal(c.reasons.length, 2);
  await toBoard();
  const b = await board();
  assert.equal(b.doorHidden, false, '접수판 앞에서 안내가 뜬다');
  assert.match(b.hud, /박스 오픈은 7일차부터/);
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOT('board-locked') });
  await hook(() => window.__wodSim.interact());
  assert.equal(await scene(), 'world', '조건이 모자라면 E 가 먹지 않는다');
  assert.equal((await career()).active, null);
  assert.equal(await stored('wod-sim.career'), null, '아직 저장할 대회 기록이 없다');
  ok('조건 부족', `"${b.hud}", E 가 먹지 않는다`);
}

// 2) 날짜와 목표를 채운다(7일차에 135 lb 로 12분 AMRAP 한 판)
{
  await hook(() => window.__wodSim.setDay({ day: 7, condition: 1 }));
  await hook(() => window.__wodSim.setBarbell('bar45', ['p45']));
  await hook(() => window.__wodSim.setManual(true));
  await hook(() => window.__wodSim.goto('gym'));
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await hook(() => window.__wodSim.start());
  const s = await playOut();
  assert.equal(s.points, 149);
  await backToWorld();
  const c = await career();
  assert.equal(c.eligible, true, `조건 충족: ${JSON.stringify(c.reasons)}`);
  assert.equal(c.stage, 'qualifier');
  assert.equal(c.results.length, 0, '훈련 판은 대회 기록이 아니다');
  await toBoard();
  const b = await board();
  assert.equal(b.hud, '박스 오픈 예선 나가기');
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOT('board-open') });
  ok('조건 충족', `7일차 + 목표 4개, 안내 "${b.hud}", 훈련 판은 대회 기록에 안 들어감`);
}

// 3) 예선: 먼저 떨어지고, 다시 붙는다
let w0;
{
  await hook(() => window.__wodSim.setBarbell('bar45', [])); // 일부러 45 lb 로 내려 둔다: 접수하면 135 lb 로 맞춰진다
  w0 = await wallet();
  await runCompetition(idleOut);
  const e0 = (await hook(() => window.__wodSim.trainingLog())).entries.at(-1);
  assert.equal(e0.wodId, 'amrap12');
  assert.equal(e0.totalLb, 135, '접수하면 바벨이 135 lb 로 맞춰진다');
  const t = await text('#res-comp');
  assert.match(t, /예선 5명 중 5위\. 본선은 3위 안이어야 한다\. 다시 도전할 수 있다\./);
  assert.match(t, /5위 나 0점/);
  const c = await career();
  assert.equal(c.stage, 'qualifier');
  assert.equal(c.results.length, 1);
  assert.equal(c.results[0].yen, 0, '떨어지면 보너스가 없다');
  const w1 = await wallet();
  const last = await hook(() => window.__wodSim.lastReward());
  assert.equal(w1.yen, w0.yen + last.yen, '보너스 없이 훈련 보상만 늘었다');
  await backToWorld();
  ok('예선 탈락', `"${t.split('\n')[0]}"`);

  w0 = await wallet();
  const s = await runCompetition(playOut);
  assert.equal(s.points, 149);
  const t2 = await text('#res-comp');
  assert.match(t2, /예선 5명 중 1위\. 본선에 올랐다\. 보너스 \+500원, \+50 xp\./);
  assert.match(t2, /1위 나 149점/);
  const c2 = await career();
  assert.equal(c2.stage, 'final');
  assert.equal(c2.results.length, 2);
  const w2 = await wallet();
  const last2 = await hook(() => window.__wodSim.lastReward());
  assert.equal(w2.yen, w0.yen + last2.yen + 500);
  assert.equal(w2.xp, w0.xp + last2.xp + 50);
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOT('qualifier-result') });
  // 같은 판을 다시 정산해도 한 번만 반영된다
  await hook(() => window.__wodSim.retrySettle());
  assert.equal((await career()).results.length, 2);
  assert.deepEqual(await wallet(), w2);
  ok('예선 통과', `"${t2.split('\n')[0]}", 중복 정산 막힘`);
  await backToWorld();
}

// 4) 본선: 금메달, 그리고 같은 메달 반복은 보너스가 없다
{
  await toBoard();
  assert.equal((await board()).hud, '박스 오픈 본선 나가기');
  w0 = await wallet();
  const s = await runCompetition(playOut);
  assert.equal(s.result?.completed, true);
  const entry = (await hook(() => window.__wodSim.trainingLog())).entries.at(-1);
  assert.equal(entry.wodId, 'fortime3');
  assert.ok(entry.timeSec < 250, `승우(250초)보다 빠르다: ${entry.timeSec}`);
  const t = await text('#res-comp');
  assert.match(t, /본선 5명 중 1위\. 금메달\. 보너스 \+3,000원, \+300 xp\./);
  const w1 = await wallet();
  const last = await hook(() => window.__wodSim.lastReward());
  assert.equal(w1.yen, w0.yen + last.yen + 3000);
  assert.equal((await career()).medal, 'gold');
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOT('final-result') });
  ok('본선 금메달', `"${t.split('\n')[0]}"`);
  await backToWorld();

  w0 = await wallet();
  await runCompetition(playOut);
  const t2 = await text('#res-comp');
  assert.match(t2, /금메달\. 더 좋은 메달에 다시 도전할 수 있다\./);
  assert.doesNotMatch(t2, /보너스/);
  const w1b = await wallet();
  const last2 = await hook(() => window.__wodSim.lastReward());
  assert.equal(w1b.yen, w0.yen + last2.yen, '같은 메달 반복은 보너스가 없다');
  assert.equal((await career()).results.length, 4);
  ok('같은 메달 반복', '보너스 없음, 대회 기록은 남음');
  await backToWorld();
}

// 5) 135 lb 미만이면 순위에 안 든다, 박스에서 나가면 접수가 취소된다
{
  await toBoard();
  await hook(() => window.__wodSim.interact());
  assert.equal(await scene(), 'gym');
  assert.deepEqual((await career()).active, { compId: 'open1', stageId: 'final' });
  await hook(() => window.__wodSim.leaveGym());
  assert.equal((await career()).active, null, '나가면 접수가 취소된다');
  await page.waitForTimeout(200);

  const before = (await career()).results.length;
  await toBoard();
  await hook(() => window.__wodSim.interact());
  await hook(() => window.__wodSim.setBarbell('bar45', [])); // 접수한 뒤 무게를 내린다
  await fresh();
  await hook(() => window.__wodSim.start());
  await playOut();
  const t = await text('#res-comp');
  assert.match(t, /135 lb 이상으로 해야 대회 순위에 든다/);
  assert.equal((await career()).results.length, before, '순위에 안 든다');
  const log = (await hook(() => window.__wodSim.trainingLog())).entries.at(-1);
  assert.equal(log.totalLb, 45, '훈련 기록은 남는다');
  ok('스케일과 취소', `"${t}", 접수 취소 확인`);
  await backToWorld();
}

// 6) 새로고침과 깨진 저장
{
  const before = await career();
  const raw = await stored('wod-sim.career');
  assert.ok(raw && raw.includes('"v":1'));
  await open();
  const after = await career();
  assert.deepEqual(after.results, before.results);
  assert.equal(after.medal, 'gold');
  assert.equal(after.stage, 'final');
  assert.equal(await stored('wod-sim.career'), raw, '읽기만 하고 다시 쓰지 않는다');
  ok('새로고침', `기록 ${after.results.length}건, 금메달, 본선 그대로`);

  // STEP 17: 직전 정상 값(lastGood)이 있으면 되돌린다. 여기서는 백업이 없는 깨짐을 시험한다(되돌림은 recovery-e2e).
  await page.evaluate(() => {
    localStorage.removeItem('wod-sim.lastGood.career');
    localStorage.setItem('wod-sim.career', '{bad');
  });
  await open();
  const broken = await career();
  assert.equal(broken.results.length, 0);
  assert.equal(broken.stage, 'qualifier');
  assert.equal(broken.medal, null);
  ok('깨진 저장', '빈 기록으로 돈다, 오류 없음');
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(`FAIL 오류 ${errors.length}건`);
  for (const e of errors.slice(0, 5)) console.log(` ${e}`);
  process.exit(1);
}
console.log('오류 0건');
