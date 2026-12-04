// 박스 안 NPC 를 장면에 올린다. 사람 넷과 강아지 하나를 한 번 만들어 두고, 박스에 있을 때만 보이고 움직인다.
// 움직임의 판단은 world/npc-brain.js 가 하고, 이 파일은 그 값(자리, 방향, 동작)을 그대로 몸에 옮긴다.
// 몸은 GLB 다(사람 render/player 몸 + render/people/retarget, 강아지 render/people/glb-dog).
// 몸 파일을 다 읽은 뒤에 load() 를 불러야 한다. 그 전에는 update 와 tagPoint 가 아무것도 하지 않는다.
// 월볼(승우, 정아)은 두 손목의 가운데를 따라다니는 작은 물체다(자세에 따라 손이 어디 있든 손에 붙는다).

import { Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { TAG_H } from '../data/box-npcs.js';
import { DOG, PEOPLE } from '../data/people.js';
import { loadPlayerBase } from './player/index.js';
import { buildGlbDog, loadDogAsset } from './people/glb-dog.js';
import { buildGlbPerson, npcKey } from './people/glb-person.js';
import { registerBoxPoses } from './people/poses-box.js';

const BALL_R = 0.12;

function makeBall() {
  const m = new Mesh(
    new SphereGeometry(BALL_R, 14, 10),
    new MeshStandardMaterial({ color: '#c9553a', roughness: 0.7 }),
  );
  m.castShadow = true;
  m.visible = false;
  return m;
}

// 박스 NPC 몸 파일을 읽는다. modelUrl(이름) 은 public/models/<이름>.glb 의 주소를 돌려주는 함수다.
// 사람 넷의 몸 틀과 강아지를 모두 읽었으면 { dog }(createBoxNpcs().load 에 넘긴다), 하나라도 못 읽었으면 null 이다.
export async function loadBoxNpcAssets(modelUrl) {
  const [bases, dog] = await Promise.all([
    Promise.all(
      PEOPLE.map((p) =>
        loadPlayerBase(
          modelUrl(`npc-${p.id}`),
          modelUrl(p.look.sex === 'female' ? 'hair-female' : 'hair'),
          npcKey(p.id),
          { sex: p.look.sex },
        ),
      ),
    ),
    loadDogAsset(modelUrl('dog-cashew')).catch((err) => {
      console.warn('[wod-sim] 강아지 모델을 못 읽음', err);
      return null;
    }),
  ]);
  if (!dog || bases.some((b) => !b)) return null;
  return { dog };
}

export function createBoxNpcs(scene) {
  registerBoxPoses();
  const items = {}; // id -> 사람 또는 강아지(build 결과). load() 뒤에 채워진다
  const root = new Group();
  root.name = 'box-npcs';
  root.visible = false;
  scene.add(root);
  let ready = false;

  const ball = { seungwoo: makeBall(), jeonga: makeBall() };
  for (const o of Object.values(ball)) root.add(o);

  // dogAsset: loadDogAsset 이 돌려준 것. 사람 몸 틀(loadPlayerBase 'npc-<id>')은 미리 읽혀 있어야 한다.
  function load(dogAsset) {
    if (ready) return;
    for (const spec of PEOPLE) items[spec.id] = buildGlbPerson(spec);
    items[DOG.id] = buildGlbDog(DOG, dogAsset);
    for (const b of Object.values(items)) root.add(b.group);
    ready = true;
  }

  const a = new Vector3();
  const b2 = new Vector3();

  // 두 손목의 가운데(월드 좌표). 몸을 먼저 놓고 자세를 푼 다음에 읽는다.
  function handsMid(p, out) {
    p.rig.wristL.getWorldPosition(a);
    p.rig.wristR.getWorldPosition(b2);
    return out.copy(a).add(b2).multiplyScalar(0.5);
  }

  const mid = new Vector3();

  // 한 프레임. active 가 false 면 모두 숨기고 아무것도 풀지 않는다.
  function update(dt, brains, active) {
    root.visible = active && ready;
    if (!active || !ready) return;
    root.updateMatrixWorld(true);
    for (const n of brains.list) {
      const p = items[n.id];
      p.group.position.set(n.x, 0, n.z);
      p.group.rotation.y = n.yaw;
      if (p.kind === 'dog') {
        p.update(dt, {
          anim: n.anim,
          speed: n.speed,
          wag: n.wag,
          pant: n.pant,
          lookYaw: n.lookYaw,
          lookPitch: n.lookPitch,
        });
      } else {
        p.update(dt, { anim: n.anim, speed: n.speed, u: n.u, talk: n.talk });
      }
      p.group.updateMatrixWorld(true);
      const squat = n.anim === 'squat';
      const bl = ball[n.id];
      if (bl) {
        bl.visible = squat;
        if (squat) bl.position.copy(handsMid(p, mid));
      }
    }
  }

  // 이름표를 달 월드 좌표(머리 위)
  function tagPoint(brains, id, out) {
    const n = brains.byId[id];
    return out.set(n.x, TAG_H[id] ?? 1.9, n.z);
  }

  return {
    root,
    items,
    load,
    update,
    tagPoint,
    get ready() {
      return ready;
    },
  };
}
