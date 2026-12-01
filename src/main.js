import { Vector3 } from 'three';
import { createClock, splitDt, tickClock } from './core/clock.js';
import { createDeadlift, stepDeadlift } from './core/deadlift.js';
import { createBurpee, stepBurpee } from './core/burpee.js';
import { createRowing, stepRowing } from './core/rowing.js';
import { createRig, applyDeadlift } from './render/pose.js';
import { applyBurpee } from './render/pose-burpee.js';
import { applyRowing } from './render/pose-rowing.js';
import { createScene, loadModel } from './render/scene.js';

// 개발 설정(시드, test, debug)은 쿼리가 아니라 import.meta.env.DEV 와 훅으로만 연다.
const DEV = import.meta.env.DEV;

const canvas = document.getElementById('stage');
const timerEl = document.getElementById('timer');
const repsEl = document.getElementById('reps');

const view = createScene(canvas);
const TIME_CAP = 720;
const TARGET_REPS = 10;

const game = {
  clock: createClock(TIME_CAP),
  ex: 'deadlift', // 지금 하는 운동: deadlift | burpee | rowing (스파이크 동안은 훅으로만 바꾼다)
  dl: createDeadlift({ loadRel: 0.5 }),
  burpee: createBurpee(),
  row: createRowing({ targetM: 200 }),
  input: { pull: false, fatigue: 0 },
  manual: false, // true 면 rAF 로 시간이 가지 않고 advance 로만 간다(시험, 스크린샷)
  model: { athlete: null, barbell: null, rowing: null, platform: null },
  rig: null,
};

// 코어 한 걸음(실제 경과 시간은 잘게 나눠 넣는다)
function advance(sec) {
  for (const dt of splitDt(sec)) {
    tickClock(game.clock, dt);
    if (game.clock.done) break;
    if (game.ex === 'burpee') stepBurpee(game.burpee, { press: game.input.pull, fatigue: 0 }, dt);
    else if (game.ex === 'rowing') stepRowing(game.row, { pull: game.input.pull, fatigue: 0 }, dt);
    else stepDeadlift(game.dl, game.input, dt);
  }
}

function fmt(t) {
  const left = Math.max(0, TIME_CAP - t);
  const m = Math.floor(left / 60);
  const s = Math.floor(left % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function draw() {
  timerEl.textContent = fmt(game.clock.t);
  const t = game.clock.t;
  if (game.ex === 'burpee') repsEl.textContent = `BURPEE ${game.burpee.reps} / ${TARGET_REPS}`;
  else if (game.ex === 'rowing')
    repsEl.textContent = `ROW ${Math.floor(game.row.distance)} / 200 m`;
  else repsEl.textContent = `DEADLIFT ${game.dl.reps} / ${TARGET_REPS}`;
  // 운동 장비는 쓰는 운동에서만 보인다
  const bar = game.model.barbell?.scene;
  if (bar) bar.visible = game.ex === 'deadlift';
  const rower = game.model.rowing?.scene;
  if (rower) rower.visible = game.ex === 'rowing'; // 로잉 포즈가 선수 발밑으로 옮겨 놓는다
  if (game.rig) {
    if (game.ex === 'burpee') applyBurpee(game.rig, game.burpee, { time: t });
    else if (game.ex === 'rowing')
      applyRowing(game.rig, game.model.rowing?.scene ?? null, game.row, { time: t });
    else applyDeadlift(game.rig, bar ?? null, game.dl, { time: t });
  }
  view.renderer.render(view.scene, view.camera);
}

let last = performance.now();
function frame(now) {
  if (!game.manual) {
    advance((now - last) / 1000);
    draw();
  }
  last = now;
  requestAnimationFrame(frame);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    game.input.pull = true;
    e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') game.input.pull = false;
});

async function boot() {
  const url = (name) => new URL(`../public/models/${name}.glb`, import.meta.url).href;
  const [athlete, barbell, rowing, platform] = await Promise.all([
    loadModel(url('athlete')),
    loadModel(url('barbell')),
    loadModel(url('rowing')),
    loadModel(url('platform')),
  ]);
  game.model.athlete = athlete;
  game.model.barbell = barbell;
  game.model.rowing = rowing;
  game.model.platform = platform;
  if (athlete) {
    view.scene.add(athlete.scene);
    game.rig = createRig(athlete.scene);
  }
  if (barbell) view.scene.add(barbell.scene);
  // 임시 배치: 장비를 옆에 세워 로드와 재질을 확인한다. 실제 배치는 박스 장면에서 정한다.
  if (rowing) {
    rowing.scene.position.set(-2.4, 0, -1);
    view.scene.add(rowing.scene);
  }
  if (platform) {
    platform.scene.position.set(2.4, 0, 0);
    view.scene.add(platform.scene);
  }
  draw();
}

if (DEV) {
  // 훅: 에이전트와 시험이 같은 길로 조종한다.
  window.__wodSim = {
    state: () => ({
      t: game.clock.t,
      phase: game.dl.phase,
      progress: game.dl.progress,
      reps: game.dl.reps,
      noReps: game.dl.noReps,
    }),
    advance: (sec) => {
      advance(sec);
      draw();
    },
    setManual: (v) => {
      game.manual = !!v;
    },
    press: (down) => {
      game.input.pull = !!down;
    },
    // 포즈 확인용: 코어를 거치지 않고 progress 를 바로 지정한다
    setProgress: (p) => {
      game.dl.progress = p;
      draw();
    },
    // 접촉 점검용: 손, 발, 손잡이의 월드 좌표(m)
    probe: () => {
      const out = {};
      const rig = game.rig;
      const bar = game.model.barbell?.scene;
      if (!rig) return out;
      const w = (o) =>
        o
          .getWorldPosition(new Vector3())
          .toArray()
          .map((v) => +v.toFixed(3));
      for (const n of [
        'hand_l',
        'hand_r',
        'upperarm_l',
        'lowerarm_l',
        'thigh_l',
        'calf_l',
        'foot_l',
        'foot_r',
        'pelvis',
        'spine_03',
        'Head',
      ])
        out[n] = w(rig.bones[n]);
      // 로잉 머신 노드(있을 때만)
      const rower = game.model.rowing?.scene;
      for (const n of ['Seat', 'Handle', 'Chain', 'Footplate_L', 'Footplate_R']) {
        const g = rower?.getObjectByName(n);
        if (g) out[n] = w(g);
      }
      for (const n of ['Grip_L', 'Grip_R']) {
        const g = bar?.getObjectByName(n);
        if (g) out[n] = w(g);
      }
      return out;
    },
    // 재질 시험용: 캐릭터 노멀맵 세기를 바꾼다(0 이면 끈다)
    setNormalScale: (v) => {
      game.model.athlete?.scene.traverse((o) => {
        if (o.isMesh && o.material?.normalMap) o.material.normalScale.set(v, v);
      });
      draw();
    },
    setCamera: (x, y, z, tx, ty, tz) => {
      view.camera.position.set(x, y, z);
      view.camera.lookAt(tx, ty, tz);
      draw();
    },
    // 운동 전환과 상태 직접 지정(포즈 확인용). 코어 규칙은 거치지 않는다.
    setExercise: (name) => {
      game.ex = name;
      draw();
    },
    patchState: (patch) => {
      const s = game.ex === 'burpee' ? game.burpee : game.ex === 'rowing' ? game.row : game.dl;
      Object.assign(s, patch);
      draw();
    },
    setLoad: (loadRel) => {
      game.dl.loadRel = loadRel;
    },
    // 모델이 읽혔는지(null 이면 로드 실패)
    loaded: () => Object.fromEntries(Object.entries(game.model).map(([k, v]) => [k, !!v])),
    shot: () => canvas.toDataURL('image/png'),
  };
}

boot();
requestAnimationFrame(frame);
