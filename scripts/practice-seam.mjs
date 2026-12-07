// 연습이 이어지는 이음매에서 자세가 튀는지 잰다(STEP 27). pose-continuity 는 시계가 고르게 가는 프레임만 재서 이 순간을 빼먹는다.
//   - 시간 제한: 연습 시계가 시간 제한에 닿아 처음으로 도는 프레임 앞뒤. 운동 여섯 종류, 남녀, 동작의 여러 순간(창 8개).
//   - 거리 목표: 로잉과 스키에르그 연습이 목표 거리를 채우고 처음부터 다시 세는 프레임 앞뒤(남녀, 목표를 두 번 넘게 채울 만큼).
//     그림이 젓던 자세에서 새 자세로 이어 가는 동안(render/pose-carry.js)도 보려고 바뀐 뒤 AFTER_GOAL 프레임까지 잰다.
// 잰 값은 pose-continuity 와 같은 뼈와 장비의 3차 차분(m)이고 기준도 같다(0.03). 넘으면 종료 코드 1.
// 게임 자체 루프가 봇 걸음 사이에 끼면 시계가 도는 걸음에 한 걸음이 숨어 두 걸음 튄 것처럼 보인다. 그래서 재는 동안 그 루프를 얼린다.
// 사용: node scripts/practice-seam.mjs [url] [--ex deadlift,rowing] [--sex male|female] [--json 파일]
// 개발 서버가 먼저 떠 있어야 한다(npx vite --port 5180 --host 127.0.0.1).
import { writeFileSync } from 'node:fs';
import process from 'node:process';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const jsonAt = opt('--json');
const onlyEx = opt('--ex')?.split(',');
const onlySex = opt('--sex');
const pos = args.filter((a, i) => !a.startsWith('--') && !['--json', '--ex', '--sex'].includes(args[i - 1]));
const url = pos[0] ?? 'http://127.0.0.1:5180/index.html';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const LIMIT = Number(process.env.JERK_LIMIT ?? 0.03); // pose-continuity 와 같은 기준
const BONES = ['hand_l', 'hand_r', 'lowerarm_l', 'upperarm_l', 'calf_l', 'foot_l', 'foot_r', 'pelvis', 'spine_03', 'Head'];
const PROPS = { skierg: ['Handle_L', 'Handle_R'], wallball: ['Ball'], thruster: ['Grip_L', 'Grip_R'] };
const EXES = ['deadlift', 'burpee', 'rowing', 'skierg', 'wallball', 'thruster'].filter((e) => !onlyEx || onlyEx.includes(e));
const METER_EXES = EXES.filter((e) => e === 'rowing' || e === 'skierg');
// 시간 제한 창: 시간 제한 몇 초 전부터 1/60 초씩 4초를 잰다. 창마다 시작을 늦춰 동작의 다른 순간에서 시계가 돌게 한다
const WINDOWS = [2.5, 2.3, 2.1, 1.9, 1.7, 1.5, 1.3, 1.1];
const AFTER_GOAL = 45; // 프레임. 이어 주기가 거의 끝나는 0.75 초

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] });
const report = [];
try {
  for (const sex of ['male', 'female'].filter((x) => !onlySex || x === onlySex)) {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    await page.addInitScript((s) => {
      try {
        localStorage.setItem('wod-sim.profile', JSON.stringify({ created: true, name: '측정', sex: s }));
      } catch {
        // 저장소를 못 쓰면 기본 프로필로 잰다
      }
      // 재는 동안(__freezeRaf) 게임 자체 루프를 멈춰 둔다. 다 재면 다시 돌린다
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) =>
        raf((t) => {
          if (window.__freezeRaf) window.__heldRaf = cb;
          else cb(t);
        });
    }, sex);
    await page.goto(url);
    await page.waitForFunction(
      () => window.__wodSim && document.getElementById('start-cta')?.textContent !== '불러오는 중...',
      null,
      { timeout: 120000 },
    );
    for (const ex of EXES) {
      const names = [...BONES, ...(PROPS[ex] ?? [])];
      // 1) 시간 제한에서 시계가 도는 프레임
      let cap = { jerk: 0 };
      for (const off of WINDOWS) {
        const r = await page.evaluate(
          async ({ ex, off, names }) => {
            const S = window.__wodSim;
            window.__freezeRaf = true;
            try {
              S.setWod('first1');
              S.practice(ex);
              S.advance((2.5 - off) * 1.7);
              const cap = 180;
              while (S.wodState().t < cap - off) await S.botAdvance('pace', 0.25);
              const rows = [];
              for (let i = 0; i < 240; i += 1) {
                await S.botAdvance('pace', 1 / 60);
                const pr = S.probe();
                rows.push({ t: S.wodState().t, ph: S.state().phase, pos: names.map((k) => pr[k] ?? null) });
              }
              return { rows, cap };
            } finally {
              window.__freezeRaf = false;
              const cb = window.__heldRaf;
              window.__heldRaf = null;
              if (cb) requestAnimationFrame(cb);
            }
          },
          { ex, off, names },
        );
        const at = r.rows.findIndex((x, i) => i > 0 && x.t < r.rows[i - 1].t);
        if (at < 0) throw new Error(`${sex} ${ex}: 4초 안에 시계가 돌지 않았다`);
        const w = worstAround(r.rows, at, names);
        if (w.jerk >= cap.jerk) cap = { ...w, phase: r.rows[at].ph };
      }
      const row = { sex, ex, capJerk: +cap.jerk.toFixed(4), capBone: cap.bone, capPhase: cap.phase };
      // 2) 거리 목표를 채우고 다시 세는 프레임(로잉, 스키에르그)
      if (METER_EXES.includes(ex)) {
        const r = await page.evaluate(
          async ({ ex, names, after }) => {
            const S = window.__wodSim;
            window.__freezeRaf = true;
            try {
              S.setWod('first1');
              S.practice(ex);
              const rows = [];
              let restarts = 0;
              // 목표를 두 번 채울 때까지(넉넉히 150초 안)
              for (let i = 0; i < 60 * 150 && restarts < 2; i += 1) {
                await S.botAdvance('pace', 1 / 60);
                const pr = S.probe();
                const d = S.state().distance;
                if (rows.length && d < rows.at(-1).d) restarts += 1;
                rows.push({ d, ph: S.state().phase, pos: names.map((k) => pr[k] ?? null) });
              }
              for (let i = 0; i < after + 3; i += 1) {
                await S.botAdvance('pace', 1 / 60);
                const pr = S.probe();
                rows.push({ d: S.state().distance, ph: S.state().phase, pos: names.map((k) => pr[k] ?? null) });
              }
              return { rows, restarts };
            } finally {
              window.__freezeRaf = false;
              const cb = window.__heldRaf;
              window.__heldRaf = null;
              if (cb) requestAnimationFrame(cb);
            }
          },
          { ex, names, after: AFTER_GOAL },
        );
        if (r.restarts < 2) throw new Error(`${sex} ${ex}: 150초 안에 목표를 두 번 채우지 못했다`);
        let goal = { jerk: 0 };
        r.rows.forEach((x, i) => {
          if (i > 0 && x.d < r.rows[i - 1].d) {
            const w = worstAround(r.rows, i, names, AFTER_GOAL);
            if (w.jerk >= goal.jerk) goal = { ...w, phase: r.rows[i - 1].ph };
          }
        });
        Object.assign(row, { goalJerk: +goal.jerk.toFixed(4), goalBone: goal.bone, goalPhase: goal.phase });
      }
      row.ok = row.capJerk <= LIMIT && (row.goalJerk ?? 0) <= LIMIT;
      report.push(row);
      const goalText = row.goalJerk === undefined ? '' : `  거리 목표 ${row.goalJerk} (${row.goalBone}, ${row.goalPhase})`;
      console.log(`${row.ok ? 'OK  ' : 'FAIL'} ${sex} ${ex}: 시간 제한 ${row.capJerk} (${row.capBone}, ${row.capPhase})${goalText}`);
    }
    await page.close();
  }
} finally {
  await browser.close();
}

// 이음매 프레임(at: 바뀐 뒤 첫 프레임) 앞뒤 3차 차분 가운데 가장 큰 값. after 는 바뀐 뒤 더 볼 프레임 수
function worstAround(rows, at, names, after = 1) {
  let best = { jerk: 0, bone: '' };
  for (let i = Math.max(1, at - 3); i <= Math.min(rows.length - 3, at + after); i += 1) {
    names.forEach((name, k) => {
      const a = rows[i - 1].pos[k];
      const c = rows[i].pos[k];
      const d = rows[i + 1].pos[k];
      const e = rows[i + 2].pos[k];
      // 뼈나 기구 이름을 못 찾으면 0 으로 치고 넘어가지 않는다(잴 것을 못 재면 통과가 아니다)
      if (!a || !c || !d || !e) throw new Error(`${name} 위치를 읽지 못했다(프레임 ${i})`);
      const v = Math.hypot(...[0, 1, 2].map((q) => e[q] - 3 * d[q] + 3 * c[q] - a[q]));
      if (v > best.jerk) best = { jerk: v, bone: name };
    });
  }
  return best;
}

if (jsonAt) writeFileSync(jsonAt, JSON.stringify({ limit: LIMIT, report }, null, 2));
const bad = report.filter((r) => !r.ok);
console.log(bad.length ? `이음매에서 튐 ${bad.length}개(기준 ${LIMIT} m)` : `모두 기준 ${LIMIT} m 안`);
process.exit(bad.length ? 1 : 0);
