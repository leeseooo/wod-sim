// 강아지 캐슈 한 마리. Quaternius Shiba Inu(CC0)를 Blender 로 가공한 dog-cashew.glb 를 읽어
// 기본 동작(Idle, Idle_2, Walk)은 클립으로 돌리고, 꼬리 흔들기, 고개 돌리기, 숨쉬기는 그 위에 덧붙인다.
//
// const asset = await loadDogAsset(url)          // 한 번만 읽는다
// const dog = buildGlbDog(DOG, asset)            // DOG 는 src/data/people.js
// scene.add(dog.group)                           // group.position 으로 자리를 옮기고 group.rotation.y 로 돌린다(+Z 가 정면)
// dog.update(dt, { anim: 'walk', speed: 0.7, wag: 0.5, pant: 0, lookYaw: 0.3, lookPitch: 0.5 })
//
// pose 값(모두 선택)
//   anim   'walk' 이면 걷고, 그 밖에는 선다(바뀌면 0.2초 동안 섞인다)
//   speed  걷는 속도 m/s. 걸음 속도가 이 값에 맞아 발이 덜 미끄러진다
//   wag    0~1 꼬리 흔들기
//   pant   0~1 가슴이 빠르게 오르내리는 정도(이 몸에는 턱 뼈가 없어 입은 안 벌린다)
//   lookYaw, lookPitch  고개를 몸 방향 기준 왼쪽으로 돌린 각과 위로 든 각(rad). 목과 머리가 나눠 받는다
// 좌표: +Y 위, +Z 앞, +X 가 개의 왼쪽. spec.size 는 어깨(등) 높이(m)다.
import { AnimationMixer, Group, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { hash } from './pose-driver.js';

// 불러온 이름. GLTFLoader 가 노드 이름에서 점을 뺀다('Ear1.L' -> 'Ear1L').
export const DOG_BONES = ['Body', 'Torso2', 'Neck1', 'Neck2', 'Neck3', 'Head', 'Tail1', 'Tail2', 'Tail3'];
export const DOG_CLIPS = ['Idle', 'Idle_2', 'Walk'];

const FADE = 0.2; // 동작이 바뀔 때 섞이는 시간(s)
// Walk 클립을 1배로 돌릴 때 몸이 나아가는 속도(모델 단위/s). 클립은 제자리 걸음이고 앞발은 1.9, 뒷발은 2.8 쯤으로 땅을 밀어서 가운데로 잡았다.
const WALK_V = 2.3;
const RATE_MIN = 0.5;
const RATE_MAX = 3;
const IDLE_SWAP = [6, 12]; // Idle 과 Idle_2 를 바꾸는 간격(s)
const TAU = Math.PI * 2;
const WAG_HZ = 3;
const PANT_HZ = 5;
// 꼬리 마디별 흔들림 크기(rad, wag 1 일 때)와 마디마다 늦어지는 위상(rad)
const TAIL = [
  { bone: 'Tail1', amp: 0.28 },
  { bone: 'Tail2', amp: 0.22 },
  { bone: 'Tail3', amp: 0.16 },
];
const TAIL_LAG = 0.7;
// 고개 돌림을 나눠 받는 몫
const YAW_SHARE = { Neck2: 0.3, Neck3: 0.3, Head: 0.4 };
const PITCH_SHARE = { Neck2: 0.25, Neck3: 0.25, Head: 0.5 };

// glTF 를 읽은 결과에서 쓸 것만 추린다. GLTFLoader.parse 로 읽은 것도 같은 모양이다.
export function dogAssetFrom(gltf) {
  let backHeight = 0;
  gltf.scene.traverse((o) => {
    if (typeof o.userData?.dog_back_height === 'number') backHeight = o.userData.dog_back_height;
  });
  if (!(backHeight > 0)) throw new Error('[wod-sim] 강아지 GLB 에 dog_back_height 가 없다(scripts/blender/prep_dog.py 로 굽는다)');
  const clips = {};
  for (const c of gltf.animations) clips[c.name] = c;
  for (const n of DOG_CLIPS) if (!clips[n]) throw new Error(`[wod-sim] 강아지 동작을 못 찾음: ${n}`);
  return { scene: gltf.scene, clips, backHeight };
}

export function loadDogAsset(url, loader = new GLTFLoader()) {
  return loader.loadAsync(url).then(dogAssetFrom);
}

export function buildGlbDog(spec, asset) {
  const holder = cloneSkinned(asset.scene);
  const scale = spec.size / asset.backHeight;
  holder.scale.multiplyScalar(scale);
  const group = new Group();
  group.name = spec.id;
  group.add(holder);

  const materials = [];
  const meshes = [];
  let triangles = 0;
  holder.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
    o.material = o.material.clone();
    materials.push(o.material);
    meshes.push(o);
    triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
  });
  // 털과 코 색은 값(spec)이 정한다. 시바의 짙은 면은 Main, 밝은 면은 Main_Light 다.
  for (const m of materials) {
    if (m.name === 'Main') m.color.set(spec.furShade);
    else if (m.name === 'Main_Light') m.color.set(spec.fur);
    else if (m.name === 'Black') m.color.set(spec.nose);
  }

  const bones = {};
  holder.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
  });
  for (const n of DOG_BONES) if (!bones[n]) throw new Error(`[wod-sim] 강아지 뼈를 못 찾음: ${n}`);

  // 덧붙이는 회전의 축. 쉬는 자세에서 세계의 위(+Y)와 왼쪽(+X)을 뼈 좌표로 옮겨 둔다.
  holder.updateMatrixWorld(true);
  const axes = {};
  for (const n of DOG_BONES) {
    const inv = bones[n].getWorldQuaternion(new Quaternion()).invert();
    axes[n] = {
      up: new Vector3(0, 1, 0).applyQuaternion(inv).normalize(),
      left: new Vector3(1, 0, 0).applyQuaternion(inv).normalize(),
    };
  }

  const mixer = new AnimationMixer(holder);
  const actions = {};
  for (const n of DOG_CLIPS) {
    const a = mixer.clipAction(asset.clips[n]);
    a.play();
    a.setEffectiveWeight(0);
    actions[n] = a;
  }
  // 시작은 서 있는 모습. 시드가 같으면 같은 순서로 움직인다.
  const seed = (hash(spec.id) % 628) / 100;
  actions.Idle.setEffectiveWeight(1);
  actions.Idle.time = (seed / 6.28) * actions.Idle.getClip().duration;
  actions.Idle_2.time = ((seed * 1.7) % 6.28) / 6.28 * actions.Idle_2.getClip().duration;

  const state = { walk: 0, idle2: 0, alt: false, swapIn: IDLE_SWAP[0], t: 0 };
  const q = new Quaternion();

  function twist(n, axis, angle) {
    if (!angle) return;
    q.setFromAxisAngle(axes[n][axis], angle);
    bones[n].quaternion.multiply(q);
  }

  function update(dt, pose = {}) {
    state.t += dt;
    const k = dt > 0 ? Math.min(1, dt / FADE) : 1;
    const walking = pose.anim === 'walk';
    state.walk += ((walking ? 1 : 0) - state.walk) * k;

    // 서 있을 때 가끔 Idle_2 로 바꾼다(0.6초에 걸쳐 섞는다)
    state.swapIn -= dt;
    if (state.swapIn <= 0) {
      state.alt = !state.alt;
      const r = (hash(`${spec.id}:${Math.floor(state.t)}`) % 100) / 100;
      state.swapIn = IDLE_SWAP[0] + (IDLE_SWAP[1] - IDLE_SWAP[0]) * r;
    }
    state.idle2 += ((state.alt ? 1 : 0) - state.idle2) * (dt > 0 ? Math.min(1, dt / 0.3) : 1);
    const standing = 1 - state.walk;
    actions.Idle.setEffectiveWeight(standing * (1 - state.idle2));
    actions.Idle_2.setEffectiveWeight(standing * state.idle2);
    actions.Walk.setEffectiveWeight(state.walk);
    const rate = Math.min(RATE_MAX, Math.max(RATE_MIN, (pose.speed ?? 0) / (WALK_V * scale)));
    actions.Walk.setEffectiveTimeScale(walking ? rate : 1);

    mixer.update(dt);

    // 꼬리 흔들기(위로 향한 축에서 좌우로)
    const wag = pose.wag ?? 0;
    if (wag > 0)
      TAIL.forEach((seg, i) => twist(seg.bone, 'up', seg.amp * wag * Math.sin(state.t * TAU * WAG_HZ - i * TAIL_LAG)));
    // 고개: 왼쪽으로 lookYaw, 위로 lookPitch(왼쪽 축으로 돌리면 앞이 내려가므로 부호를 뒤집는다)
    const yaw = pose.lookYaw ?? 0;
    const pitch = pose.lookPitch ?? 0;
    for (const [n, share] of Object.entries(YAW_SHARE)) twist(n, 'up', yaw * share);
    for (const [n, share] of Object.entries(PITCH_SHARE)) twist(n, 'left', -pitch * share);
    // 헐떡이기: 가슴이 오르내린다
    const pant = pose.pant ?? 0;
    if (pant > 0) bones.Torso2.scale.multiplyScalar(1 + 0.05 * pant * Math.sin(state.t * TAU * PANT_HZ));
  }
  update(0, { anim: 'idle' });
  group.updateMatrixWorld(true);

  return {
    kind: 'dog',
    spec,
    group,
    mesh: meshes[0],
    meshes,
    rig: { bones, head: bones.Head, tail: bones.Tail3, root: holder },
    scale,
    triangles,
    state,
    update,
    dispose() {
      for (const m of materials) m.dispose();
      holder.traverse((o) => {
        if (o.isSkinnedMesh) o.skeleton?.dispose();
      });
      mixer.stopAllAction();
      mixer.uncacheRoot(holder);
      group.removeFromParent();
    },
  };
}
