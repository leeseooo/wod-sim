// STEP 19: 프레임 시간과 메모리를 재서 숫자와 추세를 기록한다(개발 서버나 빌드 미리보기가 떠 있어야 한다).
// 사용: node scripts/perf-check.mjs [url] [바퀴=5] [모드=keys,pad-idle,pad]
// 한 바퀴: 집 걷기, 동네 걷기, 박스 연습 3종(데드리프트, 버피, 로잉), 도움말 열고 닫기 3번을 실시간 입력으로 오간다.
// 모드:
//  keys      패드 없음, 키보드로 조작
//  pad-idle  합성 패드를 연결해 두고(매 프레임 폴링) 조작은 키보드로
//  pad       합성 패드로 조작(스틱 걷기, A, LB/RB/LT, Start/B)
// 합성 패드는 navigator.getGamepads 를 바꿔 끼운 것이라 게임의 진짜 폴링 경로(gamepad-bridge)를 탄다.
// 재는 것: 구간별 프레임 간격(평균, 95%, 99%, 최대, 100ms 넘는 멈칫 횟수), 바퀴 끝의 JS 힙(강제 GC 뒤), DOM 노드와 이벤트 리스너 수,
//          three.js 렌더러의 지오메트리와 텍스처 수. 통과 기준은 없다(환경마다 다르다). 숫자와 추세만 출력한다.
// 헤드리스 소프트웨어 렌더일 수 있어서 실제 PC 성능이 아니다.
import process from 'node:process';
import { chromium } from 'playwright-core';
import { skipCreator } from './skip-creator.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/index.html';
const LAPS = Number(process.argv[3] ?? 5);
const MODES = (process.argv[4] ?? 'keys,pad-idle,pad').split(',');
const UNCAPPED = process.argv[5] === 'uncapped'; // 화면 주사율 제한을 풀어 한 프레임 비용의 여유를 본다
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const PAD_INDEX = { a: 0, b: 1, lb: 4, rb: 5, lt: 6, start: 9 };

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--use-gl=angle',
    ...(UNCAPPED ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []),
  ],
});

// 페이지 안: 합성 패드와 프레임 기록기
function installInPage() {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  const pad = {
    id: 'synthetic standard pad',
    index: 0,
    connected: true,
    mapping: 'standard',
    timestamp: 0,
    buttons,
    axes: [0, 0, 0, 0],
  };
  window.__pad = pad;
  window.__padOn = false;
  navigator.getGamepads = () =>
    window.__padOn ? [pad, null, null, null] : [null, null, null, null];
  window.__padSet = (names, lx) => {
    for (const b of buttons) {
      b.pressed = false;
      b.value = 0;
    }
    for (const i of names) {
      buttons[i].pressed = true;
      buttons[i].value = 1;
    }
    pad.axes[0] = lx;
    pad.timestamp += 1;
  };
  // 합성 패드가 연결된 채 가만히 있을 때의 미세한 떨림(문턱 0.35 밑)
  window.__padJitter = () => {
    pad.axes[0] = 0.1 * Math.sin(performance.now() / 120);
    pad.axes[1] = 0.1 * Math.cos(performance.now() / 90);
  };
  // 게임의 rAF 콜백이 자바스크립트에서 쓴 시간(ms)도 쌓는다(주사율 제한이 있으면 프레임 간격만으로는 여유가 안 보인다).
  // 그리기 명령을 보내는 시간까지 들어가고, GPU 가 실제로 그리는 시간은 들어가지 않는다.
  const rawRaf = window.requestAnimationFrame.bind(window);
  window.__work = {};
  window.requestAnimationFrame = (cb) =>
    rawRaf((t) => {
      const s = performance.now();
      try {
        cb(t);
      } finally {
        if (window.__phase) (window.__work[window.__phase] ??= []).push(performance.now() - s);
      }
    });
  // 프레임 기록기: __phase 가 있는 동안 간격을 쌓는다
  window.__phase = '';
  window.__gaps = {};
  let prev = performance.now();
  const tick = (now) => {
    const gap = now - prev;
    prev = now;
    if (window.__phase) (window.__gaps[window.__phase] ??= []).push(gap);
    if (window.__padJitterOn) window.__padJitter();
    rawRaf(tick);
  };
  rawRaf(tick);
}

const stats = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const at = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
  return {
    n: arr.length,
    avg: arr.reduce((a, b) => a + b, 0) / arr.length,
    p95: at(0.95),
    p99: at(0.99),
    max: s[s.length - 1],
    hitch: arr.filter((v) => v > 100).length,
  };
};
const f1 = (v) => v.toFixed(1);

async function runMode(mode) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      errors.push(`console.error: ${m.text()}`);
  });
  await skipCreator(page);
  await page.addInitScript(installInPage);
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('HeapProfiler.enable');

  const usePad = mode !== 'keys';
  const padDrives = mode === 'pad';
  if (usePad) {
    await page.evaluate(() => {
      window.__padOn = true;
      window.__padJitterOn = true;
    });
  }
  const wait = (ms) => page.waitForTimeout(ms);
  const hooks = (fn, arg) => page.evaluate(fn, arg);
  const pulse = async (name, ms = 90) => {
    await page.evaluate((i) => {
      window.__padJitterOn = false;
      window.__padSet([i], 0);
    }, PAD_INDEX[name]);
    await wait(ms);
    await page.evaluate(() => {
      window.__padSet([], 0);
      window.__padJitterOn = true;
    });
  };
  const stick = (lx) =>
    page.evaluate((v) => {
      window.__padJitterOn = false;
      window.__padSet([], v);
    }, lx);
  const stickOff = () =>
    page.evaluate(() => {
      window.__padSet([], 0);
      window.__padJitterOn = true;
    });
  const phase = (name) => page.evaluate((n) => (window.__phase = n), name);

  // 입력 추상화
  const walkFor = async (ms) => {
    const t0 = Date.now();
    let right = true;
    while (Date.now() - t0 < ms) {
      if (padDrives) await stick(right ? 1 : -1);
      else await page.keyboard.down(right ? 'ArrowRight' : 'ArrowLeft');
      await wait(700);
      if (padDrives) await stickOff();
      else await page.keyboard.up(right ? 'ArrowRight' : 'ArrowLeft');
      await wait(60);
      right = !right;
    }
  };
  const pullFor = async (ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (padDrives) await pulse('a', 1100);
      else {
        await page.keyboard.down('Space');
        await wait(1100);
        await page.keyboard.up('Space');
      }
      await wait(350);
    }
  };
  const practiceKey = async (ex) => {
    if (padDrives) await pulse({ deadlift: 'lb', burpee: 'rb', rowing: 'lt' }[ex]);
    else await page.keyboard.press({ deadlift: '1', burpee: '2', rowing: '3' }[ex]);
  };
  const helpToggle = async (open) => {
    if (padDrives) await pulse(open ? 'start' : 'b');
    else await page.keyboard.press(open ? 'h' : 'Escape');
  };

  const SEG_MS = 4000;
  const laps = [];
  const reps = {};
  const snapshot = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    await cdp.send('HeapProfiler.collectGarbage');
    const m = Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]),
    );
    const dom = await cdp.send('Memory.getDOMCounters');
    const perf = await hooks(() => window.__wodSim.perf());
    return {
      heapMB: m.JSHeapUsedSize / 1048576,
      totalHeapMB: m.JSHeapTotalSize / 1048576,
      nodes: dom.nodes,
      listeners: dom.jsEventListeners,
      geometries: perf.geometries,
      textures: perf.textures,
    };
  };

  laps.push({ lap: 0, ...(await snapshot()) }); // 기준(바퀴 전)
  for (let lap = 1; lap <= LAPS; lap += 1) {
    // 집
    await hooks(() => window.__wodSim.goto('home'));
    await wait(500);
    await phase('집 걷기');
    await walkFor(SEG_MS);
    await phase('');
    // 동네
    await hooks(() => window.__wodSim.goto('town'));
    await wait(800);
    await phase('동네 걷기');
    await walkFor(SEG_MS + 1000);
    await phase('');
    // 박스 연습 3종
    for (const [ex, label] of [
      ['deadlift', '박스 데드리프트'],
      ['burpee', '박스 버피'],
      ['rowing', '박스 로잉'],
    ]) {
      await hooks(() => window.__wodSim.goto('home'));
      await wait(300);
      await hooks(() => window.__wodSim.goto('gym'));
      await page.waitForSelector('#plates:not([hidden])', { timeout: 8000 });
      await wait(600);
      await practiceKey(ex);
      await wait(400);
      await phase(label);
      await pullFor(SEG_MS);
      await phase('');
      const st = await hooks(() => window.__wodSim.state());
      (reps[label] ??= []).push(st.reps);
      await hooks(() => window.__wodSim.restart()); // 연습을 끝내고 시작 대기로(다음 연습 전에 원판 패널이 다시 보이게)
    }
    // 도움말 열고 닫기
    await hooks(() => window.__wodSim.goto('home'));
    await wait(500);
    await phase('도움말 열고 닫기');
    for (let i = 0; i < 3; i += 1) {
      await helpToggle(true);
      await wait(700);
      await helpToggle(false);
      await wait(500);
    }
    await phase('');
    const helpClosed = !(await hooks(() => window.__wodSim.helpOpen()));
    if (!helpClosed) errors.push('도움말이 안 닫혔다');
    laps.push({ lap, ...(await snapshot()) });
  }
  const gaps = await hooks(() => window.__gaps);
  const work = await hooks(() => window.__work);
  await ctx.close();
  return { mode, laps, gaps, work, reps, errors };
}

const report = [];
for (const mode of MODES) {
  console.error(`... ${mode} 측정 중`);
  report.push(await runMode(mode));
}
await browser.close();

// 출력
const userAgent = process.platform + ' ' + process.arch + ', node ' + process.version;
console.log(
  `# perf-check ${new Date().toISOString()} (${userAgent}), 바퀴 ${LAPS}, ${UNCAPPED ? '주사율 제한 해제' : '기본'}, ${url}`,
);
console.log('\n## 구간별 프레임 간격(ms), 모든 바퀴 합침');
console.log('모드 | 구간 | 프레임 수 | 평균 | 95% | 99% | 최대 | 100ms 넘음');
for (const r of report) {
  for (const [name, arr] of Object.entries(r.gaps)) {
    const s = stats(arr);
    console.log(
      `${r.mode} | ${name} | ${s.n} | ${f1(s.avg)} | ${f1(s.p95)} | ${f1(s.p99)} | ${f1(s.max)} | ${s.hitch}`,
    );
  }
}
console.log('\n## 구간별 게임 rAF 콜백의 JS 시간(ms), 모든 바퀴 합침');
console.log('모드 | 구간 | 평균 | 95% | 99% | 최대');
for (const r of report) {
  for (const [name, arr] of Object.entries(r.work)) {
    const s = stats(arr);
    console.log(`${r.mode} | ${name} | ${f1(s.avg)} | ${f1(s.p95)} | ${f1(s.p99)} | ${f1(s.max)}`);
  }
}
console.log('\n## 전체 프레임 간격(ms)');
console.log('모드 | 프레임 수 | 평균 | 95% | 99% | 최대 | 100ms 넘음');
for (const r of report) {
  const s = stats(Object.values(r.gaps).flat());
  console.log(
    `${r.mode} | ${s.n} | ${f1(s.avg)} | ${f1(s.p95)} | ${f1(s.p99)} | ${f1(s.max)} | ${s.hitch}`,
  );
}
console.log('\n## 바퀴 끝 메모리(강제 GC 뒤)');
console.log('모드 | 바퀴 | JS 힙 MB | 힙 총 MB | DOM 노드 | 리스너 | 지오메트리 | 텍스처');
for (const r of report) {
  for (const l of r.laps) {
    console.log(
      `${r.mode} | ${l.lap} | ${l.heapMB.toFixed(2)} | ${l.totalHeapMB.toFixed(2)} | ${l.nodes} | ${l.listeners} | ${l.geometries} | ${l.textures}`,
    );
  }
}
console.log('\n## 힙 추세');
for (const r of report) {
  const hs = r.laps.map((l) => l.heapMB);
  // 1바퀴 뒤부터(첫 바퀴는 지연 로딩과 캐시 채우기) 바퀴당 평균 증가량
  const tail = hs.slice(1);
  const slope = tail.length > 1 ? (tail[tail.length - 1] - tail[0]) / (tail.length - 1) : 0;
  const nodes = r.laps.map((l) => l.nodes);
  const listeners = r.laps.map((l) => l.listeners);
  console.log(
    `${r.mode}: 시작 ${hs[0].toFixed(2)} MB, 1바퀴 뒤 ${hs[1].toFixed(2)} MB, 마지막 ${hs[hs.length - 1].toFixed(2)} MB, 1바퀴 뒤부터 바퀴당 ${slope >= 0 ? '+' : ''}${slope.toFixed(3)} MB, DOM 노드 ${nodes[1]} -> ${nodes[nodes.length - 1]}, 리스너 ${listeners[1]} -> ${listeners[listeners.length - 1]}`,
  );
}
console.log('\n## 입력이 실제로 들어갔는지(박스 연습 렙, 바퀴별)');
for (const r of report) console.log(`${r.mode}: ${JSON.stringify(r.reps)}`);
const allErrors = report.flatMap((r) => r.errors.map((e) => `${r.mode}: ${e}`));
console.log(`\n오류 ${allErrors.length}건`);
for (const e of allErrors) console.log(`  ${e}`);
process.exit(allErrors.length ? 1 : 0);
