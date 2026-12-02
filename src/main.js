import { Vector3 } from 'three';
import { splitDt } from './core/clock.js';
import {
  cmdTotals,
  createWod,
  currentCore,
  resetWod,
  selectExercise,
  setWodMode,
  startPractice,
  startWod,
  stepWod,
  timeLeftText,
  wodScore,
} from './core/wod.js';
import { createRig, applyDeadlift } from './render/pose.js';
import { applyBurpee } from './render/pose-burpee.js';
import { applyRowing } from './render/pose-rowing.js';
import { attachBox } from './render/box.js';
import { createScene, loadModel } from './render/scene.js';
import { createHud } from './hud/hud.js';

// 개발 설정(시드, test, debug)은 쿼리가 아니라 import.meta.env.DEV 와 훅으로만 연다.
const DEV = import.meta.env.DEV;
const PLATFORM_H = 0.05; // 리프팅 플랫폼 두께(public/models/platform.glb 윗면 높이)
const MAX_FRAME_SEC = 0.25; // 탭이 가려졌다 돌아와도 한 프레임에 이만큼만 간다(밀린 시간으로 이득과 손해를 보지 않게)

const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const MAX_QUEUED_KEYS = 8; // 탭이 멈춘 사이 쌓여도 한꺼번에 쏟아지지 않게
const MODE_NEXT = { A: 'A1', A1: 'A2', A2: 'B', B: 'C', C: 'A' };
// A 변형(A-1, A-2)이 쓰는 보조 키. 새로 눌린 것은 game.keys 에, 누르고 있는 것은 game.held 에 있다.
const ASSIST_KEYS = new Set([...ARROWS, 'KeyG', 'KeyH']);

const canvas = document.getElementById('stage');
const view = createScene(canvas);
const hud = createHud();

const wod = createWod({ mode: 'A' }); // 조작 후보 A 가 기본이다
const game = {
  pull: false, // 스페이스를 누르고 있는가
  swallow: false, // 시작하려고 누른 스페이스는 놓을 때까지 입력으로 치지 않는다
  ready: false, // 모델 불러오기가 끝나야 시작할 수 있다(실패해도 끝나면 열린다)
  manual: false, // true 면 rAF 로 시간이 가지 않고 advance 로만 간다(시험, 스크린샷)
  bot: null, // 개발 훅 botAdvance 가 쓰는 봇
  held: new Set(), // 지금 누르고 있는 보조 키(ASSIST_KEYS)
  keys: [], // 조작 C: 아직 코어에 넘기지 않은 새 방향키(눌린 순서)
  model: { athlete: null, barbell: null, rowing: null, platform: null, box: null },
  boxFx: null, // attachBox 가 돌려준 타이머 갱신기
  rig: null,
};

function rawInput() {
  return game.pull && !game.swallow;
}

// 리듬(B)과 커맨드(C) 사건을 HUD 글로
function emit(events) {
  for (const e of events) {
    if (e === 'beat') hud.note(wod.rhythm.last?.kind);
    else if (e === 'locked') hud.note('locked');
    else if (e === 'miss') hud.note('miss');
    else if (e === 'cmd') hud.note(wod.cmd.last?.kind, 'C');
    hud.assistEvent(e, wod); // A-1, A-2 전용 HUD 가 읽는다(코어 사건 이름과 계층이 낸 사건 이름 모두)
  }
}

// stepWod 한 번. 쌓인 방향키는 첫 조각에만 넘긴다(지금 실제 시각에 눌린 것이라 한 번만 센다).
function stepOnce(raw, dt) {
  emit(stepWod(wod, raw, dt, game.keys.splice(0), [...game.held]));
}

// 한 걸음(실제 경과 시간은 잘게 나눠 넣는다)
function advance(sec, rawOverride = null) {
  for (const dt of splitDt(sec)) stepOnce(rawOverride ?? rawInput(), dt);
}

function draw() {
  const t = wod.clock.t;
  hud.update(wod, cmdTotals(wod));
  // 운동 장비는 쓰는 운동에서만 보인다
  const bar = game.model.barbell?.scene;
  if (bar) bar.visible = wod.ex === 'deadlift';
  // 데드리프트는 나무 플랫폼 위에서 한다: 윗면(0.05 m)이 y=0 에 오도록 환경을 내린다
  const onPlatform = wod.ex === 'deadlift' && !!game.model.platform;
  const plat = game.model.platform?.scene;
  if (plat) plat.visible = onPlatform;
  view.env.position.y = onPlatform ? -PLATFORM_H : 0;
  const rower = game.model.rowing?.scene;
  if (rower) rower.visible = wod.ex === 'rowing'; // 로잉 포즈가 선수 발밑으로 옮겨 놓는다
  if (game.rig) {
    if (wod.ex === 'burpee') applyBurpee(game.rig, wod.burpee, { time: t });
    else if (wod.ex === 'rowing')
      applyRowing(game.rig, game.model.rowing?.scene ?? null, wod.row, { time: t });
    else applyDeadlift(game.rig, bar ?? null, wod.dl, { time: t });
  }
  game.boxFx?.setTimer(timeLeftText(wod));
  view.renderer.render(view.scene, view.camera);
}

let last = performance.now();
function frame(now) {
  if (!game.manual) {
    advance(Math.min((now - last) / 1000, MAX_FRAME_SEC));
    draw();
  }
  last = now;
  requestAnimationFrame(frame);
}

function restart() {
  resetWod(wod);
  game.swallow = game.pull; // 누르고 있던 스페이스로 바로 시작하지 않는다
  game.bot = null;
  game.keys.length = 0;
  draw();
}

// 연습: 옆 패널(또는 1, 2, 3 키)로 운동 하나를 점수 없이 해 본다. WOD 도중에는 안 된다.
const PRACTICE_KEY = { Digit1: 'deadlift', Digit2: 'burpee', Digit3: 'rowing' };
function practice(ex) {
  if (!startPractice(wod, ex)) return;
  game.swallow = game.pull; // 누르고 있던 스페이스는 새 운동의 첫 입력이 아니다
  game.keys.length = 0;
  draw();
}
document.getElementById('side').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  b.blur(); // 포커스가 남으면 스페이스와 방향키가 버튼에 먹힌다
  if (b.dataset.ex) practice(b.dataset.ex);
  else restart();
});

// 방향키 한 번을 큐에 쌓는다(조작 C 가 아닐 때 쌓인 것은 stepWod 가 무시한다)
function queueKey(code) {
  if (game.keys.length < MAX_QUEUED_KEYS) game.keys.push(code);
}

window.addEventListener('keydown', (e) => {
  if (ASSIST_KEYS.has(e.code)) {
    e.preventDefault(); // 페이지 스크롤과 포커스 이동을 막는다
    game.held.add(e.code);
    if (!e.repeat) queueKey(e.code);
    return;
  }
  if (PRACTICE_KEY[e.code]) {
    if (!e.repeat) practice(PRACTICE_KEY[e.code]);
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (e.repeat) return;
    if (!game.ready) return; // 불러오는 동안은 시작할 수 없다
    if (wod.phase === 'ready' && !wod.free && !wod.practice) {
      startWod(wod);
      game.swallow = true;
    }
    game.pull = true;
  } else if (e.code === 'Tab') {
    e.preventDefault();
    if (e.repeat) return;
    setWodMode(wod, MODE_NEXT[wod.mode]);
    game.keys.length = 0; // 이전 조작에서 쌓인 방향키는 버린다
    if (game.manual) draw();
  } else if (e.code === 'KeyR') {
    if (e.repeat) return;
    restart();
  }
});
window.addEventListener('keyup', (e) => {
  game.held.delete(e.code);
  if (e.code === 'Space') {
    game.pull = false;
    game.swallow = false;
  }
});
// 창을 벗어나면 누른 키가 안 떼어진 채 남지 않게
window.addEventListener('blur', () => {
  game.pull = false;
  game.swallow = false;
  game.keys.length = 0;
  game.held.clear();
});

async function boot() {
  try {
    await load();
  } finally {
    game.ready = true;
    const cta = document.getElementById('start-cta');
    if (cta) cta.textContent = '스페이스를 눌러 시작';
  }
  draw();
}

async function load() {
  const url = (name) => new URL(`../public/models/${name}.glb`, import.meta.url).href;
  const [athlete, barbell, rowing, platform, box] = await Promise.all([
    loadModel(url('athlete')),
    loadModel(url('barbell')),
    loadModel(url('rowing')),
    loadModel(url('platform')),
    loadModel(url('box')),
  ]);
  game.model.athlete = athlete;
  game.model.barbell = barbell;
  game.model.rowing = rowing;
  game.model.platform = platform;
  game.model.box = box;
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
    platform.scene.position.set(0, 0, 0); // 선수가 서는 자리(원점). 데드리프트에서만 보인다
    view.env.add(platform.scene);
  }
  if (box) {
    // 박스 바닥이 있으니 임시 바닥은 숨겨 겹침(z-fighting)을 막는다
    view.floor.visible = false;
    game.boxFx = attachBox(box, view.env);
  }
}

if (DEV) {
  // 훅: 에이전트와 시험이 같은 길로 조종한다.
  window.__wodSim = {
    // 지금 운동의 코어 상태(예전 훅과 같은 모양)
    state: () => {
      const c = currentCore(wod);
      return {
        t: wod.clock.t,
        ex: wod.ex,
        phase: c.phase,
        progress: c.progress ?? c.pos ?? 0,
        reps: c.reps ?? c.strokes ?? 0,
        noReps: c.noReps ?? 0,
        distance: c.distance ?? 0,
      };
    },
    // WOD 전체 상태(점수, 시계, 체력, 리듬)
    wodState: () => {
      const sc = wodScore(wod);
      const r = wod.rhythm;
      return {
        phase: wod.phase,
        mode: wod.mode,
        ex: wod.ex,
        t: wod.clock.t,
        timeLeft: timeLeftText(wod),
        points: sc.points,
        text: sc.text,
        round: wod.round,
        reps: { ...wod.reps },
        rowM: Math.floor(
          wod.rowMeters +
            (wod.phase === 'run' && wod.ex === 'rowing' && !wod.trans ? wod.row.distance : 0),
        ),
        noRep: wod.noRepCount,
        W: wod.st.W,
        depleted: wod.st.depleted,
        rhythm: { state: r.state, unit: r.unit, fill: r.fill, last: r.last },
        cmd: { ...wod.cmd, stats: { ...wod.cmd.stats }, totals: cmdTotals(wod) },
        trans: !!wod.trans,
        modeSwitches: wod.modeSwitches,
      };
    },
    // 12분 전체가 빨리 가도록 큰 값도 받는다(잘게 나눠 돈다)
    advance: (sec) => {
      advance(sec);
      draw();
    },
    setManual: (v) => {
      game.manual = !!v;
      wod.free = game.manual && wod.phase === 'ready';
    },
    press: (down) => {
      game.pull = !!down;
      if (!down) game.swallow = false;
    },
    start: () => {
      if (wod.phase === 'ready') startWod(wod);
      wod.free = false;
      draw();
    },
    setMode: (mode) => {
      setWodMode(wod, mode);
      draw();
    },
    restart,
    practice,
    // 방향키 한 번(코드 예: 'ArrowUp'). 다음 advance 의 첫 조각에 들어간다
    pressKey: (code) => queueKey(code),
    // 보조 키를 누르고 있는 상태로 만들거나 뗀다(스크린샷, 시험용)
    holdKey: (code, down = true) => (down ? game.held.add(code) : game.held.delete(code)),
    // 봇이 sec 초 동안 대신 눌러 준다(kind: pace | spam | rush | early). 스크린샷용
    botAdvance: async (kind, sec) => {
      const bots = await import('./sim/bots.js');
      if (!game.bot || game.bot.kind !== kind || game.bot.mode !== wod.mode)
        game.bot = bots.createBot(kind, { seed: 1, mode: wod.mode });
      for (const dt of splitDt(sec)) stepOnce(game.bot.think(wod), dt);
      draw();
    },
    // 포즈 확인용: 코어를 거치지 않고 progress 를 바로 지정한다
    setProgress: (p) => {
      wod.dl.progress = p;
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
      selectExercise(wod, name);
      draw();
    },
    patchState: (patch) => {
      Object.assign(currentCore(wod), patch);
      draw();
    },
    setLoad: (loadRel) => {
      wod.loadRel = loadRel;
      wod.dl.loadRel = loadRel;
    },
    // 모델이 읽혔는지(null 이면 로드 실패)
    loaded: () => Object.fromEntries(Object.entries(game.model).map(([k, v]) => [k, !!v])),
    shot: () => canvas.toDataURL('image/png'),
  };
}

boot();
requestAnimationFrame(frame);
