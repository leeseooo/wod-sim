"""운동선수 캐릭터 GLB 를 굽는다 (Quaternius Universal Base Characters 무료판, CC0).

실행:
  /opt/homebrew/bin/blender -b --factory-startup -P scripts/blender/prep_athlete.py -- <입력 gltf> <출력 glb>

처리:
  - 몸(SuperHero_Male)과 눈(Eyes)만 가져온다. 눈썹(머리카락 재질을 쓴다)과 가져오기가 만든 기본 큐브 등은 지운다.
  - 리그(뼈 65개, 이름과 계층 그대로)를 유지한다. 아마추어 오브젝트는 Armature, 메시는 Body, Eyes.
  - 몸 텍스처(basecolor, normal, roughness)를 1024x1024 로 줄이고, 눈은 basecolor 만 쓴다.
  - 원본 roughness 텍스처는 B 채널이 255 라 그대로 쓰면 피부가 금속이 된다. 금속성은 0 으로 못 박는다.
  - 쓰지 않는 UV 층과 꼭짓점 색은 지운다.
  - GLB 는 이미지를 WEBP 로 넣는다(EXT_texture_webp).
"""
import sys

import bpy

TEX_SIZE = 1024
EYE_TEX_SIZE = 256
WEBP_QUALITY = 85


def parse_args():
    argv = sys.argv
    if "--" not in argv or len(argv) < argv.index("--") + 3:
        raise SystemExit("사용법: blender -b --factory-startup -P prep_athlete.py -- <입력 gltf> <출력 glb>")
    i = argv.index("--")
    return argv[i + 1], argv[i + 2]


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.cameras, bpy.data.lights):
        for item in list(coll):
            coll.remove(item)


def delete_object(obj):
    data = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    if data is not None and getattr(data, "users", 1) == 0 and isinstance(data, bpy.types.Mesh):
        bpy.data.meshes.remove(data)


def shrink(image, size):
    if image.size[0] > size or image.size[1] > size:
        image.scale(size, size)
    # 픽셀을 메모리에 확정한다(내보내기가 이 픽셀로 WEBP 를 만든다)
    image.pack()


def clean_material(mat, new_name, size, drop_normal):
    mat.name = new_name
    nt = mat.node_tree
    principled = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    # 금속성 0 으로 못 박는다
    for link in list(principled.inputs["Metallic"].links):
        nt.links.remove(link)
    principled.inputs["Metallic"].default_value = 0.0
    if drop_normal:
        for link in list(principled.inputs["Normal"].links):
            normal_node = link.from_node
            nt.links.remove(link)
            for l2 in list(normal_node.inputs["Color"].links):
                img_node = l2.from_node
                nt.links.remove(l2)
                if img_node.type == "TEX_IMAGE":
                    nt.nodes.remove(img_node)
            nt.nodes.remove(normal_node)
    for n in nt.nodes:
        if n.type == "TEX_IMAGE" and n.image is not None and n.image.size[0] > 0:
            shrink(n.image, size)


def main():
    src, dst = parse_args()
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=src)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    body = bpy.data.objects["SuperHero_Male"]
    eyes = bpy.data.objects["Eyes"]
    keep = {arm, body, eyes}
    for o in list(bpy.data.objects):
        if o not in keep:
            delete_object(o)

    arm.name = "Armature"
    arm.data.name = "Armature"
    body.name = "Body"
    body.data.name = "Body"
    eyes.name = "Eyes"
    eyes.data.name = "Eyes"

    for o in (body, eyes):
        me = o.data
        while len(me.uv_layers) > 1:
            me.uv_layers.remove(me.uv_layers[-1])
        while len(me.color_attributes) > 0:
            me.color_attributes.remove(me.color_attributes[0])

    clean_material(body.data.materials[0], "Body", TEX_SIZE, drop_normal=False)
    clean_material(eyes.data.materials[0], "Eyes", EYE_TEX_SIZE, drop_normal=True)

    # 쓰지 않는 이미지(눈썹, 머리카락, 누락 파일)는 지운다
    used = set()
    for mat in (body.data.materials[0], eyes.data.materials[0]):
        for n in mat.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image:
                used.add(n.image)
    for img in list(bpy.data.images):
        if img not in used:
            bpy.data.images.remove(img)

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
        export_vertex_color="NONE",
        export_leaf_bone=False,
        export_def_bones=False,
        export_materials="EXPORT",
        export_unused_images=False,
    )
    print("WROTE", dst)


main()
