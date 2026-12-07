import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bodyAt } from '../core/rowing.js';
import { ROWING } from '../data/poses/rowing.js';
import { applyBurpee } from './pose-burpee.js';
import { MACHINE_Z, applyRowing } from './pose-rowing.js';
import { elbowBend, makeRig, reach } from './rig-fixture.js';

// 실제 남녀 뼈대로 피로 자세(고개 떨굼, 등 둥글림)가 접촉을 해치지 않는지 본다.
const POS = Array.from({ length: 41 }, (_, i) => i / 40);

for (const sex of ['male', 'female']) {
  describe(`피로 자세(${sex})`, () => {
    const m = makeRig(sex);
    const row = (pos, fatigue) => {
      applyRowing(m.rig, null, { ...bodyAt(pos), phase: 'drive', pos }, { fatigue });
      m.scene.updateMatrixWorld(true);
    };
    const headUp = () => m.at('Head').clone().sub(m.at('neck_01'));

    it('로잉: 피로가 가득해도 발목은 발판 자리에 닿고 팔은 팔 길이를 넘지 않는다', () => {
      for (const pos of POS) {
        row(pos, 1);
        for (const [side, sx] of [
          ['l', 1],
          ['r', -1],
        ]) {
          const want = new Vector3(sx * ROWING.ankle.x, ROWING.ankle.y, MACHINE_Z + ROWING.ankle.z);
          expect(m.at(`foot_${side}`).distanceTo(want), `${side} pos=${pos}`).toBeLessThan(0.02);
        }
        expect(reach(m, 'l'), `pos=${pos}`).toBeLessThanOrEqual(m.rig.armLen + 1e-6);
      }
    });

    it('로잉: 피로가 가득해도 캐치에서 팔이 거의 펴진다', () => {
      row(0, 1);
      expect(elbowBend(m, 'l')).toBeLessThan(15);
    });

    it('로잉: 피로가 0 이면 옵션이 없을 때와 같다', () => {
      for (const pos of [0, 0.3, 0.7, 1]) {
        applyRowing(m.rig, null, { ...bodyAt(pos), phase: 'drive', pos });
        m.scene.updateMatrixWorld(true);
        const a = ['Head', 'hand_l', 'pelvis'].map((n) => m.at(n).clone());
        row(pos, 0);
        ['Head', 'hand_l', 'pelvis'].forEach((n, i) => {
          expect(m.at(n).distanceTo(a[i]), `${n} pos=${pos}`).toBeLessThan(1e-9);
        });
      }
    });

    it('로잉: 피로가 쌓일수록 고개가 앞쪽 아래로 떨어진다', () => {
      let prevZ = -Infinity;
      for (const f of [0, 0.5, 1]) {
        row(0.5, f);
        const z = headUp().z;
        expect(z, `fatigue ${f}`).toBeGreaterThan(prevZ);
        prevZ = z;
      }
    });

    it('버피: 피로가 가득해도 서 있는 자세에서 발은 그대로이고 고개는 앞으로 떨어진다', () => {
      const state = { phase: 'stand', progress: 0, landing: false, chestDepth: 1 };
      applyBurpee(m.rig, state);
      m.scene.updateMatrixWorld(true);
      const foot = m.at('foot_l').clone();
      const up = headUp();
      applyBurpee(m.rig, state, { fatigue: 1 });
      m.scene.updateMatrixWorld(true);
      expect(m.at('foot_l').distanceTo(foot)).toBeLessThan(1e-6);
      expect(headUp().z).toBeGreaterThan(up.z + 0.005);
    });

    it('버피: 피로가 가득해도 손발이 바닥을 뚫지 않는다', () => {
      for (const phase of ['stand', 'squat', 'plank', 'chest', 'push', 'tuck', 'jump']) {
        for (let i = 0; i <= 20; i += 1) {
          applyBurpee(m.rig, { phase, progress: i / 20, landing: false, chestDepth: 1 }, { fatigue: 1 });
          m.scene.updateMatrixWorld(true);
          expect(m.at('ball_leaf_l').y, `${phase} ${i / 20} 발가락`).toBeGreaterThanOrEqual(-0.005);
          expect(m.at('hand_l').y, `${phase} ${i / 20} 손`).toBeGreaterThanOrEqual(-0.01);
        }
      }
    });
  });
}
