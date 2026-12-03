import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// GLB 의 JSON 덩어리만 읽는다(webp 텍스처가 있어 three 로더는 노드에서 못 읽는다).
function readGlbJson(name) {
  const buf = readFileSync(new URL(`../../../public/models/${name}.glb`, import.meta.url));
  expect(buf.toString('utf8', 0, 4)).toBe('glTF');
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + len));
}

const male = readGlbJson('athlete');
const female = readGlbJson('athlete-female');
const jointNames = (json) => json.skins[0].joints.map((i) => json.nodes[i].name);

describe('athlete-female.glb', () => {
  it('남성 모델과 같은 뼈 이름 65개를 가진다(리그, 포즈, 옷이 그대로 쓴다)', () => {
    expect(female.skins.length).toBe(1);
    expect(jointNames(female).length).toBe(65);
    expect([...jointNames(female)].sort()).toEqual([...jointNames(male)].sort());
  });

  it('남성과 같이 Body, Eyes 메시 둘과 재질 둘이다(드로우콜이 늘지 않는다)', () => {
    expect(female.meshes.map((m) => m.name)).toEqual(male.meshes.map((m) => m.name));
    expect(female.materials.map((m) => m.name)).toEqual(male.materials.map((m) => m.name));
    for (const m of female.meshes) expect(m.primitives.length).toBe(1);
  });

  it('애니메이션을 담지 않는다(포즈는 코드가 만든다)', () => {
    expect(female.animations ?? []).toEqual([]);
  });
});
