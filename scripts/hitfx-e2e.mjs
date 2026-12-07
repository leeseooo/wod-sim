// STEP 24: 판정 손맛(카메라, 히트스톱, 바 출렁임, 가장자리 색, 패드 진동)을 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 진짜 패드 없이 navigator.getGamepads 를 가짜 패드로 바꿔 진동 요청을 기록한다.
// 사용: node scripts/hitfx-e2e.mjs [url] [--shots]   기본 http://127.0.0.1:5173/index.html
//  1) 실제 판에서 효과 사건이 나온다: 정확 봇이면 완벽, 락아웃, 바 닿음(버피와 로잉은 렙 세기) / 안 누르면 놓침 / 연타면 이름
//  2) 움직임 그대로: 완벽은 앞으로 밀기와 초록 색, 놓침은 좌우 흔들림과 빨간 색, 락아웃은 아래로 꾹과 바 출렁임과 흰 색.
//     느려짐(히트스톱)은 완벽과 락아웃에만 있고, 데드리프트 그림이 느려진 만큼 늦는다. 효과가 끝나면 다 0 으로 돌아온다
//  3) 움직임 줄이기: 세 순간 모두 카메라와 바 움직임이 0 이고, 색과 느려짐은 남아 셋을 구별할 수 있다. 다시 끄면 흔들림이 돌아온다
//  4) 패드 진동: 패드로 하고 있고 진동이 켜져 있을 때만 간다. 진동을 끄거나 키보드로 바꾸면 안 간다. 움직임 줄이기와는 따로다
//  5) 진동 설정: 도움말의 6 으로 끄고 켠다. 끄면 "rumble":false 가 저장되고, 다시 켜면 그 키가 사라진다(옛 저장과 같은 글)
//  STEP 24-1: 연출이 판과 운동을 넘어 남지 않는다([플레이] 는 봇이나 키로 실제 판을 돌린 것, [훅] 은 개발 훅으로 순간을 만든 것)
//  6) [플레이] R 두 번으로 다시 하면 걸려 있던 연출과 데드리프트 그림의 자취가 비고, 다음 판에서 다시 걸린다
//  7) [플레이] 연습 운동을 키로 바꾸면 비운다 / [훅] 판 안에서 운동만 바뀌면 카메라와 색은 이어지고 멈춤은 넘어가지 않는다
//  8) [플레이] 판이 끝나도 마지막 효과는 끊기지 않고 잦아든다. W 로 WOD 를 바꾸면 비운다
//  9) [플레이] 배속 1, 5, 10, 30: 연출 시계는 실제 시간으로 가고, 로잉에서 데드리프트로 넘어갈 때 로잉의 멈춤이 넘어가지 않는다
// 10) [훅] 효과를 마구 걸어도 점수, 판정, 체력, 지갑이 같다
// 11) [훅] 효과 도중에 움직임 줄이기를 켜고 끈다
// 12) [플레이] 긴 프레임과 탭 복귀(페이지를 얼렸다 푼다): 효과가 쌓이거나 터지지 않는다
// 13) [플레이] 남녀 데드리프트: 히트스톱과 바 출렁임 중에도 손이 바를 떠나지 않는다
// 14) [플레이] 새 운동(STEP 25): 검증 WOD mix2 의 운동 전환(월볼, 스러스터, 스키에르그)에서 앞 운동의 멈춤이 다음 운동 그림에 새지 않는다
//  (4 에 패드 연결이 끊긴 경우도 있다)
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
  // window.__padGone 이면 패드를 뽑은 것처럼 빈 자리만 돌려준다
  Object.defineProperty(navigator, 'getGamepads', {
    value: () => (window.__padGone ? [null, null, null, null] : [pad, null, null, null]),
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
    for (let i = 0; i < 600 && h.state().progress < 0.85; i += 1)
      await h.botAdvance('pace', 1 / 60);
  });
  await page.waitForTimeout(1500); // 그림이 멈춘 자세를 다 따라잡고 판정 글자가 사라지게(둘 다 실제 시계로 간다)
  if (suffix === '') await shotAt('none.png', null, 0.5);
  for (const [name, at] of Object.entries(PEAK))
    await shotAt(`${SHOT_NAME[name]}${suffix}.png`, name, at);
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
  assert.ok(
    m['rep.lockout'].slowMs >= m['beat.perfect'].slowMs + 10,
    '줄여도 락아웃 느려짐이 더 길다',
  );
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
  assert.ok(
    run.some((e) => e.strongMagnitude === 0.55),
    '실제 판 락아웃 진동이 없다',
  );
  assert.ok(
    run.some((e) => e.strongMagnitude === 0 && e.weakMagnitude === 0.35),
    '실제 판 완벽 진동이 없다',
  );
  // 진동 끄기
  await hook(() => window.__wodSim.setSettings({ rumble: false }));
  assert.equal((await fire('rep.lockout')).length, 0, '진동을 껐는데 떨었다');
  await hook(() => window.__wodSim.setSettings({ rumble: true }));
  assert.equal((await fire('rep.lockout')).length, 1, '진동을 켰는데 안 떤다');
  // 효과 도중에 패드를 뽑으면 떨 곳이 없을 뿐 오류 없이 지나가고, 다시 꽂으면 떤다(STEP 24-1)
  await hook(() => window.__wodSim.fxFire('rep.lockout'));
  await hook(() => {
    window.__padGone = true;
  });
  const gone = [...(await fire('beat.miss')), ...(await fire('rep.lockout'))];
  await hook(() => window.__wodSim.fxStep(0.1));
  assert.equal(gone.length, 0, '패드를 뽑았는데 진동 요청이 갔다');
  await hook(() => {
    window.__padGone = false;
  });
  assert.equal((await fire('rep.lockout')).length, 1, '다시 꽂았는데 안 떤다');
  // 키보드로 바꾸면 안 떤다(포인터를 누르면 키보드 표기로)
  await hook(() => window.dispatchEvent(new PointerEvent('pointerdown')));
  assert.equal((await fire('rep.lockout')).length, 0, '키보드로 바꿨는데 떨었다');
  ok(
    '4 패드 진동',
    `패드일 때만 떤다(락아웃 90 ms 강 0.55, 놓침 140 ms, 완벽은 약한 모터만). 실제 판 ${run.length}번. 진동 끔, 패드 뽑음, 키보드면 0번. 움직임 줄이기와 따로`,
  );
}

// 5) 진동 설정: 도움말의 6, 저장
{
  // 처음부터 저장에 rumble 키가 없다(새 설정 기본값은 쓰지 않는다)
  await hook(() => window.__wodSim.setSettings({ rumble: true }));
  assert.ok(
    !((await savedSettings()) ?? '').includes('rumble'),
    `켬인데 저장에 rumble: ${await savedSettings()}`,
  );
  await hook(() => window.__wodSim.openHelp());
  await page.waitForTimeout(150);
  const line = () => page.locator('[data-setting="rumble"]').innerText();
  assert.match(await line(), /패드 진동: 켬/);
  await page.keyboard.press('Digit6');
  await page.waitForTimeout(100);
  assert.match(await line(), /패드 진동: 끔/);
  assert.equal((await hook(() => window.__wodSim.settings())).rumble, false);
  assert.ok(
    (await savedSettings()).includes('"rumble":false'),
    `끔이 저장 안 됐다: ${await savedSettings()}`,
  );
  if (SHOTS) await page.screenshot({ path: `${SHOT_DIR}/help-rumble.png` });
  await page.keyboard.press('Digit6');
  await page.waitForTimeout(100);
  assert.match(await line(), /패드 진동: 켬/);
  assert.ok(
    !((await savedSettings()) ?? '').includes('rumble'),
    `다시 켰는데 rumble 키가 남았다: ${await savedSettings()}`,
  );
  await hook(() => window.__wodSim.closeHelp());
  ok('5 진동 설정', '도움말 6 으로 끔과 켬. 끄면 "rumble":false 저장, 켜면 키가 사라진다');
}

// ───────── STEP 24-1: 연출이 판과 운동을 넘어 남지 않는다 ─────────
// 느려짐이 있는 효과(완벽, 락아웃)가 그림에 걸려 있을 수 있는 가장 긴 시간(락아웃 0.07*2 + 따라잡기 0.3 = 0.44초)
const HOLD_LIVE = 0.44;
const HOLDS = ['beat.perfect', 'rep.lockout'];
// 지금 그린 연출과 걸린 효과
const look = () =>
  hook(() => {
    const h = window.__wodSim;
    const f = h.fx();
    const w = h.wodState();
    const node = document.getElementById('feel-tint');
    return {
      ex: w.ex,
      phase: w.phase,
      trans: w.trans,
      feelT: f.feelT,
      liveAll: f.live.length,
      live: f.live.map((e) => ({ name: e.name, ex: e.ex, age: f.feelT - e.t0 })),
      delay: f.drawn.delay,
      slow: f.drawn.slow,
      cam: f.drawn.cam,
      bar: f.drawn.bar,
      tint: f.drawn.tint?.kind ?? null,
      opacity: Number(node.style.opacity || 0),
      applied: f.applied,
    };
  });
function assertClean(name, s) {
  assert.equal(s.liveAll, 0, `${name}: 지난 효과가 남았다 ${JSON.stringify(s.live)}`);
  assert.deepEqual(s.cam, [0, 0, 0], `${name}: 카메라 ${s.cam}`);
  assert.equal(s.bar, 0, `${name}: 바`);
  assert.equal(s.slow, 0, `${name}: 느려짐`);
  assert.equal(s.delay, 0, `${name}: 그림 늦어짐`);
  assert.equal(s.tint, null, `${name}: 색 ${s.tint}`);
  assert.equal(s.opacity, 0, `${name}: 화면 색 불투명도`);
  assert.equal(s.applied, 0, `${name}: 카메라 이동`);
}
const key = async (code) => {
  await page.keyboard.press(code);
  await page.waitForTimeout(30);
};
// 봇으로 한 프레임씩 돌리다 그 사건이 나오면 멈춘다(최대 frames)
const botUntil = (name, frames = 900) =>
  hook(
    async ({ name, frames }) => {
      const h = window.__wodSim;
      h.fx({ clear: true });
      for (let i = 0; i < frames; i += 1) {
        await h.botAdvance('pace', 1 / 60);
        if (h.fx().recent.includes(name)) return true;
      }
      return false;
    },
    { name, frames },
  );

// 6) [플레이] 다시 하기
{
  await hook(() => {
    const h = window.__wodSim;
    h.restart();
    h.setManual(true);
    h.setWod('amrap12');
    h.start();
  });
  assert.ok(await botUntil('rep.lockout'), '판에서 락아웃이 안 나왔다');
  await hook(() => window.__wodSim.fxStep(1 / 60)); // 막 걸린 효과는 0초라 아직 안 보인다. 한 프레임 보낸다
  const mid = await look();
  assert.ok(
    mid.live.some((e) => e.name === 'rep.lockout' && e.ex === 'deadlift'),
    '락아웃이 걸려 있지 않다',
  );
  assert.ok(mid.tint && mid.delay > 0, `락아웃 직후 색 ${mid.tint}, 늦어짐 ${mid.delay}`);
  // 기록이 걸린 판은 R 을 두 번 눌러야 다시 한다(STEP 23)
  await key('KeyR');
  assert.equal((await look()).phase, 'run', 'R 한 번에 판이 끝났다');
  await key('KeyR');
  const after = await look();
  assert.equal(after.phase, 'ready');
  assertClean('다시 하기', after);
  // 다음 판에서 효과가 다시 걸리고 데드리프트 그림이 다시 늦는다
  await hook(() => window.__wodSim.start());
  assert.ok(await botUntil('rep.lockout'), '다시 한 판에서 락아웃이 안 나왔다');
  await hook(() => window.__wodSim.fxStep(1 / 60));
  const again = await look();
  assert.ok(again.delay > 0 && again.tint, `다시 한 판 늦어짐 ${again.delay}, 색 ${again.tint}`);
  await hook(() => window.__wodSim.restart());
  ok(
    '6 다시 하기 [플레이]',
    `락아웃이 걸린 채 R 두 번: 효과 ${mid.liveAll}개 → 0, 다음 판에서 다시 걸린다`,
  );
}

// 7) 운동 바꾸기
{
  // [플레이] 연습 로잉(키 3)에서 완벽 직후 데드리프트(키 1)로
  await key('Digit3');
  assert.equal((await look()).ex, 'rowing');
  assert.ok(await botUntil('beat.perfect'), '로잉 연습에서 완벽이 안 나왔다');
  await hook(() => window.__wodSim.fxStep(1 / 60));
  const row = await look();
  assert.ok(
    row.live.some((e) => e.name === 'beat.perfect' && e.ex === 'rowing'),
    '로잉 완벽이 걸려 있지 않다',
  );
  await key('Digit1');
  const dl = await look();
  assert.equal(dl.ex, 'deadlift');
  assertClean('연습 운동 바꾸기', dl);
  // [훅] 판 안에서 운동만 바뀐다(새 판이 아니다): 화면 전체의 카메라와 색은 이어지고, 로잉의 멈춤은 데드리프트 그림에 안 걸린다
  const hookSwitch = await hook(() => {
    const h = window.__wodSim;
    h.setExercise('rowing');
    h.fxStep(1);
    h.fxFire('beat.perfect');
    h.fxStep(0.1); // 완벽은 hold 0.05초라 0.1초에 가장 늦다
    const onRow = h.fx().drawn;
    h.setExercise('deadlift');
    const out = [];
    for (let i = 0; i < 20; i += 1) {
      h.fxStep(1 / 60);
      const d = h.fx().drawn;
      out.push({
        delay: d.delay,
        slow: d.slow,
        cam: Math.hypot(...d.cam),
        tint: d.tint?.kind ?? null,
      });
    }
    // 데드리프트에서 난 완벽은 그대로 늦춘다
    h.fxStep(1);
    h.fxFire('beat.perfect');
    h.fxStep(0.1);
    const own = h.fx().drawn.delay;
    return { onRow: onRow.delay, out, own };
  });
  assert.ok(hookSwitch.onRow > 0.049, `로잉에서 로잉 완벽 늦어짐 ${hookSwitch.onRow}`);
  assert.ok(
    hookSwitch.out.every((x) => x.delay === 0 && x.slow === 0),
    '로잉 완벽이 데드리프트 그림을 늦췄다',
  );
  assert.ok(
    hookSwitch.out.some((x) => x.cam > 0),
    '운동이 바뀌자 카메라가 끊겼다',
  );
  assert.ok(
    hookSwitch.out.some((x) => x.tint === 'perfect'),
    '운동이 바뀌자 색이 끊겼다',
  );
  assert.ok(hookSwitch.own > 0.04, `데드리프트 완벽 늦어짐 ${hookSwitch.own}`);
  ok(
    '7 운동 바꾸기',
    `[플레이] 키 3→1: 로잉 완벽이 걸린 채 바꾸면 0. [훅] 판 안 전환: 카메라와 색은 이어지고 늦어짐은 0(데드리프트 자신의 완벽은 ${fmt(hookSwitch.own)}초)`,
  );
}

// 8) [플레이] 판 끝과 WOD 바꾸기
{
  await hook(() => {
    const h = window.__wodSim;
    h.restart();
    h.setManual(true);
    h.setWod('first1'); // 데드리프트 3, 버피 3, 로잉 50 m 한 바퀴
    h.start();
  });
  const end = await hook(async () => {
    const h = window.__wodSim;
    let n = 0;
    while (h.wodState().ex !== 'rowing' && n++ < 600) await h.botAdvance('pace', 0.25);
    h.fx({ clear: true });
    for (let i = 0; i < 3600 && h.wodState().phase !== 'done'; i += 1)
      await h.botAdvance('pace', 1 / 60);
    const f = h.fx();
    const fade = [];
    for (let k = 0; k <= 60; k += 1) {
      const s = h.fx({ at: f.feelT + k / 60 });
      fade.push({ cam: Math.hypot(...s.cam), tint: s.tint?.alpha ?? 0, delay: s.delay });
    }
    return {
      phase: h.wodState().phase,
      recent: f.recent,
      live: f.live.filter((e) => f.feelT - e.t0 < 0.5).map((e) => e.name),
      fade,
    };
  });
  assert.equal(end.phase, 'done', '판이 안 끝났다');
  assert.ok(end.recent.includes('wod.end'), `판 끝 사건이 없다 ${end.recent}`);
  assert.ok(end.live.length > 0, '판이 끝나자 마지막 효과가 바로 지워졌다');
  const moving = end.fade.slice(0, 6).some((x) => x.cam > 0 || x.tint > 0 || x.delay > 0);
  assert.ok(moving, '판이 끝난 직후 연출이 하나도 안 보인다');
  const tail = end.fade.at(-1);
  assert.deepEqual([tail.cam, tail.tint, tail.delay], [0, 0, 0], '판 끝 1초 뒤에도 연출이 남았다');
  // 끝난 판에서 실제로 1초를 보내면 그림도 0 으로 돌아온다
  await hook(() => window.__wodSim.advance(1));
  const settled = await look();
  assert.deepEqual(
    [settled.delay, settled.tint, settled.applied],
    [0, null, 0],
    '끝난 판의 연출이 잦아들지 않았다',
  );
  // W 로 WOD 를 바꾸면 비운다(끝난 판에 효과를 하나 걸어 둔 채로)
  await hook(() => window.__wodSim.fxFire('rep.lockout'));
  await key('KeyW');
  const w = await look();
  assert.equal(w.phase, 'ready', 'W 뒤 시작 대기가 아니다');
  assertClean('WOD 바꾸기', w);
  ok(
    '8 판 끝과 WOD 바꾸기 [플레이]',
    `끝난 순간 효과 ${end.live.length}개가 남아 1초 안에 잦아든다. W 로 바꾸면 비운다`,
  );
}

// 9) [플레이] 배속마다: 연출 시계는 실제 시간으로 가고, 로잉에서 데드리프트로 넘어갈 때 로잉의 멈춤이 안 넘어간다
{
  const rows = [];
  for (const scale of [1, 5, 10, 30]) {
    await hook((k) => {
      const h = window.__wodSim;
      h.restart();
      h.setManual(true);
      h.setWod('fortime3'); // 데드리프트 5, 버피 5, 로잉 100 m 세 바퀴
      h.setTimeScale(k);
      h.start();
    }, scale);
    const r = await hook(
      async ({ holds, holdLive }) => {
        const h = window.__wodSim;
        const w0 = h.wodState();
        const f0 = h.fx().feelT;
        let real = 0;
        let n = 0;
        while (h.wodState().ex !== 'rowing' && n++ < 600) {
          await h.botAdvance('pace', 0.25);
          real += 0.25;
        }
        let prev = 'rowing';
        let after = -1; // 데드리프트로 넘어간 뒤 프레임 수
        let carried = 0; // 넘어갈 때 걸려 있던 로잉의 멈춤 효과 수
        let leak = 0; // 데드리프트 그림이 데드리프트 효과 없이 늦은 프레임
        let most = 0;
        for (let i = 0; i < 3600 && after < 40; i += 1) {
          await h.botAdvance('pace', 1 / 60);
          real += 1 / 60;
          const w = h.wodState();
          if (w.phase !== 'run') break;
          const f = h.fx();
          const hot = f.live.filter((e) => holds.includes(e.name) && f.feelT - e.t0 < holdLive);
          if (w.ex === 'deadlift' && prev !== 'deadlift') {
            after = 0;
            carried = hot.filter((e) => e.ex !== 'deadlift').length;
          }
          if (after >= 0 && w.ex === 'deadlift') {
            after += 1;
            if (f.drawn.delay > 0 && !hot.some((e) => e.ex === 'deadlift')) leak += 1;
          }
          most = Math.max(most, f.drawn.delay);
          prev = w.ex;
        }
        const w1 = h.wodState();
        return {
          switched: after > 0,
          carried,
          leak,
          most,
          real,
          feel: h.fx().feelT - f0,
          game: w1.t - w0.t,
          scale: w1.scale,
        };
      },
      { holds: HOLDS, holdLive: HOLD_LIVE },
    );
    assert.equal(r.scale, scale, `배속이 ${r.scale}`);
    assert.ok(r.switched, `x${scale} 로잉에서 데드리프트로 안 넘어갔다`);
    assert.equal(
      r.leak,
      0,
      `x${scale} 다른 운동의 멈춤이 데드리프트 그림을 ${r.leak} 프레임 늦췄다`,
    );
    assert.ok(
      Math.abs(r.feel - r.real) < 1e-6,
      `x${scale} 연출 시계 ${r.feel}초, 실제 ${r.real}초`,
    );
    assert.ok(
      Math.abs(r.game - r.real * scale) < 0.05 * r.real * scale,
      `x${scale} 게임 시계 ${r.game}초, 실제 ${r.real}초`,
    );
    assert.ok(r.most > 0.04 && r.most <= 0.07 + 1e-9, `x${scale} 가장 늦은 때 ${r.most}`);
    // 30배는 운동 사이 전환이 두 프레임뿐이라 로잉 마지막 완벽이 걸린 채 데드리프트로 넘어간다(고치기 전 재현 조건).
    // 걸린 것이 없으면 leak 0 이 아무것도 증명하지 못하니 실패로 본다.
    if (scale === 30)
      assert.ok(r.carried >= 1, `x30 에서 넘어갈 때 걸린 로잉 멈춤이 없다(${r.carried})`);
    rows.push(
      `x${scale} 실제 ${r.real.toFixed(1)}초 게임 ${r.game.toFixed(0)}초 연출 ${r.feel.toFixed(1)}초, 넘어갈 때 로잉 멈춤 ${r.carried}개 → 데드리프트 그림 0`,
    );
  }
  await hook(() => {
    const h = window.__wodSim;
    h.restart();
    h.setTimeScale(1);
  });
  ok('9 배속과 운동 전환 [플레이]', rows.join(' / '));
}

// 10) [훅] 효과는 점수, 판정, 체력, 지갑을 건드리지 않는다: 같은 봇으로 두 번, 한 번은 프레임마다 효과를 마구 건다
{
  const run = (storm) =>
    hook(async (storm) => {
      const h = window.__wodSim;
      h.restart();
      h.setManual(true);
      h.setWod('fortime3');
      h.start();
      const wallet = JSON.stringify(h.wallet());
      for (let i = 0; i < 1200; i += 1) {
        await h.botAdvance('pace', 1 / 60);
        if (storm)
          for (const n of ['rep.lockout', 'beat.miss', 'beat.perfect', 'bar.touch']) h.fxFire(n);
      }
      const w = h.wodState();
      return {
        core: {
          ex: w.ex,
          t: w.t,
          points: w.points,
          round: w.round,
          reps: w.reps,
          rowM: w.rowM,
          noRep: w.noRep,
          W: w.W,
          depleted: w.depleted,
          totals: w.cmd.totals,
          stats: w.cmd.stats,
          combo: w.cmd.combo,
          state: h.state(),
        },
        walletSame: JSON.stringify(h.wallet()) === wallet,
      };
    }, storm);
  const calm = await run(false);
  const storm = await run(true);
  assert.deepEqual(storm.core, calm.core, '효과를 걸자 코어 값이 달라졌다');
  assert.ok(calm.walletSame && storm.walletSame, '판 도중에 지갑이 바뀌었다');
  await hook(() => window.__wodSim.restart());
  ok(
    '10 코어와 따로 [훅]',
    `20초 판을 효과 없이와 프레임마다 4개씩 걸고 두 번: 점수 ${calm.core.points}, 렙, 체력 W ${Math.round(calm.core.W)}, 판정 수가 같다`,
  );
}

// 11) [훅] 효과 도중에 움직임 줄이기를 켜고 끈다
{
  const r = await hook(() => {
    const h = window.__wodSim;
    h.practice('deadlift');
    h.setSettings({ reduceMotion: false });
    h.fxStep(1);
    h.fxFire('rep.lockout');
    const take = () => {
      h.fxStep(1 / 60);
      const d = h.fx().drawn;
      return { cam: Math.hypot(...d.cam), bar: d.bar, tint: d.tint?.kind ?? null, delay: d.delay };
    };
    const seq = [];
    for (let i = 0; i < 6; i += 1) seq.push({ reduced: false, ...take() });
    h.setSettings({ reduceMotion: true });
    for (let i = 0; i < 4; i += 1) seq.push({ reduced: true, ...take() });
    h.setSettings({ reduceMotion: false });
    for (let i = 0; i < 4; i += 1) seq.push({ reduced: false, ...take() });
    return seq;
  });
  const on = r.filter((x) => x.reduced);
  assert.ok(
    r.slice(0, 6).some((x) => x.cam > 0),
    '줄이기 전에 카메라가 안 움직였다',
  );
  assert.ok(
    on.every((x) => x.cam === 0 && x.bar === 0),
    '도중에 줄였는데 카메라나 바가 움직였다',
  );
  assert.ok(
    on.every((x) => x.tint === 'lockout' && x.delay > 0),
    '줄여도 색과 늦어짐은 남아야 한다',
  );
  assert.ok(
    r.slice(-4).some((x) => x.cam > 0),
    '도중에 다시 켰는데 카메라가 안 돌아왔다',
  );
  ok(
    '11 도중에 움직임 줄이기 [훅]',
    '락아웃 도중 켜면 바로 카메라와 바 0(색과 늦어짐은 남음), 끄면 남은 효과가 다시 움직인다',
  );
}

// 12) [플레이] 긴 프레임과 탭 복귀: 실제 프레임(rAF)으로 판을 돌리다 메인 스레드를 막거나 페이지를 얼린다
{
  const cdp = await ctx.newCDPSession(page);
  await hook(() => {
    const h = window.__wodSim;
    h.restart();
    h.setWod('amrap12');
    h.setManual(false);
  });
  await page.waitForTimeout(300);
  await key('Space'); // 판 시작(스페이스를 누르고 있지 않으니 박을 놓쳐 실패 효과가 난다)
  await page.waitForTimeout(1500);
  const check = async (name) => {
    const r = await hook(() => {
      const h = window.__wodSim;
      const f = h.fx();
      return {
        real: h.wodState().real,
        feelT: f.feelT,
        phase: h.wodState().phase,
        d: f.drawn,
        liveAll: f.live.length,
      };
    });
    const nums = [...r.d.cam, r.d.bar, r.d.delay, r.d.slow, r.real, r.feelT];
    assert.ok(nums.every(Number.isFinite), `${name}: 숫자가 아니다 ${nums}`);
    assert.ok(r.d.delay <= 0.07 + 1e-9, `${name}: 늦어짐이 쌓였다 ${r.d.delay}`);
    assert.ok(
      Math.hypot(r.d.cam[0], r.d.cam[1]) <= 0.04 + 1e-9 && Math.abs(r.d.cam[2]) <= 0.15 + 1e-9,
      `${name}: 카메라 ${r.d.cam}`,
    );
    assert.ok(r.liveAll <= 16, `${name}: 효과 ${r.liveAll}개`);
    return r;
  };
  const a = await check('시작');
  // 긴 프레임: 메인 스레드를 1.2초 막는다
  await hook(() => {
    const end = performance.now() + 1200;
    while (performance.now() < end);
  });
  await page.waitForTimeout(200);
  const b = await check('긴 프레임 뒤');
  // 탭 복귀: 페이지를 2.5초 얼렸다 푼다(가려진 탭처럼 프레임이 안 온다)
  await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
  await new Promise((r) => setTimeout(r, 2500));
  await cdp.send('Page.setWebLifecycleState', { state: 'active' });
  await page.waitForTimeout(300);
  const c = await check('탭 복귀 뒤');
  assert.equal(c.phase, 'run');
  // 기록이 걸린 판은 밀린 실제 시간만큼 간다(시계가 느려지지 않게). 연출 시계도 같이 가서 지난 효과가 다 지나간다
  assert.ok(c.real - a.real > 3.5, `복귀 뒤 판 시계가 덜 갔다 ${a.real} → ${c.real}`);
  assert.ok(c.feelT - a.feelT >= c.real - a.real - 0.05, `연출 시계 ${a.feelT} → ${c.feelT}`);
  await hook(() => {
    const h = window.__wodSim;
    h.setManual(true);
    h.restart();
  });
  await cdp.detach();
  ok(
    '12 긴 프레임과 탭 복귀 [플레이]',
    `1.2초 막힘, 2.5초 얼림 뒤에도 숫자 정상, 늦어짐 ${fmt(Math.max(b.d.delay, c.d.delay))}초(한도 0.07), 효과 ${c.liveAll}개, 판 시계 ${(c.real - a.real).toFixed(1)}초 진행`,
  );
}

// 13) [플레이] 남녀 데드리프트: 히트스톱과 바 출렁임 중에도 손이 바를 떠나지 않는다(feel-e2e 와 같은 기준)
{
  const rows = [];
  for (const sex of ['male', 'female']) {
    const c2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const p2 = await c2.newPage();
    p2.on('pageerror', (e) => errors.push(`pageerror(${sex}): ${e.message}`));
    await p2.addInitScript((s) => {
      if (!localStorage.getItem('wod-sim.profile'))
        localStorage.setItem(
          'wod-sim.profile',
          JSON.stringify({ created: true, name: '측정', sex: s }),
        );
    }, sex);
    await p2.goto(url);
    await p2.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
    await p2.waitForTimeout(1200);
    const r = await p2.evaluate(async () => {
      const h = window.__wodSim;
      h.goto('gym');
      await new Promise((ok) => setTimeout(ok, 600));
      h.setManual(true);
      h.practice('deadlift');
      let worst = { cross: 0, axis: 0 };
      let underFx = 0;
      for (let i = 0; i < 480; i += 1) {
        await h.botAdvance('pace', 1 / 60);
        const d = h.fx().drawn;
        if (d.delay > 0 || d.bar !== 0) underFx += 1;
        const pr = h.probe();
        if (!pr.Grip_L || !pr.Grip_R) return { error: 'Grip 노드가 없다' };
        const mid = pr.Grip_L.map((v, k) => (v + pr.Grip_R[k]) / 2);
        for (const hand of ['hand_l', 'hand_r']) {
          const p = pr[hand];
          worst.cross = Math.max(worst.cross, Math.hypot(p[1] - mid[1], p[2] - mid[2]));
          worst.axis = Math.max(worst.axis, Math.abs(p[0] - mid[0]));
        }
      }
      return { worst, underFx, sex: h.profile?.()?.sex ?? null };
    });
    await c2.close();
    assert.ok(!r.error, r.error);
    assert.ok(r.underFx > 20, `${sex} 연출이 걸린 프레임이 ${r.underFx}`);
    assert.ok(r.worst.cross < 0.2, `${sex} 손이 바 축에서 단면으로 멀다 ${r.worst.cross}`);
    assert.ok(r.worst.axis < 0.6, `${sex} 손이 바 중심에서 축으로 멀다 ${r.worst.axis}`);
    rows.push(
      `${sex} 단면 ${fmt(r.worst.cross)} m, 축 ${fmt(r.worst.axis)} m(연출 중 ${r.underFx} 프레임)`,
    );
  }
  ok('13 남녀 손과 바 [플레이]', rows.join(' / '));
}

// 14) [플레이] 새 운동(STEP 25): mix2(월볼 6, 스러스터 5, 스키 100 m 두 바퀴)를 30배속으로 돌린다.
// 30배는 전환이 두 프레임뿐이라 앞 운동의 마지막 멈춤(완벽, 스러스터 락아웃)이 걸린 채 넘어간다.
// 넘어간 뒤 그림이 늦으면 그 운동 자신의 멈춤이 걸려 있어야 한다. 스러스터와 데드리프트가 바벨 하나를 같이 써도 서로 넘지 않는다.
{
  await hook(() => {
    const h = window.__wodSim;
    h.restart();
    h.setManual(true);
    h.setWod('mix2');
    h.setTimeScale(30);
    h.start();
  });
  const r = await hook(
    async ({ holds, holdLive }) => {
      const h = window.__wodSim;
      let prev = h.wodState().ex;
      const seen = {}; // '월볼>스러스터' 같은 전환마다 [넘어갈 때 걸린 다른 운동 멈춤 수, 새 프레임]
      let leak = 0;
      let key = null;
      let after = 0;
      for (let i = 0; i < 7200; i += 1) {
        await h.botAdvance('pace', 1 / 60);
        const w = h.wodState();
        if (w.phase !== 'run') break;
        const f = h.fx();
        const hot = f.live.filter((e) => holds.includes(e.name) && f.feelT - e.t0 < holdLive);
        if (w.ex !== prev) {
          key = `${prev}>${w.ex}`;
          seen[key] ??= [0, 0];
          seen[key][0] += hot.filter((e) => e.ex !== w.ex).length;
          after = 0;
        }
        if (key && after < 40) {
          after += 1;
          seen[key][1] += 1;
          if (f.drawn.delay > 0 && !hot.some((e) => e.ex === w.ex)) leak += 1;
        }
        prev = w.ex;
      }
      return { seen, leak, done: h.wodState().phase };
    },
    { holds: HOLDS, holdLive: HOLD_LIVE },
  );
  await hook(() => {
    const h = window.__wodSim;
    h.restart();
    h.setTimeScale(1);
    h.setWod('amrap12');
  });
  const keys = Object.keys(r.seen);
  for (const k of ['wallball>thruster', 'thruster>skierg', 'skierg>wallball'])
    assert.ok(keys.includes(k), `mix2 에서 ${k} 전환을 못 봤다(${keys.join(', ')})`);
  assert.equal(r.leak, 0, `앞 운동의 멈춤이 다음 운동 그림을 ${r.leak} 프레임 늦췄다`);
  const carried = Object.values(r.seen).reduce((a, [c]) => a + c, 0);
  // 걸린 채 넘어간 것이 하나도 없으면 leak 0 이 아무것도 증명하지 못한다
  assert.ok(carried >= 1, `넘어갈 때 걸린 앞 운동의 멈춤이 없다(${JSON.stringify(r.seen)})`);
  ok(
    '14 새 운동 전환 [플레이]',
    `x30 mix2 ${keys.map((k) => `${k} 걸린 멈춤 ${r.seen[k][0]}개`).join(', ')} → 다음 운동 그림 늦춤 0`,
  );
}

await ctx.close();
await browser.close();
for (const r of results) console.log(r);
if (SHOTS) console.log(`스크린샷: ${SHOT_DIR}/`);
assert.deepEqual(errors, [], errors.join('\n'));
console.log(`오류 0건. 손맛(세기, 길이, 질리는지)은 사람이 판단한다.`);
