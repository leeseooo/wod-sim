// STEP 25-1 초보자 안내 화면을 찍는다. 개발 서버가 떠 있어야 한다(문서용은 local/ 없는 서버에서 찍는다).
// 사용: node scripts/beginner-shots.mjs [url] [폴더=docs/assets/step25-1] [--sex male|female]
//  - 운동마다 나오는 한 줄 안내와 무게 자리 글(데드리프트, 월볼, 스키에르그 연습)
//  - 도움말(H)의 「운동 6가지」와 「낱말 뜻」
//  - 지친 월볼에서 노렙이 이어진 뒤 쉬라는 안내, 안내대로 쉬고 다시 해서 렙이 나는 것
// 마지막 것은 검증 WOD mix2(월볼로 시작)에서 개발 훅으로 모든 부위 피로를 0.9 로 두고
// 늦음 봇(늘 좋음 구간 끝자락에서 누름)으로 민다. 연습은 늘 새 체력이라 지쳐서 나는 노렙이 없다.
// 화면만 찍는 도구라 판정이나 점수를 바꾸지 않는다. 손맛과 알아듣는지는 사람이 본다.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import process from 'node:process';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const flag = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
const sex = flag('--sex', 'male');
const pos = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--sex');
const url = pos[0] ?? 'http://127.0.0.1:5173/index.html';
const dir = pos[1] ?? 'docs/assets/step25-1';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-gl=angle'] });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(`console.error: ${m.text()}`);
});
await page.addInitScript((s) => {
  try {
    if (!localStorage.getItem('wod-sim.profile'))
      localStorage.setItem('wod-sim.profile', JSON.stringify({ created: true, name: '검수', sex: s }));
    localStorage.setItem('wod-sim.settings', JSON.stringify({ v: 1, introSeen: true }));
  } catch {}
}, sex);
await page.goto(url);
await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
await page.waitForTimeout(2500);

const hook = (fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => page.waitForTimeout(ms);
const shot = (name) => page.screenshot({ path: `${dir}/${name}.png` });
const tip = () => hook(() => document.getElementById('help')?.textContent.trim() ?? '');
const cue = () => hook(() => document.getElementById('rhythm-cue')?.textContent.trim() ?? '');
const weightText = () => hook(() => document.getElementById('ex-weight')?.textContent.trim() ?? '');
const out = [];

await hook(() => window.__wodSim.goto('gym'));
await sleep(900);

// 1) 운동마다 한 줄 안내와 무게 자리 글(키보드 숫자로 고른다)
for (const [code, ex, want] of [
  ['Digit1', 'deadlift', '데드리프트:'],
  ['Digit9', 'wallball', '월볼:'],
  ['Digit8', 'skierg', '스키에르그:'],
]) {
  await page.keyboard.press(code);
  await sleep(700);
  assert.equal((await hook(() => window.__wodSim.wodState().ex)), ex, `${code} 로 ${ex} 를 못 골랐다`);
  const t = await tip();
  assert.ok(t.includes(want), `${ex} 안내 줄이 없다: ${t}`);
  const wt = await weightText();
  if (ex !== 'deadlift') assert.ok(!/바벨/.test(wt), `${ex} 무게 자리에 바벨 무게가 나온다: ${wt}`);
  await shot(`tip-${ex}`);
  out.push(`${ex}: [${wt}] ${t}`);
}

// 2) 도움말 두 절
await hook(() => window.__wodSim.openHelp());
await sleep(500);
for (const [title, name] of [
  ['운동 6가지', 'help-moves'],
  ['낱말 뜻', 'help-words'],
]) {
  const found = await hook((t) => {
    const el = [...document.querySelectorAll('h2, h3, h4, strong, b, div, span')].find((n) => n.textContent.trim() === t);
    el?.scrollIntoView({ block: 'start' });
    return !!el;
  }, title);
  assert.ok(found, `도움말에 「${title}」 절이 없다`);
  await sleep(250);
  await shot(name);
}
await hook(() => window.__wodSim.closeHelp());
await sleep(300);

// 3) 지친 월볼(mix2 WOD): 노렙이 이어지면 쉬라는 안내, 쉬고 다시 해서 렙
await hook(() => {
  const S = window.__wodSim;
  S.restart();
  if (!S.setWod('mix2')) throw new Error('mix2 를 못 골랐다');
  S.start();
  S.setPartFatigue(0.9);
});
assert.equal(await hook(() => window.__wodSim.wodState().ex), 'wallball', 'mix2 가 월볼로 시작하지 않는다');
const tired = await hook(async () => {
  const S = window.__wodSim;
  for (let i = 0; i < 60 * 180; i += 1) {
    await S.botAdvance('late', 1 / 60);
    if ((S.wodState().noRepStreak ?? 0) >= 2) break;
  }
  const w = S.wodState();
  return { streak: w.noRepStreak, reps: w.reps.wallball ?? 0, noRep: w.noRep };
});
assert.ok(tired.streak >= 2, `지친 늦음 봇이 노렙을 두 번 잇지 않았다 ${JSON.stringify(tired)}`);
await sleep(300);
const restTip = await cue();
await shot('norep-rest');
out.push(`노렙 ${tired.noRep}번(연속 ${tired.streak}) 뒤: ${restTip}`);
assert.ok(/쉬어요/.test(restTip), `쉬라는 안내가 안 떴다: ${restTip}`);

// 손을 떼고 쉰다(게임 시간 21초를 1/60 초씩, 누르지 않음)
await hook(async () => {
  const S = window.__wodSim;
  S.press(false);
  for (let i = 0; i < 60 * 21; i += 1) await S.advance(1 / 60);
});
await sleep(200);
const afterRest = await cue();
assert.ok(!/쉬어요/.test(afterRest), `21초 쉰 뒤에도 쉬라는 안내가 남았다: ${afterRest}`);
// 다시 할 때도 봇 비교(heedRest)처럼 쉬라는 안내가 떠 있는 동안은 누르지 않는다
const retry = await hook(async (before) => {
  const S = window.__wodSim;
  // 「동작 중」도 같은 rest 색을 쓰니 글로 가린다
  const resting = () => (document.getElementById('rhythm-cue')?.textContent ?? '').includes('쉬어요');
  let rests = 1;
  let was = false;
  for (let i = 0; i < 60 * 180; i += 1) {
    if (resting()) {
      if (!was) rests += 1;
      was = true;
      S.press(false);
      await S.advance(1 / 60);
    } else {
      was = false;
      await S.botAdvance('late', 1 / 60);
    }
    if ((S.wodState().reps.wallball ?? 0) > before) break;
  }
  const w = S.wodState();
  return { reps: w.reps.wallball ?? 0, streak: w.noRepStreak, noRep: w.noRep, rests };
}, tired.reps);
await sleep(300);
await shot('norep-retry');
out.push(`안내대로 쉬고 다시: 렙 ${tired.reps} → ${retry.reps}, 쉰 횟수 ${retry.rests}, 노렙 합 ${retry.noRep}`);
assert.ok(retry.reps > tired.reps, `쉬고 다시 해도 렙이 안 났다 ${JSON.stringify(retry)}`);

await browser.close();
for (const line of out) console.log(line);
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log(`초보자 안내 화면 ${dir} 에 7장, 오류 0건`);
