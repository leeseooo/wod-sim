// 디자인 시스템 점검(STEP 22-0)용 화면 모음: 지금 나오는 화면을 빠짐없이 찍는다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/design-audit-shots.mjs <출력폴더> [url]   기본 http://127.0.0.1:5173/index.html
//   예) node scripts/design-audit-shots.mjs docs/assets/step22-0/before http://127.0.0.1:5222/index.html
//   ONLY=box,gym 처럼 세션 이름을 주면 그 세션만 다시 찍는다(세션 이름은 아래 session('...') 첫 인자).
// 결과: <출력폴더>/NN-이름.png (뷰포트 크기 그대로, 줄이지 않는다) 와 INDEX.md(파일, 화면, 찍은 순서).
// 파일 이름 NN-이름 은 고정이다. 나중에 같은 스크립트로 after 를 찍어 한 장씩 견주려는 것이다.
//
// 지키는 것
//  - 게임 소스는 고치지 않는다. 개발 훅(window.__wodSim)과 localStorage 씨앗만 쓴다.
//  - 실제 동네(local/ 의 town-data.json)가 찍히면 안 된다: 시작할 때 서버의 load.js 에 실제 데이터가 없는지 보고,
//    로우폴리 기본 동네에서 guide() 가 null 인지 첫 화면에서 한 번 더 본다. 어긋나면 하나도 찍지 않고 멈춘다.
//  - 미니맵과 길 안내 화면은 시험용 가짜 동네(src/world/real/fixture.js)를 Playwright 라우트로 끼워 넣어 찍는다.
//    실제 지리가 아닌 합성 데이터이고, INDEX.md 에 그렇게 적는다.
//  - 프로필 이름은 「테스트」다. 사람 이름이나 개인 정보를 넣지 않는다.
//  - 3D 화면은 HUD 를 스타일 태그로 가려서(페이지 쪽에서만) 모델만 찍는다.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { LEVEL_XP, WALLET_KEY, createWallet, serializeWallet } from '../src/core/economy.js';

const outArg = process.argv[2];
if (!outArg) {
  console.error('사용: node scripts/design-audit-shots.mjs <출력폴더> [url]');
  process.exit(2);
}
const url = process.argv[3] ?? 'http://127.0.0.1:5173/index.html';
const outDir = path.resolve(outArg);
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',').map((s) => s.trim())) : null;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// ---------- 안전 확인: 서버가 실제 동네 데이터를 싣고 있으면 멈춘다 ----------
{
  const loadUrl = new URL('/src/world/real/load.js', url);
  let src = '';
  try {
    src = await (await fetch(loadUrl)).text();
  } catch (e) {
    console.error(`서버에 닿지 않는다(${loadUrl}): ${e.message}`);
    process.exit(2);
  }
  if (!src.includes('Object.assign({})')) {
    console.error(
      '중단: 이 서버는 실제 동네 데이터(local/town-data.json)를 싣고 있다. local/ 이 없는 작업 트리의 서버로 다시 하세요.',
    );
    process.exit(3);
  }
}

fs.mkdirSync(outDir, { recursive: true });
if (!only) for (const f of fs.readdirSync(outDir)) if (/^\d\d-.*\.png$/.test(f)) fs.rmSync(path.join(outDir, f));

const records = []; // { file, screen, how }
const failed = []; // { name, reason }
const errors = []; // 콘솔 오류
const FATAL = Symbol('fatal');

const rich = serializeWallet({
  ...createWallet(),
  yen: 45000,
  xp: LEVEL_XP[15], // 레벨 16: 옷가게에 살 수 있는 옷이 여럿 나온다
  level: 16,
  runs: 3,
});

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle'],
});

// 세션 하나 = 새 브라우저 맥락 하나(저장소가 비어 있는 채로 시작한다)
// opts: sex, seed(false 면 프로필 없음 = 첫 실행), wallet(직렬화한 지갑), fixture(가짜 동네), phone, wait
async function session(id, opts, fn) {
  if (only && !only.has(id)) return;
  console.log(`== 세션 ${id}`);
  const phone = !!opts.phone;
  const ctx = await browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    hasTouch: phone,
    isMobile: phone,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${id}] pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      errors.push(`[${id}] console.error: ${m.text().slice(0, 300)}`);
  });
  if (opts.seed !== false)
    await page.addInitScript(
      (o) => {
        try {
          if (!localStorage.getItem('wod-sim.profile')) {
            localStorage.setItem(
              'wod-sim.profile',
              JSON.stringify({ created: true, name: '테스트', sex: o.sex }),
            );
            localStorage.setItem('wod-sim.settings', JSON.stringify({ v: 1, introSeen: true }));
            if (o.wallet) localStorage.setItem(o.walletKey, o.wallet);
          }
        } catch {}
      },
      { sex: opts.sex ?? 'male', wallet: opts.wallet ?? null, walletKey: WALLET_KEY },
    );
  if (opts.fixture)
    await page.route('**/src/world/real/load.js*', async (route) => {
      const r = await route.fetch();
      const body = (await r.text()).replace(
        '/* #__PURE__ */ Object.assign({})',
        "({ fx: () => import('/src/world/real/fixture.js').then((m) => m.makeFixtureTown()) })",
      );
      await route.fulfill({ response: r, body });
    });
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 120000 });
  await page.waitForTimeout(opts.wait ?? 2500);

  const H = (name, ...args) =>
    page.evaluate(([n, a]) => window.__wodSim[n](...a), [name, args]);
  const wait = (ms) => page.waitForTimeout(ms);
  const press = async (key, n = 1) => {
    for (let i = 0; i < n; i += 1) {
      await page.keyboard.press(key);
      await page.waitForTimeout(80);
    }
  };
  const shot = async (file, screen, how) => {
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(outDir, `${file}.png`) });
    records.push({ file: `${file}.png`, screen, how });
    console.log(`  찍음 ${file}`);
  };
  // 3D 점검용: HUD 를 가린다(껐다 켤 수 있다). 모델만 보이게 하려는 것이라 소스는 건드리지 않는다.
  const hideHud = (on) =>
    page.evaluate((flag) => {
      let s = document.getElementById('da-hide');
      if (!s) {
        s = document.createElement('style');
        s.id = 'da-hide';
        s.textContent =
          '#hud,#world-hud,#plates,#side,#music,.rb,#fade,#start,#result{visibility:hidden !important}';
        document.head.append(s);
      }
      s.disabled = !flag;
    }, on);
  // 문, 스테이션, NPC 가까이에 서면 월드 HUD 에 E 안내가 뜬다. 지금 보이는 안내 글(없으면 null)
  const promptNow = () =>
    page.evaluate(() => {
      for (const id of ['w-door', 'w-talk']) {
        const n = document.getElementById(id);
        if (n && !n.hidden && n.textContent.trim()) return n.textContent.trim().replace(/\s+/g, ' ');
      }
      return null;
    });
  // 한 장면(스텝): 실패하면 최대 3번까지 다시 한다. 끝내 안 되면 못 찍음으로 남기고 다음으로 간다.
  const step = async (name, fnStep, tries = 3) => {
    let last = null;
    for (let i = 1; i <= tries; i += 1) {
      try {
        await fnStep();
        return true;
      } catch (e) {
        if (e && e[FATAL]) throw e;
        last = e;
        console.log(`  다시 시도 ${name} (${i}/${tries}): ${String(e.message).split('\n')[0]}`);
        await page.waitForTimeout(600);
      }
    }
    failed.push({ name, reason: String(last?.message ?? last).split('\n')[0] });
    return false;
  };
  const S = { page, H, wait, press, shot, hideHud, promptNow, step };
  try {
    await fn(S);
  } catch (e) {
    if (e && e[FATAL]) {
      await ctx.close();
      throw e;
    }
    failed.push({ name: `세션 ${id}`, reason: String(e.message).split('\n')[0] });
  } finally {
    await ctx.close().catch(() => {});
  }
}

const fatal = (msg) => {
  const e = new Error(msg);
  e[FATAL] = true;
  return e;
};

// 다음 훅 호출로 문, NPC, 스테이션 앞에 선다(prompt 가 뜰 때까지 방향으로 조금씩 걷는다)
async function standAt(S, x, z, dir = {}) {
  await S.H('teleport', x, z);
  await S.H('walk', dir, 0.3);
  await S.wait(600);
  const p = await S.promptNow();
  if (!p) throw new Error(`prompt 가 뜨지 않았다(${x}, ${z})`);
  return p;
}

// ================= 세션 =================
try {
  // ---- 1. 로우폴리 기본 동네(첫 장: 안전 확인) ----
  await session('town-low', { sex: 'male' }, async (S) => {
    const g = await S.H('guide');
    if (g !== null) throw fatal('중단: 로우폴리 기본 동네가 아니다(guide() 가 null 이 아니다). 실제 동네가 로드됐을 수 있다.');
    await S.step('01-town-low-hud', async () => {
      await S.H('goto', 'town', 'home-door');
      await S.wait(1500);
      await S.H('walk', { right: true }, 1.2);
      await S.wait(800);
      await S.shot(
        '01-town-low-hud',
        '동네 걷기(로우폴리 기본 동네). 장소 칩, 조작 안내, 위쪽 안내 줄',
        "goto('town','home-door') -> walk({right:true},1.2)",
      );
    });
    await S.step('02-town-low-door-prompt', async () => {
      await S.H('goto', 'town', 'gym-door');
      await S.wait(1500);
      let p = null;
      for (let i = 0; i < 12 && !p; i += 1) {
        await S.H('walk', { down: true }, 0.15);
        await S.wait(120);
        p = await S.promptNow();
      }
      if (!p) throw new Error('박스 문 prompt 가 뜨지 않았다');
      await S.shot(
        '02-town-low-door-prompt',
        '박스 문 앞 E 안내(로우폴리 기본 동네)',
        "goto('town','gym-door') -> walk({down:true},0.15) 를 안내가 뜰 때까지 반복",
      );
    });
  });

  // ---- 2. 첫 실행: 프로필이 없다 ----
  await session('first', { seed: false, wait: 1500 }, async (S) => {
    await S.step('03-creator-male', async () => {
      if (!(await S.H('creatorOpen'))) throw new Error('캐릭터 만들기가 열려 있지 않다');
      await S.shot('03-creator-male', '캐릭터 만들기(첫 실행, 남성 기본값)', '저장소가 빈 채로 열면 자동으로 열린다(훅 호출 없음)');
    });
    await S.step('04-creator-female', async () => {
      await S.press('ArrowDown');
      await S.press('ArrowRight');
      await S.wait(800);
      await S.shot('04-creator-female', '캐릭터 만들기(여성으로 바꾼 모습)', '키보드 ArrowDown -> ArrowRight');
    });
    await S.step('05-first-help', async () => {
      await S.press('Enter');
      await S.wait(1500);
      if (!(await S.H('helpOpen'))) throw new Error('첫 도움말이 열리지 않았다');
      await S.shot('05-first-help', '첫 도움말(캐릭터를 만든 직후 자동으로 열림)', '캐릭터 만들기에서 Enter 로 끝내기');
    });
  });

  // ---- 3. 집, 옷장(레벨 1), 다음 날 ----
  await session('home', { sex: 'male' }, async (S) => {
    await S.step('06-home-hud', async () => {
      await S.H('goto', 'home');
      await S.wait(1200);
      await S.shot(
        '06-home-hud',
        '집 안(시작 장면). 장소 칩, 날짜 칩, 위쪽 안내 줄, 조작 안내',
        "시작 장면(seed 프로필)에서 goto('home')",
      );
    });
    await S.step('07-home-wardrobe-prompt', async () => {
      const p = await standAt(S, -0.31, -1.4);
      await S.shot('07-home-wardrobe-prompt', `집 옷장 앞 E 안내(${p})`, "teleport(-0.31,-1.4) -> walk({},0.3)");
    });
    await S.step('08-home-bed-prompt', async () => {
      const p = await standAt(S, -1.5, 0.15);
      await S.shot('08-home-bed-prompt', `집 침대 앞 E 안내(${p})`, "teleport(-1.5,0.15) -> walk({},0.3)");
    });
    await S.step('09-wardrobe-wear', async () => {
      await S.H('openWardrobe');
      await S.wait(1500);
      await S.shot('09-wardrobe-wear', '옷장: 입기 탭(레벨 1, 기본 옷만 가짐)', 'openWardrobe()');
    });
    await S.step('10-wardrobe-shop-locked', async () => {
      await S.press('Tab');
      await S.wait(600);
      await S.shot('10-wardrobe-shop-locked', '옷장: 상점 탭(레벨 1이라 전부 잠김)', "openWardrobe() -> Tab");
    });
    await S.H('closeWardrobe');
    await S.wait(500);
    await S.step('11-home-next-morning', async () => {
      await S.H('sleep');
      await S.wait(2000);
      await S.shot('11-home-next-morning', '잔 뒤 다음 날 아침(날짜 칩과 아침 줄)', "침대에서 E 와 같은 sleep()");
    });
  });

  // ---- 4. 가짜 동네(시험용 합성 데이터): 미니맵, 길 안내 ----
  await session('town-fixture', { sex: 'male', fixture: true, wait: 4000 }, async (S) => {
    await S.step('12-town-fixture-hud', async () => {
      await S.H('goto', 'town');
      await S.wait(2500);
      if ((await S.H('guide')) === null) throw new Error('가짜 동네가 로드되지 않았다');
      await S.shot(
        '12-town-fixture-hud',
        '동네 걷기(시험용 가짜 동네). 미니맵, 길 안내 화살표, 위쪽 길 안내 줄, 건너뛰기 단추',
        "라우트로 fixture.js 를 끼운 뒤 goto('town')",
      );
    });
    await S.step('13-town-fixture-bigmap', async () => {
      await S.press('KeyN');
      await S.wait(900);
      await S.shot('13-town-fixture-bigmap', '큰 지도(N 키, 시험용 가짜 동네)', "goto('town') -> N 키");
      await S.press('KeyN');
      await S.wait(500);
    });
    await S.step('14-town-fixture-door-prompt', async () => {
      const g = await S.H('guide');
      // 박스 건물 계단(가짜 동네 -110, -33) 근처로 간다. 문 안내가 뜰 때까지 몇 곳을 본다.
      const spots = [
        [-110, -31],
        [-110, -33],
        [-109, -32],
        [-111, -32],
      ];
      let p = null;
      for (const [x, z] of spots) {
        await S.H('teleport', x, z);
        await S.H('walk', {}, 0.3);
        await S.wait(500);
        p = await S.promptNow();
        if (p) break;
      }
      if (!p) throw new Error(`문 prompt 가 뜨지 않았다 (guide ${JSON.stringify(g).slice(0, 80)})`);
      await S.shot('14-town-fixture-door-prompt', `박스 건물 문 앞 E 안내(${p}, 시험용 가짜 동네)`, "teleport(-110,-31) -> walk({},0.3)");
    });
  });

  // ---- 5. 박스 안(걷는 장소) ----
  await session('box', { sex: 'male' }, async (S) => {
    await S.H('setManual', true);
    await S.step('15-box-hud', async () => {
      await S.H('goto', 'box', 'entry');
      await S.H('npcAdvance', 0.5);
      await S.wait(800);
      await S.shot('15-box-hud', '박스 안 걷기. 장소 칩, 날짜 칩, 위쪽 줄, 조작 안내, 음악 패널', "setManual(true) -> goto('box','entry') -> npcAdvance(0.5)");
    });
    await S.step('16-box-platform-prompt', async () => {
      const p = await standAt(S, 0, 2.2);
      await S.shot('16-box-platform-prompt', `운동 자리 문 앞 E 안내(${p})`, "teleport(0,2.2) -> walk({},0.3)");
    });
    await S.step('17-box-competition-prompt', async () => {
      const p = await standAt(S, 2.0, 3.0);
      await S.shot('17-box-competition-prompt', `대회 접수판 앞 E 안내(${p})`, "teleport(2.0,3.0) -> walk({},0.3)");
    });
    await S.step('18-box-talk-prompt', async () => {
      await S.H('teleport', 1.35, -2.0);
      await S.H('walk', {}, 1.5);
      const t = (await S.H('npcAdvance', 0.05)).talk;
      const p = await S.promptNow();
      if (!p) throw new Error(`NPC 말 걸기 prompt 가 없다(talk ${JSON.stringify(t)})`);
      await S.shot('18-box-talk-prompt', `NPC 말 걸기 안내(${p})`, "teleport(1.35,-2.0) -> walk({},1.5) -> npcAdvance(0.05)");
    });
    await S.step('19-box-dialog-before', async () => {
      await S.H('interact');
      await S.wait(500);
      await S.shot('19-box-dialog-before', 'NPC 대화창(운동 전 대사)', "말 걸기 안내 앞에서 interact()");
    });
    // 한 판을 끝내고 나와서 운동 후 대사를 본다
    await S.step('20-box-dialog-after', async () => {
      await S.H('goto', 'gym');
      await S.wait(1200);
      await S.H('start');
      await S.H('botAdvance', 'pace', 720);
      await S.H('botAdvance', 'pace', 1);
      await S.wait(800);
      if ((await S.H('wodState')).phase !== 'done') throw new Error('WOD 가 끝나지 않았다');
      if (!(await S.H('leaveGym'))) throw new Error('박스에서 나가지 못했다');
      await S.wait(1200);
      await S.H('teleport', 1.35, -2.0);
      await S.H('walk', {}, 1.5);
      await S.H('npcAdvance', 0.05);
      await S.H('interact');
      await S.wait(500);
      await S.shot('20-box-dialog-after', 'NPC 대화창(운동 후 대사)', "goto('gym') -> start -> botAdvance('pace',720) -> botAdvance('pace',1) -> leaveGym -> teleport(1.35,-2.0) -> interact");
    });
  });

  // ---- 6. 박스에서 운동(WOD 장면) ----
  await session('gym', { sex: 'male' }, async (S) => {
    await S.step('21-gym-start', async () => {
      await S.H('goto', 'gym');
      await S.wait(2000);
      await S.shot(
        '21-gym-start',
        'WOD 시작 안내(#start): 오늘의 훈련 줄, 시간 압축 줄, 조작 안내. 왼쪽 원판 패널(#plates), 오른쪽 옆 메뉴(연습, WOD 시작 화면, 박스에서 나가기)',
        "goto('gym') (수동 모드 아님)",
      );
    });
    await S.step('22-gym-start-10x', async () => {
      await S.H('setTimeScale', 10);
      await S.wait(600);
      await S.shot('22-gym-start-10x', 'WOD 시작 안내: 시간 압축 10배속을 고른 모습', "goto('gym') -> setTimeScale(10)");
      await S.H('setTimeScale', 1);
    });
    await S.step('23-gym-plates-changed', async () => {
      await S.H('setBarbell', 'bar45', ['p45', 'p35', 'p25']);
      await S.wait(800);
      await S.shot('23-gym-plates-changed', '원판 패널(#plates): 원판을 바꾼 뒤(총 무게 바뀜)', "setBarbell('bar45',['p45','p35','p25'])");
      await S.H('setBarbell', 'bar45', ['p45']);
    });
    await S.step('24-gym-practice-deadlift', async () => {
      await S.H('practice', 'deadlift');
      await S.wait(900);
      await S.shot('24-gym-practice-deadlift', '연습 중(데드리프트): 옆 메뉴에서 연습 버튼이 눌린 상태, 시계 대신 연습 표시', "practice('deadlift')");
    });
    await S.H('restart');
    await S.H('setManual', true);
    await S.wait(500);
    await S.step('25-wod-deadlift', async () => {
      await S.H('start');
      await S.H('botAdvance', 'pace', 6);
      await S.wait(300);
      await S.shot('25-wod-deadlift', 'WOD 플레이 HUD(데드리프트): 시계, 라운드, 운동 이름, 횟수, 점수, 스태미나, 리듬 막대, 콤보, 판정 글', "start() -> botAdvance('pace',6)");
    });
    await S.step('26-wod-burpee', async () => {
      for (let i = 0; i < 60; i += 1) {
        if ((await S.H('wodState')).ex !== 'deadlift') break;
        await S.H('botAdvance', 'pace', 2);
      }
      await S.H('botAdvance', 'pace', 3);
      await S.shot('26-wod-burpee', 'WOD 플레이 HUD(버피)', "(데드리프트 횟수를 채울 때까지) botAdvance('pace',2) -> botAdvance('pace',3)");
    });
    await S.step('27-wod-rowing', async () => {
      for (let i = 0; i < 60; i += 1) {
        if ((await S.H('wodState')).ex !== 'burpee') break;
        await S.H('botAdvance', 'pace', 2);
      }
      await S.H('botAdvance', 'pace', 3);
      await S.shot('27-wod-rowing', 'WOD 플레이 HUD(로잉)', "(버피 횟수를 채울 때까지) botAdvance('pace',2) -> botAdvance('pace',3)");
    });
    await S.step('28-wod-result', async () => {
      await S.H('botAdvance', 'pace', 720);
      await S.H('botAdvance', 'pace', 1);
      await S.wait(2200);
      if ((await S.H('wodState')).phase !== 'done') throw new Error('결과 화면이 열리지 않았다');
      await S.shot('28-wod-result', '결과 화면(#result): 점수, 라운드, 보상, 기록 갱신, 성장', "(WOD 도중) botAdvance('pace',720) -> botAdvance('pace',1)");
    });
    await S.step('29-gym-start-log', async () => {
      await S.H('setManual', false);
      await S.H('restart');
      await S.wait(1500);
      await S.shot('29-gym-start-log', 'WOD 시작 안내에 훈련 기록이 붙은 모습(한 판 끝낸 뒤)', "(결과 화면) setManual(false) -> restart()");
    });
  });

  // ---- 7. 옷장 상점(살 수 있는 지갑) ----
  await session('wardrobe-rich', { sex: 'male', wallet: rich }, async (S) => {
    await S.step('30-wardrobe-shop-focus', async () => {
      await S.H('openWardrobe');
      await S.wait(1200);
      await S.press('Tab');
      await S.wait(500);
      for (let i = 0; i < 12; i += 1) {
        const can = await S.page.evaluate(() => !!document.querySelector('.wr-item.on .wr-act.can'));
        if (can) break;
        await S.press('ArrowDown');
      }
      await S.wait(500);
      await S.shot('30-wardrobe-shop-focus', '옷장 상점: 살 수 있는 옷을 가리킨 모습(사기 전 입어 보기)', "(레벨 16, 45000원 지갑) openWardrobe() -> Tab -> ArrowDown 을 살 수 있는 줄까지");
    });
    await S.step('31-wardrobe-bought', async () => {
      await S.press('Enter');
      await S.wait(700);
      await S.shot('31-wardrobe-bought', '옷장 상점: 산 직후(메시지와 원 줄어듦)', "상점에서 Enter");
    });
    await S.step('32-wardrobe-shop-bottom', async () => {
      await S.press('ArrowRight');
      await S.wait(600);
      await S.shot('32-wardrobe-shop-bottom', '옷장 상점: 하의 칸', "ArrowRight");
    });
    await S.step('33-wardrobe-shop-shoes', async () => {
      await S.press('ArrowRight');
      await S.wait(600);
      await S.shot('33-wardrobe-shop-shoes', '옷장 상점: 신발 칸', "ArrowRight");
    });
    await S.step('34-wardrobe-wear-owned', async () => {
      await S.press('Tab');
      await S.press('ArrowLeft', 2);
      await S.wait(600);
      await S.shot('34-wardrobe-wear-owned', '옷장 입기 탭: 산 옷이 늘어난 상의 칸', "Tab -> ArrowLeft x2");
    });
  });

  // ---- 8. 도움말, 설정, 저장, 알림, 음악 ----
  await session('ui-misc', { sex: 'male' }, async (S) => {
    await S.step('35-help-top', async () => {
      await S.H('openHelp');
      await S.wait(800);
      await S.shot('35-help-top', '도움말 패널 맨 위(조작 안내)', "openHelp()");
    });
    await S.step('36-help-middle', async () => {
      await S.page.evaluate(() => {
        const b = document.querySelector('.hp-body');
        if (b) b.scrollTop = Math.round((b.scrollHeight - b.clientHeight) / 2);
      });
      await S.wait(400);
      await S.shot('36-help-middle', '도움말 패널 가운데', "openHelp() -> .hp-body 를 절반까지 스크롤");
    });
    await S.step('37-help-bottom', async () => {
      await S.page.evaluate(() => {
        const b = document.querySelector('.hp-body');
        if (b) b.scrollTop = b.scrollHeight;
      });
      await S.wait(400);
      await S.shot('37-help-bottom', '도움말 패널 맨 아래(설정, 조이패드, 저장 관리)', "openHelp() -> .hp-body 맨 아래로 스크롤");
    });
    await S.H('closeHelp');
    await S.wait(400);
    await S.step('38-music-panel', async () => {
      await S.H('goto', 'town', 'home-door');
      await S.wait(1200);
      const clicked = await S.page.evaluate(() => {
        const b = document.querySelector('#music .mu-fold');
        if (!b) return false;
        b.click();
        return true;
      });
      if (!clicked) throw new Error('음악 패널 펴기 단추가 없다');
      await S.wait(800);
      await S.shot('38-music-panel', '음악 패널을 펼친 모습(월드 화면 오른쪽 아래)', "goto('town','home-door') -> #music .mu-fold 클릭");
    });
    await S.step('39-notice-banner', async () => {
      await S.page.evaluate(() => localStorage.setItem('wod-sim.trainingLog', '{broken'));
      await S.page.reload();
      await S.page.waitForFunction(() => window.__wodSim);
      await S.wait(2500);
      if (!(await S.page.evaluate(() => !!document.querySelector('.rb-notice')))) throw new Error('알림 배너가 없다');
      await S.shot('39-notice-banner', '알림 배너(저장이 깨져 격리했다는 안내)', "localStorage 의 trainingLog 를 깨뜨린 뒤 새로고침");
    });
    await S.step('40-save-quarantine', async () => {
      await S.H('openHelp');
      await S.wait(600);
      await S.page.evaluate(() => {
        const b = document.querySelector('.hp-body');
        if (b) b.scrollTop = b.scrollHeight;
      });
      await S.wait(400);
      await S.shot('40-save-quarantine', '도움말 맨 아래 저장 관리: 격리된 저장 목록이 보이는 모습', "(깨진 저장 새로고침 뒤) openHelp() -> 맨 아래로 스크롤");
      await S.H('closeHelp');
    });
  });

  // ---- 9. 폰 화면 390x844 ----
  await session('phone', { sex: 'male', phone: true }, async (S) => {
    await S.step('41-phone-world-hud', async () => {
      await S.H('goto', 'home');
      await S.wait(1200);
      await S.shot('41-phone-world-hud', '폰 화면: 월드 HUD(집 안)', "390x844 터치 맥락, goto('home')");
    });
    await S.step('42-phone-wardrobe', async () => {
      await S.H('openWardrobe');
      await S.wait(1500);
      await S.shot('42-phone-wardrobe', '폰 화면: 옷장', "openWardrobe()");
      await S.H('closeWardrobe');
      await S.wait(400);
    });
    await S.step('43-phone-wod-start', async () => {
      await S.H('goto', 'gym');
      await S.wait(2000);
      await S.shot('43-phone-wod-start', '폰 화면: WOD 시작 안내', "goto('gym')");
    });
    await S.step('44-phone-wod-play', async () => {
      await S.H('setManual', true);
      await S.H('start');
      await S.H('botAdvance', 'pace', 6);
      await S.wait(300);
      await S.shot('44-phone-wod-play', '폰 화면: WOD 플레이 HUD(데드리프트)', "setManual(true) -> start() -> botAdvance('pace',6)");
    });
  });

  // ---- 10. 3D 점검(HUD 를 가린다) ----
  // 게임 카메라 거리에서 보이는 그대로 찍는다(근접 샷만 setCamera 로 가까이 간다).
  const poseShots = async (S, tag, sex) => {
    const base = sex === 'male' ? 70 : 74;
    const put = async (px, py, pz, dx, dy, dz, ty) => S.H('setCamera', px + dx, dy, pz + dz, px, ty ?? py, pz);
    await S.step(`${base}-3d-${tag}-deadlift-floor`, async () => {
      await S.H('goto', 'gym');
      await S.wait(1500);
      await S.H('setManual', true);
      await S.H('practice', 'deadlift');
      await S.wait(500);
      await S.H('setProgress', 0);
      const p = await S.H('probe');
      const [px, py, pz] = p.pelvis;
      await put(px, py, pz, 2.2, 1.0, 1.8, py * 0.9);
      await S.wait(300);
      await S.shot(`${base}-3d-${tag}-deadlift-floor`, `선수 근접(${sex === 'male' ? '남' : '여'}): 데드리프트 바닥 자세`, "goto('gym') -> setManual(true) -> practice('deadlift') -> setProgress(0) -> probe -> setCamera");
      await S.H('setProgress', 1);
      await S.H('setCamera', px + 2.2, 1.1, pz + 1.8, px, 1.0, pz);
      await S.wait(300);
      await S.shot(`${base + 1}-3d-${tag}-deadlift-lockout`, `선수 근접(${sex === 'male' ? '남' : '여'}): 데드리프트 락아웃`, "setProgress(1) -> setCamera");
    });
    await S.step(`${base + 2}-3d-${tag}-burpee`, async () => {
      await S.H('practice', 'burpee');
      await S.wait(500);
      let ok = false;
      for (let i = 0; i < 600; i += 1) {
        await S.H('botAdvance', 'pace', 0.05);
        const st = await S.H('state');
        if (st.phase === 'chest') {
          ok = true;
          break;
        }
      }
      if (!ok) throw new Error('버피 chest 단계에 닿지 못했다');
      const p = await S.H('probe');
      const [px, , pz] = p.pelvis;
      await S.H('setCamera', px + 1.9, 0.9, pz + 1.9, px, 0.3, pz);
      await S.wait(300);
      await S.shot(`${base + 2}-3d-${tag}-burpee`, `선수 근접(${sex === 'male' ? '남' : '여'}): 버피 가슴 닿는 자세`, "practice('burpee') -> botAdvance('pace',0.05) 를 chest 단계까지 -> probe -> setCamera");
    });
    await S.step(`${base + 3}-3d-${tag}-rowing`, async () => {
      await S.H('practice', 'rowing');
      await S.wait(500);
      let ok = false;
      for (let i = 0; i < 800; i += 1) {
        await S.H('botAdvance', 'pace', 0.05);
        const st = await S.H('state');
        if (st.phase === 'finish' || (st.phase === 'drive' && st.progress > 0.95)) {
          ok = true;
          break;
        }
      }
      if (!ok) throw new Error('로잉 피니시에 닿지 못했다');
      const p = await S.H('probe');
      const [px, py, pz] = p.pelvis;
      await S.H('setCamera', px + 2.4, 1.0, pz + 1.0, px, py * 0.9, pz);
      await S.wait(300);
      await S.shot(`${base + 3}-3d-${tag}-rowing`, `선수 근접(${sex === 'male' ? '남' : '여'}): 로잉 피니시 자세`, "practice('rowing') -> botAdvance('pace',0.05) 를 피니시까지 -> probe -> setCamera");
    });
  };

  await session('3d-male', { sex: 'male', wait: 3000 }, async (S) => {
    await S.hideHud(true);
    await S.step('50-3d-home-overview', async () => {
      await S.H('goto', 'home');
      await S.wait(1500);
      await S.shot('50-3d-home-overview', '3D: 집 전체 모습(게임 카메라)', "HUD 숨김 -> goto('home')");
    });
    await S.step('51-3d-town-home-door', async () => {
      await S.H('goto', 'town', 'home-door');
      await S.wait(1500);
      await S.H('walk', { right: true }, 0.3);
      await S.wait(800);
      await S.shot('51-3d-town-home-door', '3D: 동네 거리, 집 앞(로우폴리 기본 동네)', "goto('town','home-door') -> walk({right:true},0.3)");
    });
    await S.step('52-3d-town-box-door', async () => {
      await S.H('goto', 'town', 'gym-door');
      await S.wait(3000);
      await S.shot('52-3d-town-box-door', '3D: 동네 거리, 박스 앞(로우폴리 기본 동네)', "goto('town','gym-door')");
    });
    await S.step('53-3d-box-entry', async () => {
      await S.H('setManual', true);
      await S.H('goto', 'box', 'entry');
      await S.H('npcAdvance', 0.5);
      await S.wait(1000);
      await S.shot('53-3d-box-entry', '3D: 박스 입구에서 본 안쪽 전체', "setManual(true) -> goto('box','entry') -> npcAdvance(0.5)");
    });
    await S.step('54-3d-box-platform', async () => {
      await S.H('goto', 'box', 'platform');
      await S.H('npcAdvance', 0.3);
      await S.wait(900);
      await S.shot('54-3d-box-platform', '3D: 박스 안, 데드리프트 플랫폼 앞', "goto('box','platform') -> npcAdvance(0.3)");
    });
    await S.step('55-3d-box-rower', async () => {
      await S.H('teleport', -2.2, -0.6);
      await S.H('walk', {}, 0.3);
      await S.wait(900);
      await S.shot('55-3d-box-rower', '3D: 박스 안, 로잉 머신 자리(왼쪽 벽)', "teleport(-2.2,-0.6) -> walk({},0.3)");
    });
    await S.step('56-3d-box-burpee-floor', async () => {
      await S.H('teleport', -0.8, 3.0);
      await S.H('walk', {}, 0.3);
      await S.wait(900);
      await S.shot('56-3d-box-burpee-floor', '3D: 박스 안, 버피를 하는 빈 바닥(앞쪽 플라이오 박스 옆)', "teleport(-0.8,3.0) -> walk({},0.3)");
    });
    await S.step('57-3d-gym-deadlift', async () => {
      await S.H('goto', 'gym');
      await S.wait(1500);
      await S.H('practice', 'deadlift');
      await S.H('setProgress', 0);
      await S.wait(500);
      await S.shot('57-3d-gym-deadlift', '3D: 운동 장면, 데드리프트 자리(게임 카메라)', "goto('gym') -> practice('deadlift') -> setProgress(0)");
    });
    await S.step('58-3d-gym-burpee', async () => {
      await S.H('practice', 'burpee');
      await S.wait(700);
      await S.shot('58-3d-gym-burpee', '3D: 운동 장면, 버피 자리(게임 카메라)', "practice('burpee')");
    });
    await S.step('59-3d-gym-rowing', async () => {
      await S.H('practice', 'rowing');
      await S.wait(700);
      await S.shot('59-3d-gym-rowing', '3D: 운동 장면, 로잉 자리(게임 카메라)', "practice('rowing')");
    });
    await poseShots(S, 'male', 'male');
    await S.step('78-3d-npc-closeup', async () => {
      await S.H('goto', 'box', 'entry');
      await S.H('npcAdvance', 0.5);
      await S.wait(500);
      const list = await S.H('npcs');
      // 가만히 서 있는 NPC(sanghyun)를 고른다. 걷거나 운동 중인 NPC 는 뒷모습이나 잘린 머리로 찍힌다
      const n = list.find((x) => x.id === 'sanghyun') ?? list.find((x) => x.anim === 'idle') ?? list[0];
      if (!n) throw new Error('NPC 가 없다');
      // NPC 앞(yaw 방향 +)에서 2.4m 떨어져 가슴 높이에서 본다(머리부터 무릎까지 한 화면)
      const fx = Math.sin(n.yaw);
      const fz = Math.cos(n.yaw);
      await S.H('setCamera', n.x + fx * 2.4, 1.4, n.z + fz * 2.4, n.x, 1.0, n.z);
      await S.wait(400);
      await S.shot('78-3d-npc-closeup', `3D: 박스 NPC 근접(${n.id}, 동작 ${n.anim})`, "goto('box','entry') -> npcAdvance(0.5) -> npcs() -> setCamera(NPC 앞)");
    });
  });

  await session('3d-female', { sex: 'female', wait: 3000 }, async (S) => {
    await S.hideHud(true);
    await poseShots(S, 'female', 'female');
  });
} catch (e) {
  if (e && e[FATAL]) {
    console.error(e.message);
    await browser.close();
    process.exit(3);
  }
  throw e;
}
await browser.close();

// ---------- INDEX.md ----------
const esc = (s) => String(s).replace(/\|/g, '/').replace(/\n/g, ' ');
const sorted = [...records].sort((a, b) => a.file.localeCompare(b.file));
const lines = [
  '# STEP 22-0 before: 현재 화면 모음',
  '',
  `찍은 장수: ${sorted.length}장. 뷰포트 크기 그대로이고(PC 1280x720, 폰 390x844) 줄이지 않았다.`,
  '',
  '- 만든 스크립트: `scripts/design-audit-shots.mjs`. 개발 훅(`window.__wodSim`)과 localStorage 씨앗만 쓰고 게임 소스는 건드리지 않는다.',
  '- 프로필 이름은 「테스트」다. 동네는 로우폴리 기본 동네다(실제 동네 데이터 없음, 시작할 때 서버와 `guide()` 로 확인).',
  '- 12~14번(미니맵, 길 안내, 큰 지도, 문 안내)은 시험용 가짜 동네(`src/world/real/fixture.js`)를 끼워 찍었다. 실제 지리가 아니라 합성 데이터다.',
  '- 50번대 이상(3D 점검)은 HUD 를 스타일 태그로 가리고 모델만 찍었다. 근접 샷(70번대)만 카메라를 가까이 옮겼다.',
  '- 지갑은 기본(레벨 1)이고, 30~34번만 레벨 16, 45000원 지갑이다.',
  '',
  '| 파일 | 화면 | 어떻게 찍었나 (훅 호출 순서) |',
  '| --- | --- | --- |',
  ...sorted.map((r) => `| ${r.file} | ${esc(r.screen)} | ${esc(r.how)} |`),
  '',
  '## 못 찍은 화면',
  '',
  ...(failed.length
    ? failed.map((f) => `- ${f.name}: ${esc(f.reason)}`)
    : ['- 없음']),
  '',
  '## 콘솔 오류',
  '',
  ...(errors.length ? errors.map((e) => `- ${esc(e)}`) : ['- 없음(pageerror, console.error 모두)']),
  '',
];
fs.writeFileSync(path.join(outDir, 'INDEX.md'), lines.join('\n'));

const bytes = fs
  .readdirSync(outDir)
  .filter((f) => f.endsWith('.png'))
  .reduce((n, f) => n + fs.statSync(path.join(outDir, f)).size, 0);
console.log(`\n찍음 ${records.length}장, 못 찍음 ${failed.length}건, 콘솔 오류 ${errors.length}건, PNG 합계 ${(bytes / 1048576).toFixed(1)}MB`);
console.log(`폴더: ${outDir}`);
for (const f of failed) console.log(`못 찍음: ${f.name}: ${f.reason}`);
for (const e of errors) console.log(`오류: ${e}`);
if (failed.length || errors.length) process.exitCode = 1;
