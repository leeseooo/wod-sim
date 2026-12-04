"""박스 NPC 사람(승우, 정아, 상현, 채원) 몸 GLB 를 굽는다. 선수 몸(athlete.glb, athlete-female.glb)에서 체형만 바꾼다.

실행(저장소 루트에서):
  /opt/homebrew/bin/blender -b --factory-startup -P scripts/blender/prep_npc.py -- \
    public/models/athlete.glb public/models/npc-seungwoo.glb seungwoo
  (입력은 남자 NPC 는 athlete.glb, 여자 NPC 는 athlete-female.glb. 마지막 인자가 PRESETS 의 이름이다.)
  네 명을 한 번에: scripts/blender/bake_npcs.sh

처리(모두 T 포즈 휴식 상태에서 정점과 뼈 위치를 직접 고친다. 뼈 이름, 계층, 회전은 그대로다):
  - 팔, 다리, 목은 뼈 축에서 바깥으로 부풀리거나 줄인다(굵기). 정점이 뼈에 묶인 가중치만큼만 움직인다.
  - 몸통은 가운데 선에서 좌우(torso_w)와 앞뒤(torso_d)로 늘리고, belly 만큼 아랫배를 앞으로 내민다.
  - 어깨(shoulder, m)는 팔 쪽 정점과 팔 뼈(쇄골 이하)를 좌우로 같이 옮긴다.
  - 마지막에 키(height, m)에 맞춰 정점과 뼈를 원점(발바닥) 기준으로 균일하게 줄이거나 늘린다.
    그 배율은 Armature 노드의 사용자 속성 npc_scale 로 GLB 에 남는다(머리카락 위치를 맞추는 데 쓴다).
  - 몸 텍스처를 512 로 줄인다(NPC 는 화면에서 작다).
  출력 구성은 athlete.glb 와 같다: 아마추어 Armature, 메시 Body, Eyes.
"""
import math
import sys

import bpy
from mathutils import Vector

TEX_SIZE = 512
WEBP_QUALITY = 85

# 체형 값. torso_w, torso_d, arm, leg, neck 은 1 이 선수 몸 그대로. belly 는 0 이 그대로(1 이면 아랫배가 0.12 m 나온다).
# shoulder 는 한쪽 어깨를 바깥으로 옮기는 거리(m). height 는 키(m).
PRESETS = {
    "seungwoo": {"base": "male", "height": 1.84, "shoulder": 0.030, "torso_w": 1.05, "torso_d": 1.07, "belly": 0.10, "arm": 1.10, "leg": 1.08, "neck": 1.12},
    "sanghyun": {"base": "male", "height": 1.70, "shoulder": 0.060, "torso_w": 1.10, "torso_d": 1.10, "belly": 0.12, "arm": 1.22, "leg": 1.02, "neck": 1.25},
    "jeonga": {"base": "female", "height": 1.50, "shoulder": -0.010, "torso_w": 0.96, "torso_d": 0.95, "belly": 0.0, "arm": 0.90, "leg": 0.92, "neck": 0.90},
    "chaewon": {"base": "female", "height": 1.65, "shoulder": 0.0, "torso_w": 1.0, "torso_d": 1.0, "belly": 0.0, "arm": 0.97, "leg": 1.0, "neck": 0.95},
}
BELLY_M = 0.12
ARM_CHAIN = ("clavicle", "upperarm", "lowerarm", "hand", "index", "middle", "ring", "pinky", "thumb")
TORSO = ("pelvis", "spine_01", "spine_02", "spine_03")
ARM_LIMB = ("upperarm", "lowerarm")
LEG_LIMB = ("thigh", "calf")


def parse_args():
    argv = sys.argv
    if "--" not in argv or len(argv) < argv.index("--") + 4:
        raise SystemExit("사용법: blender -b --factory-startup -P prep_npc.py -- <입력 athlete glb> <출력 glb> <" + "|".join(PRESETS) + ">")
    i = argv.index("--")
    name = argv[i + 3]
    if name not in PRESETS:
        raise SystemExit(f"프리셋 이름이 아니다: {name} (가능: {', '.join(PRESETS)})")
    return argv[i + 1], argv[i + 2], name


def stem(bone_name):
    """thigh_l -> thigh, spine_01 -> spine_01(몸통), index_02_l -> index"""
    if bone_name in TORSO:
        return bone_name
    return bone_name.split("_")[0]


def side_of(bone_name):
    if bone_name.endswith("_l"):
        return 1.0
    if bone_name.endswith("_r"):
        return -1.0
    return 0.0


def closest_on_segment(p, a, b):
    ab = b - a
    t = 0.0 if ab.length_squared == 0 else max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return a + ab * t


def inflate(p, seg, k):
    """뼈 축에서 p 까지의 수직 성분을 (k - 1) 배 더한 변위"""
    axis_pt = closest_on_segment(p, seg[0], seg[1])
    return (p - axis_pt) * (k - 1.0)


def reshape(arm, meshes, preset):
    segs = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in arm.data.bones}
    spine_z = (segs["spine_01"][0].z + segs["spine_02"][0].z) / 2
    belly_y = segs["pelvis"][0].y  # 앞은 -Y
    for o in meshes:
        me = o.data
        names = [g.name for g in o.vertex_groups]
        for v in me.vertices:
            p = v.co.copy()
            delta = Vector((0.0, 0.0, 0.0))
            for g in v.groups:
                w = g.weight
                if w <= 0.0:
                    continue
                n = names[g.group]
                s = stem(n)
                if s in ARM_LIMB:
                    delta += inflate(p, segs[n], preset["arm"]) * w
                elif s in LEG_LIMB:
                    delta += inflate(p, segs[n], preset["leg"]) * w
                elif s == "neck":
                    delta += inflate(p, segs[n], preset["neck"]) * w
                elif n in TORSO:
                    delta.x += p.x * (preset["torso_w"] - 1.0) * w
                    delta.y += (p.y - belly_y) * (preset["torso_d"] - 1.0) * w
                    front = max(0.0, min(1.0, (belly_y - p.y) / 0.1))
                    bump = math.exp(-(((p.z - spine_z) / 0.10) ** 2))
                    delta.y -= preset["belly"] * BELLY_M * bump * front * w
                if s in ARM_CHAIN:
                    delta.x += side_of(n) * preset["shoulder"] * w
            v.co = p + delta
        me.update()


def move_bones(arm, preset, scale):
    """어깨 이하 팔 뼈를 좌우로 옮기고, 모든 뼈를 균일하게 scale 배 한다."""
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for eb in arm.data.edit_bones:
        shift = Vector((side_of(eb.name) * preset["shoulder"], 0.0, 0.0)) if stem(eb.name) in ARM_CHAIN else Vector((0.0, 0.0, 0.0))
        head = (eb.head + shift) * scale
        tail = (eb.tail + shift) * scale
        eb.head = head
        eb.tail = tail
    bpy.ops.object.mode_set(mode="OBJECT")


def scale_meshes(meshes, scale):
    for o in meshes:
        for v in o.data.vertices:
            v.co = v.co * scale
        o.data.update()


def shrink(image, size):
    if image.size[0] > size or image.size[1] > size:
        image.scale(size, size)
    image.pack()


def main():
    src, dst, name = parse_args()
    preset = PRESETS[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    body = bpy.data.objects["Body"]
    eyes = bpy.data.objects["Eyes"]
    keep = {arm, body, eyes}
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)  # 가져오기가 만든 뼈 모양 아이코스피어 등
    for o in (arm, body, eyes):
        assert o.location.length < 1e-6 and o.scale == Vector((1, 1, 1)), f"{o.name} 변환이 단위가 아니다"
    arm.name = "Armature"

    zs = [v.co.z for v in body.data.vertices]
    scale = preset["height"] / max(zs)
    print(f"[npc] {name}: 선수 몸 키 {max(zs):.3f} m -> {preset['height']} m (배율 {scale:.4f})")

    reshape(arm, [body, eyes], preset)
    move_bones(arm, preset, scale)
    scale_meshes([body, eyes], scale)
    arm["npc_scale"] = float(scale)
    arm["npc_id"] = name

    for mat in (body.data.materials[0],):
        for n in mat.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image is not None and n.image.size[0] > 0:
                shrink(n.image, TEX_SIZE)

    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=WEBP_QUALITY,
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_animations=False,
        export_morph=False,
        export_cameras=False,
        export_lights=False,
        export_extras=True,
        export_vertex_color="NONE",
        export_leaf_bone=False,
        export_def_bones=False,
        export_materials="EXPORT",
        export_unused_images=False,
    )
    print("WROTE", dst)


main()
