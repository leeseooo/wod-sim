import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createThruster, stepThruster } from '../core/thruster.js';
import {
  OVER_GRIP,
  RACK_GRIP,
  SQUAT_KEYS,
  gripOffset,
  squatPoseAt,
} from '../data/poses/thruster.js';
import { applyThruster, midFootZ } from './pose-thruster.js';
import { SMOOTH_TIME, createFollower, followTo } from './pose-smooth.js';
import { resetPose } from './pose.js';
import { elbowBend, makeRig, trunkLean } from './rig-fixture.js';

// 맨 뼈대에서 진짜 applyThruster 를 순방향으로 계산해 자세를 잰다(남녀 두 몸 모두).
const SEXES = ['male', 'female'];
const STEPS = Array.from({ length: 11 }, (_, i) => i / 10);
const FPS = 60;
const DT = 1 / FPS;
const JERK_LIMIT = 0.03; // m, scripts/pose-continuity.mjs 의 기준과 같다
const TRACK = [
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

function setup(sex) {
  const m = makeRig(sex);
  const bar = new Object3D();
  const pose = (squat, press, loadRel = 0.5, opts = {}) => {
    applyThruster(m.rig, bar, { squat, press, loadRel }, { time: 0, ...opts });
    m.scene.updateMatrixWorld(true);
  };
  return { m, bar, pose, mid: midFootZ(m.rig) };
}

// 손목이 있어야 할 자리: 바 가운데에서 손 간격(rig.gripX)만큼 옆, 쥐는 자리(gripOffset)만큼 위와 앞이다
const gripSpot = (m, bar, press, sx) => {
  const g = gripOffset(press);
  return bar.position.clone().add(new Vector3(sx * m.rig.gripX, g.y, g.z));
};

describe.each(SEXES)('스러스터 포즈 (%s)', (sex) => {
  const { m, bar, pose, mid } = setup(sex);

  // 앉은 깊이와 팔이 민 정도의 모든 조합(게임이 만들지 않는 조합도 몸이 무너지지 않아야 한다)
  const grid = [];
  for (const s of STEPS) for (const u of STEPS) grid.push([s, u]);

  describe('손이 바를 쥔다', () => {
    for (const load of [0, 1]) {
      it(`손목이 쥐는 자리 2cm 안이고 왼손이 +X 다 (무게 ${load})`, () => {
        for (const [s, u] of grid) {
          pose(s, u, load, { time: 0.013 });
          for (const [side, sx] of [
            ['l', 1],
            ['r', -1],
          ]) {
            const gap = m.at(`hand_${side}`).distanceTo(gripSpot(m, bar, u, sx));
            expect(gap, `${side} s=${s} u=${u}`).toBeLessThan(0.02);
          }
          expect(m.at('hand_l').x, `s=${s} u=${u}`).toBeGreaterThan(0);
          expect(m.at('hand_r').x, `s=${s} u=${u}`).toBeLessThan(0);
        }
      });
    }

    it('쥐는 자리는 랙의 값에서 머리 위의 값으로 곧게 이어진다', () => {
      expect(gripOffset(0)).toEqual(RACK_GRIP);
      expect(gripOffset(1)).toEqual(OVER_GRIP);
      let prev = gripOffset(0);
      for (let i = 1; i <= 100; i += 1) {
        const g = gripOffset(i / 100);
        expect(Math.hypot(g.y - prev.y, g.z - prev.z)).toBeLessThan(0.004);
        prev = g;
      }
    });

    it('손 간격은 어깨보다 조금 넓다(손이 몸통과 팔 사이에 끼지 않는다)', () => {
      pose(0, 0);
      const shoulderX = m.at('upperarm_l').x;
      expect(m.rig.gripX).toBeGreaterThan(shoulderX);
      expect(m.rig.gripX - shoulderX).toBeLessThan(0.08);
    });
  });

  describe('바가 몸을 뚫지 않는다', () => {
    it('머리까지 0.10m, 척추3 까지 0.08m 넘게 떨어져 있다 (모든 조합)', () => {
      for (const load of [0, 1]) {
        for (const [s, u] of grid) {
          pose(s, u, load, { time: 0.021 });
          const axis = (p) => new Vector3(0, p.y - bar.position.y, p.z - bar.position.z).length();
          expect(axis(m.at('Head')), `머리 s=${s} u=${u}`).toBeGreaterThan(0.1);
          expect(axis(m.at('spine_03')), `척추3 s=${s} u=${u}`).toBeGreaterThan(0.08);
        }
      }
    });

    it('얼굴 높이에서는 바가 얼굴 앞(머리 뼈보다 0.12m 넘게 앞)을 지난다', () => {
      for (let i = 0; i <= 200; i += 1) {
        const u = i / 200;
        pose(0, u);
        const head = m.at('Head');
        const rel = bar.position.y - head.y;
        if (rel > -0.02 && rel < 0.21) {
          expect(bar.position.z - head.z, `u=${u}`).toBeGreaterThan(0.12);
        }
      }
    });
  });

  describe('락아웃', () => {
    it('팔이 곧고, 바가 머리 위 0.25m 넘게 있고, 발 가운데 위다', () => {
      pose(0, 1, 0.5);
      expect(elbowBend(m, 'l')).toBeLessThan(12);
      expect(elbowBend(m, 'r')).toBeLessThan(12);
      expect(bar.position.y).toBeGreaterThan(m.at('Head').y + 0.25);
      expect(Math.abs(bar.position.z - mid)).toBeLessThan(0.08);
      expect(Math.abs(bar.position.x)).toBeLessThan(0.001);
    });

    it('몸이 곧게 서 있다', () => {
      pose(0, 1, 0.5);
      expect(Math.abs(trunkLean(m))).toBeLessThan(5);
    });
  });

  describe('랙', () => {
    it('바가 쇄골 높이에서 목 앞에 있다', () => {
      pose(0, 0);
      expect(Math.abs(bar.position.y - m.at('clavicle_l').y)).toBeLessThan(0.06);
      expect(bar.position.z).toBeGreaterThan(m.at('neck_01').z + 0.05);
    });

    it('팔꿈치가 손목보다 높고 어깨보다 앞이다', () => {
      pose(0, 0);
      for (const side of ['l', 'r']) {
        expect(m.at(`lowerarm_${side}`).y).toBeGreaterThan(m.at(`hand_${side}`).y);
        expect(m.at(`lowerarm_${side}`).z).toBeGreaterThan(m.at(`upperarm_${side}`).z + 0.1);
      }
    });

    it('손이 어깨 바로 바깥에 있다', () => {
      pose(0, 0);
      expect(m.at('hand_l').x - m.at('upperarm_l').x).toBeGreaterThan(0);
      expect(m.at('hand_l').x - m.at('upperarm_l').x).toBeLessThan(0.08);
    });
  });

  describe('발', () => {
    it('발목은 휴식 높이 1cm 안에서 미끄러지지 않고 바닥 아래로 가지 않는다 (모든 조합)', () => {
      resetPose(m.rig);
      m.scene.updateMatrixWorld(true);
      const restY = m.rig.anklePos.l.y;
      pose(0, 0);
      const first = { l: m.at('foot_l'), r: m.at('foot_r') };
      for (const [s, u] of grid) {
        pose(s, u, 1, { time: 0.017 });
        for (const side of ['l', 'r']) {
          const foot = m.at(`foot_${side}`);
          expect(Math.abs(foot.y - restY), `${side} s=${s} u=${u}`).toBeLessThan(0.01);
          expect(Math.hypot(foot.x - first[side].x, foot.z - first[side].z)).toBeLessThan(0.01);
          expect(foot.y).toBeGreaterThanOrEqual(0);
          expect(m.at(`ball_${side}`).y, `발볼 ${side} s=${s}`).toBeGreaterThanOrEqual(0);
        }
      }
    });
  });

  describe('앉기', () => {
    it('바닥에서 골반이 무릎보다 낮고 상체는 30도 안으로 숙는다', () => {
      pose(1, 0);
      expect(m.at('pelvis').y).toBeLessThan(m.at('calf_l').y);
      expect(m.at('pelvis').y).toBeLessThan(m.at('calf_r').y);
      expect(Math.abs(trunkLean(m))).toBeLessThan(30);
    });

    it('무릎이 발끝 근처에서 앞과 바깥으로 간다(발목보다 앞, 발 사이 간격 이상)', () => {
      pose(1, 0);
      expect(m.at('calf_l').z).toBeGreaterThan(m.at('foot_l').z + 0.05);
      expect(m.at('calf_l').x).toBeGreaterThan(m.at('foot_l').x);
    });

    it('앉는 동안 상체는 계속 30도 안이고 바는 발 가운데 위(앞뒤 0.06m)를 지난다', () => {
      for (let i = 0; i <= 20; i += 1) {
        const s = i / 20;
        pose(s, 0);
        expect(Math.abs(trunkLean(m)), `s=${s}`).toBeLessThan(30);
        if (s >= 0.5) expect(Math.abs(bar.position.z - (mid + 0.03)), `s=${s}`).toBeLessThan(0.06);
      }
    });

    it('표의 깊이는 0 에서 1 로 단조롭게 깊어진다', () => {
      for (let i = 1; i < SQUAT_KEYS.length; i += 1) {
        expect(SQUAT_KEYS[i].hipDrop).toBeGreaterThan(SQUAT_KEYS[i - 1].hipDrop);
        expect(SQUAT_KEYS[i].hipBack).toBeGreaterThan(SQUAT_KEYS[i - 1].hipBack);
      }
      expect(SQUAT_KEYS[0].hipDrop).toBe(0);
      expect(squatPoseAt(0).hipDrop).toBeLessThan(0.01); // 서 있어도 무릎이 아주 조금 굽어 있다
    });
  });

  describe('출렁임(barLift)', () => {
    it('락아웃에서 바와 두 손이 같이 3cm 올라가고 머리는 안 움직인다', () => {
      pose(0, 1, 0.5);
      const base = {
        bar: bar.position.clone(),
        l: m.at('hand_l'),
        r: m.at('hand_r'),
        head: m.at('Head'),
      };
      pose(0, 1, 0.5, { barLift: 0.03 });
      expect(bar.position.y - base.bar.y).toBeCloseTo(0.03, 5);
      expect(m.at('hand_l').y - base.l.y).toBeCloseTo(0.03, 3);
      expect(m.at('hand_r').y - base.r.y).toBeCloseTo(0.03, 3);
      expect(m.at('Head').distanceTo(base.head)).toBeLessThan(0.005);
      expect(m.at('hand_l').x).toBeCloseTo(base.l.x, 3);
    });

    it('랙과 앉은 자세에서도 손이 바에서 떨어지지 않는다', () => {
      for (const [s, u] of [
        [0, 0],
        [1, 0],
        [0.4, 0.3],
        [0, 0.6],
      ]) {
        pose(s, u, 0.5, { barLift: -0.02 });
        for (const [side, sx] of [
          ['l', 1],
          ['r', -1],
        ]) {
          expect(m.at(`hand_${side}`).distanceTo(gripSpot(m, bar, u, sx))).toBeLessThan(0.02);
        }
      }
    });
  });

  describe('피로', () => {
    it('지치면 서 있을 때 고개가 떨어지지만 손은 바에 붙어 있다', () => {
      pose(0, 0, 0.5, { fatigue: 0 });
      const fresh = m.at('Head');
      for (const [s, u] of grid) {
        pose(s, u, 0.5, { fatigue: 1 });
        for (const [side, sx] of [
          ['l', 1],
          ['r', -1],
        ]) {
          expect(
            m.at(`hand_${side}`).distanceTo(gripSpot(m, bar, u, sx)),
            `s=${s} u=${u}`,
          ).toBeLessThan(0.02);
        }
      }
      pose(0, 0, 0.5, { fatigue: 1 });
      expect(m.at('Head').z).toBeGreaterThan(fresh.z + 0.01);
    });

    it('지쳐도 락아웃의 팔은 곧다', () => {
      pose(0, 1, 0.5, { fatigue: 1 });
      expect(elbowBend(m, 'l')).toBeLessThan(12);
      expect(elbowBend(m, 'r')).toBeLessThan(12);
    });
  });

  describe('결정성', () => {
    it('같은 상태와 시간이면 같은 자세다(다른 자세를 사이에 거쳐도)', () => {
      const snap = () => TRACK.map((n) => m.at(n).toArray()).concat([bar.position.toArray()]);
      pose(0.37, 0.52, 0.8, { time: 1.234, fatigue: 0.3 });
      const a = snap();
      pose(1, 0, 0.1, { time: 9 });
      pose(0, 1, 1, { time: 3, barLift: 0.02 });
      pose(0.37, 0.52, 0.8, { time: 1.234, fatigue: 0.3 });
      expect(snap()).toEqual(a);
    });

    it('바가 없어도(null) 같은 자세이고 바 가운데 위치를 돌려준다', () => {
      pose(0.2, 0.4, 0.5);
      const withBar = m.at('hand_l');
      const centre = applyThruster(
        m.rig,
        null,
        { squat: 0.2, press: 0.4, loadRel: 0.5 },
        { time: 0 },
      );
      m.scene.updateMatrixWorld(true);
      expect(m.at('hand_l').distanceTo(withBar)).toBeLessThan(1e-9);
      expect(centre.distanceTo(bar.position)).toBeLessThan(1e-9);
    });
  });
});

// ---- 코어와 같이 돌려 프레임마다 이어지는지 본다 ----
// 입력: 렙 하나를 끝낼 때(phase 가 lower 가 될 때)까지 누르고, 놓았다가 rack 이 되면 다시 누른다.
// release(st) 가 true 면 누르던 것을 놓는다(일찍 놓는 노렙 경로를 만들 때 쓴다).
// smooth 면 main.js 가 하듯 squat 과 press 를 임계 감쇠 스프링으로 따라가게 한다(pose-smooth.js).
function simulate(
  sex,
  {
    loadRel = 0.5,
    fatigue = 0,
    seconds = 15,
    release = null,
    smooth = false,
    squatTime = SMOOTH_TIME,
  } = {},
) {
  const { m, bar, mid } = setup(sex);
  const st = createThruster({ loadRel });
  const fs = createFollower();
  const fp = createFollower();
  let held = true;
  const frames = [];
  let lowers = 0;
  for (let i = 0; i < Math.round(seconds * FPS); i += 1) {
    const t = i * DT;
    if (st.phase === 'rack' && !held) held = true;
    if ((st.phase === 'lower' || st.phase === 'lockout') && st.phase === 'lower') held = false;
    if (release && held && release(st)) held = false;
    const before = st.phase;
    stepThruster(st, { press: held }, DT);
    if (before !== 'lower' && st.phase === 'lower') lowers += 1;
    const squat = smooth
      ? followTo(fs, st.squat, t, { snapAbove: 9, smoothTime: squatTime })
      : st.squat;
    const press = smooth ? followTo(fp, st.press, t, { snapAbove: 9 }) : st.press;
    applyThruster(m.rig, bar, { squat, press, loadRel }, { time: t, fatigue });
    m.scene.updateMatrixWorld(true);
    const row = {};
    for (const n of TRACK) row[n] = m.at(n);
    row.bar = bar.position.clone();
    row.phase = st.phase;
    row.squat = squat;
    row.press = press;
    row.gap = Math.max(
      m.at('hand_l').distanceTo(gripSpot(m, bar, press, 1)),
      m.at('hand_r').distanceTo(gripSpot(m, bar, press, -1)),
    );
    row.clear = new Vector3(
      0,
      m.at('Head').y - bar.position.y,
      m.at('Head').z - bar.position.z,
    ).length();
    row.foot = Math.min(m.at('foot_l').y, m.at('foot_r').y);
    frames.push(row);
  }
  return { frames, mid, st, lowers };
}

// 모든 추적 점의 3차 차분 최댓값(m)과 그 자리
function worstJerk(frames) {
  let worst = { v: 0, name: '', i: 0 };
  for (const name of [...TRACK, 'bar']) {
    for (let i = 1; i < frames.length - 2; i += 1) {
      const p = [frames[i - 1][name], frames[i][name], frames[i + 1][name], frames[i + 2][name]];
      const j = p[3]
        .clone()
        .sub(p[2].clone().multiplyScalar(3))
        .add(p[1].clone().multiplyScalar(3))
        .sub(p[0])
        .length();
      if (j > worst.v) worst = { v: j, name, i, phase: frames[i].phase };
    }
  }
  return worst;
}

const SCENES = [
  ['보통', { loadRel: 0.5 }],
  ['지침(피로 0.8)', { loadRel: 0.5, fatigue: 0.8 }],
  ['무거움(무게 1.0)', { loadRel: 1 }],
  ['보통, 스프링으로 따라감', { loadRel: 0.5, smooth: true }],
  ['지침과 무거움, 스프링으로 따라감', { loadRel: 1, fatigue: 0.8, smooth: true }],
  // 일찍 놓기: 밀기가 반쯤 갔을 때 놓아서 어깨로 되받는 노렙 경로. 코어의 squat, press 가 한 프레임에 꺾이므로 스프링으로 따라간다.
  [
    '미는 도중에 놓기(drive 진행 0.5)',
    { loadRel: 0.5, smooth: true, release: (s) => s.phase === 'drive' && s.progress >= 0.5 },
  ],
  [
    '미는 도중에 놓기(drive 진행 0.8)',
    { loadRel: 0.5, smooth: true, release: (s) => s.phase === 'drive' && s.progress >= 0.8 },
  ],
  // 깊이 앉은 채로 놓으면 코어가 squat 을 한 프레임에 0 으로 꺾는다(0.9 넘게). 기본 스프링(0.09초)으로는 3차 차분이 0.05 까지 간다.
  // squat 만 0.13초로 느슨하게 따라가면 기준 안이다. main.js 는 squat 의 followTo 에 smoothTime 0.13 을 준다.
  [
    '깊이 앉은 채 놓기(drive 진행 0.1), squat 스프링 0.13초',
    {
      loadRel: 0.5,
      smooth: true,
      squatTime: 0.13,
      release: (s) => s.phase === 'drive' && s.progress >= 0.1,
    },
  ],
  [
    '미는 도중에 놓기(drive 진행 0.2), squat 스프링 0.13초',
    {
      loadRel: 0.5,
      smooth: true,
      squatTime: 0.13,
      release: (s) => s.phase === 'drive' && s.progress >= 0.2,
    },
  ],
  [
    '미는 도중에 놓기(drive 진행 0.3)',
    { loadRel: 0.5, smooth: true, release: (s) => s.phase === 'drive' && s.progress >= 0.3 },
  ],
];

describe.each(SEXES)('스러스터 이어짐 (%s)', (sex) => {
  for (const [label, cfg] of SCENES) {
    it(`${label}: 모든 추적 점의 3차 차분이 ${JERK_LIMIT}m 미만이다`, () => {
      const { frames, lowers } = simulate(sex, cfg);
      // 15초 안에 내림(렙이든 일찍 놓기든)이 세 번 넘게 일어나야 모든 단계를 지난 것이다
      expect(lowers).toBeGreaterThanOrEqual(3);
      const w = worstJerk(frames);
      console.log(`[jerk] ${sex} ${label}: ${w.v.toFixed(4)} (${w.name}, ${w.phase})`);
      expect(w.v).toBeLessThan(JERK_LIMIT);
    });
  }

  it('사이클 내내 손이 바에서 2cm 안이고, 바가 머리에서 0.10m 넘게 떨어지고, 발이 바닥 위다', () => {
    let gap = 0;
    let clear = Infinity;
    let foot = Infinity;
    for (const cfg of [{ loadRel: 0.5 }, { loadRel: 1, fatigue: 0.8 }]) {
      for (const f of simulate(sex, cfg).frames) {
        gap = Math.max(gap, f.gap);
        clear = Math.min(clear, f.clear);
        foot = Math.min(foot, f.foot);
      }
    }
    console.log(
      `[contact] ${sex}: 손-바 최대 ${gap.toFixed(4)} m, 바-머리 최소 ${clear.toFixed(3)} m`,
    );
    expect(gap).toBeLessThan(0.02);
    expect(clear).toBeGreaterThan(0.1);
    expect(foot).toBeGreaterThanOrEqual(0);
  });

  it('렙 한 번에 랙, 앉기, 밀기, 락아웃, 내림 단계를 모두 지난다', () => {
    const { frames } = simulate(sex, { loadRel: 0.5 });
    const seen = new Set(frames.map((f) => f.phase));
    for (const ph of ['rack', 'squat', 'drive', 'lockout', 'lower'])
      expect(seen.has(ph), ph).toBe(true);
  });
});
