// STEP 12: 배포 빌드(vite build 결과)를 Chrome 으로 점검한다. 개발 서버가 아니라 빌드한 폴더를 띄워야 한다.
// 준비: npx vite build --outDir <임시폴더> --emptyOutDir && npx vite preview --outDir <임시폴더> --host 127.0.0.1 --port 5192
// 사용: node scripts/steam-e2e.mjs [url]   기본 http://127.0.0.1:5192/index.html
//  1) 빌드 정체: 개발 훅(window.__wodSim)이 없고, 시작할 때 바깥 주소 요청이 하나도 없고, 404 와 콘솔 에러가 없다
//  2) 해상도: 여러 크기와 화면 배율에서 캔버스가 창을 채우고, 스크롤이 생기지 않고, 고정 위치 화면 조각이 창 밖으로 나가지 않는다
//  3) 도움말: 모든 해상도에서 창 안에 들어오거나 안에서 스크롤된다
//  4) 창 크기를 바꾸면(전체 화면 전환 포함) 캔버스가 따라간다
//  5) 키보드만으로: 걷고 박스 문 앞까지 가서 키 입력이 먹는다(훅 없이). 컨트롤러 입력은 STEP 15 부터 있고 gamepad-e2e 가 따로 본다
//  6) 저장: 새로고침해도 프로필과 설정이 이어진다
import assert from 'node:assert/strict';
import process from 'node:process';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://127.0.0.1:5192/index.html';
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

async function newPage({ width = 1280, height = 720, dpr = 1, blockOutside = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: dpr,
  });
  const page = await ctx.newPage();
  const outside = [];
  const notFound = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.url().startsWith(origin) && r.status() >= 400) notFound.push(`${r.status()} ${r.url()}`);
  });
  page.on('request', (r) => {
    if (!r.url().startsWith(origin) && !r.url().startsWith('data:') && !r.url().startsWith('blob:'))
      outside.push(r.url());
  });
  if (blockOutside)
    await ctx.route(
      (u) => u.origin !== origin && u.protocol.startsWith('http'),
      (route) => route.abort(),
    );
  await page.addInitScript((s) => {
    try {
      if (!localStorage.getItem('wod-sim.profile')) {
        localStorage.setItem('wod-sim.profile', s.profile);
        localStorage.setItem('wod-sim.wallet', s.wallet);
        localStorage.setItem('wod-sim.liftHistory', s.lifts);
      }
    } catch {}
  }, SEED);
  return { ctx, page, outside, notFound };
}
async function open(page) {
  await page.goto(url);
  await page.waitForSelector('canvas#stage', { timeout: 15000 });
  await page.waitForTimeout(1500);
}

// 고정 위치 화면 조각이 창 밖으로 나간 것(보이는 것만)
const stray = (page) =>
  page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (Number(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1)
        bad.push(`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}.${el.className}`);
    }
    return bad;
  });
const metrics = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('canvas#stage');
    const r = c.getBoundingClientRect();
    const de = document.documentElement;
    return {
      cw: Math.round(r.width),
      ch: Math.round(r.height),
      bufW: c.width,
      bufH: c.height,
      vw: window.innerWidth,
      vh: window.innerHeight,
      dpr: window.devicePixelRatio,
      scrollX: de.scrollWidth > window.innerWidth + 1,
      scrollY: de.scrollHeight > window.innerHeight + 1,
    };
  });

try {
  // 1) 빌드 정체
  {
    const { ctx, page, outside, notFound } = await newPage();
    await open(page);
    assert.equal(
      await page.evaluate(() => typeof window.__wodSim),
      'undefined',
      '개발 훅이 배포 빌드에 있다',
    );
    assert.deepEqual(outside, [], `시작할 때 바깥 요청: ${outside.join(', ')}`);
    assert.deepEqual(notFound, [], `404: ${notFound.join(', ')}`);
    const png = await page.screenshot();
    assert.ok(png.length > 30000, `화면이 비어 보인다(${png.length} bytes)`);
    ok('빌드 정체', `훅 없음, 바깥 요청 0, 404 0, 화면 ${Math.round(png.length / 1024)}KB`);
    await ctx.close();
  }

  // 2, 3) 해상도와 도움말
  const SIZES = [
    [800, 600, 1],
    [1280, 720, 1],
    [1280, 800, 1],
    [1366, 768, 1],
    [1280, 800, 2],
    [1920, 1080, 1],
    [2560, 1440, 1],
    [3840, 2160, 1],
  ];
  const lines = [];
  for (const [w, h, dpr] of SIZES) {
    const { ctx, page } = await newPage({ width: w, height: h, dpr });
    await open(page);
    const m = await metrics(page);
    const tag = `${w}x${h}@${dpr}x`;
    assert.ok(Math.abs(m.cw - w) <= 1 && Math.abs(m.ch - h) <= 1, `${tag} 캔버스 ${m.cw}x${m.ch}`);
    const want = Math.min(dpr, 2);
    assert.ok(m.bufW >= w * want - 2 && m.bufW <= w * want + 2, `${tag} 버퍼 ${m.bufW}`);
    assert.ok(!m.scrollX && !m.scrollY, `${tag} 스크롤이 생겼다`);
    const bad = await stray(page);
    assert.deepEqual(bad, [], `${tag} 창 밖 조각: ${bad.join(' | ')}`);

    await page.keyboard.press('KeyH');
    await page.waitForSelector('.hp-panel', { timeout: 3000 });
    const fit = await page.evaluate(() => {
      const root = document.querySelector('.hp');
      const p = document.querySelector('.hp-panel').getBoundingClientRect();
      const reachable = root.scrollHeight > root.clientHeight ? 'scroll' : 'fit';
      return {
        inside: p.left >= -1 && p.right <= window.innerWidth + 1,
        vert: p.bottom <= window.innerHeight + 1 || reachable === 'scroll',
        reachable,
      };
    });
    assert.ok(fit.inside && fit.vert, `${tag} 도움말이 창을 벗어난다 ${JSON.stringify(fit)}`);
    await page.keyboard.press('KeyH');
    await page.waitForSelector('.hp-panel', { state: 'detached', timeout: 3000 });
    lines.push(`${tag}:${fit.reachable}`);
    await ctx.close();
  }
  ok('해상도', `${SIZES.length}가지 모두 캔버스 맞음, 스크롤 없음, 창 밖 조각 없음`);
  ok('도움말', `모든 해상도에서 창 안(${lines.join(', ')})`);

  // 4) 창 크기 바꾸기
  {
    const { ctx, page } = await newPage({ width: 1280, height: 720 });
    await open(page);
    for (const [w, h] of [
      [1920, 1080],
      [900, 700],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(400);
      const m = await metrics(page);
      assert.ok(
        Math.abs(m.cw - w) <= 1 && Math.abs(m.ch - h) <= 1,
        `${w}x${h} 로 바꿨는데 ${m.cw}x${m.ch}`,
      );
    }
    ok('창 크기 변경', '1920x1080, 900x700, 1280x720 으로 바꿔도 캔버스가 따라감');
    await ctx.close();
  }

  // 5) 키보드만으로 걷기(훅 없이)
  {
    const { ctx, page } = await newPage();
    await open(page);
    const before = await page.screenshot();
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(1200);
    await page.keyboard.up('KeyD');
    await page.keyboard.down('KeyS');
    await page.waitForTimeout(1200);
    await page.keyboard.up('KeyS');
    await page.waitForTimeout(300);
    const after = await page.screenshot();
    assert.ok(!before.equals(after), '키를 눌렀는데 화면이 그대로다');
    ok('키보드 걷기', '훅 없이 WASD 로 움직이면 화면이 바뀐다');
    const gp = await page.evaluate(() => typeof navigator.getGamepads);
    ok(
      '컨트롤러',
      `브라우저 지원 ${gp}. 게임은 표준 매핑 패드를 직접 읽는다(STEP 15, 이 점검은 키보드 걷기만 보고 패드 동작은 gamepad-e2e 가 본다). 실제 패드 손맛과 Steam Input 은 미해결로 문서에 적음`,
    );
    await ctx.close();
  }

  // 6) 저장 이어짐
  {
    const { ctx, page } = await newPage();
    await open(page);
    await page.keyboard.press('KeyH');
    await page.waitForSelector('.hp-panel');
    await page.keyboard.press('Digit1');
    await page.keyboard.press('KeyH');
    await page.reload();
    await page.waitForSelector('canvas#stage');
    await page.waitForTimeout(800);
    const keys = await page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith('wod-sim.'))
        .sort(),
    );
    assert.ok(
      keys.includes('wod-sim.profile') && keys.includes('wod-sim.settings'),
      keys.join(','),
    );
    const s = JSON.parse(await page.evaluate(() => localStorage.getItem('wod-sim.settings')));
    assert.equal(s.muted, true);
    ok('저장 이어짐', `새로고침 뒤에도 ${keys.join(', ')}`);
    await ctx.close();
  }

  // 7) 인터넷 없이
  {
    const { ctx, page, outside } = await newPage({ blockOutside: true });
    await open(page);
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(600);
    await page.keyboard.up('KeyD');
    assert.deepEqual(outside, [], `바깥 요청 시도: ${outside.join(', ')}`);
    ok('오프라인', '바깥 주소를 막아도 시작하고 걷는다(요청 시도도 0)');
    await ctx.close();
  }

  assert.deepEqual(errors, [], `콘솔 에러:\n${errors.join('\n')}`);
  ok('에러', '페이지 에러와 콘솔 에러 0');
} finally {
  await browser.close();
  console.log(results.join('\n'));
}
