// STEP 14: 저장이 일부 실패해도 지갑과 훈련일지가 어긋나지 않는지 Chrome 에서 점검한다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/save-fail-e2e.mjs [url]   기본 http://127.0.0.1:5173/index.html
//  1) 지갑 저장이 실패(용량 초과 흉내)한 판: 저장소의 지갑과 일지는 둘 다 직전 그대로이고, 결과 화면에 저장 못 했다는 글이 뜬다
//  2) 저장이 다시 되는 상태에서 다음 지갑 변경이 오면 밀린 일지까지 같이 저장되어 쌍이 맞는다(새로고침해도 그대로)
//  3) 일지가 지갑보다 한 판 앞선 저장(정산 도중 끊긴 꼴)을 불러오면 그 판의 보상이 지갑에 마저 들어간다
import assert from 'node:assert/strict';
import process from 'node:process';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/index.html';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle'],
});
const errors = [];
const results = [];
const ok = (name, detail) => results.push(`PASS ${name}: ${detail}`);

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
    errors.push(`console.error: ${m.text()}`);
});

const SEED = {
  profile: JSON.stringify({ created: true, name: '테스터', sex: 'male' }),
  wallet: JSON.stringify({ v: 1, yen: 12345, xp: 700, runs: 4, owned: [], equipped: {} }),
};
// 처음 한 번만 심는다(새로고침 때 덮어쓰면 시험이 안 된다). 저장 실패 흉내는 window.__failKey 가 정한다.
await page.addInitScript((seed) => {
  try {
    if (!localStorage.getItem('wod-sim.profile')) {
      localStorage.setItem('wod-sim.profile', seed.profile);
      localStorage.setItem('wod-sim.wallet', seed.wallet);
    }
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (window.__failKey === k) throw new DOMException('quota', 'QuotaExceededError');
      return real.call(this, k, v);
    };
  } catch {}
}, SEED);

async function open() {
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__wodSim.goto('gym'));
  await page.waitForSelector('#plates:not([hidden])', { timeout: 5000 });
  await page.evaluate(() => window.__wodSim.setManual(true));
}
const wallet = () => page.evaluate(() => window.__wodSim.wallet());
const log = () => page.evaluate(() => window.__wodSim.trainingLog());
const stored = (key) => page.evaluate((k) => localStorage.getItem(k), key);
const storedPair = async () => ({
  wallet: JSON.parse(await stored('wod-sim.wallet')),
  log: JSON.parse((await stored('wod-sim.trainingLog')) ?? '{"entries":[]}'),
});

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
const w0 = await wallet();

// 1) 지갑 저장이 실패한 판
let afterFail;
{
  await page.evaluate(() => {
    window.__failKey = 'wod-sim.wallet';
  });
  await page.evaluate(() => window.__wodSim.start());
  await playOut();
  const l = await log();
  const w = await wallet();
  // 메모리에서는 보상과 기록이 모두 들어갔다
  assert.equal(l.entries.length, 1);
  assert.equal(w.runs, w0.runs + 1);
  // 저장소는 둘 다 직전 그대로(지갑 옛 값, 일지 없음)
  const s = await storedPair();
  assert.equal(s.wallet.yen, w0.yen);
  assert.equal(s.wallet.runs, w0.runs);
  assert.equal(s.log.entries.length, 0);
  const line = await page.locator('#res-reward').innerText();
  assert.match(line, /저장하지 못했다/);
  afterFail = { wallet: w, entry: l.entries[0] };
  ok(
    '지갑 저장 실패',
    `저장소는 지갑 ${s.wallet.runs}판, 일지 0줄 그대로. 결과 화면에 "저장하지 못했다" 안내`,
  );
}

// 2) 저장이 다시 되는 상태에서 다음 지갑 변경이 오면 일지까지 같이 저장된다
{
  await page.evaluate(() => {
    window.__failKey = null;
  });
  await page.evaluate(() => window.__wodSim.walletAddYen(0));
  const s = await storedPair();
  assert.equal(s.log.entries.length, 1);
  assert.equal(s.log.entries[0].runId, afterFail.entry.runId);
  assert.equal(s.wallet.runs, afterFail.wallet.runs);
  assert.equal(s.wallet.yen, afterFail.wallet.yen);
  await open();
  assert.equal((await log()).entries.length, 1);
  assert.equal((await wallet()).yen, afterFail.wallet.yen);
  assert.equal((await wallet()).runs, afterFail.wallet.runs);
  ok('다시 저장', '다음 지갑 변경 때 일지와 지갑이 같이 저장되고, 새로고침 뒤에도 쌍이 맞는다');
}

// 3) 일지가 한 판 앞선 저장을 불러오면 지갑에 보상을 마저 넣는다
{
  const e = afterFail.entry;
  await page.evaluate(
    ({ entry, seed }) => {
      localStorage.setItem('wod-sim.wallet', seed); // 끝낸 판 0, 일지 1줄: 일지가 한 판 앞선 꼴
      localStorage.setItem('wod-sim.trainingLog', JSON.stringify({ v: 1, entries: [entry] }));
    },
    {
      entry: e,
      seed: JSON.stringify({ v: 1, yen: 12345, xp: 700, runs: 0, owned: [], equipped: {} }),
    },
  );
  await open();
  const w = await wallet();
  assert.equal(w.runs, 1);
  assert.equal(w.yen, 12345 + e.yen);
  assert.equal(w.xp, 700 + e.xp);
  // 한 번 고친 뒤 다시 불러도 또 더하지 않는다
  await open();
  assert.equal((await wallet()).yen, 12345 + e.yen);
  ok(
    '어긋남 복구',
    `일지만 앞선 저장을 불러오면 지갑에 +${e.yen}원 +${e.xp} xp 가 들어가고 두 번 더해지지 않는다`,
  );
}

await browser.close();
for (const r of results) console.log(r);
if (errors.length) {
  console.log(`FAIL 오류 ${errors.length}건`);
  for (const e of errors.slice(0, 5)) console.log(` ${e}`);
  process.exit(1);
}
console.log('오류 0건');
