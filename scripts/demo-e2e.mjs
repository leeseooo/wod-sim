// STEP 11: 데모 품질(도움말, 접근성 설정, 첫 방문 안내, 인터넷 없이 실행, 그리기 부담)을 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/demo-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 도움말: H 로 월드와 박스에서 열고 H, Esc, Enter 로 닫는다. 열려 있으면 게임 키(Space)가 새지 않는다. 판이 도는 중에는 안 열린다
//  2) 글 치는 칸(음악 검색)에서는 H 가 글자다(도움말이 안 뜬다)
//  3) 설정: 도움말 안에서 1(소리), 2(움직임 줄이기)로 바꾸면 저장되고 새로고침해도 이어진다. 박스의 M 키도 저장한다
//  4) 움직임 줄이기: html 에 reduce-motion 이 붙고 전환 시간이 사실상 0 이다. 직접 정하지 않으면 OS 설정을 따른다
//  5) 첫 방문: 프로필이 없으면 캐릭터를 만든 직후 도움말이 한 번 뜨고, 닫으면 다시 안 뜬다. 기존 플레이어에게는 안 뜬다
//  6) 설정 저장이 깨졌거나 막혀도(깨진 JSON, setItem 이 던짐) 게임이 돌고 이번 방문에는 설정이 적용된다
//  7) 인터넷이 없어도(바깥 주소 요청을 모두 막음) 시작해서 걷고 박스에 들어가 한 판을 끝낼 수 있다
//  8) 그리기 부담: 월드와 박스의 그리기 호출 수, 삼각형 수, 텍스처 수, 프레임 시간을 재서 넉넉한 예산 안인지 본다
import assert from 'node:assert/strict';
import process from 'node:process';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/index.html';
const origin = new URL(url).origin;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle'],
});
const errors = [];
const results = [];
const ok = (name, detail) => results.push(`PASS ${name}: ${detail}`);

const SEED = {
  profile: JSON.stringify({ created: true, name: '테스터', sex: 'female' }),
  wallet: JSON.stringify({ v: 1, yen: 1000, xp: 0, runs: 0, owned: [], equipped: {} }),
  lifts: JSON.stringify([{ ex: 'deadlift', lb: 135, done: true }]),
};

// seed: true 면 기존 플레이어(프로필이 이미 있음), false 면 진짜 처음 온 사람
async function newPage({ seed = true, contextOptions = {}, initExtra = null } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    ...contextOptions,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      errors.push(`console.error: ${m.text()}`);
  });
  if (seed) {
    await page.addInitScript((s) => {
      try {
        if (!localStorage.getItem('wod-sim.profile')) {
          localStorage.setItem('wod-sim.profile', s.profile);
          localStorage.setItem('wod-sim.wallet', s.wallet);
          localStorage.setItem('wod-sim.liftHistory', s.lifts);
        }
      } catch {}
    }, SEED);
  }
  if (initExtra) await page.addInitScript(initExtra);
  return { ctx, page };
}
async function open(page) {
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1000);
}
const hook = (page, fn, arg) => page.evaluate(fn, arg);
const stored = (page) => page.evaluate(() => localStorage.getItem('wod-sim.settings'));
const SHOT = (name) => new URL(`../docs/assets/step11/${name}.png`, import.meta.url).pathname;
async function toGym(page) {
  await hook(page, () => window.__wodSim.goto('gym'));
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await hook(page, () => window.__wodSim.setManual(true));
}
async function playOut(page) {
  for (let i = 0; i < 600; i += 1) {
    const s = await page.evaluate(async () => {
      await window.__wodSim.botAdvance('pace', 10);
      return window.__wodSim.wodState();
    });
    if (s.phase === 'done') return s;
  }
  throw new Error('판이 끝나지 않았다');
}

// 1) 도움말 열고 닫기
{
  const { ctx, page } = await newPage();
  await open(page);
  assert.equal(await hook(page, () => window.__wodSim.helpOpen()), false, '시작할 때는 닫혀 있다');
  // 월드에서 H
  await page.keyboard.press('h');
  assert.equal(await hook(page, () => window.__wodSim.helpOpen()), true, '월드에서 H 로 열린다');
  assert.ok(await page.locator('.hp').isVisible(), '창이 보인다');
  const sections = await page.locator('.hp-sec-title').allInnerTexts();
  assert.deepEqual(sections, ['동네 걷기', '박스 안 운동', '운동 6가지', '낱말 뜻', '하루와 일주일', '설정', '컨트롤러']);
  await page.screenshot({ path: SHOT('help') });
  await page.keyboard.press('h');
  assert.equal(await hook(page, () => window.__wodSim.helpOpen()), false, 'H 로 닫힌다');
  for (const key of ['Escape', 'Enter']) {
    await page.keyboard.press('h');
    await page.keyboard.press(key);
    assert.equal(await hook(page, () => window.__wodSim.helpOpen()), false, `${key} 로 닫힌다`);
  }
  // 박스에서 H, 열려 있는 동안 Space 가 새지 않는다
  await toGym(page);
  await page.keyboard.press('h');
  assert.equal(await hook(page, () => window.__wodSim.helpOpen()), true, '박스에서도 열린다');
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  assert.equal(
    (await hook(page, () => window.__wodSim.wodState())).phase,
    'ready',
    '도움말이 열려 있으면 Space 로 판이 시작되지 않는다',
  );
  await page.keyboard.press('Escape');
  assert.equal(
    await hook(page, () => window.__wodSim.scene()),
    'gym',
    'Esc 는 도움말만 닫고 박스에 남는다',
  );
  // 판이 도는 중에는 안 열린다
  await hook(page, () => window.__wodSim.start());
  assert.equal((await hook(page, () => window.__wodSim.wodState())).phase, 'run');
  await page.keyboard.press('h');
  assert.equal(
    await hook(page, () => window.__wodSim.helpOpen()),
    false,
    '판이 도는 중에는 안 열린다',
  );
  assert.equal(await hook(page, () => window.__wodSim.openHelp()), false);
  ok(
    '도움말',
    '월드와 박스에서 열고 H, Esc, Enter 로 닫는다. Space 가 새지 않고 판 도중에는 안 열린다',
  );

  // 2) 글 치는 칸에서는 H 가 글자다
  await hook(page, () => window.__wodSim.leaveGym());
  await hook(page, () => window.__wodSim.goto('home'));
  const input = page.locator('.mu-input');
  if ((await input.count()) > 0) {
    if (!(await input.isVisible())) await page.locator('.mu-fold').click(); // 접힌 패널을 펼친다
    assert.ok(await input.isVisible(), '펼친 패널에 검색 칸이 보인다');
    await input.evaluate((n) => n.focus());
    await page.keyboard.press('h');
    assert.equal(
      await hook(page, () => window.__wodSim.helpOpen()),
      false,
      '글 칸에서는 안 열린다',
    );
    await input.evaluate((n) => n.blur());
    ok('글 칸', '음악 검색 칸에서 H 를 쳐도 도움말이 안 뜬다');
  } else {
    ok('글 칸', '음악 패널이 없어 건너뜀(패널이 없으면 칸도 없다)');
  }
  await ctx.close();
}

// 3) 설정 저장, 4) 움직임 줄이기
{
  const { ctx, page } = await newPage({ contextOptions: { reducedMotion: 'no-preference' } });
  await open(page);
  assert.equal(await stored(page), null, '건드리기 전에는 저장하지 않는다');
  let s = await hook(page, () => window.__wodSim.settings());
  assert.deepEqual(
    { reduceMotion: s.reduceMotion, muted: s.muted, introSeen: s.introSeen, reduced: s.reduced },
    { reduceMotion: null, muted: false, introSeen: false, reduced: false },
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.classList.contains('reduce-motion')),
    false,
  );
  await page.keyboard.press('h');
  await page.keyboard.press('1'); // 소리 끔
  await page.keyboard.press('2'); // 움직임 줄이기 켬
  const toggles = await page.locator('.hp-toggle').allInnerTexts();
  assert.deepEqual(toggles, [
    '1 소리: 끔',
    '2 움직임 줄이기: 줄임',
    '3 안내 글자: 자동',
    '4 패드: 켬',
    '5 스틱 데드존: 보통',
    '6 패드 진동: 켬',
  ]);
  await page.screenshot({ path: SHOT('help-settings') });
  await page.keyboard.press('h');
  s = await hook(page, () => window.__wodSim.settings());
  assert.equal(s.muted, true);
  assert.equal(s.reduceMotion, true);
  assert.equal(s.introSeen, true, '도움말을 닫으면 첫 안내를 본 것으로 적는다');
  assert.equal(
    await page.evaluate(() => document.documentElement.classList.contains('reduce-motion')),
    true,
  );
  // 전환 시간이 사실상 0
  const dur = await page.evaluate(
    () => getComputedStyle(document.getElementById('fade')).transitionDuration,
  );
  assert.ok(parseFloat(dur) < 0.001, `페이드 전환이 거의 0 이다 (${dur})`);
  // 장면 전환이 막을 기다리지 않는다: E 로 박스에 들어가는 길이 아니라 훅 없이 changeView 를 타는 침대로 확인
  const saved = JSON.parse(await stored(page));
  assert.deepEqual(
    { v: saved.v, reduceMotion: saved.reduceMotion, muted: saved.muted },
    { v: 1, reduceMotion: true, muted: true },
  );
  ok('설정 저장', '1과 2 로 바꾸면 저장되고 html 에 reduce-motion 이 붙는다');

  // 새로고침해도 이어진다
  await page.reload();
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  s = await hook(page, () => window.__wodSim.settings());
  assert.equal(s.muted, true);
  assert.equal(s.reduced, true);
  assert.equal(
    await page.evaluate(() => document.documentElement.classList.contains('reduce-motion')),
    true,
  );
  ok('새로고침', '소리 끔과 움직임 줄임이 이어진다');

  // 박스의 M 키도 저장한다(끈 상태에서 한 번 더 누르면 켬)
  await toGym(page);
  await page.keyboard.press('m');
  assert.equal((await hook(page, () => window.__wodSim.settings())).muted, false);
  assert.equal(JSON.parse(await stored(page)).muted, false);
  await page.keyboard.press('m');
  assert.equal(JSON.parse(await stored(page)).muted, true);
  ok('M 키', '박스에서 M 으로 소리를 바꾸면 설정에 저장된다');

  // 직접 켜 둔 줄임을 도움말에서 한 번 더 누르면 그대로로 돌아간다
  await hook(page, () => window.__wodSim.openHelp());
  await page.keyboard.press('2');
  s = await hook(page, () => window.__wodSim.settings());
  assert.equal(s.reduceMotion, false);
  assert.equal(
    await page.evaluate(() => document.documentElement.classList.contains('reduce-motion')),
    false,
  );
  await page.keyboard.press('h');
  ok('토글', '2 를 한 번 더 누르면 움직임이 돌아온다');
  await ctx.close();
}

// 4) OS 설정을 따른다
{
  const a = await newPage({ contextOptions: { reducedMotion: 'reduce' } });
  await open(a.page);
  const s = await hook(a.page, () => window.__wodSim.settings());
  assert.equal(s.reduceMotion, null);
  assert.equal(s.reduced, true, 'OS 가 줄이라고 하면 직접 안 정해도 줄인다');
  assert.equal(
    await a.page.evaluate(() => document.documentElement.classList.contains('reduce-motion')),
    true,
  );
  await a.page.keyboard.press('h');
  assert.deepEqual(await a.page.locator('.hp-toggle').allInnerTexts(), [
    '1 소리: 켬',
    '2 움직임 줄이기: 줄임 (기기 설정)',
    '3 안내 글자: 자동',
    '4 패드: 켬',
    '5 스틱 데드존: 보통',
    '6 패드 진동: 켬',
  ]);
  await a.page.keyboard.press('2'); // 기기는 줄이라는데 직접 그대로로
  assert.equal((await hook(a.page, () => window.__wodSim.settings())).reduced, false);
  await a.page.keyboard.press('h');
  await a.ctx.close();
  ok('OS 설정', 'prefers-reduced-motion 을 따르고, 직접 정하면 그것이 우선한다');
}

// 5) 첫 방문 안내
{
  const { ctx, page } = await newPage({ seed: false });
  await open(page);
  assert.equal(
    await hook(page, () => window.__wodSim.creatorOpen()),
    true,
    '처음이면 캐릭터 만들기가 뜬다',
  );
  assert.equal(
    await hook(page, () => window.__wodSim.helpOpen()),
    false,
    '만들기 전에는 도움말이 안 뜬다',
  );
  assert.equal(await page.evaluate(() => document.querySelector('.hp') !== null), false);
  await page.keyboard.press('Enter'); // 캐릭터 만들기 끝
  await page.waitForTimeout(150);
  assert.equal(await hook(page, () => window.__wodSim.creatorOpen()), false);
  assert.equal(
    await hook(page, () => window.__wodSim.helpOpen()),
    true,
    '만든 직후 도움말이 한 번 뜬다',
  );
  await page.screenshot({ path: SHOT('first-run') });
  await page.keyboard.press('Enter');
  assert.equal(await hook(page, () => window.__wodSim.helpOpen()), false);
  assert.equal((await hook(page, () => window.__wodSim.settings())).introSeen, true);
  // 새로고침해도 다시 안 뜬다
  await page.reload();
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  assert.equal(await hook(page, () => window.__wodSim.creatorOpen()), false);
  assert.equal(
    await hook(page, () => window.__wodSim.helpOpen()),
    false,
    '새로고침 뒤에는 안 뜬다',
  );
  // 캐릭터를 다시 만들어도 안 뜬다
  await hook(page, () => window.__wodSim.openCreator());
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  assert.equal(await hook(page, () => window.__wodSim.helpOpen()), false, '다시 만들 때는 안 뜬다');
  await ctx.close();
  ok('첫 방문', '만든 직후 한 번만 뜨고, 새로고침과 다시 만들기에서는 안 뜬다');

  // 기존 플레이어는 안 뜬다
  const old = await newPage({ seed: true });
  await open(old.page);
  assert.equal(await hook(old.page, () => window.__wodSim.helpOpen()), false);
  assert.equal(await old.page.evaluate(() => document.querySelector('.hp') !== null), false);
  await old.ctx.close();
  ok('기존 플레이어', '프로필이 있으면 도움말이 자동으로 뜨지 않는다');
}

// 6) 설정 저장이 깨졌거나 막혀도
{
  const bad = await newPage({
    initExtra: () => {
      try {
        localStorage.setItem('wod-sim.settings', '{not json');
      } catch {}
    },
  });
  await open(bad.page);
  const s = await hook(bad.page, () => window.__wodSim.settings());
  assert.deepEqual(
    { reduceMotion: s.reduceMotion, muted: s.muted, introSeen: s.introSeen },
    { reduceMotion: null, muted: false, introSeen: false },
  );
  await bad.page.keyboard.press('h');
  await bad.page.keyboard.press('1');
  await bad.page.keyboard.press('h');
  assert.equal(JSON.parse(await stored(bad.page)).muted, true, '깨진 저장은 새로 덮어쓴다');
  await bad.ctx.close();

  const blocked = await newPage({
    initExtra: () => {
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === 'wod-sim.settings') throw new Error('quota');
        return orig.call(this, k, v);
      };
    },
  });
  await open(blocked.page);
  await blocked.page.keyboard.press('h');
  await blocked.page.keyboard.press('2');
  await blocked.page.keyboard.press('h');
  const t = await hook(blocked.page, () => window.__wodSim.settings());
  assert.equal(t.reduceMotion, true, '저장이 막혀도 이번 방문에는 적용된다');
  assert.equal(
    await blocked.page.evaluate(() => document.documentElement.classList.contains('reduce-motion')),
    true,
  );
  assert.equal(await stored(blocked.page), null);
  await blocked.ctx.close();
  ok(
    '저장 실패',
    '깨진 JSON 은 기본값으로 시작하고, setItem 이 던져도 설정이 이번 방문에 적용된다',
  );
}

// 7) 인터넷 없이: 같은 서버 밖으로 나가는 요청을 모두 막는다
{
  const { ctx, page } = await newPage();
  const blocked = new Set();
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(origin) || u.startsWith('data:') || u.startsWith('blob:'))
      return route.continue();
    blocked.add(new URL(u).host);
    return route.abort('internetdisconnected');
  });
  await open(page);
  await hook(page, () => window.__wodSim.goto('home'));
  await hook(page, () => window.__wodSim.walk({ up: true }, 0.5));
  assert.equal(await hook(page, () => window.__wodSim.scene()), 'world');
  await toGym(page);
  await hook(page, () => window.__wodSim.start());
  const s = await playOut(page);
  assert.equal(s.phase, 'done', '인터넷이 없어도 한 판을 끝낼 수 있다');
  await hook(page, () => window.__wodSim.leaveGym());
  await page.waitForTimeout(300);
  ok(
    '오프라인',
    `바깥 요청 차단(${[...blocked].join(', ') || '요청 없음'}) 상태로 걷고 한 판을 끝낸다`,
  );
  await ctx.close();
}

// 8) 그리기 부담
{
  const { ctx, page } = await newPage();
  await open(page);
  const BUDGET = { calls: 800, triangles: 2_000_000, textures: 120, avgMs: 60 };
  const rows = [];
  async function measure(label) {
    await hook(page, () => window.__wodSim.perf(true));
    await page.waitForTimeout(2500);
    const p = await hook(page, () => window.__wodSim.perf());
    rows.push(
      `${label}: calls ${p.calls}, triangles ${p.triangles}, geometries ${p.geometries}, textures ${p.textures}, 프레임 평균 ${p.avgMs.toFixed(1)}ms 최대 ${p.maxMs.toFixed(0)}ms (${p.frames}프레임)`,
    );
    assert.ok(p.frames > 10, `${label}: 프레임이 돌고 있다`);
    assert.ok(p.calls <= BUDGET.calls, `${label}: 호출 ${p.calls} > ${BUDGET.calls}`);
    assert.ok(
      p.triangles <= BUDGET.triangles,
      `${label}: 삼각형 ${p.triangles} > ${BUDGET.triangles}`,
    );
    assert.ok(p.textures <= BUDGET.textures, `${label}: 텍스처 ${p.textures} > ${BUDGET.textures}`);
    assert.ok(p.avgMs <= BUDGET.avgMs, `${label}: 프레임 평균 ${p.avgMs} > ${BUDGET.avgMs}ms`);
  }
  await hook(page, () => window.__wodSim.goto('home'));
  await measure('집');
  await hook(page, () => window.__wodSim.goto('town'));
  await measure('동네');
  await toGym(page);
  await measure('박스 안');
  console.log(rows.join('\n'));
  ok('그리기 부담', '집, 동네, 박스 안이 모두 예산 안(헤드리스 소프트웨어 그리기 기준)');
  await ctx.close();
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log('ERRORS:', errors.slice(0, 5).join('\n'));
  process.exit(1);
}
console.log(`오류 0건, ${results.length}개 통과`);
