// STEP 16: 저장 파일 내보내기와 가져오기를 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/save-file-e2e.mjs [url] [스크린샷 폴더]   기본 http://127.0.0.1:5173/index.html
//  1) 한 판 해서 지갑과 일지를 만들고 훅으로 내보낸 글이 봉투 형식이고, 설정과 음악 키가 안 들어간다
//  2) 저장을 비우고 새로고침한 뒤 훅으로 가져오면 새로고침 뒤 저장 원문, 지갑, 일지, 프로필, 바벨 구성이 같다
//  3) 잘못된 파일(깨진 JSON, 형식 다름, 미래 버전, 값이 문자열 아님, 쌍 어긋남)은 거절되고 저장이 그대로다
//  4) 판이 도는 중에는 가져오기가 막힌다
//  5) 도움말의 단추: 내보내기는 download 이벤트로 파일을 내려받고, 가져오기는 확인 단계를 거쳐 새로고침 뒤 반영한다
//  6) 다른 창이 저장을 바꾸면 이 탭은 저장소를 닫고 새로고침 띠를 띄운다(설정 키 변경은 무시한다)
//  7) 가져온 뒤 새로고침이 일어나지 않아도 띠가 뜬다
//  8) 작은 화면(360x640, 가로 667x375)에서 도움말의 닫기 줄과 바꾸기 단추가 화면 안에 있다
// 스크린샷 폴더를 주면 도움말 저장 칸과 작은 화면 PNG 를 거기에 남긴다.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { holdDevReloads } from './hold-dev-reloads.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/index.html';
const shotDir = process.argv[3] ?? null;
if (shotDir) mkdirSync(shotDir, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle'],
});
const errors = [];
const results = [];
const ok = (name, detail) => results.push(`PASS ${name}: ${detail}`);

const ctx = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  acceptDownloads: true,
});
// 도는 중에 소스가 바뀌어도 개발 서버가 페이지를 몰래 새로고침하지 않게 한다(STEP 27, 간헐 실패의 원인)
const reloads = await holdDevReloads(ctx);
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
    errors.push(`console.error: ${m.text()}`);
});

// 탭이 살아 있는 동안 처음 한 번만 심는다(저장을 비운 뒤 새로고침해도 다시 심지 않는다)
await page.addInitScript(() => {
  try {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(
        'wod-sim.profile',
        JSON.stringify({ created: true, name: '가짜', sex: 'male' }),
      );
      localStorage.setItem(
        'wod-sim.wallet',
        JSON.stringify({ v: 1, yen: 5000, xp: 100, runs: 0, owned: [], equipped: {} }),
      );
    }
  } catch {}
});

const KEYS = [
  'wod-sim.profile',
  'wod-sim.athlete',
  'wod-sim.trainingLog',
  'wod-sim.wallet',
  'wod-sim.day',
  'wod-sim.career',
  'wod-sim.liftHistory',
  'wod-sim.barbell',
];
const rawStore = () =>
  page.evaluate(
    (keys) => Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)])),
    [...KEYS, 'wod-sim.settings', 'wod-sim.music'],
  );
const allKeys = () => page.evaluate(() => Object.keys(localStorage).sort());
const hook = (name, ...args) => page.evaluate(([n, a]) => window.__wodSim[n](...a), [name, args]);

async function open() {
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
}
async function afterReload(action) {
  const nav = page.waitForEvent('load', { timeout: 15000 });
  const r = await action();
  await nav;
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  return r;
}
async function playOut() {
  for (let i = 0; i < 400; i += 1) {
    const s = await page.evaluate(async () => {
      await window.__wodSim.botAdvance('pace', 10);
      return window.__wodSim.wodState();
    });
    if (s.phase === 'done') return s;
  }
  throw new Error('판이 끝나지 않았다');
}

await open();
await hook('goto', 'gym');
await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
await hook('setManual', true);
await hook('setBarbell', 'bar45', ['p45', 'p25']);
await hook('setSettings', { muted: true });
await page.evaluate(() =>
  localStorage.setItem('wod-sim.music', '{"recent":[],"favorites":[],"volume":33}'),
);
await hook('start');
await playOut();

const before = await rawStore();
const snap = async () => ({
  wallet: await hook('wallet'),
  log: await hook('trainingLog'),
  profile: await hook('profile'),
  barbell: await hook('barbell'),
  day: await hook('day'),
  athlete: await hook('athlete'),
});
const s0 = await snap();
assert.equal(s0.log.entries.length, 1);
assert.equal(s0.barbell.plates.length, 2);
assert.ok(before['wod-sim.trainingLog'] && before['wod-sim.wallet']);

// 1) 내보내기
const exp = await hook('exportSave');
assert.equal(exp.ok, true);
assert.match(exp.fileName, /^wod-sim-save-\d{8}\.json$/);
const file = JSON.parse(exp.text);
assert.equal(file.format, 'wod-sim-save');
assert.equal(file.version, 1);
assert.match(file.exportedAt, /^\d{4}-\d\d-\d\dT/);
for (const k of KEYS) assert.equal(file.keys[k] ?? null, before[k], `${k} 원문이 같다`);
assert.ok(!('wod-sim.settings' in file.keys) && !('wod-sim.music' in file.keys));
assert.deepEqual(Object.keys(file.keys).sort(), KEYS.filter((k) => before[k] !== null).sort());
ok('내보내기', `${exp.count}개 키, 설정과 음악은 제외, 원문 그대로, 파일 이름 ${exp.fileName}`);

// 2) 저장을 비우고 새로고침한 뒤 가져온다
await page.evaluate(() => localStorage.clear());
await open();
assert.equal((await hook('wallet')).runs, 0);
const dry = await hook('importSave', exp.text, { dryRun: true });
assert.equal(dry.ok, true);
assert.match(dry.message, /덮어써요/);
assert.equal(
  (await allKeys()).includes('wod-sim.trainingLog'),
  false,
  '미리보기는 저장을 안 건드린다',
);
const imp = await afterReload(() => hook('importSave', exp.text));
assert.equal(imp.ok, true);
const after = await rawStore();
for (const k of KEYS) assert.equal(after[k], before[k], `${k} 새로고침 뒤 원문이 같다`);
const s1 = await snap();
assert.deepEqual(s1.wallet, s0.wallet);
assert.deepEqual(s1.log.entries, s0.log.entries);
assert.deepEqual(s1.profile, s0.profile);
assert.deepEqual(s1.barbell, s0.barbell);
assert.deepEqual({ ...s1.athlete, last: null }, { ...s0.athlete, last: null }); // last 는 이번 방문의 일시 값
assert.equal(s1.day.day, s0.day.day);
assert.equal((await hook('settings')).muted, false, '설정은 가져오지 않는다(비운 뒤 기본값)');
ok(
  '가져오기',
  `새로고침 뒤 저장 원문 ${KEYS.length}키, 지갑 ${s1.wallet.yen}원 ${s1.wallet.runs}판, 일지 ${s1.log.entries.length}줄, 프로필 ${s1.profile.name}, 바벨 ${s1.barbell.plates.join('+')} 복원`,
);

// 3) 잘못된 파일은 거절되고 저장은 그대로
{
  const base = await rawStore();
  const good = JSON.parse(exp.text);
  const bad = {
    '깨진 JSON': '{"format":',
    '형식 다름': JSON.stringify({ ...good, format: 'other' }),
    '미래 버전': JSON.stringify({ ...good, version: 2 }),
    '값이 문자열 아님': JSON.stringify({
      ...good,
      keys: { ...good.keys, 'wod-sim.wallet': { v: 1 } },
    }),
    '지갑 깨짐': JSON.stringify({ ...good, keys: { ...good.keys, 'wod-sim.wallet': '{깨짐' } }),
    '쌍 어긋남': JSON.stringify({
      ...good,
      keys: {
        ...good.keys,
        'wod-sim.wallet': JSON.stringify({ v: 1, yen: 1, xp: 0, runs: 0, owned: [], equipped: {} }),
        'wod-sim.trainingLog': JSON.stringify({
          v: 1,
          entries: [1, 2, 3].map((n) => ({ ...s0.log.entries[0], runId: `x${n}` })),
        }),
      },
    }),
    '너무 큼': 'x'.repeat(2_000_001),
    '빈 저장': JSON.stringify({ ...good, keys: {} }),
  };
  const reasons = [];
  for (const [name, text] of Object.entries(bad)) {
    const r = await hook('importSave', text, { reload: false });
    assert.equal(r.ok, false, name);
    assert.ok(r.message.length > 0, name);
    reasons.push(`${name}=${r.reason}`);
    assert.deepEqual(await rawStore(), base, `${name}: 저장이 그대로다`);
  }
  ok('잘못된 파일 거절', `${reasons.join(', ')}. 저장 원문은 매번 그대로`);
}

// 4) 판이 도는 중에는 막힌다
{
  await hook('goto', 'gym');
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await hook('setManual', true);
  await hook('start');
  await hook('advance', 1);
  assert.equal((await hook('wodState')).phase, 'run');
  const base = await rawStore();
  const r = await hook('importSave', exp.text, { reload: false });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'busy');
  assert.deepEqual(await rawStore(), base);
  ok('판 중에는 막힘', r.message);
  await playOut();
}

// 5) 도움말 단추
{
  await open();
  const opened = await hook('openHelp');
  assert.equal(opened, true);
  const panel = page.locator('.hp-save');
  await panel.waitFor();
  await panel.scrollIntoViewIfNeeded();
  if (shotDir) await page.screenshot({ path: join(shotDir, 'help-save.png') });

  // 내보내기: download 이벤트
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }),
    page.click('[data-save="export"]'),
  ]);
  assert.match(dl.suggestedFilename(), /^wod-sim-save-\d{8}\.json$/);
  const savedPath = join(mkdtempSync(join(tmpdir(), 'wod-save-')), dl.suggestedFilename());
  await dl.saveAs(savedPath);
  const text = readFileSync(savedPath, 'utf8');
  const downloaded = JSON.parse(text);
  assert.equal(downloaded.format, 'wod-sim-save');
  const stored = await rawStore();
  for (const k of KEYS) assert.equal(downloaded.keys[k] ?? null, stored[k]);
  assert.match(await page.locator('.hp-save-note').innerText(), /내려받기를 시작했어요/);
  ok('단추 내보내기', `${dl.suggestedFilename()} 를 내려받았고 저장과 같다`);

  // 가져오기(잘못된 파일): 거절 글만 뜨고 확인 단추는 안 뜬다
  writeFileSync(savedPath, '{"format":"nope"}');
  await page.setInputFiles('.hp-save input[type=file]', savedPath);
  await page.waitForFunction(() =>
    /게임의 저장 파일이 아니에요/.test(document.querySelector('.hp-save-note')?.textContent ?? ''),
  );
  assert.equal(await page.locator('[data-save="confirm"]').isVisible(), false);
  assert.deepEqual(await rawStore(), stored);

  // 가져오기(좋은 파일): 먼저 지금 저장을 바꿔 둔다
  await hook('walletAddYen', 777);
  const changed = await rawStore();
  assert.notEqual(changed['wod-sim.wallet'], stored['wod-sim.wallet']);
  writeFileSync(savedPath, text);
  await page.setInputFiles('.hp-save input[type=file]', savedPath);
  await page.waitForSelector('[data-save="confirm"]', { state: 'visible' });
  const line = await page.locator('.hp-save-note').innerText();
  assert.match(line, /덮어써요/);
  assert.match(line, /바뀌는 것: .*지갑/, '바뀌는 저장을 한글 이름으로 보인다');
  assert.match(line, /가져오기 전에 현재 저장을 먼저 내보내세요/);
  assert.doesNotMatch(line, /wod-sim\./);
  assert.deepEqual(await rawStore(), changed, '확인 전에는 저장이 그대로다');
  if (shotDir) await page.screenshot({ path: join(shotDir, 'help-save-confirm.png') });
  // 취소하면 그대로
  await page.click('[data-save="cancel"]');
  assert.deepEqual(await rawStore(), changed);
  await page.setInputFiles('.hp-save input[type=file]', savedPath);
  await page.waitForSelector('[data-save="confirm"]', { state: 'visible' });
  await afterReload(() => page.click('[data-save="confirm"]'));
  const restored = await rawStore();
  for (const k of KEYS) assert.equal(restored[k], stored[k], `${k} 단추로 가져온 뒤 같다`);
  ok(
    '단추 가져오기',
    `확인 글 "${line}" 뒤 바꾸기를 누르면 새로고침되고 저장이 파일과 같다. 취소와 잘못된 파일은 저장이 그대로`,
  );
}

// 6) 다른 창이 저장을 바꾸면 이 탭은 저장소를 닫는다
{
  await open();
  const base = await rawStore();
  assert.equal(await page.locator('.rb').count(), 0);
  // 이 게임 저장이 아닌 키의 이벤트는 무시한다(합성 이벤트)
  await page.evaluate(() => {
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'other-site', storageArea: localStorage }),
    );
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'wod-sim.settings', storageArea: localStorage }),
    );
  });
  const other = await ctx.newPage();
  await other.goto(new URL('/src/hud/help.css', url).href); // 같은 출처의 글자 문서. 게임이 부팅되지 않는다
  await other.evaluate(() => localStorage.setItem('wod-sim.settings', '{"v":1,"muted":true}'));
  await page.waitForTimeout(600);
  assert.equal(await page.locator('.rb').count(), 0, '설정 키가 바뀌어도 띠가 없다');
  // 진짜 다른 창이 저장 키를 바꾼다
  await other.evaluate(() => localStorage.setItem('wod-sim.liftHistory', '[]'));
  await page.waitForSelector('.rb', { timeout: 5000 });
  assert.match(
    await page.locator('.rb-text').innerText(),
    /다른 창에서 저장이 바뀌었어요. 새로고침해 주세요/,
  );
  // 낡은 탭이 저장을 덮어쓰지 못한다: 지갑을 바꿔도 저장소의 지갑은 그대로다
  await hook('walletAddYen', 50);
  const frozen = await rawStore();
  assert.equal(
    frozen['wod-sim.wallet'],
    base['wod-sim.wallet'],
    '닫힌 탭은 지갑을 덮어쓰지 않는다',
  );
  assert.equal(frozen['wod-sim.liftHistory'], '[]', '다른 창이 쓴 값이 그대로다');
  // 내보내기는 읽기만 한다: 다른 창이 쓴 값이 들어 있고 저장은 안 바뀐다
  const exp2 = await hook('exportSave');
  assert.equal(exp2.ok, true);
  assert.equal(JSON.parse(exp2.text).keys['wod-sim.liftHistory'], '[]');
  assert.deepEqual(await rawStore(), frozen, '내보내기는 저장을 바꾸지 않는다');
  await other.close();
  ok(
    '다른 창 보호',
    '설정 키 변경은 무시, 저장 키 변경은 띠와 저장소 닫기, 닫힌 뒤에도 내보내기는 읽기 전용',
  );
}

// 7) 가져온 뒤 새로고침이 안 일어나도 조용히 멈추지 않는다
{
  await open();
  await page.evaluate(() => {
    window.__marker = 'same-page';
  });
  assert.equal(await page.locator('.rb').count(), 0);
  const r = await hook('importSave', exp.text, { stuck: true, bannerMs: 300 });
  assert.equal(r.ok, true);
  await page.waitForSelector('.rb', { timeout: 5000 });
  assert.match(await page.locator('.rb-text').innerText(), /저장을 가져왔어요. 새로고침해 주세요/);
  assert.equal(await page.evaluate(() => window.__marker), 'same-page', '페이지는 그대로다');
  const st = await rawStore();
  for (const k of KEYS) assert.equal(st[k], JSON.parse(exp.text).keys[k] ?? null);
  await afterReload(() => page.click('.rb-btn'));
  assert.equal(await page.locator('.rb').count(), 0, '새로고침하면 띠가 사라진다');
  ok('새로고침 안내 띠', '새로고침이 안 와도 띠가 뜨고, 단추로 새로고침하면 저장이 그대로 열린다');
}

// 8) 작은 화면에서 도움말의 닫기 줄과 바꾸기 단추가 보인다
{
  const tmp = join(mkdtempSync(join(tmpdir(), 'wod-save-')), 'save.json');
  writeFileSync(tmp, exp.text);
  const sizes = [
    { name: '360x640', width: 360, height: 640 },
    { name: '667x375', width: 667, height: 375 },
  ];
  const seen = [];
  for (const sz of sizes) {
    await page.setViewportSize({ width: sz.width, height: sz.height });
    await open();
    assert.equal(await hook('openHelp'), true);
    await page.waitForSelector('.hp-save');
    await page.setInputFiles('.hp-save input[type=file]', tmp);
    await page.waitForSelector('[data-save="confirm"]', { state: 'visible' });
    await page.waitForTimeout(400);
    for (const sel of ['.hp-close', '[data-save="confirm"]', '[data-save="cancel"]']) {
      const box = await page.locator(sel).boundingBox();
      assert.ok(box, `${sz.name} ${sel} 가 그려진다`);
      assert.ok(
        box.y >= 0 &&
          box.y + box.height <= sz.height &&
          box.x >= 0 &&
          box.x + box.width <= sz.width,
        `${sz.name} ${sel} 가 화면 안에 있다: ${JSON.stringify(box)}`,
      );
    }
    if (shotDir) await page.screenshot({ path: join(shotDir, `help-save-${sz.name}.png`) });
    seen.push(sz.name);
    await page.click('[data-save="cancel"]');
    await hook('closeHelp');
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  ok('작은 화면', `${seen.join(', ')} 에서 닫기, 바꾸기, 취소 단추가 화면 안에 있다`);
}

await browser.close();
for (const r of results) console.log(r);
if (reloads.note()) console.log(reloads.note());
if (errors.length) {
  console.log(`FAIL 오류 ${errors.length}건`);
  for (const e of errors.slice(0, 5)) console.log(` ${e}`);
  process.exit(1);
}
console.log('오류 0건');
