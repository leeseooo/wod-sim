import { readFileSync } from 'node:fs';
import { Box3, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { DOG } from '../../data/people.js';
import { buildGlbDog, DOG_BONES, DOG_CLIPS, dogAssetFrom } from './glb-dog.js';

let asset;
beforeAll(async () => {
  const buf = readFileSync(new URL('../../../public/models/dog-cashew.glb', import.meta.url));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));
  asset = dogAssetFrom(gltf);
});

const bbox = (dog) => {
  dog.group.updateMatrixWorld(true);
  const box = new Box3();
  const v = new Vector3();
  for (const sk of dog.meshes) {
    sk.skeleton.update();
    for (let i = 0; i < sk.geometry.attributes.position.count; i++) {
      sk.getVertexPosition(i, v).applyMatrix4(sk.matrixWorld);
      box.expandByPoint(v);
    }
  }
  return box;
};

const allFinite = (dog) => {
  let ok = true;
  dog.rig.root.traverse((o) => {
    if (o.isBone && !(o.position.toArray().concat(o.quaternion.toArray(), o.scale.toArray()).every(Number.isFinite))) ok = false;
  });
  return ok;
};

describe('강아지 GLB(dog-cashew.glb)', () => {
  it('필요한 동작 셋과 등 높이 속성이 있다', () => {
    for (const n of DOG_CLIPS) expect(asset.clips[n].duration).toBeGreaterThan(0.5);
    expect(asset.backHeight).toBeGreaterThan(1);
  });

  it('뼈가 46개이고 덧붙일 뼈가 모두 있다', () => {
    const dog = buildGlbDog(DOG, asset);
    expect(dog.meshes.length).toBeGreaterThan(0);
    for (const n of DOG_BONES) expect(dog.rig.bones[n]).toBeTruthy();
    expect(Object.keys(dog.rig.bones)).toHaveLength(46);
  });

  it('폴리곤이 2000개를 넘지 않는다', () => {
    const dog = buildGlbDog(DOG, asset);
    expect(dog.triangles).toBeLessThan(2000);
  });
});

describe('buildGlbDog', () => {
  it('등 높이가 spec.size 에 맞고 발이 바닥에 닿는다', () => {
    const dog = buildGlbDog(DOG, asset);
    const box = bbox(dog);
    expect(box.min.y).toBeGreaterThan(-0.01);
    expect(box.min.y).toBeLessThan(0.02);
    // 머리를 든 키는 등 높이의 1.2~1.7 배
    expect(box.max.y).toBeGreaterThan(DOG.size * 1.2);
    expect(box.max.y).toBeLessThan(DOG.size * 1.7);
    // 몸은 앞(+Z)으로 길다: 코가 꼬리보다 앞에 있다
    expect(box.max.z).toBeGreaterThan(-box.min.z);
  });

  it('털과 코 색을 값에서 읽는다', () => {
    const dog = buildGlbDog(DOG, asset);
    const by = Object.fromEntries(dog.meshes.map((m) => [m.material.name, m.material]));
    expect(by.Main.color.getHex()).toBe(DOG.furShade);
    expect(by.Main_Light.color.getHex()).toBe(DOG.fur);
    expect(by.Black.color.getHex()).toBe(DOG.nose);
  });

  it('서기, 걷기, 꼬리, 고개, 헐떡이기 어느 값에서도 유한하고 바닥 아래로 안 간다', () => {
    const dog = buildGlbDog(DOG, asset);
    let low = Infinity;
    for (let i = 0; i < 90; i++) {
      const walking = i > 20 && i < 60;
      dog.update(1 / 30, {
        anim: walking ? 'walk' : 'idle',
        speed: walking ? 0.7 : 0,
        wag: 1,
        pant: 0.7,
        lookYaw: 0.9,
        lookPitch: 0.5,
      });
      expect(allFinite(dog)).toBe(true);
      low = Math.min(low, bbox(dog).min.y);
    }
    expect(low).toBeGreaterThan(-0.03);
  });

  it('걷기로 바꾸면 걷기 동작의 비중이 올라가고 서면 내려간다', () => {
    const dog = buildGlbDog(DOG, asset);
    for (let i = 0; i < 30; i++) dog.update(1 / 30, { anim: 'walk', speed: 0.7 });
    expect(dog.state.walk).toBeGreaterThan(0.95);
    for (let i = 0; i < 30; i++) dog.update(1 / 30, { anim: 'idle', speed: 0 });
    expect(dog.state.walk).toBeLessThan(0.05);
  });

  it('고개를 돌리면 머리가 그 쪽(왼쪽 +X)으로 향한다', () => {
    const a = buildGlbDog(DOG, asset);
    const b = buildGlbDog(DOG, asset);
    a.update(0, { lookYaw: 0 });
    b.update(0, { lookYaw: 1 });
    const dir = (d) => new Vector3(0, 0, 1).applyQuaternion(d.rig.head.getWorldQuaternion(new Quaternion()));
    expect(dir(b).x).toBeGreaterThan(dir(a).x + 0.2);
  });

  it('같은 입력이면 같은 모습이다', () => {
    const run = () => {
      const d = buildGlbDog(DOG, asset);
      for (let i = 0; i < 45; i++) d.update(1 / 30, { anim: i > 15 ? 'walk' : 'idle', speed: 0.7, wag: 0.5, lookYaw: 0.4 });
      return d.rig.head.getWorldPosition(new Vector3()).toArray();
    };
    expect(run()).toEqual(run());
  });
});
