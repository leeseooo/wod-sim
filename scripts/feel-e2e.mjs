// STEP 2: 운동 조작감을 사람 없이 볼 수 있는 만큼 Chrome 으로 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/feel-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 데드리프트 접촉: 손이 바 손잡이에서 멀어지지 않는가
//  2) 조작 A, B, C, C2, S 로 운동 3종을 각 2분 연습: 렙이 쌓이고 오류가 없는가
//  3) 조작 A, B, C2, S 로 WOD 12분 한 판: 끝 화면과 보상이 나오는가
//  (B 와 C 는 STEP 21 에서 Tab 순환만 빠졌고 코드는 그대로라 개발 훅 setMode 로 계속 점검한다. C2 화면은 docs/assets/step21 에 남긴다)
// 재미와 손맛은 사람이 판단한다. 이 스크립트는 깨졌는지만 본다.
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
let step = '';
// C2 화면은 STEP 21 폴더, S 화면은 STEP 21-1 폴더, 나머지는 기존 STEP 2 폴더
const shotDir = (mode) => (mode === 'C2' ? 'docs/assets/step21' : mode === 'S' ? 'docs/assets/step21-1' : 'docs/assets/step2');

async function session() {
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
  await page.evaluate(() => window.__wodSim.setManual(true));
  return { ctx, page };
}

// 페이지 안에서 C 커맨드를 정확한 타이밍으로 누르는 봇(데드리프트만). sec 초 동안 돈다.
const C_DRIVER = async (sec) => {
  const { cueWindow } = await import('/src/core/command.js');
  const h = window.__wodSim;
  const dt = 1 / 60;
  for (let i = 0; i < sec / dt; i += 1) {
    const s = h.wodState();
    const c = s.cmd;
    if (s.ex === 'deadlift' && c.status === 'arm' && c.lock <= 0) {
      const win = cueWindow(c, 'deadlift', null);
      if (c.cueT >= win.center) h.pressKey(win.step.key);
    }
    await h.advance(dt);
  }
};

const rows = {};
try {
  // ---- 1) 접촉 ----
  step = '접촉';
  {
    const { ctx, page } = await session();
    // 바 GLB 의 Grip 노드는 이름과 좌우가 반대이고 위치도 실제 쥐는 자리와 다르다(pose.js 참고).
    // 그래서 두 Grip 의 가운데를 바 축(X 방향)으로 보고, 손이 축에서 단면(Y, Z)으로 얼마나 떨어졌는지와
    // 축을 따라 바 중심에서 얼마나 떨어졌는지를 본다. 손목은 쥔 바보다 조금 위에 오는 것이 정상이다.
    for (const p of [0, 0.5, 1]) {
      await page.evaluate((v) => window.__wodSim.setProgress(v), p);
      const pr = await page.evaluate(() => window.__wodSim.probe());
      assert.ok(pr.Grip_L && pr.Grip_R, 'Grip 노드가 없다');
      const mid = pr.Grip_L.map((v, i) => (v + pr.Grip_R[i]) / 2);
      const info = {};
      for (const hand of ['hand_l', 'hand_r']) {
        const h = pr[hand];
        info[`${hand} 단면(m)`] = +Math.hypot(h[1] - mid[1], h[2] - mid[2]).toFixed(3);
        info[`${hand} 축(m)`] = +Math.abs(h[0] - mid[0]).toFixed(3);
      }
      rows[`접촉 progress ${p}`] = info;
      for (const hand of ['hand_l', 'hand_r']) {
        assert.ok(info[`${hand} 단면(m)`] < 0.2, `${hand} 가 바 축에서 단면으로 멀다`);
        assert.ok(info[`${hand} 축(m)`] < 0.6, `${hand} 가 바 중심에서 축으로 멀다`);
      }
    }
    await ctx.close();
  }

  // ---- 2) 연습 2분 ----
  const EXS = ['deadlift', 'burpee', 'rowing'];
  for (const mode of ['A', 'B', 'C', 'C2', 'S']) {
    for (const ex of EXS) {
      step = `연습 ${mode} ${ex}`;
      const { ctx, page } = await session();
      await page.evaluate((m) => window.__wodSim.setMode(m), mode);
      await page.evaluate((e) => window.__wodSim.practice(e), ex);
      if (mode === 'C' && ex === 'deadlift') {
        await page.evaluate(C_DRIVER, 120);
      } else {
        // 버피와 로잉은 C 에서도 B 리듬으로 돈다
        const kind = mode === 'A' ? 'pace' : 'rush';
        await page.evaluate((k) => window.__wodSim.botAdvance(k, 120), kind);
      }
      const st = await page.evaluate(() => window.__wodSim.state());
      rows[`연습 ${mode} ${ex}`] = {
        렙또는스트로크: st.reps,
        노렙: st.noReps,
        거리m: Math.round(st.distance),
      };
      await page.screenshot({ path: `${shotDir(mode)}/practice-${mode}-${ex}.png` });
      await ctx.close();
    }
  }

  // ---- 3) WOD 한 판 ----
  for (const mode of ['A', 'B', 'C2', 'S']) {
    step = `WOD ${mode}`;
    const { ctx, page } = await session();
    await page.evaluate((m) => window.__wodSim.setMode(m), mode);
    await page.evaluate(() => window.__wodSim.setManual(false));
    await page.evaluate(() => window.__wodSim.setManual(true));
    await page.evaluate(() => window.__wodSim.start());
    await page.evaluate(() => window.__wodSim.botAdvance('pace', 725));
    const s = await page.evaluate(() => window.__wodSim.wodState());
    assert.equal(s.phase, 'done', `${mode}: 12분 뒤 끝나야 한다`);
    assert.ok(s.points > 100, `${mode}: 점수가 너무 낮다 ${s.points}`);
    rows[`WOD ${mode}`] = { 점수: s.points, 기록: s.text, 노렙: s.noReps ?? '-' };
    await page.screenshot({ path: `${shotDir(mode)}/wod-${mode}-result.png` });
    await ctx.close();
  }

  console.table(rows);
  assert.equal(errors.length, 0, errors.join('\n'));
  console.log('통과');
} catch (e) {
  console.table(rows);
  console.error(`실패(${step}):`, e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
