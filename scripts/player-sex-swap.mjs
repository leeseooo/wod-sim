// 선수 모델 성별 전환 점검: 반복 전환에서 지오메트리, 텍스처, 프로그램이 새지 않는지와
// 여성 GLB 를 못 읽을 때 남성 몸으로 돌아가는지(폴백)를 확인한다. 실패하면 종료 코드 1.
// 사용: node scripts/player-sex-swap.mjs   (PORT 기본 5197, 개발 서버가 없으면 띄운다)
import { spawn } from 'node:child_process';
import process from 'node:process';
import { chromium } from 'playwright-core';

const PORT = Number(process.env.PORT ?? 5197);
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = `http://127.0.0.1:${PORT}`;
const ROUNDS = 30;

async function up() {
  try {
    return (await fetch(`${BASE}/scripts/player-view.html`)).ok;
  } catch {
    return false;
  }
}

let server = null;
if (!(await up())) {
  server = spawn('npx', ['vite', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
    stdio: 'ignore',
  });
  for (let i = 0; i < 60 && !(await up()); i += 1) await new Promise((r) => setTimeout(r, 500));
}

const fails = [];
const check = (cond, msg) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!cond) fails.push(msg);
};

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
try {
  // 1) 정상: 성별을 ROUNDS 번 오가도 메모리가 늘지 않는다
  {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(`${BASE}/scripts/player-view.html`);
    await page.waitForFunction(() => window.__playerReady, null, { timeout: 60000 });
    const run = (sex) =>
      page.evaluate((s) => {
        const P = window.__player;
        const r = P.look({ sex: s });
        P.pose('new', 'deadlift', { progress: 0.5 });
        P.render();
        return { r, modelSex: P.player.modelSex };
      }, sex);
    check((await run('female')).modelSex === 'female', '여성 look 은 여성 모델을 쓴다');
    check((await run('male')).modelSex === 'male', '남성 look 은 남성 모델을 쓴다');
    // 데워 두기: 프로그램과 텍스처가 한 번씩 만들어진 뒤의 값을 기준으로 삼는다
    await run('female');
    await run('male');
    const base = await page.evaluate(() => window.__player.memory());
    for (let i = 0; i < ROUNDS; i += 1) {
      await run(i % 2 ? 'male' : 'female');
      await run(i % 2 ? 'female' : 'male');
    }
    const after = await page.evaluate(() => window.__player.memory());
    console.log('memory', JSON.stringify(base), '->', JSON.stringify(after));
    check(after.geometries <= base.geometries, '지오메트리 수가 늘지 않는다');
    check(after.textures <= base.textures, '텍스처 수가 늘지 않는다');
    check(after.programs <= base.programs, '셰이더 프로그램 수가 늘지 않는다');
    const lastSex = await page.evaluate(() => window.__player.player.modelSex);
    const sameLook = await page.evaluate((s) => window.__player.look({ sex: s }), lastSex);
    check(sameLook.rigChanged === false, '같은 성별로 다시 부르면 선수를 다시 만들지 않는다');
    check(errors.length === 0, `콘솔 오류 없음 ${errors.join(' | ')}`);
    await page.close();
  }

  // 2) 여성 GLB 가 없으면 남성 몸으로 돌고, 오류로 죽지 않는다
  {
    const ctx = await browser.newContext();
    // 파일 요청만 막는다(vite 의 ?import 모듈 요청까지 막으면 페이지가 아예 안 뜬다)
    await ctx.route(
      (u) => /(athlete|hair)-female\.glb$/.test(u.pathname) && !u.search,
      (route) => route.abort(),
    );
    const page = await ctx.newPage();
    const fatal = [];
    page.on('pageerror', (e) => fatal.push(String(e)));
    await page.goto(`${BASE}/scripts/player-view.html`);
    await page.waitForFunction(() => window.__playerReady, null, { timeout: 60000 });
    const res = await page.evaluate(() => {
      const P = window.__player;
      const out = [];
      for (let i = 0; i < 6; i += 1) {
        const r = P.look({ sex: i % 2 ? 'male' : 'female' });
        P.pose('new', 'deadlift', { progress: 0.5 });
        P.render();
        out.push({ modelSex: P.player.modelSex, rigChanged: r.rigChanged });
      }
      return out;
    });
    check(
      res.every((x) => x.modelSex === 'male'),
      '여성 GLB 를 못 읽으면 모든 look 이 남성 모델로 돈다',
    );
    check(!res.some((x) => x.rigChanged), '못 읽은 성별로 바꿔도 선수를 다시 만들지 않는다');
    check(fatal.length === 0, `치명 오류 없음 ${fatal.join(' | ')}`);
    await ctx.close();
  }
} finally {
  await browser.close();
  server?.kill();
}
if (fails.length) {
  console.error(`\n실패 ${fails.length}건`);
  process.exit(1);
}
console.log('\n성별 전환 점검 통과');
