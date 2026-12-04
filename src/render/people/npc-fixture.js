import { readFileSync } from 'node:fs';
import { Bone, Object3D, Quaternion, Vector3 } from 'three';

// NPC 몸 GLB 의 뼈대만 맨 뼈로 세운다(시험 전용). 텍스처와 메시는 읽지 않는다.
export function readNpcJson(id) {
  const buf = readFileSync(new URL(`../../../public/models/npc-${id}.glb`, import.meta.url));
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + len));
}

export function buildNpcBones(id) {
  const json = readNpcJson(id);
  const arm = new Object3D();
  const bones = {};
  const make = (i, parent) => {
    const n = json.nodes[i];
    const b = new Bone();
    b.name = n.name;
    if (n.translation) b.position.fromArray(n.translation);
    if (n.rotation) b.quaternion.fromArray(n.rotation);
    parent.add(b);
    bones[n.name] = b;
    for (const c of n.children ?? []) make(c, b);
  };
  const armNode = json.nodes.find((n) => n.name === 'Armature');
  for (const c of armNode.children) {
    if (json.nodes[c].name === 'root') make(c, arm);
  }
  arm.updateMatrixWorld(true);
  return { bones, scene: arm, extras: armNode.extras ?? {}, json };
}

export const worldPos = (b) => b.getWorldPosition(new Vector3());
export const worldQuat = (b) => b.getWorldQuaternion(new Quaternion());
