// STEP 8: 코치와 라이벌 NPC 와 첫 주 목표를 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/npc-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 처음에는 첫 주 목표 0/7(첫 칸은 첫 WOD 끝내기), 집 화면과 시작 카드에 목표 줄이 보인다
//  2) 박스에서 코치 상현에게 말을 걸면 상황 대사(오늘의 훈련, 목표)가 먼저 나오고 정해진 대사가 이어진다
//  3) 라이벌 승우는 135 lb 이상 12분 AMRAP 기록을 말한다
//  4) 135 lb 로 한 판 하면 목표가 오르고, 운동 후 코치가 방금 판을 말해 주고, 승우가 내 기록을 말한다
//  5) 문과 말 걸기와 운동 입력이 부딪히지 않는다(문 앞 E 는 문으로, NPC 앞 E 는 대화로, 대화 중 멀어지면 닫힌다)
//  6) 새로고침해도 목표와 대사가 일지에서 그대로 다시 계산된다(새 저장 키가 없다)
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

const SHOT = (name) => new URL(`../docs/assets/step8/${name}.png`, import.meta.url).pathname;
const hook = (fn, arg) => page.evaluate(fn, arg);
const text = (sel) => page.locator(sel).innerText();
const stored = (key) => page.evaluate((k) => localStorage.getItem(k), key);
const goals = () => hook(() => window.__wodSim.goals());
const talkState = async () => (await hook(() => window.__wodSim.world())).talk;

async function open() {
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
}
async function goBox() {
  await hook(() => window.__wodSim.goto('box', 'entry'));
  await page.waitForTimeout(300);
}
// NPC 옆(1m)으로 가서 E 를 한 번 누르고 대화 상태를 돌려준다
async function talkTo(id, presses = 1) {
  const n = (await hook(() => window.__wodSim.npcs())).find((x) => x.id === id);
  assert.ok(n, `${id} 가 박스에 있다`);
  await hook((p) => window.__wodSim.teleport(p.x, p.z), { x: n.x + 0.9, z: n.z + 0.4 });
  await hook(() => window.__wodSim.npcAdvance(0.05));
  let t = await talkState();
  assert.equal(t.near, id, `${id} 앞에서 말 걸기 안내가 뜬다(가까운 사람: ${t.near})`);
  const texts = [];
  for (let i = 0; i < presses; i += 1) {
    await hook(() => window.__wodSim.interact());
    t = await talkState();
    assert.equal(t.open, id);
    texts.push(t.text);
  }
  return texts;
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

await open();
await hook(() => window.__wodSim.goto('home'));

// 1) 처음
{
  const g = await goals();
  assert.equal(g.done, 0);
  // STEP 21-3: 첫 주 목표 맨 앞에 '첫 WOD 끝내기'가 생겨 6칸에서 7칸이 됐다(첫 줄도 이 칸이다)
  assert.equal(g.total, 7);
  assert.equal(g.line, '첫 주 목표 0/7 첫 WOD 끝내기');
  assert.deepEqual(g.rival, { record: 100, mine: null });
  assert.match(await text('#w-day'), /첫 주 목표 0\/7/);
  assert.equal(await stored('wod-sim.goals'), null, '새 저장 키를 만들지 않는다');
  ok('처음', `목표 ${g.done}/${g.total}, 집 화면에 "${g.line}", 승우 기록 ${g.rival.record}점`);
}

// 2) 코치
{
  await goBox();
  assert.match(await text('#w-day'), /첫 주 목표 0\/7/);
  const [a, b, c] = await talkTo('sanghyun', 3);
  // STEP 21-3: 일지가 비어 있는 첫날 코치는 AMRAP 이 아니라 1라운드 입문 WOD 를 권한다
  assert.match(a, /처음이죠\? 첫 WOD 는 1라운드만 해요/);
  assert.equal(b, '첫 주 목표 0/7 첫 WOD 끝내기');
  assert.equal(c, '...오셨어요.', '상황 대사 뒤에 정해진 대사가 이어진다');
  await page.waitForTimeout(500);
  await page.screenshot({ path: SHOT('coach-before') });
  ok('코치 운동 전', `"${a}" -> "${b}" -> "${c}"`);
}

// 3) 라이벌
{
  const [a] = await talkTo('seungwoo');
  assert.match(a, /100점/);
  assert.match(a, /135 lb/);
  assert.match(a, /넘어 보시죠/);
  await page.waitForTimeout(500);
  await page.screenshot({ path: SHOT('rival-before') });
  ok('라이벌 운동 전', `"${a}"`);
}

// 4) 135 lb 로 한 판 하고 박스로 돌아와 다시 말을 건다
{
  await hook(() => window.__wodSim.setBarbell('bar45', ['p45']));
  await hook(() => window.__wodSim.goto('gym'));
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await hook(() => window.__wodSim.setAthlete({ strength: 0, endurance: 0, skill: 0 }));
  await hook(() => window.__wodSim.setManual(true));
  await hook(() => window.__wodSim.start());
  const s = await playOut();
  assert.equal(s.points, 149, '135 lb 능력치 0 이면 기준선 149점');
  const entry = (await hook(() => window.__wodSim.trainingLog())).entries.at(-1);
  assert.equal(entry.totalLb, 135);
  await hook(() => window.__wodSim.restart());
  await hook(() => window.__wodSim.leaveGym());
  await page.waitForTimeout(400);
  const g = await goals();
  assert.equal(g.done, 4, '첫 WOD(어떤 판이든 첫 기록), 12분 AMRAP, 135 lb 이상, 승우 기록 넘기기');
  assert.deepEqual(g.rival, { record: 100, mine: 149 }, '내 최고가 승우 기록보다 높다');
  const [c] = await talkTo('sanghyun');
  assert.match(c, /이 무게는 처음이네요/, `코치가 방금 판을 말한다: ${c}`);
  const [r] = await talkTo('seungwoo');
  assert.match(r, /149점/);
  assert.match(r, /제가 졌네요/);
  await page.waitForTimeout(500);
  await page.screenshot({ path: SHOT('rival-after') });
  ok('한 판 뒤', `목표 ${g.done}/7, 코치 "${c}", 승우 "${r}"`);
}

// 5) 입력이 부딪히지 않는다
{
  // 대화 중 멀어지면 닫힌다
  await talkTo('sanghyun');
  assert.equal((await talkState()).open, 'sanghyun');
  await hook(() => window.__wodSim.teleport(4.0, 3.8)); // 박스 출구 문 앞(src/world/box-place.js)
  await hook(() => window.__wodSim.walk({}, 0.05));
  assert.equal((await talkState()).open, null, '멀어지면 대화가 닫힌다');
  // 문 앞 E 는 문으로 간다(말 걸기가 먹지 않는다)
  const before = await hook(() => window.__wodSim.world());
  assert.equal(before.place, 'box');
  assert.equal(before.near, 'box-exit', '출구 앞에서는 문이 가깝다');
  await hook(() => window.__wodSim.interact());
  assert.equal((await hook(() => window.__wodSim.world())).place, 'town', '문 앞 E 는 문이 먼저');
  ok('입력 충돌', '멀어지면 대화 닫힘, 문 앞 E 는 문으로 감');
}

// 6) 새로고침
{
  const before = await goals();
  const logBefore = await stored('wod-sim.trainingLog');
  await open();
  const after = await goals();
  assert.deepEqual(after, before);
  assert.equal(await stored('wod-sim.trainingLog'), logBefore);
  assert.equal(await stored('wod-sim.goals'), null);
  await hook(() => window.__wodSim.goto('box', 'entry'));
  await page.waitForTimeout(300);
  const [c] = await talkTo('sanghyun');
  assert.ok(c.length > 0);
  ok('새로고침', `목표 ${after.done}/7 그대로, 코치 첫 대사 "${c}"`);
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(`FAIL 오류 ${errors.length}건`);
  for (const e of errors.slice(0, 5)) console.log(` ${e}`);
  process.exit(1);
}
console.log('오류 0건');
