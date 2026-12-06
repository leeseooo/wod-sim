import { Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bodyAt, createSki, HANDLE_TRAVEL, stepSki } from '../core/ski.js';
import { limitsAt } from '../core/stamina.js';
import { catmull, MACHINE, SKI, skiTargets } from '../data/poses/ski.js';
import { applySki, gripPoint, SKI_Z } from './pose-ski.js';
import { createFollower, followTo } from './pose-smooth.js';
import { resetPose } from './pose.js';
import { elbowBend, makeRig, segDist, trunkLean } from './rig-fixture.js';

// 맨 뼈대에서 진짜 applySki 를 순방향으로 계산해 자세를 잰다(남녀 두 몸 모두).
const SEXES = ['male', 'female'];
const FPS = 60;
const DT = 1 / FPS;
const JERK_LIMIT = 0.03; // m, scripts/pose-continuity.mjs 의 기준(손 접촉과 줄 검사에 쓴다)
// 가장 빠른 S 박자에서 드라이브는 기본보다 1.25배 빠르다(minTimeMul 0.8). 여기서도 기준보다 여유를 둔다
const JERK_FAST = 0.027;
const SWEEP = 200;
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

// skierg.glb 의 노드 이름과 변환을 그대로 옮긴 가짜 머신(줄의 길이 1 m 짜리 메시가 -Z 로 뻗는다고 본다)
function makeMachine() {
  const root = new Object3D();
  root.name = 'SkiErg';
  const add = (name, pos, quat, scale) => {
    const n = new Object3D();
    n.name = name;
    n.position.set(...pos);
    if (quat) n.quaternion.set(...quat);
    if (scale) n.scale.set(...scale);
    root.add(n);
    return n;
  };
  const q = [-0.7071068, 0, 0, 0.7071068];
  add('Cable_L', [0.14, 2.089, -0.15], q, [1, 1, 0.04]);
  add('Cable_R', [-0.14, 2.089, -0.15], q, [1, 1, 0.04]);
  add('Flywheel', [0, 1.92, -0.03]);
  add('Frame', [0, 0, 0]);
  add('Handle_L', [0.14, 1.936, -0.15]);
  add('Handle_R', [-0.14, 1.936, -0.15]);
  add('Monitor', [0, 1.5, -0.205]);
  return root;
}

function setup(sex) {
  const m = makeRig(sex);
  const machine = makeMachine();
  m.scene.add(machine);
  const pose = (pos, opts = {}) => {
    applySki(m.rig, machine, { pos, ...bodyAt(pos), phase: 'drive', distance: 0 }, opts);
    m.scene.updateMatrixWorld(true);
  };
  const handle = (side) => machine.getObjectByName(`Handle_${side === 'l' ? 'L' : 'R'}`);
  const cable = (side) => machine.getObjectByName(`Cable_${side === 'l' ? 'L' : 'R'}`);
  const world = (obj) => obj.getWorldPosition(new Vector3());
  // 줄이 나오는 곳(월드)
  const exit = (side) => {
    const e = new Vector3(...MACHINE.exitL);
    if (side === 'r') e.x = -e.x;
    return machine.localToWorld(e);
  };
  // 손잡이 위끝(줄 거는 점, 월드)
  const top = (side) => {
    const up = new Vector3(0, 1, 0).applyQuaternion(
      handle(side).getWorldQuaternion(new Quaternion()),
    );
    return world(handle(side)).addScaledVector(up, MACHINE.attY);
  };
  return { m, machine, pose, handle, cable, world, exit, top };
}

// 지금 자세의 무릎 굽힘(도): 0 이면 곧게 편 것
function kneeFlex(m, side) {
  const hip = m.at(`thigh_${side}`);
  const knee = m.at(`calf_${side}`);
  const ankle = m.at(`foot_${side}`);
  const a = knee.clone().sub(hip).normalize();
  const c = ankle.clone().sub(knee).normalize();
  return (Math.acos(Math.min(1, Math.max(-1, a.dot(c)))) * 180) / Math.PI;
}

// 15초 동안 사람이 되풀이해 당기는 모습: 피니시까지 누르고, 캐치까지 뗀다.
// minTimeMul 로 드라이브와 회복의 빠르기를 정한다(0.8 이면 기본보다 1.25배 빠르다).
// smooth 가 참이면 main.js 처럼 그림이 코어 pos 를 부드럽게(followTo) 따라간 값으로 몸을 구한다.
function playerRun(seconds = 15, { minTimeMul = 1, smooth = false } = {}) {
  const s = createSki({ targetM: 1e9 });
  const limits = { ...limitsAt(0, 0), minTimeMul };
  const follower = createFollower();
  const frames = [];
  let pull = true;
  for (let i = 0; i < seconds * FPS; i += 1) {
    stepSki(s, { pull, limits }, DT);
    if (s.phase === 'finish') pull = false;
    else if (s.phase === 'catch') pull = true;
    const pos = smooth ? followTo(follower, s.pos, i * DT) : s.pos;
    frames.push({ phase: s.phase, pos, ...bodyAt(pos), distance: s.distance });
  }
  return frames;
}

describe('스키에르그 포즈 표', () => {
  it('길 높이는 캐치 높이에서 피니시 높이로 곧게 내려오고 길이는 코어의 손잡이 이동량과 같다', () => {
    expect(SKI.travel).toBeCloseTo(HANDLE_TRAVEL, 9);
    const top = skiTargets({ handleM: 0, hinge: 0, knees: 0 });
    const bottom = skiTargets({ handleM: HANDLE_TRAVEL, hinge: 1, knees: 1 });
    expect(top.u).toBe(0);
    expect(bottom.u).toBe(1);
    expect(top.gripY - bottom.gripY).toBeCloseTo(HANDLE_TRAVEL, 1);
  });

  it('같은 상태는 같은 목표를 낳고 범위 밖 입력은 끝값에 눌린다', () => {
    const a = skiTargets({ handleM: 0.5, hinge: 0.3, knees: 0.1 });
    expect(skiTargets({ handleM: 0.5, hinge: 0.3, knees: 0.1 })).toEqual(a);
    expect(skiTargets({ handleM: 9, hinge: 5, knees: 5 })).toEqual(
      skiTargets({ handleM: HANDLE_TRAVEL, hinge: 1, knees: 1 }),
    );
    expect(skiTargets({ handleM: -1, hinge: -1, knees: -1 }).u).toBe(0);
  });

  it('Catmull-Rom 곡선은 키 자리를 그대로 지난다', () => {
    const keys = [0, 1, 4, 2, 7];
    keys.forEach((v, i) => expect(catmull(keys, i / (keys.length - 1))).toBeCloseTo(v, 9));
  });
});

describe.each(SEXES)('스키에르그 포즈 (%s)', (sex) => {
  const { m, machine, pose, handle, cable, world, exit, top } = setup(sex);

  describe('손이 손잡이를 쥔다', () => {
    it('쥐는 점과 손잡이 원점이 1.5cm 안이다 (드라이브 전 구간, 양손)', () => {
      let worst = 0;
      for (let i = 0; i <= SWEEP; i += 1) {
        for (const fatigue of [0, 0.8]) {
          pose(i / SWEEP, { fatigue });
          for (const side of ['l', 'r']) {
            const gap = gripPoint(m.rig, side).distanceTo(world(handle(side)));
            worst = Math.max(worst, gap);
            expect(gap, `${side} pos=${i / SWEEP}`).toBeLessThan(0.015);
          }
        }
      }
      console.log(`[ski ${sex}] 손과 손잡이 최대 간격 ${(worst * 1000).toFixed(2)} mm`);
    });

    it('손목은 손잡이에서 손 크기(약 8cm)만큼 떨어져 있다', () => {
      for (let i = 0; i <= 20; i += 1) {
        pose(i / 20);
        for (const side of ['l', 'r']) {
          expect(m.at(`hand_${side}`).distanceTo(world(handle(side)))).toBeGreaterThan(0.07);
          expect(m.at(`hand_${side}`).distanceTo(world(handle(side)))).toBeLessThan(0.09);
        }
      }
    });

    it('손잡이는 위(+Y)가 도르래 줄 나오는 곳을 향한다', () => {
      for (let i = 0; i <= 20; i += 1) {
        pose(i / 20);
        for (const side of ['l', 'r']) {
          const up = new Vector3(0, 1, 0).applyQuaternion(
            handle(side).getWorldQuaternion(new Quaternion()),
          );
          const toExit = exit(side)
            .sub(world(handle(side)))
            .normalize();
          expect(up.dot(toExit)).toBeGreaterThan(0.999);
        }
      }
    });

    it('왼손은 +X, 오른손은 -X 쪽이다', () => {
      for (let i = 0; i <= 20; i += 1) {
        pose(i / 20);
        expect(m.at('hand_l').x).toBeGreaterThan(0);
        expect(m.at('hand_r').x).toBeLessThan(0);
      }
    });

    it('머신은 선수 앞 SKI_Z 에 선다', () => {
      pose(0.3);
      expect(machine.position.z).toBe(SKI_Z);
      expect(machine.position.x).toBe(0);
    });
  });

  describe('줄', () => {
    it('길이(scale.z)가 도르래에서 손잡이 위끝까지 거리와 1mm 안에서 같다', () => {
      for (let i = 0; i <= SWEEP; i += 1) {
        pose(i / SWEEP, { fatigue: (i % 3) * 0.4 });
        for (const side of ['l', 'r']) {
          const dist = exit(side).distanceTo(top(side));
          expect(Math.abs(cable(side).scale.z - dist), `${side} pos=${i / SWEEP}`).toBeLessThan(
            0.001,
          );
        }
      }
    });

    it('줄은 도르래에서 손잡이 위끝을 향해 뻗는다(-Z 가 그쪽)', () => {
      for (let i = 0; i <= SWEEP; i += 1) {
        pose(i / SWEEP);
        for (const side of ['l', 'r']) {
          const dir = new Vector3(0, 0, -1).applyQuaternion(
            cable(side).getWorldQuaternion(new Quaternion()),
          );
          const want = top(side).sub(exit(side)).normalize();
          expect(dir.dot(want), `${side} pos=${i / SWEEP}`).toBeGreaterThan(0.9999);
          expect(world(cable(side)).distanceTo(exit(side))).toBeLessThan(1e-6);
        }
      }
    });

    it('줄이 머리와 척추3 에서 0.10m 넘게 떨어져 있다 (피로 0, 0.8)', () => {
      let worstHead = Infinity;
      let worstSpine = Infinity;
      for (let i = 0; i <= SWEEP; i += 1) {
        for (const fatigue of [0, 0.8]) {
          pose(i / SWEEP, { fatigue });
          for (const side of ['l', 'r']) {
            const a = exit(side);
            const b = top(side);
            const dh = segDist(m.at('Head'), a, b);
            const ds = segDist(m.at('spine_03'), a, b);
            worstHead = Math.min(worstHead, dh);
            worstSpine = Math.min(worstSpine, ds);
            expect(dh, `머리 ${side} pos=${i / SWEEP}`).toBeGreaterThan(0.1);
            expect(ds, `척추3 ${side} pos=${i / SWEEP}`).toBeGreaterThan(0.1);
          }
        }
      }
      console.log(
        `[ski ${sex}] 줄과 머리 최소 ${(worstHead * 100).toFixed(1)} cm, 척추3 최소 ${(worstSpine * 100).toFixed(1)} cm`,
      );
    });

    it('플라이휠은 거리에 따라 돈다', () => {
      applySki(m.rig, machine, { pos: 0, ...bodyAt(0), distance: 0 });
      const a = machine.getObjectByName('Flywheel').rotation.z;
      applySki(m.rig, machine, { pos: 0, ...bodyAt(0), distance: 2 });
      const b = machine.getObjectByName('Flywheel').rotation.z;
      expect(Math.abs(b - a)).toBeCloseTo(2 * MACHINE.flywheelRadPerM, 6);
    });
  });

  describe('손잡이가 가는 길', () => {
    it('손이 지나는 길이는 손잡이 이동량(1.17m) 안팎이고 높이는 줄기만 한다', () => {
      let len = 0;
      let prev = null;
      let prevY = Infinity;
      for (let i = 0; i <= SWEEP; i += 1) {
        pose(i / SWEEP);
        const g = gripPoint(m.rig, 'l');
        if (prev) len += g.distanceTo(prev);
        expect(g.y, `pos=${i / SWEEP}`).toBeLessThanOrEqual(prevY + 1e-6);
        prevY = g.y;
        prev = g;
      }
      pose(0);
      const yTop = gripPoint(m.rig, 'l').y;
      pose(1);
      const yBottom = gripPoint(m.rig, 'l').y;
      console.log(
        `[ski ${sex}] 쥐는 점 길이 ${len.toFixed(3)} m, 높이 낙차 ${(yTop - yBottom).toFixed(3)} m`,
      );
      expect(len).toBeGreaterThan(HANDLE_TRAVEL * 0.95);
      expect(len).toBeLessThan(HANDLE_TRAVEL * 1.3);
      expect(Math.abs(yTop - yBottom - HANDLE_TRAVEL)).toBeLessThan(0.08);
    });

    it('캐치에서 손잡이는 머신 쉬는 자리 가까이(8cm 안)에서 시작한다', () => {
      pose(0);
      const rest = machine.localToWorld(new Vector3(0.14, 1.936, -0.15));
      // 쉬는 자리는 월드에서 (0.14, 1.936, SKI_Z - 0.15)
      expect(gripPoint(m.rig, 'l').distanceTo(rest)).toBeLessThan(0.12);
    });

    it('손잡이 이동량(handleM)에 따라 쥐는 점 높이가 단조롭게 내려온다', () => {
      let prevY = Infinity;
      for (let h = 0; h <= HANDLE_TRAVEL; h += 0.02) {
        applySki(m.rig, machine, { handleM: h, hinge: h / HANDLE_TRAVEL, knees: 0, arms: 0 });
        m.scene.updateMatrixWorld(true);
        const y = gripPoint(m.rig, 'l').y;
        expect(y).toBeLessThanOrEqual(prevY + 1e-6);
        prevY = y;
      }
    });
  });

  describe('발', () => {
    it('발목 높이는 휴식과 1cm 안, 앞뒤와 좌우는 1cm 넘게 미끄러지지 않고 바닥 아래로 내려가지 않는다', () => {
      resetPose(m.rig);
      m.scene.updateMatrixWorld(true);
      const rest = { l: m.at('foot_l'), r: m.at('foot_r') };
      const first = {};
      for (let i = 0; i <= SWEEP; i += 1) {
        for (const fatigue of [0, 0.8]) {
          pose(i / SWEEP, { fatigue });
          for (const side of ['l', 'r']) {
            const p = m.at(`foot_${side}`);
            expect(Math.abs(p.y - rest[side].y), `${side} pos=${i / SWEEP}`).toBeLessThan(0.01);
            expect(p.y).toBeGreaterThanOrEqual(0);
            for (const name of [`foot_${side}`, `ball_${side}`, `toe_${side}`]) {
              if (m.rig.bones[name]) expect(m.at(name).y, name).toBeGreaterThanOrEqual(-0.005);
            }
            first[side] ??= p.clone();
            expect(Math.abs(p.x - first[side].x)).toBeLessThan(0.01);
            expect(Math.abs(p.z - first[side].z)).toBeLessThan(0.01);
          }
        }
      }
    });
  });

  describe('몸의 모양', () => {
    it('캐치에서 두 손이 머리 위에 있고 몸이 곧다', () => {
      pose(0);
      expect(m.at('hand_l').y).toBeGreaterThan(m.at('Head').y);
      expect(m.at('hand_r').y).toBeGreaterThan(m.at('Head').y);
      expect(Math.abs(trunkLean(m))).toBeLessThan(10);
      expect(elbowBend(m, 'l')).toBeLessThan(45);
    });

    it('피니시에서 몸통이 25~60도 숙고 무릎이 굽고 손이 엉덩이 높이 옆이다', () => {
      pose(1);
      expect(trunkLean(m)).toBeGreaterThan(25);
      expect(trunkLean(m)).toBeLessThan(60);
      for (const side of ['l', 'r']) {
        expect(kneeFlex(m, side)).toBeGreaterThan(20);
        expect(kneeFlex(m, side)).toBeLessThan(45);
        const g = gripPoint(m.rig, side);
        expect(g.y).toBeGreaterThan(0.7);
        expect(g.y).toBeLessThan(0.9);
        // 엉덩이 옆이거나 그보다 뒤
        expect(g.z).toBeLessThan(m.at(`thigh_${side}`).z + 0.12);
      }
    });

    it('드라이브 동안 몸통은 늘기만 한다(숙임)', () => {
      let prev = -Infinity;
      for (let i = 0; i <= SWEEP; i += 1) {
        pose(i / SWEEP);
        const lean = trunkLean(m);
        expect(lean).toBeGreaterThanOrEqual(prev - 0.01);
        prev = lean;
      }
    });

    it('팔꿈치 굽힘이 매끄럽고 지나치게 꺾이지 않는다', () => {
      let prev = null;
      let worstStep = 0;
      let worst = 0;
      for (let i = 0; i <= SWEEP; i += 1) {
        pose(i / SWEEP);
        const e = elbowBend(m, 'l');
        if (prev !== null) worstStep = Math.max(worstStep, Math.abs(e - prev));
        worst = Math.max(worst, e);
        prev = e;
      }
      console.log(
        `[ski ${sex}] 팔꿈치 최대 ${worst.toFixed(0)} 도, 한 칸 최대 변화 ${worstStep.toFixed(1)} 도`,
      );
      expect(worstStep).toBeLessThan(4);
      expect(worst).toBeLessThan(115);
    });

    it('양쪽 팔이 대칭이다(좌우 손 높이와 앞뒤가 같다)', () => {
      for (let i = 0; i <= 20; i += 1) {
        pose(i / 20);
        const l = gripPoint(m.rig, 'l');
        const r = gripPoint(m.rig, 'r');
        expect(Math.abs(l.y - r.y)).toBeLessThan(0.01);
        expect(Math.abs(l.z - r.z)).toBeLessThan(0.01);
        expect(Math.abs(l.x + r.x)).toBeLessThan(0.01);
      }
    });

    it('지치면 곧게 선 캐치에서 등이 더 말린다', () => {
      pose(0, { fatigue: 0 });
      const fresh = m.at('Head').z;
      pose(0, { fatigue: 0.9 });
      expect(m.at('Head').z).toBeGreaterThan(fresh);
    });

    it('지쳐도 손은 손잡이를 쥐고 줄의 길이가 맞는다(팔을 슬럼프 뒤에 푼다)', () => {
      for (let i = 0; i <= 20; i += 1) {
        pose(i / 20, { fatigue: 1 });
        for (const side of ['l', 'r']) {
          expect(gripPoint(m.rig, side).distanceTo(world(handle(side)))).toBeLessThan(0.015);
          expect(Math.abs(cable(side).scale.z - exit(side).distanceTo(top(side)))).toBeLessThan(
            0.001,
          );
        }
      }
    });
  });

  describe('연속성', () => {
    const CASES = [
      { name: '보통 빠르기', run: { minTimeMul: 1 }, limit: JERK_LIMIT },
      { name: '가장 빠른 S 박자(minTimeMul 0.8)', run: { minTimeMul: 0.8 }, limit: JERK_FAST },
      {
        name: '가장 빠른 S 박자, 그림이 따라감(main.js)',
        run: { minTimeMul: 0.8, smooth: true },
        limit: JERK_FAST,
      },
    ];
    for (const c of CASES) {
      for (const fatigue of [0, 0.8]) {
        it(`${c.name}: 15초 반복에서 세 번째 차분이 ${c.limit}m 아래다 (피로 ${fatigue})`, () => {
          const frames = playerRun(15, c.run);
          const history = Object.fromEntries(TRACK.map((n) => [n, []]));
          for (const f of frames) {
            applySki(m.rig, machine, f, { fatigue, time: 0 });
            m.scene.updateMatrixWorld(true);
            for (const n of TRACK) history[n].push(m.at(n));
          }
          let worst = 0;
          let worstName = '';
          for (const n of TRACK) {
            const p = history[n];
            for (let i = 3; i < p.length; i += 1) {
              const d3 = p[i]
                .clone()
                .sub(p[i - 1].clone().multiplyScalar(3))
                .add(p[i - 2].clone().multiplyScalar(3))
                .sub(p[i - 3])
                .length();
              if (d3 > worst) {
                worst = d3;
                worstName = n;
              }
              expect(d3, `${n} frame ${i}`).toBeLessThan(c.limit);
            }
          }
          console.log(
            `[ski ${sex} ${c.name} 피로 ${fatigue}] 세 번째 차분 최대 ${worst.toFixed(4)} m (${worstName})`,
          );
          // 15초 동안 스트로크가 여러 번 돌았는지
          const drives = frames.filter(
            (f, i) => i > 0 && f.phase === 'drive' && frames[i - 1].phase === 'catch',
          );
          expect(drives.length).toBeGreaterThanOrEqual(5);
        });
      }
    }

    it('손의 월드 위치는 프레임마다 0.1m 넘게 뛰지 않는다', () => {
      const frames = playerRun(15);
      let prev = null;
      for (const f of frames) {
        applySki(m.rig, machine, f, { fatigue: 0.4 });
        m.scene.updateMatrixWorld(true);
        const g = gripPoint(m.rig, 'l');
        if (prev) expect(g.distanceTo(prev)).toBeLessThan(0.1);
        prev = g;
      }
    });
  });

  describe('결정성', () => {
    it('같은 상태와 옵션은 같은 자세를 만든다(중간에 다른 자세를 거쳐도)', () => {
      const snap = () =>
        ['hand_l', 'hand_r', 'foot_l', 'pelvis', 'Head', 'lowerarm_r'].map((n) =>
          m.at(n).toArray(),
        );
      pose(0.37, { fatigue: 0.5, time: 1.2 });
      const a = snap();
      const ca = cable('l').quaternion.toArray();
      pose(1, { fatigue: 0, time: 9 });
      pose(0.1, { fatigue: 1, time: 3 });
      pose(0.37, { fatigue: 0.5, time: 1.2 });
      expect(snap()).toEqual(a);
      expect(cable('l').quaternion.toArray()).toEqual(ca);
    });

    it('opts.time 은 자세에 영향을 주지 않는다', () => {
      pose(0.6, { fatigue: 0.3, time: 0 });
      const a = m.at('hand_l').toArray();
      pose(0.6, { fatigue: 0.3, time: 123.4 });
      expect(m.at('hand_l').toArray()).toEqual(a);
    });

    it('머신이 없어도(null) 선수 자세는 같다', () => {
      pose(0.5);
      const a = m.at('hand_l').toArray();
      applySki(m.rig, null, { pos: 0.5, ...bodyAt(0.5), distance: 0 }, {});
      m.scene.updateMatrixWorld(true);
      expect(m.at('hand_l').toArray()).toEqual(a);
    });
  });
});
