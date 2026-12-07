// STEP 26: 새 WOD 8종을 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/wod-variety-e2e.mjs [url] [--shots 폴더]
//  1) 키보드 W 로 16종을 차례대로 돌고, 새 판은 시작 화면에 난이도, 예상 시간, 목적, 쉬운 목표, 필요한 능력이 보인다
//  2) 패드 Back 으로도 같은 순서로 돈다
//  3) 배속 한도: 한도를 넘게 고르면 실제로 도는 배속과 그 이유가 시작 화면에 보인다
//  4) 8종 모두 시작 → 결과 → 보상이 한 번만 정산된다(다시 정산, 다시 하기로 두 번 받지 않는다)
//  5) EMOM: 라운드 자리에 MIN 이 보이고, 구간을 끝내면 쉬라는 안내가 뜨고, 마지막 1분도 쉰 뒤 3분(180초)에 끝나 결과가 n/3 성공이다(STEP 26-1)
//  6) 시간 제한(CAP)에 걸린 판도 한 번만 정산된다. 같은 판을 되풀이하면(새로 고침해 다시 열어도) 첫 판 보너스가 없다(STEP 26-1)
//  7) 기록 판 포기(R 두 번)는 정산하지 않는다
// --shots 를 주면 화면을 그 폴더에 남긴다(문서용은 local/ 데이터가 없는 서버에서 찍는다).
// 봇이 누른 결과는 진행과 보상 검증일 뿐이다. 재미와 손맛은 사람이 판단한다.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { WOD_IDS, WODS } from '../src/data/wods.js';
import { wodDesc, wodInfoOf } from '../src/hud/model.js';
import { skipCreator } from './skip-creator.mjs';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots');
const shotsDir = shotsAt >= 0 ? resolve(args[shotsAt + 1]) : null;
const url = args.find((a, i) => !a.startsWith('--') && (shotsAt < 0 || i !== shotsAt + 1)) ?? 'http://127.0.0.1:5173/index.html';
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

const NEW_WODS = ['tap12', 'combo45', 'switch2', 'emom3', 'heavy3', 'ladder3', 'fast975', 'all6'];
for (const id of NEW_WODS) assert.ok(WOD_IDS.includes(id), `${id} 가 WOD 목록에 없다`);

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
await page.waitForTimeout(500);

const state = () => page.evaluate(() => window.__wodSim.wodState());
const text = (sel) => page.locator(sel).innerText();
const wallet = () => page.evaluate(() => window.__wodSim.wallet());
const log = async () => (await page.evaluate(() => window.__wodSim.trainingLog())).entries;
const shot = async (name) => {
  if (!shotsDir) return;
  await page.screenshot({ path: resolve(shotsDir, name) });
};
const IDX = { back: 8 };
const pad = (names = []) => {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  for (const n of names) buttons[IDX[n]] = { pressed: true, value: 1 };
  return { buttons, axes: [0, 0, 0, 0] };
};
const inject = (s) => page.evaluate((v) => window.__wodSim.gamepadInject(v), s);

// 시작 화면의 안내가 그 판의 정의와 맞는지
async function checkStartScreen(id) {
  const info = wodInfoOf(WODS[id], 1);
  const shown = await text('#start-info');
  assert.ok(shown.includes(info.head), `${id} 시작 화면에 "${info.head}" 가 없다: ${shown}`);
  if (info.goal) assert.ok(shown.includes(info.goal), `${id} 쉬운 목표가 없다`);
  assert.ok(shown.includes(info.tail), `${id} 필요한 능력 줄이 없다`);
  assert.equal(await text('#start-desc'), wodDesc(WODS[id]));
  return info;
}

// 1) 키보드 W 로 16종
{
  await page.evaluate(() => window.__wodSim.setTimeScale(1));
  assert.equal(await page.evaluate(() => window.__wodSim.setWod('amrap12')), true);
  const order = [...WOD_IDS.slice(WOD_IDS.indexOf('amrap12') + 1), ...WOD_IDS.slice(0, WOD_IDS.indexOf('amrap12') + 1)];
  const seen = [];
  for (const id of order) {
    await page.keyboard.press('KeyW');
    const s = await state();
    assert.equal(s.wodId, id, `W 순서가 다르다(기대 ${id})`);
    seen.push(id);
    if (NEW_WODS.includes(id)) {
      const info = await checkStartScreen(id);
      assert.ok(['입문', '일반', '도전'].includes(info.tier));
      if (id === 'tap12') await shot('start-tap12.png');
      if (id === 'emom3') {
        assert.equal(await text('#round'), 'MIN 1 / 3');
        await shot('start-emom3.png');
      }
      if (id === 'all6') await shot('start-all6.png');
    }
  }
  assert.equal(seen.at(-1), 'amrap12');
  assert.ok((await text('#start-info')).startsWith('정식 | 예상 12분'));
  ok('키보드 W', `${seen.length}종을 차례로 돌아 12분으로 돌아옴, 새 8종 모두 난이도, 예상 시간, 목적, 목표, 필요한 능력 표시`);
}

// 2) 패드 Back 으로 16종
{
  const ids = [];
  for (let i = 0; i < WOD_IDS.length; i += 1) {
    await inject(pad(['back']));
    await inject(pad());
    ids.push((await state()).wodId);
  }
  await page.evaluate(() => window.__wodSim.gamepadClear());
  const order = [...WOD_IDS.slice(WOD_IDS.indexOf('amrap12') + 1), ...WOD_IDS.slice(0, WOD_IDS.indexOf('amrap12') + 1)];
  assert.deepEqual(ids, order, '패드 Back 순서가 W 와 다르다');
  ok('패드 Back', `키보드 W 와 같은 순서로 ${ids.length}종을 돈다`);
}

// 3) 배속 한도
{
  await page.evaluate(() => window.__wodSim.setWod('tap12'));
  await page.evaluate(() => window.__wodSim.setTimeScale(30));
  let s = await state();
  assert.equal(s.timeScale, 30);
  assert.equal(s.scale, WODS.tap12.maxScale);
  const tapLine = await text('#start-scale');
  assert.match(tapLine, new RegExp(`30배속을 골랐지만 이 WOD 는 ${WODS.tap12.maxScale}배속까지만 줄여요`));
  await shot('scale-clamp-tap12.png');
  await page.evaluate(() => window.__wodSim.setWod('emom3'));
  await page.evaluate(() => window.__wodSim.setTimeScale(10));
  s = await state();
  assert.equal(s.scale, 1);
  const emomLine = await text('#start-scale');
  assert.match(emomLine, /10배속을 골랐지만 이 WOD 는 실시간으로 돌아요/);
  await page.evaluate(() => window.__wodSim.setWod('amrap12'));
  s = await state();
  assert.equal(s.scale, 10);
  assert.doesNotMatch(await text('#start-scale'), /골랐지만/);
  await page.evaluate(() => window.__wodSim.setTimeScale(1));
  ok('배속 한도', `"${tapLine}" / "${emomLine}", 12분은 한도 없이 10배 그대로`);
}

// 배속 점검은 자유 모드(수동 시계에서 시작 대기는 배속 1로 본다)를 켜기 전에 했다
await page.evaluate(() => window.__wodSim.setManual(true)); // 화면은 직접 그리고, 시간은 hook 으로만 간다

// 한 판을 봇으로 끝까지(게임 시간 2초씩)
async function playOut(bot, onStep) {
  for (let i = 0; i < 400; i += 1) {
    const s = await page.evaluate(async (b) => {
      await window.__wodSim.botAdvance(b, 2);
      return window.__wodSim.wodState();
    }, bot);
    if (onStep) await onStep(s);
    if (s.phase === 'done') return s;
  }
  throw new Error('판이 끝나지 않았다');
}

// 정산이 한 번뿐인지: 다시 정산을 불러도, 다시 하기를 눌러도 지갑과 일지가 그대로
async function checkSettledOnce(label, w0, n0) {
  const w1 = await wallet();
  const e1 = await log();
  assert.equal(e1.length, n0 + 1, `${label} 일지가 한 줄 늘지 않았다`);
  for (let i = 0; i < 3; i += 1) await page.evaluate(() => window.__wodSim.retrySettle());
  assert.deepEqual(await wallet(), w1, `${label} 다시 정산으로 지갑이 바뀌었다`);
  assert.equal((await log()).length, n0 + 1, `${label} 다시 정산으로 일지가 늘었다`);
  return { gained: w1.yen - w0.yen, xp: w1.xp - w0.xp, entry: e1.at(-1) };
}

// 4), 5) 8종 시작 → 결과 → 보상
const table = [];
const firstGain = {}; // 처음 하는 판은 첫 판 보너스(3000원, 200 XP)가 붙는다. 짧은 판 배율은 첫 판에도 쓴다(STEP 26-1)
for (const id of NEW_WODS) {
  await page.evaluate(() => window.__wodSim.restart());
  assert.equal(await page.evaluate((x) => window.__wodSim.setWod(x), id), true);
  assert.equal((await state()).phase, 'ready');
  const w0 = await wallet();
  const n0 = (await log()).length;
  await page.evaluate(() => window.__wodSim.start());
  assert.equal((await state()).phase, 'run');
  let restSeen = '';
  let lastRestSeen = '';
  let minSeen = '';
  const s = await playOut('human', async (st) => {
    if (id !== 'emom3' || st.phase !== 'run') return;
    if (!minSeen) minSeen = await text('#round');
    const cue = await text('#rhythm-cue').catch(() => '');
    if (!restSeen && /다음 1분이 올 때까지 쉬어요/.test(cue)) {
      restSeen = cue;
      await shot('emom-rest.png');
    }
    // 마지막 구간을 끝내도 바로 끝나지 않고 남은 시간을 쉰다(STEP 26-1)
    if (!lastRestSeen && /마지막 1분이 끝날 때까지 쉬어요/.test(cue)) {
      lastRestSeen = cue;
      assert.match(await text('#round'), /^MIN 3 \/ 3$/);
      await shot('emom-last-rest.png');
    }
  });
  assert.equal(s.result.completed, WODS[id].type === 'amrap' ? false : true, `${id} 완주 여부`);
  await page.waitForSelector('#result:not([hidden])', { timeout: 3000 });
  const reward = await text('#res-reward');
  assert.match(reward, /\d/);
  const r = await checkSettledOnce(id, w0, n0);
  assert.ok(r.gained > 3000 && r.xp > 200, `${id} 첫 판인데 보너스가 안 붙었다(${r.gained}원 ${r.xp}XP)`);
  assert.equal(r.entry.wodId, id);
  if (id === 'emom3') {
    assert.match(minSeen, /^MIN \d \/ 3$/);
    assert.ok(restSeen, 'EMOM 쉬는 안내가 안 보였다');
    assert.ok(lastRestSeen, 'EMOM 마지막 1분의 쉬는 안내가 안 보였다');
    assert.equal(s.text, '3/3 성공');
    assert.ok(Math.abs(s.t - WODS.emom3.timeCapSec) < 0.1, `EMOM 이 ${s.t}초에 끝났다(180초여야 한다)`);
    await shot('result-emom3.png');
  }
  if (id === 'heavy3') await shot('result-heavy3.png');
  table.push(`${id} 게임 ${s.t.toFixed(0)}s, ${s.text}, ${r.gained}원 +${r.xp}xp`);
  firstGain[id] = r.gained;
  // 다시 하기(R): 끝난 판이라 바로 시작 대기로 간다. 지갑과 일지는 그대로
  const wAfter = await wallet();
  await page.keyboard.press('KeyR');
  assert.equal((await state()).phase, 'ready');
  assert.deepEqual(await wallet(), wAfter, `${id} 다시 하기로 지갑이 바뀌었다`);
  assert.equal((await log()).length, n0 + 1);
}
ok('새 WOD 8종', `시작 → 결과 → 보상 한 번(다시 정산 3번, 다시 하기에도 그대로): ${table.join(' | ')}`);

// 4-1) 되풀이 판: 저장한 뒤 새로 고침해 다시 열어도 두 번째 판부터는 첫 판 보너스가 없다(STEP 26-1).
//      첫 판도 짧은 판 배율을 받으니(first1 만 예외) 첫 판과 되풀이 판의 차이는 거의 보너스 3000원이다
{
  const wSaved = await wallet();
  const nSaved = (await log()).length;
  await page.reload();
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__wodSim.goto('gym'));
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await page.evaluate(() => window.__wodSim.setManual(true));
  assert.deepEqual(await wallet(), wSaved, '새로 고침 뒤 지갑이 다르다');
  assert.equal((await log()).length, nSaved, '새로 고침 뒤 일지가 다르다');
  await page.evaluate(() => window.__wodSim.setWod('tap12'));
  const w0 = await wallet();
  const n0 = (await log()).length;
  await page.evaluate(() => window.__wodSim.start());
  const s = await playOut('human');
  const r = await checkSettledOnce('되풀이', w0, n0);
  assert.ok(r.gained > 0 && r.gained < 3000, `tap12 되풀이 ${r.gained}원에 첫 판 보너스가 붙은 것 같다`);
  assert.ok(r.xp < 200, `tap12 되풀이 ${r.xp}XP 에 첫 판 보너스가 붙은 것 같다`);
  assert.ok(Math.abs(firstGain.tap12 - r.gained - 3000) < 500, `tap12 첫 판 ${firstGain.tap12}원과 되풀이 ${r.gained}원의 차이가 보너스 3000원과 멀다`);
  ok('되풀이 보상', `새로 고침 뒤 tap12 두 번째 판 ${s.t.toFixed(0)}s ${r.gained}원 +${r.xp}xp(첫 판 ${firstGain.tap12}원은 되풀이 몫에 첫 판 보너스 3000원을 더한 값)`);
}

// 6) 시간 제한(CAP): 연타 봇은 렙을 못 해 tap12 가 2분 제한에 걸린다
{
  await page.evaluate(() => window.__wodSim.restart());
  await page.evaluate(() => window.__wodSim.setWod('tap12'));
  const w0 = await wallet();
  const n0 = (await log()).length;
  await page.evaluate(() => window.__wodSim.start());
  const s = await playOut('mash');
  assert.equal(s.result.completed, false);
  assert.equal(s.points, 0);
  assert.ok(Math.abs(s.t - WODS.tap12.timeCapSec) < 0.1, `CAP 시간 ${s.t}`);
  const r = await checkSettledOnce('CAP', w0, n0);
  ok('시간 제한', `tap12 연타 봇 ${s.t.toFixed(0)}s 에 끝, 점수 0, 정산 한 번(${r.gained}원)`);
}

// 7) 기록 판 포기: R 한 번은 안내만, 두 번이면 시작 대기로. 정산 없음
{
  await page.evaluate(() => window.__wodSim.restart());
  await page.evaluate(() => window.__wodSim.setWod('emom3'));
  const w0 = await wallet();
  const n0 = (await log()).length;
  await page.evaluate(() => window.__wodSim.start());
  await page.evaluate(() => window.__wodSim.botAdvance('human', 30));
  await page.keyboard.press('KeyR');
  assert.equal((await state()).phase, 'run', 'R 한 번에 판이 끝나면 안 된다');
  await page.keyboard.press('KeyR');
  assert.equal((await state()).phase, 'ready', 'R 두 번이면 포기해야 한다');
  assert.deepEqual(await wallet(), w0);
  assert.equal((await log()).length, n0);
  ok('포기', 'EMOM 도중 R 한 번은 안내, 두 번이면 시작 대기, 지갑과 일지 그대로');
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log(`\n${results.length}개 점검 통과`);
