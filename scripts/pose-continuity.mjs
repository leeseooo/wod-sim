// 운동 포즈가 끊기는 곳을 잰다. 개발 서버의 실제 게임에서 연습을 돌리고 매 프레임(1/60초) 뼈 위치를 읽어서
//   - 이어짐: 위치의 3차 차분(프레임 사이 가속이 바뀐 크기, m). 빠르지만 매끈한 동작은 작고, 속도가 갑자기 꺾이거나 멈췄다 가는 곳은 크게 나온다.
//   - 접촉: 발이 바닥 아래로 내려간 깊이(m)의 최댓값.
// 를 운동 여섯 종류(STEP 25 에 스키에르그, 월볼, 스러스터를 더함)와 남녀로 낸다. 기준을 넘으면 종료 코드 1.
// 새 운동은 뼈에 더해 장비(스키 손잡이, 월볼 공, 스러스터 바의 손잡이 자리)도 같은 기준으로 잰다. 기존 세 운동은 전과 같은 뼈만 잰다.
// 사용: node scripts/pose-continuity.mjs [url] [초=20] [--json 파일] [--ex deadlift|burpee|rowing|skierg|wallball|thruster] [--sex male|female]
// 개발 서버가 먼저 떠 있어야 한다(npx vite --port 5180 --host 127.0.0.1).
// STEP 27: 재는 동안 게임 자체 루프(requestAnimationFrame)를 얼린다. 루프가 봇 걸음 사이에 끼면 1~2 ms 짜리 걸음이 숨어 들어
// 고른 프레임 검사(0.002 초)를 지나치고 튐이 실제보다 크게 나왔다(버피 0.0285 가 0.03 으로). 얼리면 건너뛰는 프레임 없이 모든 프레임을 잰다.
import { writeFileSync } from 'node:fs';
import process from 'node:process';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const jsonAt = opt('--json');
const onlyEx = opt('--ex');
const onlySex = opt('--sex');
const pos = args.filter((a, i) => !a.startsWith('--') && !['--json', '--ex', '--sex'].includes(args[i - 1]));
const url = pos[0] ?? 'http://127.0.0.1:5180/index.html';
const seconds = Number(pos[1] ?? 20);
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FPS = 60;
// 기준: 3차 차분이 이 값을 넘으면 튄 것으로 본다(m). 이 게임에서 가장 빠른 동작인 버피 점프의 팔 휘두르기(1.3m 를 0.2초 반주기)가
// 매끈한 코사인일 때 0.012 쯤 나온다. 그 2.5배(0.03)를 기준으로 삼았다. 결과를 보고 맞춘 값이 아니다.
const LIMIT_ACC = Number(process.env.JERK_LIMIT ?? 0.03);
const LIMIT_SINK = 0.01;
const BONES = ['hand_l', 'hand_r', 'lowerarm_l', 'upperarm_l', 'calf_l', 'foot_l', 'foot_r', 'pelvis', 'spine_03', 'Head'];
const PROPS = { skierg: ['Handle_L', 'Handle_R'], wallball: ['Ball'], thruster: ['Grip_L', 'Grip_R'] };
const EXES = ['deadlift', 'burpee', 'rowing', 'skierg', 'wallball', 'thruster'];

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-gl=angle', '--ignore-gpu-blocklist'],
});

const report = [];
try {
  for (const sex of ['male', 'female'].filter((x) => !onlySex || x === onlySex)) {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    await page.addInitScript((s) => {
      try {
        localStorage.setItem('wod-sim.profile', JSON.stringify({ created: true, name: '측정', sex: s }));
      } catch {}
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) =>
        raf((t) => {
          if (window.__freezeRaf) window.__heldRaf = cb;
          else cb(t);
        });
    }, sex);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.__wodSim && document.getElementById('start-cta')?.textContent !== '불러오는 중...', null, { timeout: 120000 });
    for (const ex of EXES.filter((x) => !onlyEx || x === onlyEx)) {
      const tracked = [...BONES, ...(PROPS[ex] ?? [])];
      const run = await page.evaluate(
        async ({ ex, seconds, FPS, BONES }) => {
          const S = window.__wodSim;
          window.__freezeRaf = true;
          try {
            S.practice(ex);
            const frames = [];
            const n = Math.round(seconds * FPS);
            for (let i = 0; i < n; i++) {
              await S.botAdvance('pace', 1 / FPS);
              const p = S.probe();
              const st = S.state();
              const row = { ph: st.phase, pr: +st.progress.toFixed(3), reps: st.reps, t: S.wodState().t };
              for (const b of BONES) row[b] = p[b];
              frames.push(row);
            }
            return frames;
          } finally {
            window.__freezeRaf = false;
            const cb = window.__heldRaf;
            window.__heldRaf = null;
            if (cb) requestAnimationFrame(cb);
          }
        },
        { ex, seconds, FPS, BONES: tracked },
      );
      // 2차 차분과 발 가라앉음
      const worst = {};
      let sink = 0;
      let sinkAt = null;
      // 페이지가 잠깐 멈췄다가 따라잡으면 한 프레임에 시뮬 시간이 몇 배로 간다. 포즈 탓이 아니라서 그 구간은 가속을 재지 않는다.
      const even = (i) => Math.abs(run[i + 1].t - run[i].t - 1 / FPS) < 0.002;
      let skipped = 0;
      for (let i = 1; i < run.length - 2; i++) {
        if (!even(i - 1) || !even(i) || !even(i + 1)) {
          skipped += 1;
          continue;
        }
        for (const b of tracked) {
          const a = run[i - 1][b];
          const c = run[i][b];
          const d = run[i + 1][b];
          const e = run[i + 2][b];
          if (!a || !c || !d || !e) continue;
          const acc = Math.hypot(
            e[0] - 3 * d[0] + 3 * c[0] - a[0],
            e[1] - 3 * d[1] + 3 * c[1] - a[1],
            e[2] - 3 * d[2] + 3 * c[2] - a[2],
          );
          if (!worst[b] || acc > worst[b].acc) worst[b] = { acc, frame: i, ph: run[i].ph, pr: run[i].pr };
        }
        for (const b of ['foot_l', 'foot_r']) {
          const y = run[i][b]?.[1];
          if (y != null && -y > sink) {
            sink = -y;
            sinkAt = { b, frame: i, ph: run[i].ph, pr: run[i].pr };
          }
        }
      }
      const top = Object.entries(worst)
        .sort((a, b) => b[1].acc - a[1].acc)
        .slice(0, 3)
        .map(([b, w]) => ({ bone: b, acc: +w.acc.toFixed(4), frame: w.frame, phase: w.ph, progress: w.pr }));
      const reps = run[run.length - 1].reps;
      const over = Object.values(worst).filter((w) => w.acc > LIMIT_ACC).length;
      report.push({ sex, ex, reps, frames: run.length, skipped, top, sink: +sink.toFixed(4), sinkAt, over, run: jsonAt ? run : undefined });
    }
    if (errors.length) console.log(sex, '페이지 오류', [...new Set(errors)].slice(0, 3));
    await page.close();
  }
} finally {
  await browser.close();
}

let failed = false;
for (const r of report) {
  const bad = r.top[0].acc > LIMIT_ACC || r.sink > LIMIT_SINK;
  if (bad) failed = true;
  const t = r.top.map((x) => `${x.bone} ${x.acc} (${x.phase} ${x.progress}, 프레임 ${x.frame})`).join(' | ');
  console.log(`${bad ? '실패' : '통과'} ${r.sex} ${r.ex.padEnd(8)} 렙 ${r.reps} 튐 상위: ${t} 발가라앉음 ${r.sink} (건너뜀 ${r.skipped}/${r.frames})`);
}
if (jsonAt) writeFileSync(jsonAt, JSON.stringify(report, null, 2));
console.log(`기준: 3차 차분 ${LIMIT_ACC} m 이하, 발 가라앉음 ${LIMIT_SINK} m 이하`);
process.exit(failed ? 1 : 0);
