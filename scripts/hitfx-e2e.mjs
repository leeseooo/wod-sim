// STEP 24: 판정 손맛(카메라, 히트스톱, 바 출렁임, 가장자리 색, 패드 진동)을 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 진짜 패드 없이 navigator.getGamepads 를 가짜 패드로 바꿔 진동 요청을 기록한다.
// 사용: node scripts/hitfx-e2e.mjs [url] [--shots]   기본 http://127.0.0.1:5173/index.html
//  1) 실제 판에서 효과 사건이 나온다: 정확 봇이면 완벽, 락아웃, 바 닿음(버피와 로잉은 렙 세기) / 안 누르면 놓침 / 연타면 이름
//  2) 움직임 그대로: 완벽은 앞으로 밀기와 초록 색, 놓침은 좌우 흔들림과 빨간 색, 락아웃은 아래로 꾹과 바 출렁임과 흰 색.
//     느려짐(히트스톱)은 완벽과 락아웃에만 있고, 데드리프트 그림이 느려진 만큼 늦는다. 효과가 끝나면 다 0 으로 돌아온다
//  3) 움직임 줄이기: 세 순간 모두 카메라와 바 움직임이 0 이고, 색과 느려짐은 남아 셋을 구별할 수 있다. 다시 끄면 흔들림이 돌아온다
//  4) 패드 진동: 패드로 하고 있고 진동이 켜져 있을 때만 간다. 진동을 끄거나 키보드로 바꾸면 안 간다. 움직임 줄이기와는 따로다
//  5) 진동 설정: 도움말의 6 으로 끄고 켠다. 끄면 "rumble":false 가 저장되고, 다시 켜면 그 키가 사라진다(옛 저장과 같은 글)
//  --shots 이면 docs/assets/step24 에 세 순간과 줄인 화면, 도움말을 남긴다(local/ 데이터가 없는 서버에서 찍는다).
// 손맛 자체는 사람이 판단한다. 이 스크립트는 연출이 걸리고, 구별되고, 꺼지는지만 본다.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { skipCreator } from './skip-creator.mjs';

const args = process.argv.slice(2);
const url = args.find((a) => !a.startsWith('--')) ?? 'http://127.0.0.1:5173/index.html';
const SHOTS = args.includes('--shots');
const SHOT_DIR = 'docs/assets/step24';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle'],
});
const errors = [];
const results = [];
const ok = (name, detail) => results.push(`PASS ${name}: ${detail}`);

// 가짜 표준 패드. 버튼은 아무것도 안 눌려 있고, 진동 요청만 window.__rumbleLog 에 적는다.
function fakePad() {
  window.__rumbleLog = [];
  const pad = {
    id: 'hitfx-e2e (STANDARD GAMEPAD)',
    index: 0,
    connected: true,
    mapping: 'standard',
    timestamp: 1,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    axes: [0, 0, 0, 0],
    vibrationActuator: {
      type: 'dual-rumble',
      playEffect(type, params) {
        window.__rumbleLog.push({ type, ...params });
        return Promise.resolve('complete');
      },
    },
  };
  Object.defineProperty(navigator, 'getGamepads', {
    value: () => [pad, null, null, null],
    configurable: true,
  });
}

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
    errors.push(`console.error: ${m.text()}`);
});
await skipCreator(page);
await page.addInitScript(fakePad);
await page.goto(url);
await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
await page.waitForTimeout(1200);

const hook = (fn, arg) => page.evaluate(fn, arg);
const setReduced = (v) => hook((r) => window.__wodSim.setSettings({ reduceMotion: r }), v);
const rumbleLog = () => hook(() => window.__rumbleLog.map((e) => ({ ...e })));
const savedSettings = () => hook(() => localStorage.getItem('wod-sim.settings'));

await hook(() => window.__wodSim.goto('gym'));
await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
await hook(() => window.__wodSim.setManual(true)); // 시간은 훅으로만 간다(프레임마다 같은 값을 보려고)

// 1) 실제 판에서 효과 사건이 나온다
{
  const seen = await hook(async () => {
    const h = window.__wodSim;
    const out = {};
    const uniq = () => [...new Set(h.fx({ clear: true }).recent)];
    for (const ex of ['deadlift', 'burpee', 'rowing']) {
      h.practice(ex);
      h.fx({ clear: true });
      await h.botAdvance('pace', 5);
      out[`${ex}.pace`] = uniq();
      h.practice(ex);
      h.fx({ clear: true });
      h.advance(6);
      out[`${ex}.idle`] = uniq();
      h.practice(ex);
      h.fx({ clear: true });
      await h.botAdvance('spam', 3);
      out[`${ex}.spam`] = uniq();
    }
    return out;
  });
  const has = (key, names) =>
    names.forEach((n) => assert.ok(seen[key].includes(n), `${key} 에 ${n} 이 없다: ${seen[key]}`));
  has('deadlift.pace', ['beat.perfect', 'rep.lockout', 'bar.touch']);
  has('burpee.pace', ['beat.perfect', 'rep.count']);
  has('rowing.pace', ['beat.perfect', 'rep.count']);
  for (const ex of ['deadlift', 'burpee', 'rowing']) {
    has(`${ex}.idle`, ['beat.miss']);
    has(`${ex}.spam`, ['beat.early']);
    assert.ok(!seen[`${ex}.idle`].includes('beat.perfect'), `${ex} 안 눌렀는데 완벽`);
  }
  assert.ok(!seen['burpee.pace'].includes('rep.lockout'), '버피에 락아웃');
  ok(
    '1 실제 판',
    `데드리프트 정확 ${seen['deadlift.pace'].join(', ')} / 안 누름 ${seen['deadlift.idle'].join(', ')} / 연타 ${seen['deadlift.spam'].join(', ')}, 버피와 로잉은 rep.count`,
  );
}

// 한 순간을 걸고 연출 시계만 프레임마다 돌리며 그린 값을 모은다(코어는 멈춘 채라 다른 사건이 끼지 않는다)
async function capture(name, frames = 36) {
  return hook(
    ({ name, frames }) => {
      const h = window.__wodSim;
      const node = document.getElementById('feel-tint');
      h.fxStep(1); // 앞서 건 효과가 다 끝나게
      h.fx({ clear: true });
      h.fxFire(name);
      const out = [];
      for (let i = 0; i < frames; i += 1) {
        h.fxStep(1 / 60);
        const f = h.fx();
        out.push({
          cam: f.drawn.cam,
          bar: f.drawn.bar,
          slow: f.drawn.slow,
          delay: f.drawn.delay,
          tint: f.drawn.tint?.kind ?? null,
          applied: f.applied,
          opacity: Number(node.style.opacity || 0),
          kind: node.dataset.kind ?? null,
        });
      }
      return { frames: out, recent: h.fx({ clear: true }).recent };
    },
    { name, frames },
  );
}

const stat = (frames) => {
  const max = (f) => Math.max(...frames.map(f));
  const min = (f) => Math.min(...frames.map(f));
  return {
    sideMax: max((x) => Math.hypot(x.cam[0], x.cam[1])),
    rightMin: min((x) => x.cam[0]),
    rightMax: max((x) => x.cam[0]),
    upMin: min((x) => x.cam[1]),
    fwdMax: max((x) => x.cam[2]),
    fwdMin: min((x) => x.cam[2]),
    barMin: min((x) => x.bar),
    barMax: max((x) => x.bar),
    applied: max((x) => x.applied),
    // 그림이 늦어진 시간(ms). 느려짐(0~1)을 프레임마다 더한 넓이다. 효과표의 hold 와 거의 같아야 한다.
    slowMs: Math.round((frames.reduce((a, x) => a + x.slow, 0) * 1000) / 60),
    tints: [...new Set(frames.map((x) => x.tint).filter(Boolean))],
    opacity: max((x) => x.opacity),
    domKinds: [...new Set(frames.filter((x) => x.opacity > 0).map((x) => x.kind))],
    last: frames.at(-1),
  };
};
const fmt = (n) => n.toFixed(3);

// 데드리프트 대기 자세에서 본다(바가 보이고, 판이 돌지 않아 다른 사건이 없다)
await hook(() => {
  const h = window.__wodSim;
  h.restart();
  h.setManual(true);
});

async function moments() {
  const out = {};
  for (const name of ['beat.perfect', 'beat.miss', 'rep.lockout']) {
    const r = await capture(name);
    assert.deepEqual(r.recent, [name], `${name} 말고 다른 사건이 끼었다: ${r.recent}`);
    out[name] = stat(r.frames);
  }
  return out;
}

// 끝나면 모두 0 으로 돌아온다
function assertSettled(name, s) {
  const l = s.last;
  assert.deepEqual(l.cam, [0, 0, 0], `${name} 끝 카메라 ${l.cam}`);
  assert.equal(l.bar, 0, `${name} 끝 바`);
  assert.equal(l.slow, 0, `${name} 끝 느려짐`);
  assert.equal(l.delay, 0, `${name} 끝 그림 늦어짐`);
  assert.equal(l.tint, null, `${name} 끝 색`);
  assert.equal(l.applied, 0, `${name} 끝 카메라 이동`);
  assert.equal(l.opacity, 0, `${name} 끝 화면 색 불투명도`);
}

// 2) 움직임 그대로
{
  await setReduced(false);
  const m = await moments();
  const p = m['beat.perfect'];
  const x = m['beat.miss'];
  const l = m['rep.lockout'];
  // 완벽: 앞으로만 민다. 초록 색, 짧은 느려짐(약 50ms)
  assert.ok(p.fwdMax > 0.05, `완벽 앞 ${p.fwdMax}`);
  assert.equal(p.sideMax, 0, `완벽에 옆 흔들림 ${p.sideMax}`);
  assert.equal(p.barMax - p.barMin, 0, '완벽에 바 출렁임');
  assert.deepEqual(p.tints, ['perfect']);
  assert.ok(p.slowMs >= 40 && p.slowMs <= 60, `완벽 느려짐 ${p.slowMs}ms`);
  // 놓침: 좌우로 흔들린다(양쪽). 앞뒤와 바는 없다. 빨간 색, 느려짐 없음
  assert.ok(x.rightMax > 0.01 && x.rightMin < -0.01, `놓침 좌우 ${x.rightMin}~${x.rightMax}`);
  assert.equal(x.fwdMax, 0, '놓침에 앞 밀기');
  assert.equal(x.barMax - x.barMin, 0, '놓침에 바 출렁임');
  assert.deepEqual(x.tints, ['miss']);
  assert.equal(x.slowMs, 0, '놓침에 느려짐');
  // 락아웃: 아래로 꾹, 바가 위아래로 출렁인다. 흰 색, 완벽보다 긴 느려짐(약 70ms)
  assert.ok(l.upMin < -0.01, `락아웃 아래 ${l.upMin}`);
  assert.equal(l.fwdMax, 0, '락아웃에 앞 밀기');
  assert.ok(l.barMax > 0.004 && l.barMin < -0.004, `락아웃 바 ${l.barMin}~${l.barMax}`);
  assert.deepEqual(l.tints, ['lockout']);
  assert.ok(l.slowMs >= p.slowMs + 10, `락아웃 느려짐 ${l.slowMs}ms, 완벽 ${p.slowMs}ms`);
  for (const [name, s] of Object.entries(m)) {
    assert.ok(s.applied > 0.005, `${name} 카메라가 실제로 안 움직였다 ${s.applied}`);
    assert.ok(s.opacity > 0.2, `${name} 화면 색이 안 보인다 ${s.opacity}`);
    assert.deepEqual(s.domKinds, s.tints, `${name} 화면 색 종류 ${s.domKinds}`);
    assertSettled(name, s);
  }
  ok(
    '2 움직임 그대로',
    `완벽 앞 ${fmt(p.fwdMax)} m 느려짐 ${p.slowMs}ms / 놓침 좌우 ±${fmt(x.rightMax)} m / 락아웃 아래 ${fmt(-l.upMin)} m, 바 ±${fmt(l.barMax)} m, 느려짐 ${l.slowMs}ms / 색 셋이 다르고 끝나면 0`,
  );
}

// 히트스톱: 데드리프트를 정확 봇으로 하면 그림이 잠깐 늦었다가 스르륵 따라잡는다(코어는 그대로).
// 실제 게임처럼 한 프레임(1/60 초)마다 돌리고 그린다.
async function hitStop() {
  return hook(async () => {
    const h = window.__wodSim;
    h.practice('deadlift');
    h.fx({ clear: true });
    let most = 0;
    let caught = 0; // 늦었다가 다시 0 으로 따라잡은 횟수
    let prev = 0;
    const names = [];
    for (let i = 0; i < 300; i += 1) {
      await h.botAdvance('pace', 1 / 60);
      const f = h.fx({ clear: true });
      const d = f.drawn.delay;
      most = Math.max(most, d);
      if (prev > 0 && d === 0) caught += 1;
      prev = d;
      names.push(...f.recent);
    }
    const count = (n) => names.filter((x) => x === n).length;
    return { most, caught, perfect: count('beat.perfect'), lockout: count('rep.lockout') };
  });
}
{
  const r = await hitStop();
  // 늦어짐은 쌓이지 않는다: 가장 긴 효과(락아웃 0.07초)를 넘지 않고, 늦었다가 0 으로 따라잡기를 되풀이한다
  assert.ok(r.perfect > 0 && r.lockout > 0, `완벽 ${r.perfect}, 락아웃 ${r.lockout}`);
  assert.ok(r.most > 0.04 && r.most <= 0.07 + 1e-9, `가장 늦은 때 ${r.most}`);
  assert.ok(r.caught >= 2, `따라잡은 횟수 ${r.caught}`);
  ok(
    '2b 히트스톱',
    `정확 봇 5초(완벽 ${r.perfect}, 락아웃 ${r.lockout})에 데드리프트 그림이 가장 늦을 때 ${fmt(r.most)} 초, 따라잡기 ${r.caught}번`,
  );
}

if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });
// 정한 순간에 멈춰 찍는다(연출 시계만 간다)
async function shotAt(file, name, at) {
  await hook(
    ({ name, at }) => {
      const h = window.__wodSim;
      h.fxStep(1);
      h.fx({ clear: true });
      if (name) h.fxFire(name);
      h.fxStep(at);
    },
    { name, at },
  );
  await page.screenshot({ path: `${SHOT_DIR}/${file}` });
}
// 순간마다 색이 짙고 움직임이 큰 때
const PEAK = { 'beat.perfect': 0.045, 'beat.miss': 0.03, 'rep.lockout': 0.03 };
const SHOT_NAME = { 'beat.perfect': 'perfect', 'beat.miss': 'miss', 'rep.lockout': 'lockout' };
async function shots(suffix) {
  // 연습 데드리프트에서 바를 거의 다 든 순간에 코어를 멈추고 찍는다(시작 카드가 선수를 가리지 않게)
  await hook(async () => {
    const h = window.__wodSim;
    h.practice('deadlift');
    h.setManual(true);
    for (let i = 0; i < 600 && h.state().progress < 0.85; i += 1) await h.botAdvance('pace', 1 / 60);
  });
  await page.waitForTimeout(1500); // 그림이 멈춘 자세를 다 따라잡고 판정 글자가 사라지게(둘 다 실제 시계로 간다)
  if (suffix === '') await shotAt('none.png', null, 0.5);
  for (const [name, at] of Object.entries(PEAK)) await shotAt(`${SHOT_NAME[name]}${suffix}.png`, name, at);
  await hook(() => window.__wodSim.fxStep(1));
}
if (SHOTS) await shots('');

// 3) 움직임 줄이기: 카메라와 바는 0, 색과 느려짐은 남는다
{
  await setReduced(true);
  assert.equal((await hook(() => window.__wodSim.settings())).reduced, true);
  await hook(() => {
    const h = window.__wodSim;
    h.restart();
    h.setManual(true);
  });
  const m = await moments();
  for (const [name, s] of Object.entries(m)) {
    assert.equal(s.sideMax, 0, `${name} 줄였는데 옆 ${s.sideMax}`);
    assert.equal(s.fwdMax, 0, `${name} 줄였는데 앞 ${s.fwdMax}`);
    assert.equal(s.fwdMin, 0, `${name} 줄였는데 뒤 ${s.fwdMin}`);
    assert.equal(s.upMin, 0, `${name} 줄였는데 아래`);
    assert.equal(s.barMax - s.barMin, 0, `${name} 줄였는데 바`);
    assert.equal(s.applied, 0, `${name} 줄였는데 카메라가 움직였다`);
    assert.ok(s.opacity > 0.2, `${name} 줄이면 색도 사라졌다`);
    assertSettled(name, s);
  }
  assert.deepEqual(
    Object.values(m).map((s) => s.tints[0]),
    ['perfect', 'miss', 'lockout'],
    '줄여도 세 순간 색이 달라야 한다',
  );
  assert.ok(m['beat.perfect'].slowMs >= 40, '줄여도 완벽 느려짐은 남는다');
  assert.ok(m['rep.lockout'].slowMs >= m['beat.perfect'].slowMs + 10, '줄여도 락아웃 느려짐이 더 길다');
  assert.equal(m['beat.miss'].slowMs, 0);
  const r = await hitStop();
  assert.ok(r.most > 0.04, `줄여도 히트스톱은 남는다 ${r.most}`);
  if (SHOTS) await shots('-reduced');
  // 다시 끄면 흔들림이 돌아온다
  await setReduced(false);
  await hook(() => {
    const h = window.__wodSim;
    h.restart();
    h.setManual(true);
  });
  const back = stat((await capture('beat.miss')).frames);
  assert.ok(back.rightMax > 0.01, `다시 켰는데 흔들림이 없다 ${back.rightMax}`);
  ok(
    '3 움직임 줄이기',
    `세 순간 모두 카메라 0, 바 0. 색(perfect, miss, lockout)과 느려짐(${m['beat.perfect'].slowMs}, ${m['rep.lockout'].slowMs}ms)은 남는다. 끄면 흔들림 ±${fmt(back.rightMax)} m 로 돌아온다`,
  );
}

// 4) 패드 진동
{
  // 처음은 키보드 표기다(패드를 안 썼다): 진동하지 않는다
  await hook(() => window.__wodSim.fxFire('rep.lockout'));
  assert.equal((await rumbleLog()).length, 0, '패드를 안 썼는데 진동했다');
  // 집에서 스틱을 한 번 밀어 패드로 바꾼다(박스로 돌아와도 패드 표기가 남는다)
  await hook(() => window.__wodSim.goto('home'));
  const snap = (lx) => ({
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    axes: [lx, 0, 0, 0],
  });
  await hook((s) => window.__wodSim.gamepadInject(s), snap(1));
  await page.waitForTimeout(200);
  await hook((s) => window.__wodSim.gamepadInject(s), snap(0));
  await page.waitForTimeout(100);
  await hook(() => window.__wodSim.gamepadClear());
  await hook(() => {
    const h = window.__wodSim;
    h.goto('gym');
    h.setManual(true);
  });
  const fire = async (name) => {
    const before = (await rumbleLog()).length;
    await hook((n) => window.__wodSim.fxFire(n), name);
    return (await rumbleLog()).slice(before);
  };
  const lock = await fire('rep.lockout');
  assert.deepEqual(lock, [
    { type: 'dual-rumble', startDelay: 0, duration: 90, strongMagnitude: 0.55, weakMagnitude: 0.3 },
  ]);
  const miss = await fire('beat.miss');
  assert.equal(miss[0]?.duration, 140);
  const perfect = await fire('beat.perfect');
  assert.equal(perfect[0]?.strongMagnitude, 0, '완벽은 약한 모터만');
  assert.ok(perfect[0]?.weakMagnitude > 0);
  assert.equal((await fire('wod.end')).length, 0, '판 끝은 진동 없음');
  // 움직임 줄이기와는 따로다
  await setReduced(true);
  assert.equal((await fire('rep.lockout')).length, 1, '움직임 줄이기가 진동까지 껐다');
  await setReduced(false);
  // 실제 판: 정확 봇으로 데드리프트를 하면 완벽과 락아웃마다 떤다
  const before = (await rumbleLog()).length;
  await hook(async () => {
    const h = window.__wodSim;
    h.practice('deadlift');
    await h.botAdvance('pace', 4);
  });
  const run = (await rumbleLog()).slice(before);
  assert.ok(run.some((e) => e.strongMagnitude === 0.55), '실제 판 락아웃 진동이 없다');
  assert.ok(run.some((e) => e.strongMagnitude === 0 && e.weakMagnitude === 0.35), '실제 판 완벽 진동이 없다');
  // 진동 끄기
  await hook(() => window.__wodSim.setSettings({ rumble: false }));
  assert.equal((await fire('rep.lockout')).length, 0, '진동을 껐는데 떨었다');
  await hook(() => window.__wodSim.setSettings({ rumble: true }));
  assert.equal((await fire('rep.lockout')).length, 1, '진동을 켰는데 안 떤다');
  // 키보드로 바꾸면 안 떤다(포인터를 누르면 키보드 표기로)
  await hook(() => window.dispatchEvent(new PointerEvent('pointerdown')));
  assert.equal((await fire('rep.lockout')).length, 0, '키보드로 바꿨는데 떨었다');
  ok(
    '4 패드 진동',
    `패드일 때만 떤다(락아웃 90 ms 강 0.55, 놓침 140 ms, 완벽은 약한 모터만). 실제 판 ${run.length}번. 진동 끔, 키보드면 0번. 움직임 줄이기와 따로`,
  );
}

// 5) 진동 설정: 도움말의 6, 저장
{
  // 처음부터 저장에 rumble 키가 없다(새 설정 기본값은 쓰지 않는다)
  await hook(() => window.__wodSim.setSettings({ rumble: true }));
  assert.ok(!(await savedSettings() ?? '').includes('rumble'), `켬인데 저장에 rumble: ${await savedSettings()}`);
  await hook(() => window.__wodSim.openHelp());
  await page.waitForTimeout(150);
  const line = () => page.locator('[data-setting="rumble"]').innerText();
  assert.match(await line(), /패드 진동: 켬/);
  await page.keyboard.press('Digit6');
  await page.waitForTimeout(100);
  assert.match(await line(), /패드 진동: 끔/);
  assert.equal((await hook(() => window.__wodSim.settings())).rumble, false);
  assert.ok((await savedSettings()).includes('"rumble":false'), `끔이 저장 안 됐다: ${await savedSettings()}`);
  if (SHOTS) await page.screenshot({ path: `${SHOT_DIR}/help-rumble.png` });
  await page.keyboard.press('Digit6');
  await page.waitForTimeout(100);
  assert.match(await line(), /패드 진동: 켬/);
  assert.ok(!(await savedSettings() ?? '').includes('rumble'), `다시 켰는데 rumble 키가 남았다: ${await savedSettings()}`);
  await hook(() => window.__wodSim.closeHelp());
  ok('5 진동 설정', '도움말 6 으로 끔과 켬. 끄면 "rumble":false 저장, 켜면 키가 사라진다');
}

await ctx.close();
await browser.close();
for (const r of results) console.log(r);
if (SHOTS) console.log(`스크린샷: ${SHOT_DIR}/`);
assert.deepEqual(errors, [], errors.join('\n'));
console.log(`오류 0건. 손맛(세기, 길이, 질리는지)은 사람이 판단한다.`);
