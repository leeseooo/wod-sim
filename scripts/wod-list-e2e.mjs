// STEP 27: 시작 화면 WOD 목록을 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/wod-list-e2e.mjs [url] [--shots 폴더]
//  1) 처음에는 목록이 접혀 있고, ↓ 한 번은 목록만 편다(고른 WOD 는 그대로). 편 채로 Esc 로 나갔다 들어오면 접혀 있다
//  2) 목록은 입문, 일반, 도전, 정식 네 묶음 16줄이고 줄마다 이름, 예상 시간, 운동, 목적이 모델과 같다
//  3) ↓ 로 16개를 한 바퀴 돌고 ↑ 는 되돌린다. 고른 줄이 늘 카드 안에 보인다. 1280x720 에서 잘리는 글이 없다
//  4) W 돌리기(정의 순서)는 그대로이고, 목록이 열린 채로 고른 줄이 따라간다
//  5) 패드 십자키 위아래로도 고르고, 안내가 패드 글자로 바뀐다
//  6) 배속을 바꾸면 예상 시간 칸이 그 배속으로 다시 그려진다
//  7) 스페이스로 고른 WOD 가 시작되고 목록이 접힌다. 판 도중 ↑ ↓ 는 WOD 를 바꾸지 않는다
//  8) 연습을 시작하면 목록이 접히고, 연습 중 ↑ ↓ 는 아무 일도 하지 않는다
//  9) 다른 화면 크기(1920x1080, 960x540, 1280x480)에서도 카드가 화면 안에 있고, 고른 줄이 카드 안에 보인다(낮으면 카드 안에서 스크롤)
// --shots 를 주면 화면을 그 폴더에 남긴다(문서용은 local/ 데이터가 없는 서버에서 찍는다).
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { WOD_IDS, nextWodId } from '../src/data/wods.js';
import { listOrder, stepListId, wodListModel } from '../src/hud/wod-list-model.js';
import { listHeadText } from '../src/hud/box-hint-model.js';
import { skipCreator } from './skip-creator.mjs';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots');
const shotsDir = shotsAt >= 0 ? resolve(args[shotsAt + 1]) : null;
const url =
  args.find((a, i) => !a.startsWith('--') && (shotsAt < 0 || i !== shotsAt + 1)) ??
  'http://127.0.0.1:5173/index.html';
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-gl=angle'] });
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

const sleep = (ms) => page.waitForTimeout(ms);
const state = () => page.evaluate(() => window.__wodSim.wodState());
const key = async (code) => {
  await page.keyboard.press(code);
  await sleep(60);
};
const IDX = { a: 0, back: 8, up: 12, down: 13 };
const pad = (names = []) => {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  for (const n of names) buttons[IDX[n]] = { pressed: true, value: 1 };
  return { buttons, axes: [0, 0, 0, 0] };
};
const inject = (s) => page.evaluate((v) => window.__wodSim.gamepadInject(v), s);
const tap = async (name) => {
  await inject(pad([name]));
  await inject(pad());
  await sleep(80);
};
const shot = async (name) => {
  if (shotsDir) await page.screenshot({ path: resolve(shotsDir, name) });
};

// 화면에 그려진 목록 읽기
const readList = () =>
  page.evaluate(() => {
    const box = document.getElementById('start-list');
    const card = document.querySelector('#start .card');
    const cr = card.getBoundingClientRect();
    const rows = [...box.querySelectorAll('.wl-row[data-id]')].map((r) => {
      const cells = [...r.querySelectorAll('span')];
      const rr = r.getBoundingClientRect();
      return {
        id: r.dataset.id,
        on: r.dataset.on === '1',
        cells: cells.map((c) => c.textContent),
        cut: cells.filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent),
        inCard: rr.top >= cr.top - 1 && rr.bottom <= cr.bottom + 1,
      };
    });
    return {
      hidden: box.hidden,
      listing: document.getElementById('start').classList.contains('listing'),
      head: box.querySelector('.wl-head')?.textContent ?? '',
      groups: [...box.querySelectorAll('.wl-group')].map((g) => g.textContent),
      detail: box.querySelector('.wl-detail')?.textContent ?? '',
      rows,
      descHidden: getComputedStyle(document.getElementById('start-desc')).display === 'none',
      cardInView: cr.top >= 0 && cr.bottom <= window.innerHeight && cr.left >= 0 && cr.right <= window.innerWidth,
    };
  });

// 그려진 목록이 모델과 같은지, 고른 줄이 하나이고 카드 안에 보이는지
async function checkList(id, scale, mode = 'keyboard') {
  const got = await readList();
  const m = wodListModel(id, scale);
  assert.equal(got.hidden, false, '목록이 숨어 있다');
  assert.ok(got.listing, '#start 에 listing 표시가 없다');
  assert.ok(got.descHidden, '목록을 폈는데 긴 설명이 그대로 보인다');
  assert.ok(got.cardInView, '카드가 화면 밖으로 나간다');
  assert.equal(got.head, listHeadText(mode));
  assert.deepEqual(got.groups, m.groups.map((g) => g.label));
  const want = m.groups.flatMap((g) => g.rows);
  assert.deepEqual(
    got.rows.map((r) => [r.id, ...r.cells]),
    want.map((r) => [r.id, r.name, r.time, r.moves, r.purpose]),
  );
  const on = got.rows.filter((r) => r.on);
  assert.deepEqual(on.map((r) => r.id), [id], '고른 줄이 하나가 아니다');
  assert.ok(on[0].inCard, `${id} 고른 줄이 카드 밖에 있다`);
  assert.ok(got.detail.startsWith(`${m.pos}/${m.total}`), `아래 줄에 몇 번째인지 없다: ${got.detail}`);
  assert.ok(got.detail.includes(m.detail), '아래 줄에 고른 WOD 의 목표가 없다');
  return got;
}

// 1) 처음에는 접혀 있고, ↓ 한 번은 펴기만 한다
{
  await page.evaluate(() => window.__wodSim.setWod('first1'));
  await sleep(100);
  let s = await state();
  assert.equal(s.wodList, false, '처음부터 목록이 펴져 있다');
  assert.equal((await readList()).hidden, true);
  await key('ArrowDown');
  s = await state();
  assert.equal(s.wodList, true, '↓ 로 목록이 안 펴진다');
  assert.equal(s.wodId, 'first1', '처음 ↓ 는 펴기만 해야 하는데 WOD 가 바뀌었다');
  await checkList('first1', s.timeScale);
  await shot('list-keyboard.png');
  ok('펴기', '처음엔 접혀 있고 ↓ 한 번은 목록만 편다(first1 그대로)');
}

// 1-1) 목록을 편 채로 Esc 로 박스를 나갔다 들어오면 목록은 접혀 있다(저절로 펴지지 않는다)
{
  assert.equal((await state()).wodList, true);
  await key('Escape');
  await page.waitForFunction(() => window.__wodSim.scene() === 'world', null, { timeout: 5000 });
  assert.equal((await state()).wodList, false, '박스를 나갔는데 목록이 펴진 채다');
  await page.evaluate(() => window.__wodSim.goto('gym'));
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await sleep(150);
  const s = await state();
  assert.equal(s.wodList, false, '박스에 다시 들어오니 목록이 저절로 펴져 있다');
  assert.equal((await readList()).hidden, true, '다시 들어온 시작 화면에 목록이 보인다');
  assert.equal(s.wodId, 'first1', '나갔다 오는 사이 고른 WOD 가 바뀌었다');
  await key('ArrowDown'); // 다음 점검을 위해 다시 편다
  assert.equal((await state()).wodList, true);
  await checkList('first1', s.timeScale);
  ok('나갔다 오기', '목록을 편 채 Esc 로 나갔다 들어오면 접혀 있고 ↓ 로 다시 편다');
}

// 2, 3) 네 묶음 16줄, ↓ 로 한 바퀴, ↑ 로 되돌리기, 잘림 없음
{
  const order = listOrder();
  let id = 'first1';
  const cut = new Set();
  for (let i = 0; i < order.length; i += 1) {
    await key('ArrowDown');
    id = stepListId(id, 1);
    const s = await state();
    assert.equal(s.wodId, id, `${i + 1}번째 ↓ 뒤 WOD 가 다르다`);
    const got = await checkList(id, s.timeScale);
    for (const r of got.rows) for (const c of r.cut) cut.add(`${r.id}: ${c}`);
  }
  assert.equal(id, 'first1', '한 바퀴 돌고 제자리가 아니다');
  assert.deepEqual([...cut], [], `1280x720 에서 잘린 글: ${[...cut].join(' / ')}`);
  await key('ArrowUp');
  assert.equal((await state()).wodId, order.at(-1), '맨 위에서 ↑ 는 맨 아래로 가야 한다');
  await checkList(order.at(-1), (await state()).timeScale);
  await shot('list-bottom.png');
  await key('ArrowDown');
  assert.equal((await state()).wodId, 'first1');
  ok('고르기', `↓ 16번으로 ${order.length}개를 한 바퀴, 맨 위에서 ↑ 는 맨 아래로, 잘린 글 0, 고른 줄 늘 카드 안`);
}

// 4) W 돌리기는 그대로(정의 순서), 목록이 열린 채로 따라간다
{
  const before = (await state()).wodId;
  await key('KeyW');
  const s = await state();
  assert.equal(s.wodId, nextWodId(before), 'W 가 정의 순서로 돌지 않는다');
  assert.equal(s.wodList, true, 'W 를 누르면 목록이 접힌다');
  await checkList(s.wodId, s.timeScale);
  ok('W 돌리기', `${before} → ${s.wodId}(정의 순서 그대로), 목록은 열린 채 고른 줄이 따라감`);
}

// 5) 패드 십자키 위아래, 안내가 패드 글자로
{
  const before = (await state()).wodId;
  await tap('down');
  let s = await state();
  assert.equal(s.wodId, stepListId(before, 1), '패드 십자키 ↓ 로 안 고른다');
  await checkList(s.wodId, s.timeScale, 'pad');
  await tap('up');
  s = await state();
  assert.equal(s.wodId, before, '패드 십자키 ↑ 가 되돌리지 않는다');
  await tap('back');
  s = await state();
  assert.equal(s.wodId, nextWodId(before), '패드 Back 돌리기가 바뀌었다');
  await tap('up');
  await tap('down');
  await checkList((await state()).wodId, s.timeScale, 'pad');
  await shot('list-pad.png');
  ok('패드', '십자키 ↓ ↑ 로 고르고 Back 돌리기 그대로, 안내가 「십자키 ↑ ↓ 로 고르고 A 로 시작」');
  await key('ArrowDown'); // 키보드로 돌아온다
  await key('ArrowUp');
}

// 6) 배속을 바꾸면 예상 시간 칸이 다시 그려진다
{
  await page.evaluate(() => window.__wodSim.setWod('amrap12'));
  await sleep(100);
  const scales = [];
  for (let i = 0; i < 4; i += 1) {
    const s = await state();
    scales.push(s.timeScale);
    await checkList('amrap12', s.timeScale);
    if (s.timeScale === 30) await shot('list-30x.png');
    await key('KeyT');
  }
  assert.ok(scales.includes(30), `배속을 다 돌지 못했다: ${scales}`);
  while ((await state()).timeScale !== 1) await key('KeyT');
  ok('배속', `배속 ${scales.join(', ')} 마다 예상 시간 칸이 그 배속(WOD 별 한도까지)으로 다시 그려짐`);
}

// 7) 스페이스로 고른 WOD 시작, 목록 접힘, 판 도중 ↑ ↓ 는 WOD 를 안 바꾼다
{
  await key('ArrowDown'); // amrap12 → 정식 묶음의 다음 줄
  const picked = (await state()).wodId;
  assert.equal(picked, stepListId('amrap12', 1));
  await page.evaluate(() => window.__wodSim.start());
  await sleep(150);
  let s = await state();
  assert.equal(s.phase, 'run', '시작이 안 된다');
  assert.equal(s.wodId, picked, '목록에서 고른 WOD 가 아닌 판이 시작됐다');
  assert.equal(s.wodList, false, '판이 시작됐는데 목록이 펴져 있다');
  assert.equal((await readList()).hidden, true);
  await key('ArrowDown');
  await key('ArrowUp');
  s = await state();
  assert.equal(s.wodId, picked, '판 도중 ↑ ↓ 로 WOD 가 바뀌었다');
  assert.equal(s.wodList, false, '판 도중 ↑ ↓ 로 목록이 펴졌다');
  await key('KeyR');
  await key('KeyR'); // 기록 판 포기(정산 없음)
  s = await state();
  assert.equal(s.phase, 'ready');
  assert.equal(s.wodList, false, '포기하고 돌아왔는데 목록이 펴져 있다');
  ok('시작', `${picked} 가 시작되고 목록이 접힘, 판 도중 ↑ ↓ 무시, 포기 뒤에도 접힌 채`);
}

// 7-1) 스페이스 키 자체로 시작
{
  await key('ArrowDown');
  await key('ArrowDown');
  const picked = (await state()).wodId;
  await page.keyboard.down('Space');
  await sleep(120);
  await page.keyboard.up('Space');
  await sleep(150);
  const s = await state();
  assert.equal(s.phase, 'run', '스페이스로 시작이 안 된다');
  assert.equal(s.wodId, picked);
  assert.equal(s.wodList, false);
  await key('KeyR');
  await key('KeyR');
  ok('스페이스', `목록에서 고른 ${picked} 가 스페이스로 시작`);
}

// 8) 연습을 시작하면 접히고, 연습 중 ↑ ↓ 는 아무 일도 안 한다
{
  assert.equal((await state()).phase, 'ready');
  await key('ArrowDown');
  assert.equal((await state()).wodList, true);
  const id = (await state()).wodId;
  await key('Digit1');
  let s = await state();
  assert.equal(s.wodList, false, '연습을 시작했는데 목록이 펴져 있다');
  await key('ArrowDown');
  s = await state();
  assert.equal(s.wodId, id, '연습 중 ↓ 로 WOD 가 바뀌었다');
  assert.equal(s.wodList, false, '연습 중 ↓ 로 목록이 펴졌다');
  ok('연습', '연습 시작에 목록이 접히고, 연습 중 ↑ ↓ 무시');
}

// 9) 다른 화면 크기
{
  await key('KeyR'); // 연습을 끝내고 시작 대기로
  assert.equal((await state()).phase, 'ready');
  const sizes = [
    [1920, 1080],
    [960, 540],
    [1280, 480],
  ];
  const notes = [];
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    await sleep(200);
    await page.evaluate(() => window.__wodSim.setWod('first1'));
    await key('ArrowDown');
    if (!(await state()).wodList) await key('ArrowDown');
    for (const id of [listOrder().at(-1), 'all6', 'first1']) {
      await page.evaluate((v) => window.__wodSim.setWod(v), id);
      await key('ArrowDown');
      await key('ArrowUp');
      const got = await readList();
      assert.ok(got.cardInView, `${w}x${h} 에서 카드가 화면 밖으로 나간다`);
      const on = got.rows.find((r) => r.on);
      assert.equal(on?.id, id);
      assert.ok(on.inCard, `${w}x${h} 에서 ${id} 고른 줄이 카드 밖에 있다`);
    }
    const sc = await page.evaluate(() => {
      const c = document.querySelector('#start .card');
      return c.scrollHeight > c.clientHeight + 1;
    });
    notes.push(`${w}x${h}${sc ? ' 스크롤' : ''}`);
    if (shotsDir && w === 960) await shot('list-960x540.png');
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  ok('화면 크기', `${notes.join(', ')} 모두 카드가 화면 안, 고른 줄이 카드 안`);
}

console.log(results.join('\n'));
await browser.close();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`wod-list-e2e: 모두 통과 (${WOD_IDS.length}개 WOD)`);
