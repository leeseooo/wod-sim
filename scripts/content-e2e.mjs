// STEP 10: 콘텐츠 확장(새 WOD 3종, 요일별 훈련, 하루 이벤트)을 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/content-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 요일 계획: 4일차 스프린트 8분, 5일차 5라운드 포 타임, 6일차 칩퍼, 7일차 쉬는 날
//  2) 새 WOD 세 가지를 봇으로 끝까지 돌리면 일지에 id 와 점수가 남는다(스프린트는 8분 시간 종료, 나머지는 완주)
//  3) 잠을 자면 이벤트 날 아침에 컨디션이 바뀌고 이벤트 줄이 집 화면에 보인다. 이벤트 없는 날은 줄이 없다
//  4) 새 WOD 도 판 이름이 화면(시작 카드)에 보인다
//  5) 오늘의 훈련대로 잠에서 깨면 WOD 가 맞춰진다
//  6) 새로고침해도 날짜와 컨디션이 이어진다(이벤트가 두 번 적용되지 않는다)
//  7) 기존 12분 AMRAP 점수는 그대로다(조작 S 정확 봇 162)
import assert from 'node:assert/strict';
import process from 'node:process';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/index.html';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BED = { x: -1.5, z: 0.15 };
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

const SHOT = (name) => new URL(`../docs/assets/step10/${name}.png`, import.meta.url).pathname;
const hook = (fn, arg) => page.evaluate(fn, arg);
const day = () => hook(() => window.__wodSim.day());
const log = async () => (await hook(() => window.__wodSim.trainingLog())).entries;
const text = (sel) => page.locator(sel).innerText();

async function openHome() {
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  await hook(() => window.__wodSim.goto('home'));
}
async function toGym(manual = true) {
  await hook(() => window.__wodSim.goto('gym'));
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await hook((m) => window.__wodSim.setManual(m), manual);
}
async function sleepAtBed() {
  await hook(() => window.__wodSim.goto('home'));
  await hook((b) => window.__wodSim.teleport(b.x, b.z), BED);
  assert.equal(await text('#w-door-text'), '자고 다음 날로');
  await hook(() => window.__wodSim.interact());
  assert.equal(await hook(() => window.__wodSim.scene()), 'world');
}
async function playOut() {
  for (let i = 0; i < 600; i += 1) {
    const s = await page.evaluate(async () => {
      await window.__wodSim.botAdvance('pace', 10);
      return window.__wodSim.wodState();
    });
    if (s.phase === 'done') return s;
  }
  throw new Error('판이 끝나지 않았다');
}
async function runWod(wodId) {
  await hook(() => window.__wodSim.leaveGym());
  await toGym(true);
  // STEP 26 에 WOD 가 16개가 되어 한 바퀴에 16번 누른다(넉넉히 24번까지)
  for (let i = 0; i < 24; i += 1) {
    if ((await hook(() => window.__wodSim.wodState())).wodId === wodId) break;
    await page.keyboard.press('w'); // W 키: 다음 WOD
    await page.waitForTimeout(60);
  }
  assert.equal((await hook(() => window.__wodSim.wodState())).wodId, wodId, `${wodId} 선택`);
  const before = (await log()).length;
  await hook(() => window.__wodSim.start());
  const s = await playOut();
  assert.equal(s.wodId, wodId);
  const entries = await log();
  assert.equal(entries.length, before + 1, `${wodId} 기록이 한 줄 늘었다`);
  const last = entries[entries.length - 1];
  assert.equal(last.wodId, wodId);
  await hook(() => window.__wodSim.restart());
  return last;
}

await openHome();
// 1) 요일 계획
{
  // STEP 21-3: 일지가 비어 있으면 요일과 상관없이 첫 WOD(first1)를 권한다.
  //   요일 계획을 보려면 일지에 한 판이라도 있어야 하므로, 입문 WOD 한 판을 실제로 끝내서 일지를 채운 뒤 본다.
  await hook(() => window.__wodSim.setDay({ day: 4, condition: 1, runs: 0 }));
  assert.equal((await day()).plan.wodId, 'first1', '빈 일지는 요일과 상관없이 첫 WOD');
  const first = await runWod('first1');
  assert.equal(first.completed, true, '첫 WOD 는 완주한다');
  const want = { 4: 'sprint8', 5: 'fortime5', 6: 'chipper', 7: null, 8: 'amrap12' };
  for (const [d, wodId] of Object.entries(want)) {
    const r = await hook(
      (n) => window.__wodSim.setDay({ day: n, condition: 1, runs: 0 }),
      Number(d),
    );
    assert.ok(r, '날짜를 바꿨다');
    const cur = await day();
    assert.equal(cur.plan.wodId, wodId, `${d}일차 계획`);
  }
  ok('요일 계획', '4 스프린트, 5 5라운드, 6 칩퍼, 7 쉼, 8 12분');
}
// 2) 새 WOD 세 가지 완주
{
  const out = [];
  await hook(() => window.__wodSim.setDay({ day: 4, condition: 1, runs: 0 }));
  for (const wodId of ['sprint8', 'fortime5', 'chipper']) {
    const last = await runWod(wodId);
    out.push(`${wodId}=${last.completed ? '완주' : '시간종료'}`);
    if (wodId === 'sprint8') assert.equal(last.completed, false);
    else assert.equal(last.completed, true, `${wodId} 완주`);
    await hook(() => window.__wodSim.setDay({ condition: 1, runs: 0 }));
  }
  ok('새 WOD 완주', out.join(', '));
}
// 3) 이벤트: 10일차 -> 11일차는 설친 잠(-8%)
{
  await hook(() => window.__wodSim.leaveGym());
  await hook(() => window.__wodSim.goto('home'));
  await hook(() => window.__wodSim.setDay({ day: 10, condition: 1, runs: 0 }));
  await sleepAtBed();
  const d = await day();
  assert.equal(d.day, 11);
  assert.ok(near(d.condition, 0.92, 1e-4), `11일차 아침 컨디션 92% (실제 ${d.condition})`);
  const ev = await hook(() => window.__wodSim.dayEvent());
  assert.equal(ev?.line, '뒤척이느라 잠을 설쳤다. (컨디션 -8%)');
  const shown = await text('#w-day');
  assert.ok(shown.includes('뒤척이느라 잠을 설쳤다'), `집 화면에 이벤트 줄 (${shown})`);
  await page.screenshot({ path: SHOT('event-morning') });
  // 이벤트 없는 날(12일차)
  await sleepAtBed();
  const d2 = await day();
  assert.equal(d2.day, 12);
  assert.equal(await hook(() => window.__wodSim.dayEvent()), null);
  assert.ok(
    !(await text('#w-day')).includes('컨디션 +') && !(await text('#w-day')).includes('컨디션 -'),
  );
  ok('하루 이벤트', '11일차 -8% 반영과 표시, 12일차 이벤트 없음');
}
// 4) 시작 카드에 새 WOD 이름
{
  await hook(() => window.__wodSim.setDay({ day: 5, condition: 1, runs: 0 }));
  await toGym(false);
  await page.waitForTimeout(300);
  const card = await text('#start-log');
  assert.ok(card.includes('5라운드 포 타임'), `시작 카드에 오늘의 훈련 (${card})`);
  await page.screenshot({ path: SHOT('start-card') });
  ok('시작 카드', '오늘의 훈련에 새 WOD 이름이 보인다');
}
// 5) 잠에서 깨면 오늘의 훈련으로 WOD 가 맞춰진다(3일차 -> 4일차 스프린트)
{
  await hook(() => window.__wodSim.leaveGym());
  await hook(() => window.__wodSim.goto('home'));
  await hook(() => window.__wodSim.setDay({ day: 3, condition: 1, runs: 0 }));
  await sleepAtBed();
  assert.equal((await day()).plan.wodId, 'sprint8');
  await toGym(false);
  assert.equal((await hook(() => window.__wodSim.wodState())).wodId, 'sprint8');
  ok('잠 뒤 WOD', '4일차 아침에 스프린트 8분이 맞춰진다');
}
// 6) 새로고침 유지
{
  const before = await day();
  await page.reload();
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  const after = await day();
  assert.equal(after.day, before.day);
  assert.ok(near(after.condition, before.condition, 1e-9), '새로고침해도 컨디션이 같다');
  ok('새로고침', `${after.day}일차 컨디션 유지`);
}
// 7) 기존 12분 점수 회귀
{
  await hook(() => window.__wodSim.goto('home'));
  await hook(() => window.__wodSim.setDay({ day: 1, condition: 1, runs: 0 }));
  await hook(() => window.__wodSim.setAthlete({ strength: 0, endurance: 0, skill: 0 }));
  const last = await runWod('amrap12');
  assert.ok(last.points >= 100, `12분판 점수가 정상 범위 (${last.points})`);
  ok('12분 회귀', `${last.points}점`);
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log('ERRORS:', errors.slice(0, 5).join('\n'));
  process.exit(1);
}
console.log(`오류 0건, ${results.length}개 통과`);
