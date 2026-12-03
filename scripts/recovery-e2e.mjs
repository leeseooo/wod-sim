// STEP 17: 저장 버전과 손상 복구를 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/recovery-e2e.mjs [url] [스크린샷 폴더]   기본 http://127.0.0.1:5173/index.html
//  1) 정상 저장은 읽고 써도 바이트 단위로 같고, 읽기만으로는 보관과 백업 키가 생기지 않는다
//  2) 지갑이 깨지고 직전 정상 값(lastGood)이 있으면 되돌리고 안내 띠를 띄운다. 깨진 원문은 보관된다
//  3) lastGood 이 없으면 새 지갑으로 시작하고 안내가 뜬다(일지 보상을 지갑에 얹지 않는다)
//  4) 일지가 깨져도 게임은 시작되고, 한 판을 해도 오류가 없다
//  5) 보관된 원문이 한 글자도 안 바뀌고, 도움말 저장 칸에서 그대로 내려받고 지울 수 있다
//  6) 더 새 버전의 값은 덮어쓰지 않고 안내가 뜬다(한 판을 해도 그 키는 그대로, 결과 줄은 잠금 글)
// 스크린샷 폴더를 주면 안내 띠와 도움말 저장 칸 PNG 를 거기에 남긴다.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';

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
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
    errors.push(`console.error: ${m.text()}`);
});

// 탭이 살아 있는 동안 처음 한 번만 캐릭터를 심는다
await page.addInitScript(() => {
  try {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(
        'wod-sim.profile',
        JSON.stringify({ created: true, name: '가짜', sex: 'male' }),
      );
    }
  } catch {}
});

const WALLET = 'wod-sim.wallet';
const LOG = 'wod-sim.trainingLog';
const KEYS = [
  'wod-sim.profile',
  'wod-sim.athlete',
  LOG,
  WALLET,
  'wod-sim.day',
  'wod-sim.career',
  'wod-sim.liftHistory',
  'wod-sim.barbell',
];
const DERIVED = KEYS.flatMap((k) => {
  const n = k.slice('wod-sim.'.length);
  return [`wod-sim.quarantine.${n}`, `wod-sim.lastGood.${n}`];
});
const qOf = (k) => `wod-sim.quarantine.${k.slice('wod-sim.'.length)}`;
const gOf = (k) => `wod-sim.lastGood.${k.slice('wod-sim.'.length)}`;
const rawOf = (keys) =>
  page.evaluate((ks) => Object.fromEntries(ks.map((k) => [k, localStorage.getItem(k)])), keys);
const setRaw = (k, v) => page.evaluate(([a, b]) => localStorage.setItem(a, b), [k, v]);
const delRaw = (keys) => page.evaluate((ks) => ks.forEach((k) => localStorage.removeItem(k)), keys);
const hook = (name, ...args) => page.evaluate(([n, a]) => window.__wodSim[n](...a), [name, args]);
const noticeText = () =>
  page
    .locator('.rb-notice .rb-text')
    .innerText({ timeout: 3000 })
    .catch(() => null);

async function open() {
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
}
async function reload() {
  await page.reload();
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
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
async function oneRun() {
  await hook('start');
  await playOut();
  await hook('restart');
}

await open();
await hook('goto', 'gym');
await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
await hook('setManual', true);
await oneRun(); // 지갑 1판
await oneRun(); // 지갑 2판, lastGood 은 1판 때 지갑

// 1) 정상 저장은 바이트 단위로 같다
{
  const stored = await rawOf([...KEYS, ...DERIVED]);
  assert.ok(stored[WALLET] && stored[LOG] && stored[gOf(WALLET)] && stored[gOf(LOG)]);
  assert.equal(
    JSON.stringify(JSON.parse(stored[WALLET])),
    stored[WALLET],
    '지갑 원문은 정리해 다시 써도 같다',
  );
  assert.equal(JSON.parse(stored[gOf(WALLET)]).runs, JSON.parse(stored[WALLET]).runs - 1);
  assert.equal(stored[qOf(WALLET)], null);
  const beforeRead = await rawOf([...KEYS, ...DERIVED]);
  await reload();
  const afterRead = await rawOf([...KEYS, ...DERIVED]);
  for (const k of [WALLET, LOG, gOf(WALLET), gOf(LOG)])
    assert.equal(afterRead[k], beforeRead[k], `${k} 읽기만으로 바뀌지 않는다`);
  for (const k of DERIVED.filter((d) => d.includes('quarantine')))
    assert.equal(afterRead[k], null, `${k} 가 생기지 않는다`);
  assert.equal(await noticeText(), null, '정상일 때는 안내 띠가 없다');
  const rec = await hook('recovery');
  assert.deepEqual(rec.events, []);
  assert.deepEqual(rec.quarantined, []);
  // 읽은 뒤 쓰기: 한 판 더 해서 바뀐 값이 직전 값을 lastGood 으로 남긴다
  await hook('goto', 'gym');
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await hook('setManual', true);
  await oneRun();
  const w3 = await rawOf([WALLET, gOf(WALLET)]);
  assert.equal(w3[gOf(WALLET)], afterRead[WALLET], '직전 정상 값이 한 칸 백업된다');
  assert.equal(JSON.stringify(JSON.parse(w3[WALLET])), w3[WALLET]);
  // 고정 글자로 견준다(같은 직렬화 코드로 만든 값끼리 견주면 둘이 같이 틀려도 통과하기 때문이다)
  const LITERAL_A =
    '{"v":1,"yen":1234,"xp":50,"runs":3,"owned":["top-basic-black","bottom-basic-black","shoes-basic-white"],"equipped":{"top":"top-basic-black","bottom":"bottom-basic-black","shoes":"shoes-basic-white"}}';
  const LITERAL_B = LITERAL_A.replace('"yen":1234', '"yen":1334');
  const keep = await rawOf([WALLET, gOf(WALLET)]);
  await setRaw(WALLET, LITERAL_A);
  await delRaw([gOf(WALLET), qOf(WALLET)]);
  await reload();
  const seeded = await rawOf([WALLET, gOf(WALLET), qOf(WALLET)]);
  assert.equal(seeded[WALLET], LITERAL_A, '읽고 나서도 지갑 원문이 그대로다');
  assert.equal(seeded[gOf(WALLET)], null);
  assert.equal(seeded[qOf(WALLET)], null);
  assert.equal(await noticeText(), null);
  await hook('walletAddYen', 100);
  const written = await rawOf([WALLET, gOf(WALLET)]);
  assert.equal(written[WALLET], LITERAL_B, '쓴 지갑 원문이 기대한 글자와 같다');
  assert.equal(written[gOf(WALLET)], LITERAL_A, '직전 값이 그 글자 그대로 lastGood 에 남는다');
  await setRaw(WALLET, keep[WALLET]); // 뒤 시나리오를 위해 되돌린다
  await setRaw(gOf(WALLET), keep[gOf(WALLET)]);
  await reload();
  ok(
    '정상 저장',
    '읽기만으로는 아무 키도 안 생기고, 쓰면 직전 값이 lastGood 으로 남는다. 원문은 고정 글자와 같다',
  );
}

// 2) 깨진 지갑 + lastGood: 되돌리고 띠가 뜬다
{
  const before = await rawOf([WALLET, gOf(WALLET), LOG]);
  await setRaw(WALLET, '{"v":1,"yen":깨짐');
  await reload();
  const text = await noticeText();
  assert.match(text ?? '', /깨져서 이전 저장으로 되돌렸어요/);
  assert.match(text ?? '', /깨진 저장은 따로 보관했어요/);
  assert.doesNotMatch(text ?? '', /[·—]/);
  const w = await hook('wallet');
  // lastGood 은 한 판 전 지갑이고, 일지가 한 판 앞서 있어 reconcileWallet 이 그 한 판의 보상을 마저 넣는다.
  // 그래서 깨지기 전 지갑과 정확히 같아야 한다(한 판 덜도, 더도 아니다)
  const wasWallet = JSON.parse(before[WALLET]);
  const lastGood = JSON.parse(before[gOf(WALLET)]);
  assert.equal(lastGood.runs, wasWallet.runs - 1, 'lastGood 은 한 판 전 지갑이다');
  assert.equal(w.runs, wasWallet.runs, '판 수가 깨지기 전과 같다');
  assert.equal(w.yen, wasWallet.yen, '원이 깨지기 전과 같다');
  assert.equal(w.xp, wasWallet.xp, '경험치가 깨지기 전과 같다');
  const stored = await rawOf([WALLET, qOf(WALLET)]);
  assert.equal(stored[qOf(WALLET)], '{"v":1,"yen":깨짐', '깨진 원문이 그대로 보관된다');
  assert.ok(JSON.parse(stored[WALLET]).v === 1, '저장소의 본 값도 정상으로 되돌렸다');
  const rec = await hook('recovery');
  assert.equal(rec.events[0].action, 'restored');
  assert.equal(rec.events[0].key, WALLET);
  if (shotDir) await page.screenshot({ path: join(shotDir, 'notice-restored.png') });
  ok('깨진 지갑 복구', `${w.yen}원 ${w.runs}판으로 되돌렸고 띠가 떴다`);
}

// 3) lastGood 이 없으면 새 지갑
{
  await delRaw([gOf(WALLET), qOf(WALLET)]);
  await setRaw(WALLET, '{"v":1,');
  const logBefore = (await hook('trainingLog')).entries.length;
  assert.ok(logBefore >= 3);
  await reload();
  const text = await noticeText();
  assert.match(text ?? '', /깨져서 새로 시작했어요/);
  const w = await hook('wallet');
  assert.equal(w.yen, 0);
  assert.equal(w.runs, 0, '일지가 있어도 보상을 지갑에 얹지 않는다');
  assert.equal((await hook('trainingLog')).entries.length, logBefore, '일지는 그대로');
  assert.equal((await rawOf([qOf(WALLET)]))[qOf(WALLET)], '{"v":1,');
  if (shotDir) await page.screenshot({ path: join(shotDir, 'notice-reset.png') });
  ok('lastGood 없음', '새 지갑으로 시작했고 띠가 떴다. 일지 보상은 얹지 않았다');
}

// 4) 깨진 일지여도 게임은 시작되고 한 판이 돈다
{
  await delRaw([gOf(LOG), qOf(LOG)]);
  await setRaw(LOG, '깨진 일지 {{{');
  await reload();
  assert.match((await noticeText()) ?? '', /훈련일지/);
  assert.equal((await hook('trainingLog')).entries.length, 0);
  await hook('goto', 'gym');
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await hook('setManual', true);
  await oneRun();
  assert.equal((await hook('trainingLog')).entries.length, 1, '새 일지에 한 줄이 쌓인다');
  assert.equal((await rawOf([qOf(LOG)]))[qOf(LOG)], '깨진 일지 {{{', '깨진 일지 원문은 남는다');
  ok('깨진 일지', '안내 후 새 일지로 시작했고 한 판이 정상으로 쌓였다');
}

// 5) 보관된 원문은 그대로이고 도움말에서 내려받는다
{
  await reload();
  const q = await hook('recovery');
  assert.ok(q.quarantined.some((x) => x.key === WALLET));
  assert.ok(q.quarantined.some((x) => x.key === LOG));
  assert.equal(await hook('openHelp'), true);
  await page.waitForSelector('.hp-save-q');
  const rows = await page.locator('.hp-save-q [data-quarantine]').count();
  assert.ok(rows >= 2, `보관 줄 ${rows}개`);
  await page.locator('.hp-save-q').scrollIntoViewIfNeeded();
  if (shotDir) await page.screenshot({ path: join(shotDir, 'help-quarantine.png') });
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }),
    page.click(`[data-quarantine="${LOG}"] [data-save="quarantine"]`),
  ]);
  assert.match(dl.suggestedFilename(), /^wod-sim-broken-trainingLog-\d{8}\.txt$/);
  const p = join(mkdtempSync(join(tmpdir(), 'wod-q-')), dl.suggestedFilename());
  await dl.saveAs(p);
  assert.equal(readFileSync(p, 'utf8'), '깨진 일지 {{{', '내려받은 글이 원문과 같다');
  assert.match(
    await page.locator('.hp-save-q .hp-save-hint').innerText(),
    /같은 저장이 또 깨지면 새 것으로 바뀌어요/,
  );
  // 지우기는 두 번 눌러야 지워진다
  const delBtn = page.locator(`[data-quarantine="${LOG}"] [data-save="quarantine-remove"]`);
  await delBtn.click();
  assert.equal(
    (await rawOf([qOf(LOG)]))[qOf(LOG)],
    '깨진 일지 {{{',
    '첫 번째 클릭은 지우지 않는다',
  );
  await delBtn.click();
  assert.equal((await rawOf([qOf(LOG)]))[qOf(LOG)], null, '두 번째 클릭이 보관본을 지운다');
  assert.equal(await page.locator(`[data-quarantine="${LOG}"]`).count(), 0);
  assert.notEqual((await rawOf([LOG]))[LOG], null, '본 저장은 건드리지 않는다');
  await hook('closeHelp');
  ok('보관 원문', `보관 ${rows}줄, 일지 원문을 ${dl.suggestedFilename()} 로 그대로 내려받았다`);
}

// 6) 더 새 버전의 값은 덮어쓰지 않는다
{
  const future = '{"v":99,"yen":777,"xp":1,"runs":9,"owned":[],"equipped":{}}';
  await delRaw([gOf(WALLET), qOf(WALLET)]);
  await setRaw(WALLET, future);
  await reload();
  const text = await noticeText();
  assert.match(text ?? '', /더 새 버전에서 만든 저장\(지갑\)/);
  assert.equal((await rawOf([qOf(WALLET)]))[qOf(WALLET)], future);
  await hook('goto', 'gym');
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await hook('setManual', true);
  const logBefore = (await rawOf([LOG]))[LOG];
  await hook('start');
  await playOut();
  const resultLine = await page.locator('#res-reward').textContent();
  await hook('restart');
  assert.match(resultLine ?? '', /지갑이 더 새 버전의 저장이라 저장하지 못했다/);
  assert.doesNotMatch(resultLine ?? '', /저장 공간/, '잠금을 공간 부족으로 알리지 않는다');
  assert.equal((await rawOf([WALLET]))[WALLET], future, '한 판을 해도 새 버전 지갑은 그대로');
  assert.equal((await rawOf([LOG]))[LOG], logBefore, '지갑이 잠겨 있으면 일지도 쓰지 않는다');
  if (shotDir) await page.screenshot({ path: join(shotDir, 'notice-future.png') });
  ok('미래 버전', '덮어쓰지 않고 안내가 떴다. 한 판 뒤에도 원문 그대로');
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(`FAIL 오류 ${errors.length}건`);
  for (const e of errors.slice(0, 5)) console.log(` ${e}`);
  process.exit(1);
}
console.log('오류 0건');
