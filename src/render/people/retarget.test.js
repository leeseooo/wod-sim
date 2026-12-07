import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PEOPLE } from '../../data/people.js';
import { BASE_POSTURE } from './dims.js';
import { buildNpcBones, readNpcJson, worldPos } from './npc-fixture.js';
import { createPoseDriver } from './pose-driver.js';
import { PoseBuf } from './poses.js';
import { registerBoxPoses } from './poses-box.js';
import { BONE_MAP, REQUIRED_BONES, createRetarget } from './retarget.js';

registerBoxPoses();

function rig(spec) {
  const { bones } = buildNpcBones(spec.id);
  const posture = { ...BASE_POSTURE, ...spec.posture };
  const retarget = createRetarget(bones, { armOut: posture.armOut, height: spec.height });
  const d = { ...retarget.d, posture };
  const driver = createPoseDriver(spec, d);
  return { bones, retarget, d, driver };
}

const allFinite = (bones) =>
  Object.values(bones).every(
    (b) => b.quaternion.toArray().every(Number.isFinite) && b.position.toArray().every(Number.isFinite),
  );

describe('NPC 몸 뼈대 옮기기', () => {
  for (const spec of PEOPLE) {
    describe(spec.id, () => {
      it('필요한 뼈가 모두 있다', () => {
        const { bones } = buildNpcBones(spec.id);
        for (const n of REQUIRED_BONES) expect(bones[n], n).toBeDefined();
        expect(Object.keys(BONE_MAP).length).toBeGreaterThan(20);
      });

      it('치수가 유한하고 다리가 양수 길이다', () => {
        const { d } = rig(spec);
        for (const v of Object.values(d)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
        expect(d.thigh).toBeGreaterThan(0.3);
        expect(d.shin).toBeGreaterThan(0.3);
        expect(d.hipY).toBeGreaterThan(d.ankleY);
      });

      it('서 있는 기본 자세에서 두 발이 엉덩이 바로 아래에 있다', () => {
        const { bones, retarget } = rig(spec);
        retarget.apply(new PoseBuf());
        bones.root.updateWorldMatrix(true, true);
        for (const s of ['l', 'r']) {
          const hip = worldPos(bones[`thigh_${s}`]);
          const foot = worldPos(bones[`foot_${s}`]);
          expect(Math.abs(foot.x - hip.x)).toBeLessThan(0.01);
          expect(Math.abs(foot.z - hip.z)).toBeLessThan(0.01);
          expect(foot.y).toBeLessThan(hip.y);
        }
      });

      it('서 있을 때 발목 높이가 휴식 자세와 같다(발이 뜨거나 박히지 않는다)', () => {
        const { bones, retarget, d } = rig(spec);
        retarget.apply(new PoseBuf());
        bones.root.updateWorldMatrix(true, true);
        expect(worldPos(bones.foot_l).y).toBeCloseTo(d.ankleY, 2);
        expect(worldPos(bones.foot_r).y).toBeCloseTo(d.ankleY, 2);
      });

      it('걷는 내내 값이 유한하고 앞꿈치가 바닥 아래로 꺼지지 않는다', () => {
        const { bones, retarget, driver } = rig(spec);
        let minBall = Infinity;
        for (let i = 0; i < 120; i++) {
          retarget.apply(driver.step(1 / 30, { anim: 'walk', speed: 1.3 }));
          bones.root.updateWorldMatrix(true, true);
          expect(allFinite(bones)).toBe(true);
          minBall = Math.min(minBall, worldPos(bones.ball_l).y, worldPos(bones.ball_r).y);
        }
        expect(minBall).toBeGreaterThan(-0.03);
      });

      it('앉아 타자: 엉덩이가 의자 높이(0.52m) 근처까지 내려간다', () => {
        const { bones, retarget, driver } = rig(spec);
        for (let i = 0; i < 20; i++) retarget.apply(driver.step(1 / 30, { anim: 'sitType' }));
        bones.root.updateWorldMatrix(true, true);
        expect(allFinite(bones)).toBe(true);
        expect(worldPos(bones.thigh_l).y).toBeGreaterThan(0.4);
        expect(worldPos(bones.thigh_l).y).toBeLessThan(0.62);
      });

      it('스쿼트: 골반이 내려가고 끝나면 서 있는 높이로 돌아온다', () => {
        const { bones, retarget, driver } = rig(spec);
        const hipAt = (u) => {
          retarget.apply(driver.step(1 / 30, { anim: 'squat', u }));
          bones.root.updateWorldMatrix(true, true);
          return worldPos(bones.pelvis).y;
        };
        for (let i = 0; i < 10; i++) hipAt(0.9);
        const stand = hipAt(0.9);
        for (let i = 0; i < 10; i++) hipAt(0.35);
        const low = hipAt(0.35);
        expect(low).toBeLessThan(stand - 0.2);
      });

      it('reset 은 휴식 자세로 되돌린다', () => {
        const { bones, retarget, driver } = rig(spec);
        const rest = bones.pelvis.position.clone();
        retarget.apply(driver.step(1 / 30, { anim: 'walk', speed: 1.3 }));
        retarget.reset();
        expect(bones.pelvis.position.distanceTo(rest)).toBeLessThan(1e-9);
      });
    });
  }

  it('뼈가 빠진 몸은 이름을 밝히며 거절한다', () => {
    const { bones } = buildNpcBones('seungwoo');
    delete bones.ball_l;
    expect(() => createRetarget(bones)).toThrow(/ball_l/);
  });

  it('손가락 뼈가 있으면 말려 들어간다(fingersL 값이 반영된다)', () => {
    const { bones, retarget } = rig(PEOPLE[0]);
    const before = bones.index_01_l.quaternion.clone();
    retarget.apply(new PoseBuf().r('fingersL', 0.8, 0, 0));
    expect(bones.index_01_l.quaternion.angleTo(before)).toBeGreaterThan(0.1);
  });
});

describe('NPC 몸 GLB 파일', () => {
  const athlete = readAthlete();

  for (const spec of PEOPLE) {
    it(`${spec.id}: 선수와 같은 이름의 뼈 65개를 가진다`, () => {
      const json = readNpcJson(spec.id);
      const joints = json.skins[0].joints.map((i) => json.nodes[i].name);
      expect(joints.length).toBe(65);
      expect(joints.slice().sort()).toEqual(athlete.slice().sort());
    });

    it(`${spec.id}: 아마추어 extras 에 npc_scale 과 npc_id 가 있다`, () => {
      const json = readNpcJson(spec.id);
      const arm = json.nodes.find((n) => n.name === 'Armature');
      expect(arm.extras.npc_id).toBe(spec.id);
      expect(arm.extras.npc_scale).toBeGreaterThan(0.5);
      expect(arm.extras.npc_scale).toBeLessThan(1.5);
    });
  }
});

function readAthlete() {
  const buf = readFileSync(new URL('../../../public/models/athlete.glb', import.meta.url));
  const len = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + len));
  return json.skins[0].joints.map((i) => json.nodes[i].name);
}
