import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createWallball, forceMixOf, stepWallball, TUNE } from '../core/wallball.js';
import { limitsAt } from '../core/stamina.js';
import {
  BALL_R,
  TARGET_FACE_Z,
  TARGET_H,
  WALLBALL_Z,
  applyWallball,
  palmPoint,
} from './pose-wallball.js';
import { makeRig } from './rig-fixture.js';

const SEXES = [
  ['male', TARGET_H.male],
  ['female', TARGET_H.female],
];

// wallball.glb 와 같은 이름의 노드로 가짜 장비를 만든다. 최상위는 월드 (0, 0, WALLBALL_Z)
function makeGear() {
  const root = new Object3D();
  root.name = 'WallBall';
  root.position.set(0, 0, WALLBALL_Z);
  for (const name of ['Target', 'TargetMark_M', 'TargetMark_F']) {
    const n = new Object3D();
    n.name = name;
    root.add(n);
  }
  const ball = new Object3D();
  ball.name = 'Ball';
  ball.position.set(0.55, 0.178, -1.1);
  root.add(ball);
  root.updateMatrixWorld(true);
  return root;
}

const at = (phase, progress, extra = {}) => ({
  phase,
  progress,
  reach: 1.05,
  apex: 1.05,
  hit: true,
  lastMiss: null,
  ...extra,
});

function setup(sex) {
  const m = makeRig(sex);
  const gear = makeGear();
  const targetH = TARGET_H[sex];
  const ball = (state, opts = {}) => applyWallball(m.rig, gear, state, { targetH, ...opts });
  return { ...m, gear, targetH, ball };
}

const gap = (palm, ball) => Math.abs(palm.distanceTo(ball) - BALL_R);

describe.each(SEXES)('월볼 포즈 (%s)', (sex) => {
  const S = setup(sex);
  const { rig } = S;

  it('공에 손바닥이 닿는다: 서기, 앉기, 일어서기(놓기 전), 받기', () => {
    const cases = [
      at('ready', 0),
      ...[0, 0.3, 0.7, 1].map((p) => at('squat', p)),
      ...[0, 0.3, 0.6, 0.9].map((p) => at('drive', p)),
      ...[0, 0.5, 1].map((p) => at('catch', p)),
    ];
    for (const st of cases) {
      const ball = S.ball(st);
      const l = palmPoint(rig, 'l');
      const r = palmPoint(rig, 'r');
      const tag = `${sex} ${st.phase} ${st.progress}`;
      expect(gap(l, ball), `${tag} 왼손`).toBeLessThan(0.03);
      expect(gap(r, ball), `${tag} 오른손`).toBeLessThan(0.03);
      expect(l.x, `${tag} 왼손은 +X 쪽`).toBeGreaterThan(ball.x);
      expect(r.x, `${tag} 오른손은 -X 쪽`).toBeLessThan(ball.x);
    }
  });

  it('공이 몸을 뚫지 않고 표적 뒤나 바닥 아래로 가지 않는다', () => {
    const clear = BALL_R + 0.05;
    for (const apex of [1.05, 0.85]) {
      for (const phase of ['ready', 'squat', 'drive', 'flight', 'fall', 'catch']) {
        for (let i = 0; i <= 20; i += 1) {
          const st = at(phase, i / 20, { apex, hit: apex >= 1 });
          const ball = S.ball(st);
          const tag = `${sex} ${phase} ${i / 20} apex ${apex}`;
          for (const bone of ['Head', 'spine_03', 'pelvis']) {
            expect(ball.distanceTo(S.at(bone)), `${tag} ${bone}`).toBeGreaterThan(clear);
          }
          expect(ball.z, `${tag} 표적 뒤`).toBeLessThanOrEqual(TARGET_FACE_Z - BALL_R + 0.005);
          expect(ball.y, `${tag} 바닥`).toBeGreaterThanOrEqual(BALL_R - 0.001);
        }
      }
    }
  });

  it('표적: 닿는 던지기는 표적 높이까지, 모자란 던지기는 아래에서 꺾인다', () => {
    const hit = S.ball(at('flight', 1, { apex: 1.05 }));
    expect(hit.y).toBeCloseTo(1.05 * S.targetH, 1);
    expect(Math.abs(hit.y - 1.05 * S.targetH)).toBeLessThan(0.03);
    expect(hit.z).toBeCloseTo(TARGET_FACE_Z - BALL_R, 2);
    const mid = S.ball(at('flight', 1, { apex: 1, hit: true }));
    expect(Math.abs(mid.y - S.targetH)).toBeLessThan(0.03);
    let top = 0;
    for (const phase of ['flight', 'fall']) {
      for (let i = 0; i <= 20; i += 1) {
        top = Math.max(top, S.ball(at(phase, i / 20, { apex: 0.85, hit: false })).y);
      }
    }
    expect(top).toBeLessThan(S.targetH - 0.1);
    expect(Math.abs(top - 0.85 * S.targetH)).toBeLessThan(0.03);
  });

  it('발은 바닥에 붙어 미끄러지지 않고 바닥 아래로 가지 않는다', () => {
    const rest = { l: rig.anklePos.l.y, r: rig.anklePos.r.y };
    let first = null;
    for (const apex of [1.05, 0.85]) {
      for (const phase of ['ready', 'squat', 'drive', 'flight', 'fall', 'catch']) {
        for (let i = 0; i <= 10; i += 1) {
          S.ball(at(phase, i / 10, { apex }), { fatigue: 0.5 });
          for (const side of ['l', 'r']) {
            const a = S.at(`foot_${side}`);
            const tag = `${sex} ${phase} ${i / 10} ${side}`;
            expect(Math.abs(a.y - rest[side]), `${tag} 높이`).toBeLessThan(0.01);
            expect(a.y, `${tag} 바닥`).toBeGreaterThanOrEqual(0);
            first ??= {};
            first[side] ??= a.clone();
            expect(Math.hypot(a.x - first[side].x, a.z - first[side].z), `${tag} 미끄러짐`).toBeLessThan(
              0.01,
            );
          }
        }
      }
    }
  });

  it('가장 앉았을 때 골반이 무릎보다 낮고 상체는 많이 눕지 않는다', () => {
    S.ball(at('squat', 1));
    const pelvis = S.at('pelvis');
    const knee = S.at('calf_l');
    expect(pelvis.y).toBeLessThan(knee.y);
    const neck = S.at('neck_01').sub(pelvis);
    const lean = (Math.atan2(neck.z, neck.y) * 180) / Math.PI;
    expect(lean).toBeLessThan(35);
    // 무릎은 발끝보다 너무 나가지 않고, 발은 바닥에 평평하다
    expect(knee.z - S.at('foot_l').z).toBeLessThan(0.3);
  });

  it('같은 상태와 옵션이면 같은 자세와 공이 나온다', () => {
    const st = at('drive', 0.77);
    const a = S.ball(st, { fatigue: 0.4, time: 1.3 });
    const handA = S.at('hand_l');
    S.ball(at('fall', 0.4)); // 중간에 다른 자세를 거친다
    const b = S.ball(st, { fatigue: 0.4, time: 9.9 });
    expect(b.distanceTo(a)).toBe(0);
    expect(S.at('hand_l').distanceTo(handA)).toBe(0);
  });

  it('공 노드는 gear 부모 기준 로컬 좌표로 옮긴다', () => {
    const b = S.ball(at('squat', 0.5));
    const node = S.gear.getObjectByName('Ball');
    S.gear.updateMatrixWorld(true);
    expect(node.getWorldPosition(new Vector3()).distanceTo(b)).toBeLessThan(1e-6);
    // 장비가 없어도 몸과 공 위치는 나온다
    const noGear = applyWallball(rig, null, at('squat', 0.5), { targetH: S.targetH });
    expect(noGear.distanceTo(b)).toBe(0);
  });
});

// ---- 이어짐: 코어를 60fps 로 돌리며 매 프레임 포즈를 만든다 ----
const TRACKED = [
  'hand_l',
  'hand_r',
  'lowerarm_l',
  'upperarm_l',
  'calf_l',
  'foot_l',
  'foot_r',
  'pelvis',
  'spine_03',
  'Head',
];
const FPS = 60;
const JERK_LIMIT = 0.03;

// 플레이어처럼: 던지기 전까지(flight 가 될 때까지) 누르고, ready 가 될 때까지 뗀다
// pressInCatch 가 있으면 받는 중(catch)에 그 진행도가 되자마자 다시 누른다(받으면서 앉기)
function simulate(sex, { seconds = 15, fatigue = 0, limits = null, pressInCatch = null } = {}) {
  const S = setup(sex);
  const core = createWallball();
  const frames = [];
  let holding = true;
  const dt = 1 / FPS;
  const n = Math.round(seconds * FPS);
  const seen = new Set();
  let cuts = 0; // 받는 중에 눌러 바로 앉기로 넘어간 수
  for (let i = 0; i < n; i += 1) {
    if (core.phase === 'flight') holding = false;
    else if (core.phase === 'ready') holding = true;
    else if (core.phase === 'catch' && pressInCatch !== null && core.progress >= pressInCatch) holding = true;
    const input = { press: holding, limits: limits ?? limitsAt(fatigue, 0) };
    const before = core.phase;
    stepWallball(core, input, dt);
    if (before === 'catch' && core.phase === 'squat') cuts += 1;
    seen.add(core.phase);
    const ball = S.ball(
      { ...core },
      { fatigue, time: i * dt, targetH: S.targetH },
    );
    const row = { ball: ball.clone() };
    for (const name of TRACKED) row[name] = S.at(name);
    frames.push(row);
  }
  return { frames, seen, core, cuts };
}

function worstJerk(frames) {
  let worst = { v: 0, name: '', i: 0 };
  for (const name of [...TRACKED, 'ball']) {
    for (let i = 1; i + 2 < frames.length; i += 1) {
      const a = frames[i - 1][name];
      const b = frames[i][name];
      const c = frames[i + 1][name];
      const d = frames[i + 2][name];
      const j = d.clone().sub(c.clone().multiplyScalar(3)).add(b.clone().multiplyScalar(3)).sub(a).length();
      if (j > worst.v) worst = { v: j, name, i };
    }
  }
  return worst;
}

// 힘이 모자라 노렙이 나오는 한도: 지친 부위 힘 + 늦은 박(박 품질로 force 를 깎는다)
function lowReachLimits() {
  const lim = limitsAt(0.9, 0.3);
  for (const k of Object.keys(lim.force)) lim.force[k] *= 0.55;
  return lim;
}

describe.each(SEXES)('월볼 이어짐 (%s)', (sex) => {
  const cases = [
    ['기본', {}],
    ['피로 0.8', { fatigue: 0.8 }],
    ['노렙', { limits: lowReachLimits(), fatigue: 0.5 }],
    // STEP 25-1: 받는 중에 누르면 받는 자세에서 앉는 자세로 한 프레임에 넘어가던 튐(재현과 회귀)
    ['받자마자 누름', { pressInCatch: 0 }],
    ['받는 중간에 누름', { pressInCatch: 0.4 }],
    ['받는 끝에 누름', { pressInCatch: 0.8 }],
    ['지쳐서 받는 중간에 누름', { pressInCatch: 0.4, fatigue: 0.8 }],
  ];
  for (const [label, opts] of cases) {
    it(`${label}: 모든 점의 3차 차분이 ${JERK_LIMIT} m 아래`, () => {
      const { frames, seen, core, cuts } = simulate(sex, opts);
      for (const ph of ['squat', 'drive', 'flight', 'fall', 'catch']) expect(seen.has(ph)).toBe(true);
      if (opts.pressInCatch !== undefined) expect(cuts, `${label} 받는 중 누름이 실제로 났다`).toBeGreaterThan(2);
      if (label === '노렙') expect(core.noReps).toBeGreaterThan(0);
      else expect(core.reps).toBeGreaterThanOrEqual(4);
      const w = worstJerk(frames);
      globalThis.__wbWorst ??= {};
      globalThis.__wbWorst[`${sex} ${label}`] = w;
      expect(w.v, `${sex} ${label} ${w.name} 프레임 ${w.i}`).toBeLessThan(JERK_LIMIT);
    });
  }
});

// STEP 27: 공이 닿는 높이(apex)마다 비행과 낙하 길이가 달라서, 코어가 단계 경계(밀기 끝, 비행 끝, 낙하 끝)에서
// 버리는 걸음 몫이 달라진다. 위 경우들은 높이가 몇 개뿐이라 놓쳤다. STEP 26-1 까지는 apex 1.000 에서 받는 순간
// 남 lowerarm_l 0.044, 여 0.039 m 로 팔이 한 프레임 멈칫했다(게임 화면 점검이 가끔 실패). 지금은 버린 시간(lag)만큼
// 그림을 앞당긴다. 가장 지친 몸의 높이(모든 부위 힘이 가장 낮을 때)부터 가장 높은 높이까지 훑는다.
describe.each(SEXES)('월볼 이어짐: 공 높이마다 (%s)', (sex) => {
  it(`지친 몸의 가장 낮은 높이부터 가장 높은 높이까지 3차 차분이 ${JERK_LIMIT} m 아래`, () => {
    const lowest = forceMixOf(limitsAt(1, 0)) / TUNE.need;
    const highest = 1 + TUNE.over;
    expect(lowest).toBeGreaterThan(0.9);
    expect(lowest).toBeLessThan(1);
    let worst = { v: 0 };
    let runs = 0;
    for (let A = lowest; A <= highest + 1e-9; A += 0.004) {
      for (const pressInCatch of [null, 0.3]) {
        const lim = limitsAt(0, 0);
        for (const k of Object.keys(lim.force)) lim.force[k] = A * TUNE.need; // 무게 합이 1 이라 reach 가 A 다
        const { frames, core, seen } = simulate(sex, { seconds: 2.9, limits: lim, pressInCatch });
        expect(seen.has('catch')).toBe(true);
        expect(core.apex).toBeCloseTo(Math.min(A, highest), 9);
        const w = worstJerk(frames);
        if (w.v > worst.v) worst = { ...w, A, pressInCatch };
        runs += 1;
      }
    }
    expect(runs).toBeGreaterThan(80);
    expect(worst.v, `${sex} apex ${worst.A?.toFixed(3)} ${worst.name} 프레임 ${worst.i}`).toBeLessThan(JERK_LIMIT);
  });
});

describe('상수', () => {
  it('표적과 공 값', () => {
    expect(WALLBALL_Z).toBe(0.85);
    expect(TARGET_H).toEqual({ male: 3.05, female: 2.74 });
    expect(BALL_R).toBe(0.178);
    expect(TUNE.flightSec).toBeGreaterThan(0);
  });
});
