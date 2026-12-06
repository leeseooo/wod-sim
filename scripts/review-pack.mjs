// 검수 자료 묶음: ChatGPT 검수에 그래픽, 애니메이션, 조작감까지 보이도록 플레이 영상과 스크린샷을 만든다(개발 서버가 떠 있어야 한다).
// 사용: node scripts/review-pack.mjs [url] [male|female]   기본 http://127.0.0.1:5173/index.html male
// 조작은 S 하나다(STEP 21-4). 봇이 막대를 보고 스페이스를 톡 누르며, 폴더 이름 끝에 -S 가 붙는다.
// 결과: review-pack/<브랜치>@<커밋>/ 안에 play.mp4, 스크린샷, SUMMARY.md. review-pack/ 은 git 에 올리지 않는다(.gitignore). 사람이 ChatGPT 대화에 직접 첨부한다.
//
// 영상은 실제 시간으로 흐른다: 집 걷기, 동네 걷기, 연습 6종(데드리프트, 버피, 로잉, 스키에르그, 월볼, 스러스터) 각 12~15초(스크린샷은 시작, 중간, 끝 무렵),
// 검증 WOD mix2 앞 55초(운동 전환 포함)와 결과, 12분 WOD 앞 25초와 결과. 결과로 넘어가는 구간만 건너뛴다.
// 키 입력은 걷기는 진짜 키보드, 운동은 개발 훅의 봇이 실제 시간 속도로 대신 누른다. 사람의 손맛 검수를 대신하지 않는다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/index.html';
const sex = process.argv[3] === 'female' ? 'female' : 'male';
const control = 'S'; // 조작은 S 하나다(STEP 21-4). 예전 4번째 인자(조작)는 더 받지 않는다
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const branch = git('rev-parse', '--abbrev-ref', 'HEAD').replace(/[^\w.-]+/g, '-');
const sha = git('rev-parse', '--short', 'HEAD');
const outDir = path.resolve('review-pack', `${branch}@${sha}-${sex}-${control}`);
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle'],
});
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 720 } },
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
    errors.push(`console.error: ${m.text()}`);
});
await page.addInitScript((s) => {
  try {
    if (!localStorage.getItem('wod-sim.profile'))
      localStorage.setItem(
        'wod-sim.profile',
        JSON.stringify({ created: true, name: '리뷰어', sex: s }),
      );
    // 첫 도움말이 영상 앞을 가리지 않게 본 것으로 쳐 둔다
    localStorage.setItem('wod-sim.settings', JSON.stringify({ v: 1, introSeen: true }));
  } catch {}
}, sex);

const shots = [];
const shot = async (name, note) => {
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  shots.push([`${name}.png`, note]);
};
const hook = (fn, arg) => page.evaluate(fn, arg);
const hold = async (code, ms) => {
  await page.keyboard.down(code);
  await page.waitForTimeout(ms);
  await page.keyboard.up(code);
};
// 봇이 실제 시간 속도로 sec 초 동안 대신 누른다(화면 프레임마다 지난 시간만큼만 진행)
const realtime = (kind, sec) =>
  page.evaluate(
    ([k, s]) =>
      new Promise((resolve) => {
        const t0 = performance.now();
        let last = t0;
        const tick = async (now) => {
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          if (dt > 0) await window.__wodSim.botAdvance(k, dt);
          if (now - t0 < s * 1000) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      }),
    [kind, sec],
  );

let videoPath;
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__wodSim, null, { timeout: 15000 });
  await page.waitForTimeout(2500);
  await shot('01-home', '집 안(시작 장면)');
  // 캐릭터 만들기 화면: 성별에 맞는 몸이 미리보기에 나온다
  await hook(() => window.__wodSim.openCreator());
  await page.waitForTimeout(1500);
  await shot('01b-creator', '캐릭터 만들기 화면');
  await hook(() => window.__wodSim.closeCreator());
  await page.waitForTimeout(500);
  await hold('KeyD', 1500);
  await hold('KeyS', 1500);
  await page.waitForTimeout(500);

  await hook(() => window.__wodSim.goto('town'));
  await page.waitForTimeout(2000);
  await hold('KeyD', 3000);
  await shot('02-town', '동네 걷기');

  await hook(() => window.__wodSim.goto('gym'));
  await page.waitForSelector('#plates:not([hidden])', { timeout: 8000 });
  await page.waitForTimeout(1500);
  await shot('03-box-ready', '박스 안, 시작 대기');
  await hook(() => window.__wodSim.setManual(true));
  for (const [ex, sec] of [
    ['deadlift', 15],
    ['burpee', 12],
    ['rowing', 12],
    ['skierg', 12], // STEP 25 새 운동
    ['wallball', 14],
    ['thruster', 14],
  ]) {
    await hook((e) => window.__wodSim.practice(e), ex);
    await page.waitForTimeout(300);
    await shot(`04-practice-${ex}-start`, `연습 ${ex} 시작 자세`);
    await realtime('pace', sec / 2);
    // 옛 이름(04-practice-<운동>)은 중간 자세로 그대로 둔다
    await shot(`04-practice-${ex}`, `연습 ${ex} 중간`);
    await realtime('pace', sec / 2 - 1);
    await shot(`04-practice-${ex}-end`, `연습 ${ex} 끝 무렵`);
    await realtime('pace', 1);
  }

  // STEP 25 검증 WOD(월볼, 스러스터, 스키에르그 2라운드): 운동이 바뀌는 곳까지 실제 속도로 본 뒤 끝까지 건너뛴다
  await hook(() => window.__wodSim.restart());
  await hook(() => window.__wodSim.setManual(true));
  await hook(() => window.__wodSim.setWod('mix2'));
  await page.waitForTimeout(600);
  await hook(() => window.__wodSim.start());
  await realtime('pace', 30);
  await shot('04-mix2-30s', '검증 WOD mix2 30초(월볼에서 스러스터로)');
  await realtime('pace', 25);
  await shot('04-mix2-55s', '검증 WOD mix2 55초(스키에르그)');
  await hook(() => window.__wodSim.botAdvance('pace', 400));
  await page.waitForTimeout(1500);
  await shot('04-mix2-result', '검증 WOD mix2 결과');
  await hook(() => window.__wodSim.restart());
  await hook(() => window.__wodSim.setWod('amrap12'));

  // 연습을 끝내고 WOD 시작 화면으로 돌아온 뒤 시작한다(연습 중에는 start 가 무시된다)
  await hook(() => window.__wodSim.restart());
  await hook(() => window.__wodSim.setManual(true));
  await page.waitForTimeout(800);
  await shot('04-wod-ready', 'WOD 시작 대기');
  await hook(() => window.__wodSim.start());
  const ph = await hook(() => window.__wodSim.wodState().phase);
  if (ph !== 'run') errors.push(`WOD 가 시작되지 않았다(phase ${ph})`);
  await realtime('pace', 12);
  await shot('05-wod-12s', 'WOD 12초');
  await realtime('pace', 13);
  await hook(() => window.__wodSim.botAdvance('pace', 720)); // 남은 시간은 건너뛴다
  await page.waitForTimeout(1500);
  await shot('06-result', 'WOD 결과');
  await page.waitForTimeout(3000);

  await hook(() => window.__wodSim.openWardrobe());
  await page.waitForTimeout(1200);
  await shot('07-wardrobe', '옷장');
  await hook(() => window.__wodSim.closeWardrobe());
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(800);
  await shot('08-help', '도움말');
} finally {
  videoPath = await page.video()?.path();
  await ctx.close();
  await browser.close();
}

let mp4 = null;
if (videoPath && fs.existsSync(videoPath)) {
  mp4 = path.join(outDir, 'play.mp4');
  try {
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        videoPath,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-crf',
        '28',
        '-movflags',
        '+faststart',
        mp4,
      ],
      { stdio: 'inherit' },
    );
    fs.rmSync(videoPath);
  } catch {
    mp4 = videoPath; // ffmpeg 가 없으면 webm 그대로 둔다
  }
}

const commits = git('log', '--format=- %h %s', 'origin/main..HEAD')
  .split('\n')
  .slice(0, 30)
  .join('\n');
const sizeMb = (f) => (fs.statSync(f).size / 1048576).toFixed(1);
fs.writeFileSync(
  path.join(outDir, 'SUMMARY.md'),
  [
    `# 검수 자료 (${branch}@${sha}, 캐릭터 ${sex}, 조작 ${control})`,
    '',
    `- 영상: ${mp4 ? `${path.basename(mp4)} (${sizeMb(mp4)}MB)` : '만들지 못함'}`,
    '- 영상 내용: 집 걷기, 동네 걷기, 박스에서 연습 6종(데드리프트, 버피, 로잉, 스키에르그, 월볼, 스러스터), 검증 WOD mix2 앞 55초와 결과, 12분 WOD 앞 25초와 결과. 건너뛴 구간 말고는 실제 속도다.',
    '- 한계: 걷기만 진짜 키보드 입력이고 운동은 봇이 대신 누른다. 봇은 타이밍을 정확히 맞추므로 박자를 타는 맛과 판정 창이 너그러운지는 영상으로 알 수 없다. 손맛과 재미는 사람이 직접 플레이해서 판단해야 한다.',
    `- 화면 오류: ${errors.length ? errors.join(' / ') : '없음'}`,
    '',
    '## 스크린샷',
    ...shots.map(([f, n]) => `- ${f}: ${n}`),
    '',
    '## main 이후 커밋(최근 30개)',
    commits,
    '',
  ].join('\n'),
);
console.log(`만듦: ${outDir}`);
console.log(fs.readdirSync(outDir).join('\n'));
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
}
