// STEP 21-3: 첫날 한 바퀴를 Chrome 으로 점검한다(개발 서버가 떠 있어야 한다. 새 저장으로 시작한다).
// 사용: node scripts/first-day-e2e.mjs [url] [screenshotDir]   기본 http://127.0.0.1:5173/index.html, 스크린샷은 안 찍는다
//  기상 -> 박스 -> 코치 -> 첫 WOD(문으로 들어가면 입문 1라운드가 올라와 있다) -> 보상 -> 귀가 -> 잠 -> 성장 확인
//  1) 집 화면과 박스 화면에 "오늘의 훈련 첫 WOD, 1분이면 끝나요"와 "첫 주 목표 0/7 첫 WOD 끝내기"가 보인다
//  2) 코치가 첫 WOD 는 1라운드이고 못해도 괜찮다고 말한다
//  3) 박스 문(플랫폼 문)으로 들어가면 시작 화면에 첫 WOD 가 올라와 있고, 도는 중에는 운동별 조작 안내가 크게 뜬다
//  4) 끝내면 결과에 첫 도전 보너스가 붙고 레벨 2 로 오른다. 노렙 때문에 막히지 않는다
//  5) 박스에서 코치가 완주를 칭찬하고 내일 할 일을 쥐여 준다
//  6) 집에서 자면 2일차 화요일, 집 화면에 레벨과 능력치와 다음 목표가 보인다
//  7) 이 한 바퀴의 최단 경로 시간이 5분 상한 안이다(걷기와 말 읽기는 정해 둔 시간으로 더하고, WOD 는 실제로 돌린 시간을 쓴다). 3~5분인지는 사람이 잰다
// 걷는 시간은 scripts/world-walk.mjs 로 잰 값(동네 구간 약 37초)을 쓴다. 이 시험은 걷지 않고 자리로 간다.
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
const BED = { x: -1.5, z: 0.15 }; // src/world/map.js 집 침대 발치
const BOX_PLATFORM_DOOR = { x: 0, z: 1.6 }; // src/world/box-place.js 박스 플랫폼 문

// 걷기와 읽기에 쓰는 시간(초). 사람이 하는 일이라 시험이 잴 수 없어 정해 둔다.
const BUDGET = { walkEach: 37, coachTalk: 15, result: 10, sleep: 5, growthLook: 10 };

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle'],
});
const errors = [];
const results = [];
const ok = (name, detail) => results.push(`PASS ${name}: ${detail}`);

async function freshPage() {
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
  return { ctx, page };
}

async function playFirstDay(mode) {
  const { ctx, page } = await freshPage();
  const hook = (fn, arg) => page.evaluate(fn, arg);
  const text = (sel) => page.locator(sel).innerText();
  const shot = async (name) => {
    if (shotDir) await page.screenshot({ path: path.join(shotDir, `${mode}-${name}.png`) });
  };
  const talkTo = async (id, presses) => {
    const n = (await hook(() => window.__wodSim.npcs())).find((x) => x.id === id);
    assert.ok(n, `${id} 가 박스에 있다`);
    await hook((p) => window.__wodSim.teleport(p.x, p.z), { x: n.x + 0.9, z: n.z + 0.4 });
    await hook(() => window.__wodSim.npcAdvance(0.05));
    const texts = [];
    for (let i = 0; i < presses; i += 1) {
      await hook(() => window.__wodSim.interact());
      texts.push((await hook(() => window.__wodSim.world())).talk.text);
    }
    return texts;
  };

  // 1) 기상: 첫날 집
  await hook(() => window.__wodSim.goto('home'));
  await page.waitForTimeout(900);
  const d0 = await hook(() => window.__wodSim.day());
  assert.deepEqual([d0.day, d0.runs], [1, 0]);
  assert.equal(d0.plan.wodId, 'first1');
  assert.equal(d0.plan.intro, true);
  const homeText = await text('#w-day');
  assert.match(homeText, /1일차 월요일/);
  assert.match(homeText, /오늘의 훈련 첫 WOD, 1분이면 끝나요/);
  assert.match(homeText, /첫 주 목표 0\/7 첫 WOD 끝내기/);
  assert.doesNotMatch(homeText, /레벨/, '아직 한 판도 안 했으니 성장 줄이 없다');
  await shot('1-home-morning');

  // 2) 박스 방문과 코치
  await hook(() => window.__wodSim.goto('box', 'entry'));
  await page.waitForTimeout(300);
  const boxText = await text('#w-day');
  assert.match(boxText, /오늘의 훈련 첫 WOD, 1분이면 끝나요/);
  const coach = await talkTo('sanghyun', 2);
  assert.match(coach[0], /처음이죠\? 첫 WOD 는 1라운드만 해요/);
  assert.match(coach[0], /못해도 괜찮아요/);
  await page.waitForTimeout(400);
  await shot('2-box-coach');

  // 3) 박스 문으로 들어가면 첫 WOD 가 올라와 있다(개발 훅 goto('gym') 은 기본 WOD 그대로라 쓰지 않는다)
  await hook((p) => window.__wodSim.teleport(p.x, p.z), BOX_PLATFORM_DOOR);
  await hook(() => window.__wodSim.npcAdvance(0.05));
  assert.equal((await hook(() => window.__wodSim.world())).near, 'box-platform');
  await hook(() => window.__wodSim.interact());
  assert.equal(await hook(() => window.__wodSim.scene()), 'gym');
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  let s = await hook(() => window.__wodSim.wodState());
  assert.equal(s.wodId, 'first1', '문으로 들어오면 첫 WOD 가 올라와 있다');
  assert.match(await text('#start-wod'), /첫 WOD/);
  if (mode !== 'A') await hook((m) => window.__wodSim.setMode(m), mode);
  await hook(() => window.__wodSim.setManual(true)); // 시계는 hook 으로만 간다
  await shot('3-start');
  await hook(() => window.__wodSim.start());
  // 도는 중: 지금 운동의 조작 안내가 크게 뜬다(처음 한 번 읽고 배운다)
  await hook(() => window.__wodSim.botAdvance('pace', 1));
  const tip = await text('#help');
  assert.equal(
    await page.locator('#help').getAttribute('data-tip'),
    'on',
    '첫 WOD 안내가 켜져 있다',
  );
  assert.ok(tip.length > 4, `첫 WOD 조작 안내 "${tip}"`);
  await shot('4-run-tip');

  // 4) 끝까지: 노렙 없이 완주하고 보상과 레벨이 붙는다
  for (let i = 0; i < 400 && s.phase !== 'done'; i += 1) {
    s = await page.evaluate(async () => {
      await window.__wodSim.botAdvance('pace', 10);
      return window.__wodSim.wodState();
    });
  }
  assert.equal(s.phase, 'done', '판이 끝났다');
  assert.equal(s.result?.completed, true, '1라운드를 끝냈다(시간 안에 완주)');
  assert.equal(s.noRep, 0, '노렙으로 막히지 않는다');
  assert.ok(s.t >= 20 && s.t <= 90, `첫 WOD 실제 시간 ${s.t.toFixed(1)}초`);
  const reward = (await text('#res-reward')).trim();
  assert.match(reward, /첫 도전 보너스 \+200 xp/);
  assert.match(reward, /레벨 1 -> 2/);
  assert.equal((await hook(() => window.__wodSim.wallet())).level, 2);
  const growth = (await text('#res-growth')).trim();
  assert.match(growth, /^성장 /, '결과 화면에 능력치 성장이 보인다');
  await page.waitForTimeout(500);
  await shot('5-result');

  // 5) 박스로 돌아와 코치 피드백
  await hook(() => window.__wodSim.restart());
  await hook(() => window.__wodSim.leaveGym());
  await page.waitForTimeout(300);
  const after = await talkTo('sanghyun', 2);
  assert.match(after[0], /첫 WOD 완주예요\. 오늘부터 선수예요\./);
  assert.doesNotMatch(after.join(' '), /노렙/, '첫 완주에 노렙 꾸중이 없다');
  assert.match(after.join(' '), /집에 가서 자고 나면 내일은 .+ 해요\./);
  await page.waitForTimeout(400);
  await shot('6-coach-after');

  // 6) 귀가와 잠, 성장 확인
  await hook(() => window.__wodSim.goto('home'));
  await hook((b) => window.__wodSim.teleport(b.x, b.z), BED);
  assert.equal(await text('#w-door-text'), '자고 다음 날로');
  await hook(() => window.__wodSim.interact());
  assert.equal(await hook(() => window.__wodSim.scene()), 'world');
  await page.waitForTimeout(900);
  const d1 = await hook(() => window.__wodSim.day());
  assert.equal(d1.day, 2);
  const morning = await text('#w-day');
  assert.match(morning, /2일차 화요일/);
  assert.match(morning, /레벨 2/, '집 화면에 레벨이 보인다');
  // 능력치는 소수 한 자리로 보여 준다: 결과 화면에서 본 첫 성장(+0.3 같은 값)이 집에서 0 으로 사라져 보이면 안 된다
  const body = morning.match(/근력 (\d+\.\d), 지구력 (\d+\.\d), 숙련 (\d+\.\d)/);
  assert.ok(body, `집 화면 능력치 줄 "${morning}"`);
  const gains = [...growth.matchAll(/\+(\d+\.\d)/g)].map((m) => m[1]);
  assert.ok(gains.length >= 1, `결과 화면 성장 "${growth}"`);
  for (const g of gains)
    assert.ok(body.includes(g), `성장 +${g} 이 집 화면 "${body[0]}" 에 보인다`);
  assert.match(morning, /첫 주 목표 \d\/7/, '다음 목표가 보인다');
  assert.doesNotMatch(morning, /첫 주 목표 0\/7/, '첫 칸은 채워졌다');
  await shot('7-home-growth');

  // 7) 한 바퀴 시간. 걷기와 읽기는 정해 둔 예산이라 합계는 WOD 시간(위에서 20~90초로 따로 단언)에 거의 끌려간다.
  //    그래서 여기서는 상한만 단언한다. 하한(3분)은 일부러 단언하지 않는다. 봇의 최단 경로는 3분보다 짧고
  //    사람은 읽고 걷느라 더 걸린다. 실제로 3~5분인지는 사람 플레이 검수가 판단한다.
  const total =
    BUDGET.walkEach * 2 + BUDGET.coachTalk + s.t + BUDGET.result + BUDGET.sleep + BUDGET.growthLook;
  assert.ok(total <= 300, `첫날 한 바퀴 최단 경로 ${total.toFixed(0)}초가 5분 상한을 넘었다`);
  await ctx.close();
  return { total, wodT: s.t, points: s.points, reward, tip, morning, growth };
}

const a = await playFirstDay('A');
ok(
  '첫날 한 바퀴(A)',
  `첫 WOD ${a.wodT.toFixed(0)}초, 한 바퀴 약 ${(a.total / 60).toFixed(1)}분(${a.total.toFixed(0)}초), 보상 "${a.reward}"`,
);
ok('첫 WOD 안내(A)', `"${a.tip}"`);
ok('첫 성장(A)', `결과 "${a.growth}" -> 다음 날 집 능력치 줄에 같은 수`);
ok('다음 날 집 화면(A)', `"${a.morning.replace(/\n/g, ' / ')}"`);

const sRun = await playFirstDay('S');
ok(
  '첫날 한 바퀴(S)',
  `첫 WOD ${sRun.wodT.toFixed(0)}초, 한 바퀴 약 ${(sRun.total / 60).toFixed(1)}분(${sRun.total.toFixed(0)}초)`,
);
ok('첫 WOD 안내(S)', `"${sRun.tip}"`);

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(`\n콘솔 오류 ${errors.length}건`);
  for (const e of errors) console.log(`  ${e}`);
  process.exit(1);
}
console.log(`\n첫날 E2E ${results.length}개 통과`);
