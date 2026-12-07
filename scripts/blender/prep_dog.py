"""강아지 캐슈(public/models/dog-cashew.glb)를 굽는다. Quaternius Shiba Inu(CC0)를 하얀 털로 칠하고 필요한 동작만 남긴다.

실행(저장소 루트에서):
  /opt/homebrew/bin/blender -b --factory-startup -P scripts/blender/prep_dog.py -- \
    <내려받은 shiba.glb> public/models/dog-cashew.glb
  (원본은 https://poly.pizza/m/y4wdQpg767 의 GLB. 저장소에 넣지 않는다.)

처리:
  - 가져오기가 만든 아이코스피어와 뼈 끝 빈 오브젝트(_end), 루트 빈 오브젝트를 지운다.
  - 털 재질 Main 은 살짝 짙은 흰색, Main_Light 는 흰색으로 바꾼다(시바 무늬가 은은한 두 톤으로 남는다).
    눈, 코, 입 재질은 그대로 두고 털 재질만 거칠기를 0.9 로 올려 매트하게 한다.
  - 동작은 Idle, Idle_2, Walk 셋만 남기고 이름에서 'AnimalArmature|' 를 뗀다(나머지 동작과 같은 이름의 중복 액션은 지운다).
  - 크기와 뼈 위치는 건드리지 않는다. 등 높이(몸통 가운데 등줄기의 가장 높은 곳)를 Armature 노드의 사용자 속성
    dog_back_height 로 남기고, 게임에서 spec.size(어깨 높이)에 맞춰 키운다(glb-dog.js).
  - 뼈 이름 46개 계층은 원본 그대로다. 스킨 메시 하나(ShibaInu)와 아마추어(AnimalArmature)가 나온다.
"""
import sys

import bpy

KEEP = ("Idle", "Idle_2", "Walk")
# sRGB 16진수 색 -> 블렌더 선형 색
# src/data/people.js 의 DOG.furShade, DOG.fur 와 같은 값(게임이 읽을 때 같은 색으로 다시 칠한다)
FUR = {"Main": 0xE3DDD0, "Main_Light": 0xF6F3EC}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def linear_color(hexv):
    r, g, b = ((hexv >> 16) & 255) / 255, ((hexv >> 8) & 255) / 255, (hexv & 255) / 255
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)


def parse_args():
    argv = sys.argv
    if "--" not in argv or len(argv) < argv.index("--") + 3:
        raise SystemExit("사용법: blender -b --factory-startup -P prep_dog.py -- <입력 shiba.glb> <출력 glb>")
    i = argv.index("--")
    return argv[i + 1], argv[i + 2]


def main():
    src, dst = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    body = next(o for o in bpy.data.objects if o.type == "MESH" and o.name == "ShibaInu")
    for o in list(bpy.data.objects):
        if o not in (arm, body):
            bpy.data.objects.remove(o, do_unlink=True)  # 아이코스피어, 뼈 끝 빈 오브젝트, 루트
    # 부모가 지워졌으니 변환은 그대로 두고 월드 기준 유지(원본 루트는 단위 변환이다)
    arm.name = "AnimalArmature"
    # 등 높이: 몸통 가운데(앞뒤 -0.0~0.5, 앞이 -Y)의 가장 높은 정점. 목과 꼬리가 솟는 곳은 뺀다.
    back = max(
        (body.matrix_world @ v.co).z
        for v in body.data.vertices
        if -0.5 <= (body.matrix_world @ v.co).y <= 0.0
    )
    arm["dog_back_height"] = float(back)
    print(f"[dog] 등 높이 {back:.3f}")

    for name, hexv in FUR.items():
        mat = bpy.data.materials[name]
        bsdf = mat.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = linear_color(hexv)
        bsdf.inputs["Roughness"].default_value = 0.9

    # 동작 정리: 원본의 'AnimalArmature|Walk' 만 남기고 같은 이름의 중복 액션과 나머지는 지운다
    wanted = {}
    for a in list(bpy.data.actions):
        short = a.name.split("|")[-1]
        if a.name.startswith("AnimalArmature|") and short in KEEP:
            wanted[short] = a
    assert set(wanted) == set(KEEP), f"동작을 못 찾음: {set(KEEP) - set(wanted)}"
    for a in list(bpy.data.actions):
        if a not in wanted.values():
            bpy.data.actions.remove(a)
    for short, a in wanted.items():
        a.name = short
        a.use_fake_user = True

    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_morph=False,
        export_cameras=False,
        export_lights=False,
        export_extras=True,
        export_leaf_bone=False,
        export_def_bones=False,
        export_materials="EXPORT",
        export_unused_images=False,
    )
    print("WROTE", dst)


main()
