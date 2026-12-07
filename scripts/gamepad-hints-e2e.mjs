// STEP 18: 컨트롤러 안내 표기와 설정을 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다). 진짜 패드 없이 개발 훅으로 스냅샷을 넣는다.
// 사용: node scripts/gamepad-hints-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 처음은 키보드 표기(화면 글자가 STEP 17 까지와 같다: 걷기 안내, 박스 안 시작 화면)
//  2) 패드 입력(스냅샷 주입)이 오면 걷기 안내, 도움말, 박스 안 안내가 패드 표기로 바뀐다(패드가 만든 가짜 keydown 은 키보드로 치지 않는다)
//  3) 진짜 키보드를 누르면 키보드 표기로 돌아온다
//  4) 설정 항상 패드, 항상 키보드는 입력 장치와 상관없이 표기를 붙든다
//  5) 설정은 새로고침해도 남고, 옛 저장 칸(introSeen 등)은 그대로다
//  6) 패드 끄기: 패드 입력은 무시되고 키보드는 그대로, 다시 켜면 먹는다
//  7) 스틱 데드존: 같은 기울기(0.5)가 보통에서는 안 걷고 작게에서는 걷는다. 크게는 0.6 도 안 걷는다
//  8) 패드만으로 도움말의 컨트롤러 설정을 바꾼다(LT 안내 글자, RT 데드존, Back 패드 끄기). 끈 패드는 키보드 4 로 다시 켠다
//  화면 캡처는 docs/assets/step18/ 에 남긴다
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { skipCreator } from './skip-creator.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/index.html';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS = 'docs/assets/step18';
mkdirSync(SHOTS, { recursive: true });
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

const IDX = {
  a: 0,
  b: 1,
  x: 2,
  y: 3,
  lb: 4,
  rb: 5,
  lt: 6,
  rt: 7,
  back: 8,
  start: 9,
  l3: 10,
  r3: 11,
};
const pad = (names = [], lx = 0, ly = 0) => {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  for (const n of names) buttons[IDX[n]] = { pressed: true, value: 1 };
  return { buttons, axes: [lx, ly, 0, 0] };
};
const inject = (s) => page.evaluate((v) => window.__wodSim.gamepadInject(v), s);
const world = () => page.evaluate(() => window.__wodSim.world());
const settings = () => page.evaluate(() => window.__wodSim.settings());
const sleep = (ms) => page.waitForTimeout(ms);
const text = (sel) =>
  page.evaluate(
    (s) => (document.querySelector(s)?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    sel,
  );
const lines = (sel) =>
  page.evaluate(
    (q) =>
      document
        .querySelector(q)
        .innerText.split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
    sel,
  );
const hintItems = () =>
  page.evaluate(() => [...document.querySelectorAll('.hp-hint')].map((n) => n.textContent.trim()));
const helpOpen = () => page.evaluate(() => window.__wodSim.helpOpen());
const goHome = () => page.evaluate(() => window.__wodSim.goto('home'));
const key = async (code) => {
  await page.keyboard.press(code);
  await sleep(80);
};
const tap = async (names) => {
  await inject(pad(names));
  await inject(pad());
  await sleep(80);
};
const stickBlip = async () => {
  await inject(pad([], 1, 0));
  await sleep(120);
  await inject(pad());
  await sleep(120);
};
// 설정 단추를 눌러 문구가 want 가 될 때까지 돌린다(마우스 클릭)
async function setTo(name, want) {
  for (let i = 0; i < 4; i += 1) {
    const t = await text(`.hp [data-setting="${name}"]`);
    if (t.endsWith(`: ${want}`)) return;
    await page.click(`.hp [data-setting="${name}"]`);
    await sleep(60);
  }
  assert.fail(`${name} 를 ${want} 로 못 맞췄다: ${await text(`.hp [data-setting="${name}"]`)}`);
}
async function openHelp() {
  if (!(await helpOpen())) await key('KeyH');
  assert.equal(await helpOpen(), true, '도움말이 안 열렸다');
}
async function closeHelp() {
  if (await helpOpen()) await key('Escape');
  assert.equal(await helpOpen(), false, '도움말이 안 닫혔다');
}

const WALK_KB = '방향키로 걷기, Shift 로 뛰기';
const WALK_PAD = '왼쪽 스틱으로 걷기, B 로 뛰기';

// 1) 처음은 키보드 표기, 화면 글자는 옛날 그대로
{
  await goHome();
  await sleep(300);
  assert.equal(await text('#w-hint'), WALK_KB);
  const s0 = await settings();
  assert.equal(s0.hintMode, undefined);
  assert.equal(s0.padEnabled, undefined);
  assert.equal(s0.deadzone, undefined);
  await openHelp();
  const keys = await page.evaluate(() =>
    [...document.querySelectorAll('.hp-keys')].map((n) => n.textContent),
  );
  assert.deepEqual(keys.slice(0, 5), ['방향키', 'Shift', 'E', 'N', 'T']);
  assert.equal(await text('.hp-sub'), 'H 키로 언제든 다시 열 수 있어요');
  assert.deepEqual(await hintItems(), ['1 소리', '2 움직임 줄이기', 'H, Esc, Enter 닫기']);
  assert.equal(await text('[data-setting="sound"]'), '1  소리: 켬'.replace(/\s+/g, ' '));
  await page.screenshot({ path: `${SHOTS}/help-keyboard.png` });
  await closeHelp();
  await page.evaluate(() => window.__wodSim.goto('gym'));
  await sleep(500);
  assert.equal(await text('#start-cta'), '스페이스를 눌러 시작');
  assert.deepEqual(await lines('#start-keys'), [
    '↑ ↓: WOD 목록에서 고르기',
    'W: WOD 바꾸기',
    'R: 처음부터 다시',
    'Esc: 박스에서 나가기',
  ]);
  assert.equal(
    await text('#start-mode'),
    '조작  스페이스를 박자에 맞춰 누르기'.replace(/\s+/g, ' '),
  );
  assert.equal(
    await text('#side-note'),
    'WOD 도중에는 못 바꿔요. R 로 처음부터. M 으로 외침 소리 끄기.',
  );
  const kbd = await page.evaluate(() =>
    [...document.querySelectorAll('#side button[data-ex] kbd')].map((n) => n.textContent),
  );
  assert.deepEqual(kbd, ['1', '2', '3', '8', '9', '0']); // STEP 25 새 운동 셋(스키에르그, 월볼, 스러스터)
  await page.screenshot({ path: `${SHOTS}/gym-keyboard.png` });
  await goHome();
  ok(
    '1 키보드 표기',
    '걷기 안내, 도움말, 박스 안 시작 화면 글자가 옛날과 같고 새 설정은 저장에 없다',
  );
}

// 2) 패드 입력이 오면 패드 표기
{
  await goHome();
  await sleep(200);
  assert.equal(await text('#w-hint'), WALK_KB);
  await stickBlip();
  assert.equal(await text('#w-hint'), WALK_PAD, '스틱을 밀었는데 안내가 안 바뀌었다');
  // 패드가 만든 가짜 keydown 은 키보드로 치지 않는다: 스틱을 계속 눌러도 패드 표기가 유지된다
  await inject(pad([], 1, 0));
  await sleep(500);
  assert.equal(await text('#w-hint'), WALK_PAD, '패드가 만든 keydown 이 키보드로 읽혔다');
  await inject(pad());
  await sleep(100);
  // Start 로 도움말을 연다
  await tap(['start']);
  assert.equal(await helpOpen(), true);
  const keys = await page.evaluate(() =>
    [...document.querySelectorAll('.hp-keys')].map((n) => n.textContent),
  );
  assert.deepEqual(keys.slice(0, 5), ['왼쪽 스틱', 'B', 'A', 'Y', 'X']);
  assert.equal(await text('.hp-sub'), 'Start 버튼으로 언제든 다시 열 수 있어요');
  assert.deepEqual(await hintItems(), ['X 소리', 'Y 움직임 줄이기', 'Start, B, A 닫기']);
  assert.ok(
    (await text('[data-setting="sound"]')).startsWith('X'),
    '패드 표기인데 설정 단추에 버튼 이름이 없다',
  );
  for (const [name, btn] of [
    ['hint', 'LT'],
    ['pad', 'Back'],
    ['deadzone', 'RT'],
  ]) {
    assert.ok(
      (await text(`[data-setting="${name}"]`)).startsWith(`${btn} `),
      `패드 표기인데 ${name} 단추에 ${btn} 이 없다: ${await text(`[data-setting="${name}"]`)}`,
    );
  }
  await page.screenshot({ path: `${SHOTS}/help-pad.png` });
  await tap(['b']);
  assert.equal(await helpOpen(), false);
  // 박스 안
  await page.evaluate(() => window.__wodSim.goto('gym'));
  await sleep(500);
  assert.equal(await text('#start-cta'), 'A 를 눌러 시작');
  assert.deepEqual(await lines('#start-keys'), [
    '십자키 ↑ ↓: WOD 목록에서 고르기',
    'Back: WOD 바꾸기',
    'X: 처음부터 다시',
    'B: 박스에서 나가기',
  ]);
  assert.equal(await text('#start-mode'), '조작 A 를 박자에 맞춰 누르기');
  assert.equal(
    await text('#side-note'),
    'WOD 도중에는 못 바꿔요. X 로 처음부터. R3 로 외침 소리 끄기.',
  );
  const kbd = await page.evaluate(() =>
    [...document.querySelectorAll('#side button[data-ex] kbd')].map((n) => n.textContent),
  );
  // STEP 25-1: 새 운동 셋은 같은 버튼을 한 번 더 눌러 고른다(LT 두 번 스키에르그, RB 두 번 월볼, LB 두 번 스러스터)
  assert.deepEqual(kbd, ['LB', 'RB', 'LT', 'LT 두 번', 'RB 두 번', 'LB 두 번']);
  assert.ok(kbd.every((k) => !/^[0-9]$/.test(k)), '패드 표기에 키보드 숫자가 남지 않는다');
  await page.screenshot({ path: `${SHOTS}/gym-pad.png` });
  await goHome();
  await sleep(200);
  assert.equal(await text('#w-hint'), WALK_PAD);
  ok(
    '2 패드 표기',
    '스틱 입력으로 걷기 안내, 도움말, 박스 안 안내가 모두 패드 글자로 바뀌고 가짜 keydown 으로는 안 돌아온다',
  );
}

// 3) 키보드를 누르면 돌아온다
{
  await key('ArrowLeft');
  assert.equal(await text('#w-hint'), WALK_KB, '키보드를 눌렀는데 안내가 안 돌아왔다');
  await stickBlip();
  assert.equal(await text('#w-hint'), WALK_PAD);
  // 마우스 클릭도 키보드와 마우스 쪽이다
  await page.mouse.click(640, 360);
  await sleep(80);
  assert.equal(await text('#w-hint'), WALK_KB, '마우스를 눌렀는데 안내가 안 돌아왔다');
  ok('3 키보드로 복귀', '키를 누르거나 마우스를 누르면 키보드 표기로 돌아온다');
}

// 4) 설정으로 붙들기
{
  await openHelp();
  await setTo('hint', '항상 패드');
  assert.equal((await settings()).hintMode, 'pad');
  await page.screenshot({ path: `${SHOTS}/settings.png` });
  await closeHelp();
  assert.equal(await text('#w-hint'), WALK_PAD, '항상 패드인데 키보드 표기다');
  await key('ArrowRight'); // 키보드를 눌러도 패드 표기
  await key('ArrowLeft');
  assert.equal(await text('#w-hint'), WALK_PAD);
  await openHelp();
  await setTo('hint', '항상 키보드');
  assert.equal((await settings()).hintMode, 'keyboard');
  await closeHelp();
  assert.equal(await text('#w-hint'), WALK_KB);
  await stickBlip(); // 패드를 써도 키보드 표기
  assert.equal(await text('#w-hint'), WALK_KB, '항상 키보드인데 패드 표기가 됐다');
  await openHelp();
  await setTo('hint', '항상 패드');
  await closeHelp();
  ok('4 설정 고정', '항상 패드와 항상 키보드는 입력 장치와 상관없이 표기를 붙든다');
}

// 5) 새로고침해도 남는다
{
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('wod-sim.settings')));
  assert.equal(before.v, 1);
  assert.equal(before.hintMode, 'pad');
  assert.equal(typeof before.introSeen, 'boolean');
  await page.reload();
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await sleep(1200);
  await goHome();
  await sleep(200);
  const after = await settings();
  assert.equal(after.hintMode, 'pad');
  assert.equal(after.introSeen, before.introSeen);
  assert.equal(await text('#w-hint'), WALK_PAD, '새로고침 뒤 표기가 풀렸다');
  assert.equal(
    await page.evaluate(
      () => Object.keys(localStorage).filter((k) => k.startsWith('wod-sim.settings')).length,
    ),
    1,
  );
  await openHelp();
  await setTo('hint', '자동');
  await closeHelp();
  const auto = await page.evaluate(() => JSON.parse(localStorage.getItem('wod-sim.settings')));
  assert.equal('hintMode' in auto, false, '자동으로 돌리면 저장에서 사라져야 한다');
  assert.equal(await text('#w-hint'), WALK_KB);
  ok(
    '5 저장',
    '새로고침 뒤에도 항상 패드가 남고, 자동으로 돌리면 저장에서 빠진다(키 이름은 wod-sim.settings 하나)',
  );
}

// 6) 패드 끄기
{
  await goHome();
  await openHelp();
  await setTo('pad', '끔');
  assert.equal((await settings()).padEnabled, false);
  await closeHelp();
  const w0 = await world();
  await inject(pad([], 1, 0));
  await sleep(500);
  const w1 = await world();
  assert.equal(`${w1.x},${w1.z}`, `${w0.x},${w0.z}`, '패드를 껐는데 걸었다');
  assert.equal(w1.moving, false);
  assert.equal(await text('#w-hint'), WALK_KB, '꺼진 패드가 표기를 바꿨다');
  await inject(pad());
  await tap(['start']);
  assert.equal(await helpOpen(), false, '꺼진 패드의 Start 로 도움말이 열렸다');
  // 키보드는 그대로 걷는다
  await page.keyboard.down('ArrowRight');
  await sleep(400);
  await page.keyboard.up('ArrowRight');
  const w2 = await world();
  assert.ok(w2.x > w1.x + 0.2, `키보드로 안 걸었다 ${w1.x} -> ${w2.x}`);
  // 다시 켜면 먹는다
  await openHelp();
  await setTo('pad', '켬');
  await closeHelp();
  assert.equal((await settings()).padEnabled, undefined);
  await inject(pad());
  await inject(pad([], 1, 0));
  await sleep(400);
  const w3 = await world();
  await inject(pad());
  assert.equal(w3.moving, true, '다시 켰는데 안 걷는다');
  ok('6 패드 끄기', '끄면 패드 입력이 무시되고 표기도 안 바뀌며 키보드는 그대로, 켜면 다시 먹는다');
}

// 7) 스틱 데드존
{
  await goHome();
  await sleep(300);
  const walks = async (v) => {
    await goHome();
    await sleep(150);
    const a = await world();
    await inject(pad([], v, 0));
    await sleep(450);
    const b = await world();
    await inject(pad());
    await sleep(150);
    return b.x > a.x + 0.2;
  };
  assert.equal(await walks(0.5), false, '보통인데 0.5 에서 걸었다');
  assert.equal(await walks(0.7), true, '보통인데 0.7 에서 안 걸었다');
  await openHelp();
  await setTo('deadzone', '작게');
  assert.equal((await settings()).deadzone, 'small');
  await closeHelp();
  assert.equal(await walks(0.5), true, '작게인데 0.5 에서 안 걸었다');
  await openHelp();
  await setTo('deadzone', '크게');
  assert.equal((await settings()).deadzone, 'large');
  await closeHelp();
  assert.equal(await walks(0.6), false, '크게인데 0.6 에서 걸었다');
  assert.equal(await walks(0.9), true, '크게인데 0.9 에서도 안 걸었다');
  await openHelp();
  await setTo('deadzone', '보통');
  await closeHelp();
  assert.equal((await settings()).deadzone, undefined);
  assert.equal(await walks(0.5), false);
  ok(
    '7 데드존',
    '0.5 는 보통에서 정지, 작게에서 걷기, 크게에서는 0.6 도 정지(0.9 는 걷는다), 보통으로 돌리면 저장에서 빠진다',
  );
}

// 8) 패드만으로 도움말의 컨트롤러 설정을 바꾼다: LT 는 안내 글자, RT 는 스틱 데드존, Back 은 패드 끄기
{
  await goHome();
  await sleep(300);
  await tap(['start']);
  assert.equal(await helpOpen(), true, 'Start 로 도움말이 안 열렸다');
  await tap(['lt']);
  assert.equal((await settings()).hintMode, 'keyboard', 'LT 로 안내 글자가 안 바뀌었다');
  await tap(['lt']);
  assert.equal((await settings()).hintMode, 'pad');
  await tap(['lt']);
  assert.equal((await settings()).hintMode, undefined, '세 번 누르면 자동으로 돌아와야 한다');
  await tap(['rt']);
  assert.equal((await settings()).deadzone, 'large', 'RT 로 데드존이 안 바뀌었다');
  await tap(['rt']);
  assert.equal((await settings()).deadzone, 'small');
  await tap(['rt']);
  assert.equal((await settings()).deadzone, undefined, '세 번 누르면 보통으로 돌아와야 한다');
  await tap(['back']);
  assert.equal((await settings()).padEnabled, false, 'Back 으로 패드가 안 꺼졌다');
  // 꺼진 패드로는 닫히지도 않는다. 키보드 4 로 다시 켠다
  await tap(['b']);
  assert.equal(await helpOpen(), true, '꺼진 패드의 B 로 도움말이 닫혔다');
  await key('Digit4');
  assert.equal((await settings()).padEnabled, undefined, '키보드 4 로 패드가 안 켜졌다');
  await tap(['b']);
  assert.equal(await helpOpen(), false, '다시 켠 패드의 B 로 도움말이 안 닫혔다');
  ok(
    '8 패드로 설정',
    'LT, RT, Back 으로 안내 글자, 데드존, 패드 끄기를 바꾸고 키보드 4 로 다시 켠다',
  );
}

await browser.close();
if (errors.length) {
  console.log(results.join('\n'));
  console.log(`FAIL 오류 ${errors.length}건\n${errors.join('\n')}`);
  process.exit(1);
}
console.log(results.join('\n'));
console.log('오류 0건');
