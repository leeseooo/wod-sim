// STEP 25-1: 패드만으로 연습 운동 6가지를 고르고 해 본다. 입력 장치를 바꾸면 안내 글자가 따라 바뀐다.
// 개발 서버가 떠 있어야 한다. 진짜 패드 없이 개발 훅으로 스냅샷을 넣는다(gamepad-hints-e2e.mjs 와 같은 방식).
// 사용: node scripts/gamepad-practice-e2e.mjs [url] [--shots 폴더]   기본 http://127.0.0.1:5173/index.html
//  1) 박스 안에서 LB, RB, LT 한 번은 데드리프트, 버피, 로잉. 같은 버튼을 한 번 더 누르면 스러스터, 월볼, 스키에르그.
//     세 번째는 다시 첫 운동이고, 다른 버튼은 언제나 그 버튼의 첫 운동이다
//  2) 고른 운동마다 박에 맞춰 A 만 눌러 연습이 실제로 돈다(누른 판정이 쌓이고 렙이나 거리가 는다)
//  3) 패드를 쓰면 연습 단추와 운동 안내가 패드 글자(LB 두 번, A 를), 키보드를 누르면 키보드 글자(0, 스페이스를)로 바뀐다
//  4) 키보드 숫자 1, 2, 3, 8, 9, 0 도 그대로 먹는다(기존 조작 유지)
//  5) WOD 가 도는 중에는 연습 버튼이 운동을 바꾸지 않는다
//  --shots 를 주면 패드 표기와 키보드 표기 화면을 그 폴더에 남긴다(문서용은 local/ 없는 서버에서 찍는다)
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { skipCreator } from './skip-creator.mjs';

const args = process.argv.slice(2);
const shotsAt = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const url = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--shots') ?? 'http://127.0.0.1:5173/index.html';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (shotsAt) mkdirSync(shotsAt, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-gl=angle'] });
const errors = [];
const results = [];
const ok = (name, detail) => results.push(`PASS ${name}: ${detail}`);

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(`console.error: ${m.text()}`);
});
await skipCreator(page);
await page.goto(url);
await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
await page.waitForTimeout(1200);

const IDX = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, l3: 10, r3: 11 };
const pad = (names = []) => {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  for (const n of names) buttons[IDX[n]] = { pressed: true, value: 1 };
  return { buttons, axes: [0, 0, 0, 0] };
};
const inject = (s) => page.evaluate((v) => window.__wodSim.gamepadInject(v), s);
const sleep = (ms) => page.waitForTimeout(ms);
const tap = async (name) => {
  await inject(pad([name]));
  await inject(pad());
  await sleep(120);
};
const key = async (code) => {
  await page.keyboard.press(code);
  await sleep(120);
};
const wodState = () => page.evaluate(() => window.__wodSim.wodState());
// 지금 불이 켜진 연습 단추의 운동(연습이 아니면 null)
const activeEx = () =>
  page.evaluate(() => document.querySelector('#side button[data-ex].on')?.dataset.ex ?? null);
const sideKeys = () =>
  page.evaluate(() => [...document.querySelectorAll('#side button[data-ex] kbd')].map((n) => n.textContent.trim()));
const helpLine = () => page.evaluate(() => (document.getElementById('help')?.textContent ?? '').trim());
const pressed = (t) => t.perfect + t.good + t.bad + t.early + t.wrong;

// 박에 맞춰 패드 A 만 누른다(페이지 안에서 매 프레임 막대와 후속 박을 읽는다). 연타는 렙이 안 나므로 박을 맞춘다.
// 돌려주는 값: 지나간 운동 단계, 늘어난 렙과 거리
function padPlay(sec) {
  return page.evaluate(async (sec) => {
    const S = window.__wodSim;
    const snap = (a) => ({
      buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: a && i === 0, value: a && i === 0 ? 1 : 0 })),
      axes: [0, 0, 0, 0],
    });
    const start = S.state();
    const phases = new Set([start.phase]);
    const end = performance.now() + sec * 1000;
    let holdUntil = 0;
    let barDone = -1;
    let noteDone = '';
    while (performance.now() < end) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now();
      const c = S.wodState().cmd;
      let press = now < holdUntil;
      if (!press && c.win) {
        if (c.state === 'bar' && barDone !== c.nth && c.fill >= c.win.center - 0.02) {
          press = true;
          barDone = c.nth;
        } else if (c.state === 'act') {
          const n = c.notes[c.ni];
          const key = `${c.nth}:${c.ni}`;
          if (n && key !== noteDone && c.pos >= n.at - 0.01) {
            press = true;
            noteDone = key;
          }
        }
        if (press) holdUntil = now + 60;
      }
      S.gamepadInject(snap(press));
      phases.add(S.state().phase);
    }
    S.gamepadInject(snap(false));
    const last = S.state();
    return { phases: [...phases], reps: last.reps - start.reps, dist: last.distance - start.distance };
  }, sec);
}

async function pick(button, want, why) {
  await tap(button);
  const [on, w] = [await activeEx(), await wodState()];
  assert.equal(on, want, `${why}: 불 켜진 연습 단추`);
  assert.equal(w.ex, want, `${why}: 지금 운동`);
}

// 1) 패드만으로 여섯 운동 고르기
await page.evaluate(() => window.__wodSim.goto('gym'));
await sleep(600);
assert.equal(await activeEx(), null, '처음에는 연습이 아니다');
const PAIRS = [
  ['lb', 'deadlift', 'thruster'],
  ['rb', 'burpee', 'wallball'],
  ['lt', 'rowing', 'skierg'],
];
for (const [b, first, second] of PAIRS) {
  await pick(b, first, `${b} 한 번`);
  await pick(b, second, `${b} 두 번`);
  await pick(b, first, `${b} 세 번(다시 첫 운동)`);
}
// 짝 운동을 하는 중에 다른 버튼은 그 버튼의 첫 운동이다
await pick('lb', 'deadlift', '다른 버튼에서 lb');
await pick('lb', 'thruster', 'lb 두 번');
await pick('rb', 'burpee', '스러스터 중 rb');
await pick('lt', 'rowing', '버피 중 lt');
await pick('lt', 'skierg', 'lt 두 번');
await pick('rb', 'burpee', '스키에르그 중 rb');
ok('1 패드로 고르기', 'LB, RB, LT 한 번은 데드리프트, 버피, 로잉, 두 번은 스러스터, 월볼, 스키에르그, 세 번은 다시 첫 운동');

// 2) 고른 운동마다 A 만 눌러 연습이 돈다
const played = [];
for (const [b, first, second] of PAIRS) {
  for (const [ex, presses] of [
    [first, 1],
    [second, 2],
  ]) {
    // 고르기: 짝 운동은 같은 버튼을 두 번(이미 그 운동이면 바뀌지 않게 다른 버튼부터)
    if ((await activeEx()) !== ex) {
      const other = PAIRS.find(([x]) => x !== b)[0];
      await tap(other);
      for (let i = 0; i < presses; i += 1) await tap(b);
    }
    assert.equal(await activeEx(), ex, `${ex} 를 패드로 못 골랐다`);
    const before = pressed((await wodState()).cmd.totals);
    const run = await padPlay(5);
    const after = (await wodState()).cmd.totals;
    const n = pressed(after) - before;
    assert.ok(n > 0, `${ex}: A 누름이 판정으로 안 잡혔다`);
    assert.ok(run.phases.length > 1, `${ex}: 운동 단계가 안 움직였다 ${run.phases}`);
    assert.ok(run.reps > 0 || run.dist > 0, `${ex}: 렙도 거리도 안 늘었다 ${JSON.stringify(run)}`);
    assert.equal((await wodState()).ex, ex, `${ex}: A 를 누르는 동안 운동이 바뀌었다`);
    played.push(`${ex} 판정 ${n}, 렙 ${run.reps}, 거리 ${run.dist.toFixed(0)}m`);
  }
}
ok('2 A 만으로 연습', played.join(' | '));

// 3) 입력 장치 전환: 패드 글자와 키보드 글자
const PAD_KEYS = ['LB', 'RB', 'LT', 'LT 두 번', 'RB 두 번', 'LB 두 번'];
const KB_KEYS = ['1', '2', '3', '8', '9', '0'];
await pick('rb', 'burpee', '패드 표기 확인 전');
await pick('rb', 'wallball', '패드 표기 확인 전');
assert.deepEqual(await sideKeys(), PAD_KEYS);
let tip = await helpLine();
assert.match(tip, /^월볼: /, `패드 월볼 안내: ${tip}`);
assert.match(tip, /A 를 톡/, `패드 안내는 A 를 말한다: ${tip}`);
assert.doesNotMatch(tip, /스페이스/, `패드 안내에 키보드 글자가 섞였다: ${tip}`);
if (shotsAt) await page.screenshot({ path: `${shotsAt}/pad-practice-pad.png` });
// 키보드 9 를 누르면 같은 운동(월볼)으로 다시 시작하고 표기가 키보드로 돌아온다
await key('Digit9');
assert.equal(await activeEx(), 'wallball');
assert.deepEqual(await sideKeys(), KB_KEYS);
tip = await helpLine();
assert.match(tip, /스페이스를 톡/, `키보드 안내: ${tip}`);
if (shotsAt) await page.screenshot({ path: `${shotsAt}/pad-practice-keyboard.png` });
// 다시 패드: 지금 월볼(키 9)이라 RB 는 짝의 첫 운동인 버피로 간다
await pick('rb', 'burpee', '키보드 뒤 패드 rb');
assert.deepEqual(await sideKeys(), PAD_KEYS);
assert.match(await helpLine(), /^버피: .*A 를/, '패드로 돌아오면 버피 안내가 A 를 말한다');
ok('3 입력 장치 전환', '패드는 LB 두 번과 A 를, 키보드는 0 과 스페이스를. 키보드 뒤 패드 RB 는 버피');

// 4) 키보드 숫자 여섯 개는 그대로
for (const [code, ex] of [
  ['Digit1', 'deadlift'],
  ['Digit2', 'burpee'],
  ['Digit3', 'rowing'],
  ['Digit8', 'skierg'],
  ['Digit9', 'wallball'],
  ['Digit0', 'thruster'],
]) {
  await key(code);
  assert.equal(await activeEx(), ex, `키 ${code}`);
}
ok('4 키보드 숫자', '1, 2, 3, 8, 9, 0 이 그대로 여섯 운동');

// 5) WOD 도중에는 연습 버튼이 운동을 안 바꾼다
await tap('x'); // 처음부터(연습을 끝내고 준비 화면)
await sleep(300);
assert.equal(await activeEx(), null, 'X 뒤에는 연습이 아니다');
assert.equal((await wodState()).phase, 'ready');
await tap('a'); // 와드 시작
await sleep(300);
const run = await wodState();
assert.equal(run.phase, 'run', 'A 로 와드가 시작된다');
for (const b of ['lb', 'rb', 'lt', 'lb']) await tap(b);
const still = await wodState();
assert.equal(still.phase, 'run');
assert.equal(still.ex, run.ex, 'WOD 도중 연습 버튼으로 운동이 바뀌었다');
assert.equal(await activeEx(), null, 'WOD 도중 연습 단추에 불이 켜졌다');
await tap('x');
await sleep(300);
ok('5 WOD 도중', `연습 버튼 네 번에도 ${run.ex} 그대로`);

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log('페이지 오류', [...new Set(errors)].slice(0, 5));
  process.exit(1);
}
console.log(`패드 연습 E2E 통과 ${results.length}묶음`);
