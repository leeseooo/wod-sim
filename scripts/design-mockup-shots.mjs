// STEP 22-0 시안 HTML 을 1280x720 PNG 로 찍는다. 게임 서버는 필요 없다(정적 HTML 과 PNG 배경만 쓴다).
// 사용: node scripts/design-mockup-shots.mjs [이름 정규식]
// 결과: docs/assets/step22-0/after/<이름>.png
// 배경 PNG(docs/assets/step22-0/lookdev/*-b.png)는 local/ 데이터가 없는 사본에서 찍은 것이다.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'docs/mockups/step22-0');
const OUT = path.join(ROOT, 'docs/assets/step22-0/after');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const SHOTS = [
  ['world-hud', '월드 HUD'],
  ['wod-hud', 'WOD HUD'],
  ['wardrobe', '옷장'],
  ['npc-dialog', 'NPC 대화'],
];
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console.error: ${m.text()}`);
});
page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));

for (const [name, label] of SHOTS) {
  if (only && !only.test(name)) continue;
  await page.goto(pathToFileURL(path.join(SRC, `${name}.html`)).href);
  await page.evaluate(() => document.fonts.ready);
  // 글꼴이 실제로 올라왔는지 확인한다(안 올라오면 시스템 글꼴로 바뀌어 시안이 달라진다)
  const fonts = await page.evaluate(() => ({
    pretendard: document.fonts.check("800 20px 'Pretendard'"),
    barlow: document.fonts.check("800 20px 'Barlow Condensed'"),
  }));
  if (!fonts.pretendard || !fonts.barlow) problems.push(`${name}: 글꼴 로드 실패 ${JSON.stringify(fonts)}`);
  // 배경 이미지가 실제로 그려졌는지 확인한다
  const bgOk = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const m = /url\("?([^")]+)"?\)/.exec(getComputedStyle(document.querySelector('.stage')).backgroundImage);
        if (!m) return resolve(false);
        const img = new Image();
        img.onload = () => resolve(img.naturalWidth > 0);
        img.onerror = () => resolve(false);
        img.src = m[1];
      }),
  );
  if (!bgOk) problems.push(`${name}: 배경 이미지 로드 실패`);
  const file = path.join(OUT, `${name}.png`);
  await page.locator('.stage').screenshot({ path: file });
  console.log(`${label}: ${path.relative(ROOT, file)} ${fs.statSync(file).size}바이트`);
}

await browser.close();
if (problems.length) {
  console.error('문제:\n' + problems.join('\n'));
  process.exit(1);
}
