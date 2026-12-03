// STEP 15: 컨트롤러 입력을 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다). 진짜 패드 없이 개발 훅으로 스냅샷을 넣는다.
// 사용: node scripts/gamepad-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 스틱과 십자키로 집에서 걷고, 놓으면 멈춘다(데드존 안은 안 움직인다, B 는 달리기)
//  1b) 걷기 상태가 지워져도 스틱을 민 채면 이어 걷는다(repeat)
//  2) Start 로 도움말이 열리고 B 로 닫힌다. A 로 집 문을 열고 동네로 나간다
//  2b) 캐릭터 만들기를 스틱과 A 로 끝낸다
//  3) 동네에서 박스 문까지 걷고 A 로 문을 열고, 박스 장면(훅으로 이동)에서 패드만으로 WOD 를 시작해 동작하고 끝낸다(Y 조작 바꾸기, X 다시 하기)
//  4) 눌린 채 창이 포커스를 잃으면(blur, 가려짐) 눌림이 풀리고, 계속 눌러 둬도 다시 걷지 않는다
//  5) 패드가 없거나 getGamepads 가 없거나 던지는 환경에서도 오류가 0건이다
import assert from 'node:assert/strict';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { skipCreator } from './skip-creator.mjs';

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

async function newPage(init) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      errors.push(`console.error: ${m.text()}`);
  });
  await skipCreator(page);
  if (init) await page.addInitScript(init);
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  return { ctx, page };
}

// 표준 매핑 스냅샷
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
  up: 12,
  down: 13,
  left: 14,
  right: 15,
};
const pad = (names = [], lx = 0, ly = 0) => {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  for (const n of names) buttons[IDX[n]] = { pressed: true, value: 1 };
  return { buttons, axes: [lx, ly, 0, 0] };
};

const { ctx, page } = await newPage();
const inject = (s) => page.evaluate((v) => window.__wodSim.gamepadInject(v), s);
const world = () => page.evaluate(() => window.__wodSim.world());
const held = () => page.evaluate(() => window.__wodSim.gamepadHeld());
const wod = () => page.evaluate(() => window.__wodSim.wodState());
const sleep = (ms) => page.waitForTimeout(ms);

// 1) 걷기
{
  await page.evaluate(() => window.__wodSim.goto('home'));
  const w0 = await world();
  // 데드존 안(0.3)은 안 움직인다
  await inject(pad([], 0.3, -0.3));
  await sleep(400);
  const w1 = await world();
  assert.equal(w1.moving, false, '데드존 안에서 움직였다');
  assert.equal(`${w1.x},${w1.z}`, `${w0.x},${w0.z}`);
  // 오른쪽으로 민다
  await inject(pad([], 1, 0));
  await sleep(500);
  const w2 = await world();
  assert.equal(w2.moving, true);
  assert.ok(w2.held.includes('right'), `held ${w2.held}`);
  assert.ok(w2.x > w0.x + 0.3, `x ${w0.x} -> ${w2.x}`);
  assert.deepEqual(await held(), ['ArrowRight']);
  // 놓으면 멈춘다
  await inject(pad());
  assert.deepEqual((await world()).held, []);
  await sleep(300);
  const w3 = await world();
  await sleep(300);
  const w4 = await world();
  assert.equal(w4.moving, false);
  assert.equal(`${w3.x},${w3.z}`, `${w4.x},${w4.z}`, '놓았는데 계속 걷는다');
  // 십자키 왼쪽
  await inject(pad(['left']));
  await sleep(400);
  const w5 = await world();
  assert.ok(w5.x < w4.x - 0.2, `십자키 왼쪽 ${w4.x} -> ${w5.x}`);
  await inject(pad());
  await sleep(250);
  // B 는 달리기
  await inject(pad(['b'], 1, 0));
  await sleep(300);
  const wr = await world();
  assert.equal(wr.running, true, 'B 를 눌렀는데 안 뛴다');
  await inject(pad());
  await sleep(200);
  ok('1 걷기', `스틱과 십자키로 걷고 놓으면 멈춘다, 데드존 0.3 은 정지(x ${w0.x} -> ${w2.x})`);
}

// 1b) 걷는 중 바깥이 걷기 상태를 지워도(장소 이동 훅이 하는 일, 수면과 걷기 건너뛰기도 같다) 스틱을 민 채면 이어 걷는다
{
  await page.evaluate(() => window.__wodSim.goto('home'));
  await inject(pad([], 1, 0));
  await sleep(250);
  assert.ok((await world()).held.includes('right'));
  await page.evaluate(() => window.__wodSim.goto('home')); // 걷기 상태가 지워지고 위치가 처음으로
  await sleep(350);
  const wk = await world();
  assert.ok(wk.held.includes('right'), `repeat 로 이어지지 않았다 held=${wk.held}`);
  assert.equal(wk.moving, true, '스틱을 민 채인데 멈췄다');
  await inject(pad());
  assert.deepEqual((await world()).held, []);
  await sleep(300);
  assert.equal((await world()).moving, false);
  ok(
    '1b 이어 걷기',
    '걷기 상태가 지워진 뒤에도 스틱을 민 채면 repeat 로 이어서 걷고, 놓으면 멈춘다',
  );
}

// 2) 도움말과 상호작용
{
  await page.evaluate(() => window.__wodSim.goto('home'));
  await sleep(200);
  assert.equal(await page.evaluate(() => window.__wodSim.helpOpen()), false);
  await inject(pad(['start']));
  await inject(pad());
  assert.equal(
    await page.evaluate(() => window.__wodSim.helpOpen()),
    true,
    'Start 로 도움말이 안 열렸다',
  );
  assert.equal(await page.evaluate(() => window.__wodSim.gamepadContext()), 'menu');
  // 메뉴가 떠 있으면 스틱은 걷지 않는다
  const before = await world();
  await inject(pad([], 0, 1));
  await sleep(300);
  await inject(pad());
  const after = await world();
  assert.equal(`${before.x},${before.z}`, `${after.x},${after.z}`, '도움말 중에 걸었다');
  await inject(pad(['b']));
  await inject(pad());
  assert.equal(
    await page.evaluate(() => window.__wodSim.helpOpen()),
    false,
    'B 로 도움말이 안 닫혔다',
  );

  // 집 문까지 스틱으로 걷는다(문은 가운데 아래쪽): 먼저 오른쪽으로 문 높이에 맞추고 아래로
  await inject(pad([], 1, 0));
  for (let i = 0; i < 40; i += 1) {
    await sleep(25);
    if ((await world()).x >= -0.2) break;
  }
  await inject(pad());
  await inject(pad([], 0, 1));
  for (let i = 0; i < 40; i += 1) {
    await sleep(100);
    if ((await world()).near === 'home-door') break;
  }
  await inject(pad());
  await sleep(200);
  let w = await world();
  assert.equal(w.near, 'home-door', `문 앞에 못 섰다: ${JSON.stringify([w.x, w.z, w.near])}`);
  await inject(pad(['a']));
  await inject(pad());
  await sleep(300);
  w = await world();
  assert.equal(w.place, 'town', 'A 로 문이 안 열렸다');
  ok('2 도움말과 상호작용', 'Start 열기, 메뉴 중 스틱 무시, B 닫기, A 로 집 문 열고 동네로 나감');
}

// 2b) 캐릭터 만들기: 스틱으로 칸과 값을 고르고 A 로 끝낸다
{
  await page.evaluate(() => window.__wodSim.goto('home'));
  await page.evaluate(() => window.__wodSim.openCreator());
  assert.equal(await page.evaluate(() => window.__wodSim.creatorOpen()), true);
  assert.equal(await page.evaluate(() => window.__wodSim.gamepadContext()), 'menu');
  const look0 = await page.evaluate(() => JSON.stringify(window.__wodSim.profile()));
  await inject(pad([], 0, 1)); // 아래 칸으로
  await inject(pad());
  await inject(pad([], 1, 0)); // 값 바꾸기
  await inject(pad());
  await inject(pad(['a'])); // 끝내기(Enter)
  await inject(pad());
  await sleep(300);
  assert.equal(await page.evaluate(() => window.__wodSim.creatorOpen()), false, 'A 로 안 끝난다');
  assert.equal(await page.evaluate(() => window.__wodSim.profile().created), true);
  assert.notEqual(
    await page.evaluate(() => JSON.stringify(window.__wodSim.profile())),
    look0,
    '값이 안 바뀐다',
  );
  ok('2b 캐릭터 만들기', '스틱으로 칸과 값을 바꾸고 A 로 끝낸다');
}

// 3) 박스: 동네에서 문까지 걷고 들어가 WOD 를 패드만으로
{
  await page.evaluate(() => window.__wodSim.goto('town', 'gym-door'));
  await sleep(200);
  await inject(pad([], 0, 1));
  for (let i = 0; i < 40; i += 1) {
    await sleep(100);
    if ((await world()).near === 'town-gym-door') break;
  }
  await inject(pad());
  await sleep(200);
  assert.equal((await world()).near, 'town-gym-door', '박스 문 앞에 못 섰다');
  await inject(pad(['a']));
  await inject(pad());
  await sleep(400);
  assert.equal((await world()).place, 'box', 'A 로 박스 문이 안 열렸다');
  // 박스 안 운동 자리까지는 걷는 거리가 길어 훅으로 장면만 바꾼다(그 뒤 입력은 모두 패드)
  await page.evaluate(() => window.__wodSim.goto('gym'));
  await sleep(500);
  assert.equal(await page.evaluate(() => window.__wodSim.gamepadContext()), 'gym');

  // Y 로 조작 바꾸기(Tab): A, C2, S 순서로 돈다(B 와 C 는 STEP 21 에서 순환에서만 뺐고, S 는 STEP 21-1 에서 더했다)
  const m0 = (await wod()).mode;
  await inject(pad(['y']));
  await inject(pad());
  const m1 = (await wod()).mode;
  assert.deepEqual([m0, m1], ['A', 'C2'], 'Y 로 조작이 A 에서 C2 로 안 바뀐다');
  await inject(pad(['y']));
  await inject(pad());
  assert.equal((await wod()).mode, 'S', 'Y 를 한 번 더 누르면 S 가 되어야 한다');
  await inject(pad(['y']));
  await inject(pad());
  assert.equal((await wod()).mode, 'A', 'Y 를 한 번 더 누르면 A 로 돌아와야 한다');
  // 아래 패드 A 버튼 누름 시험은 리듬 막대(B)로 한다. B 는 순환에서 빠졌으니 개발 훅으로 맞춘다.
  await page.evaluate(() => window.__wodSim.setMode('B'));
  assert.equal((await wod()).mode, 'B');
  // Back 으로 다음 WOD(W), 한 바퀴 돌아 처음 것으로 돌아온다
  const w0 = (await wod()).wodId;
  await inject(pad(['back']));
  await inject(pad());
  assert.notEqual((await wod()).wodId, w0, 'Back 으로 WOD 가 안 바뀐다');
  for (let i = 0; i < 12 && (await wod()).wodId !== w0; i += 1) {
    await inject(pad(['back']));
    await inject(pad());
  }
  assert.equal((await wod()).wodId, w0);

  // A 로 시작(스페이스와 같다)
  assert.equal((await wod()).phase, 'ready');
  await inject(pad(['a']));
  assert.equal((await wod()).phase, 'run', 'A 로 WOD 가 시작되지 않았다');
  await inject(pad());
  // 시계를 직접 흘려 보내며 막대가 좋은 구간에 차면 A 를 눌렀다 뗀다. 눌림은 키보드와 같은 안티 연타 규칙을 거친다.
  await page.evaluate(() => window.__wodSim.setManual(true));
  const out = await page.evaluate(async () => {
    const hook = window.__wodSim;
    const P = (down) => ({
      buttons: Array.from({ length: 17 }, (_, i) => ({
        pressed: down && i === 0,
        value: down && i === 0 ? 1 : 0,
      })),
      axes: [0, 0, 0, 0],
    });
    let presses = 0;
    for (let i = 0; i < 4000 && hook.wodState().phase === 'run'; i += 1) {
      const r = hook.wodState().rhythm;
      if (r.state === 'bar' && r.fill >= 0.72 && presses < 40) {
        hook.gamepadInject(P(true));
        hook.advance(0.07);
        hook.gamepadInject(P(false));
        presses += 1;
      }
      hook.advance(0.03);
      if (hook.wodState().t > 60) break;
    }
    hook.gamepadInject(P(false));
    const mid = hook.wodState();
    hook.advance(900); // 패드를 놓은 채 시계가 다 가면 끝난다
    return { mid, presses, end: hook.wodState() };
  });
  assert.ok(out.presses > 3, `패드 누름이 너무 적다 ${out.presses}`);
  assert.ok(out.mid.reps.deadlift > 0, `렙 ${JSON.stringify(out.mid.reps)}`);
  assert.equal(out.end.phase, 'done', 'WOD 가 끝나지 않았다');
  assert.ok(out.end.points > 0, `점수 ${out.end.points}`);
  // X 로 다시 준비한다(R 과 같다)
  await inject(pad(['x']));
  await inject(pad());
  assert.equal((await wod()).phase, 'ready', 'X 로 다시 준비되지 않았다');
  // 연습: LB 데드리프트, RB 버피, LT 로잉(1, 2, 3 과 같다)
  for (const [btn, ex] of [
    ['rb', 'burpee'],
    ['lt', 'rowing'],
    ['lb', 'deadlift'],
  ]) {
    await inject(pad([btn]));
    await inject(pad());
    assert.equal((await wod()).ex, ex, `${btn} 로 ${ex} 연습이 안 열렸다`);
  }
  // B 로 박스에서 나간다(연습 중에는 나갈 수 있다)
  await inject(pad(['b']));
  await inject(pad());
  await sleep(300);
  assert.equal(
    await page.evaluate(() => window.__wodSim.scene()),
    'world',
    'B 로 박스에서 안 나간다',
  );
  ok(
    '3 박스 WOD',
    `박스 문 열기, 패드 누름 ${out.presses}번, 렙 ${JSON.stringify(out.mid.reps)}, 끝 점수 ${out.end.points}`,
  );
}

// 4) 포커스를 잃으면 눌림이 풀린다
{
  await page.evaluate(() => window.__wodSim.setManual(false));
  await page.evaluate(() => window.__wodSim.goto('town', 'gym-door'));
  await sleep(200);
  for (const kind of ['blur', 'visibility']) {
    await inject(pad([], -1, 0));
    await sleep(300);
    assert.ok((await world()).held.includes('left'), '걷기가 시작되지 않았다');
    if (kind === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    else
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          get: () => 'hidden',
        });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    assert.deepEqual((await world()).held, [], `${kind}: 눌림이 안 풀렸다`);
    assert.deepEqual(await held(), [], `${kind}: 패드 눌림이 안 풀렸다`);
    if (kind === 'visibility')
      await page.evaluate(() => {
        delete document.visibilityState; // 인스턴스에 덮은 값을 지워 원래 getter 로
        document.dispatchEvent(new Event('visibilitychange'));
      });
    const w1 = await world();
    await inject(pad([], -1, 0)); // 계속 밀고 있어도
    await sleep(400);
    const w2 = await world();
    assert.equal(w2.moving, false, `${kind}: 풀린 뒤 계속 걷는다`);
    assert.equal(`${w1.x},${w1.z}`, `${w2.x},${w2.z}`);
    // 한 번 놓았다 다시 밀면 걷는다
    await inject(pad());
    await inject(pad([], -1, 0));
    await sleep(300);
    assert.ok((await world()).held.includes('left'), `${kind}: 다시 밀어도 안 걷는다`);
    await inject(pad());
    await sleep(200);
  }
  // 패드가 뽑히면(null) 걷기가 멈춘다
  await inject(pad([], 0, -1));
  await sleep(300);
  assert.ok((await world()).held.includes('up'));
  await inject(null);
  assert.deepEqual((await world()).held, [], '패드가 뽑혔는데 눌림이 남았다');
  await page.evaluate(() => window.__wodSim.gamepadClear());
  ok('4 포커스와 뽑힘', 'blur, 가려짐, 뽑힘에서 눌림이 풀리고 눌러 둬도 다시 걷지 않는다');
}
await ctx.close();

// 5) 패드가 없는 환경
for (const [name, init] of [
  ['패드 없음(기본)', null],
  [
    'getGamepads 없음',
    () => Object.defineProperty(navigator, 'getGamepads', { value: undefined, configurable: true }),
  ],
  [
    'getGamepads 가 던짐',
    () =>
      Object.defineProperty(navigator, 'getGamepads', {
        value: () => {
          throw new Error('막힘');
        },
        configurable: true,
      }),
  ],
]) {
  const before = errors.length;
  const { ctx: c, page: p } = await newPage(init);
  await p.keyboard.down('ArrowRight'); // 키보드는 그대로 걷는다
  await p.waitForTimeout(500);
  const w = await p.evaluate(() => window.__wodSim.world());
  assert.ok(w.held.includes('right') && w.moving, `${name}: 키보드가 안 걷는다`);
  await p.keyboard.up('ArrowRight');
  await p.waitForTimeout(800);
  assert.equal(errors.length, before, `${name}: 오류 ${errors.slice(before).join(' | ')}`);
  await c.close();
}
ok('5 패드 없음', '기본, getGamepads 없음, getGamepads 가 던짐 모두 오류 0건이고 키보드는 그대로');

await browser.close();
assert.equal(errors.length, 0, errors.join('\n'));
console.log(results.join('\n'));
console.log('통과');
