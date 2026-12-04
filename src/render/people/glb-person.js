// 박스 NPC 사람 한 명. 선수와 같은 방식(render/player)으로 GLB 몸에 옷과 머리카락을 입히고,
// 동작은 pose-driver 가 푼 값을 retarget 이 뼈에 옮긴다.
//
// await loadPlayerBase(url('npc-seungwoo'), url('hair'), npcKey('seungwoo'), { sex: 'male' })  // 먼저 틀을 읽는다
// const p = buildGlbPerson(spec)       // spec 은 src/data/people.js 의 PEOPLE 항목
// scene.add(p.group);                  // group.position 으로 자리를 옮기고 group.rotation.y 로 돌린다(+Z 가 정면)
// p.update(dt, { anim: 'walk', speed: 1.3, talk: 0.8 })   // 매 프레임
//
// pose 값은 pose-driver.js 를 본다. p.rig.wristL, wristR 은 손 뼈이고 head 는 머리 뼈다.
import { Box3, Group } from 'three';
import { createPlayer, disposePlayer } from '../player/index.js';
import { BASE_POSTURE } from './dims.js';
import { createPoseDriver } from './pose-driver.js';
import { createRetarget } from './retarget.js';

export const npcKey = (id) => `npc-${id}`;

export function buildGlbPerson(spec) {
  const player = createPlayer(spec.look, npcKey(spec.id));
  const group = new Group();
  group.name = spec.id;
  group.add(player.scene);
  player.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
  });
  group.updateMatrixWorld(true);

  const bodyTop = new Box3().setFromObject(player.body).max.y;
  const posture = { ...BASE_POSTURE, ...spec.posture };
  const retarget = createRetarget(player.bones, { armOut: posture.armOut, height: bodyTop });
  const d = { ...retarget.d, posture };
  const driver = createPoseDriver(spec, d);

  function update(dt, pose = {}) {
    retarget.apply(driver.step(dt, pose));
  }
  update(0, { anim: 'idle' });
  group.updateMatrixWorld(true);

  const bones = player.bones;
  return {
    kind: 'person',
    spec,
    group,
    mesh: player.body,
    player,
    rig: { bones, root: bones.root, head: bones.Head, wristL: bones.hand_l, wristR: bones.hand_r },
    dims: d,
    update,
    dispose: () => disposePlayer(player),
    get triangles() {
      return player.triangles;
    },
  };
}
