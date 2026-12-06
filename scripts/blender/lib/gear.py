"""스키에르그와 월볼 빌드가 같이 쓰는 도구. build_skierg.py, build_wallball.py 가 가져다 쓴다.

geo.py 와 common.py 는 고치지 않는다(로잉, 플랫폼, 바벨 빌드가 그대로 돈다). 여기서는 그 위에
작은 도우미(막대 상자, 원기둥), 한 아틀라스로 굽는 순서, 나란히 놓고 비교하는 렌더 도구를 얹는다.
이 모듈을 가져오면 Part._bevel 이 로우폴리용으로 바뀐다(build_rowing.py 와 같은 규칙).
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from . import common as C
from .geo import Part, T, rot, g2b

LOW_BEVEL_MIN = 0.0075      # 로우폴리는 이보다 작은 모따기를 생략하고, 남기는 것도 분할 1


def _low_bevel(self, t, b, segs):
    if b <= 0:
        return
    if not self.q.hi:
        if b < LOW_BEVEL_MIN:
            return
        segs = 1
    bmesh.ops.bevel(t, geom=t.edges[:], offset=b, offset_type="OFFSET", segments=segs,
                    profile=0.5, affect="EDGES", clamp_overlap=True)


Part._bevel = _low_bevel


# ---------------------------------------------------------------- 기본형 도우미
def obox(p, a, b, size, mat, bevel=0.0, segs=1, up=(0, 1, 0)):
    """a 에서 b 로 뻗은 막대 상자. size = (너비, 높이), 길이는 a-b 거리."""
    a, b = Vector(a), Vector(b)
    d = b - a
    ln = d.length
    z = d.normalized()
    u = Vector(up)
    x = u.cross(z)
    if x.length < 1e-5:
        x = Vector((1, 0, 0)).cross(z)
    x.normalize()
    y = z.cross(x)
    m = (a + b) / 2
    xf = Matrix(((x.x, y.x, z.x, m.x), (x.y, y.y, z.y, m.y), (x.z, y.z, z.z, m.z), (0, 0, 0, 1)))
    p.box((0, 0, 0), (size[0], size[1], ln), mat, bevel=bevel, segs=segs, xf=xf)


def cyl(p, axis, c, r, length, n, mat, bevel=0.0, segs=1):
    """axis(x, y, z) 방향 원기둥. c 는 중심."""
    p.lathe([(-length / 2, 0), (-length / 2, r), (length / 2, r), (length / 2, 0)], n, mat, axis=axis,
            center=c, bevel=bevel, segs=segs)


def superellipse(a, b, e, n):
    pts = []
    for k in range(n):
        t = 2 * math.pi * k / n
        c, s = math.cos(t), math.sin(t)
        pts.append((a * math.copysign(abs(c) ** (2 / e), c), b * math.copysign(abs(s) ** (2 / e), s)))
    return pts


# ---------------------------------------------------------------- UV 묶기와 되돌리기
def join_for_bake(meshes, name):
    """노드 메시들을 한 메시로 이어 붙인다(폴리곤 순서 = 노드 순서). 반환: (메시, [(노드 이름, 폴리곤 시작, 끝)])"""
    bm = bmesh.new()
    ranges = []
    for nm, me in meshes:
        start = len(bm.faces)
        bm.from_mesh(me)
        ranges.append((nm, start, len(bm.faces)))
    out = bpy.data.meshes.new(name)
    bm.to_mesh(out)
    bm.free()
    return out, ranges


def scale_uv(me, k):
    uv = me.uv_layers.active.data
    arr = np.empty(len(uv) * 2, np.float32)
    uv.foreach_get("uv", arr)
    arr = arr.reshape(-1, 2) * k
    uv.foreach_set("uv", arr.ravel())


def copy_uv_back(joined, ranges, node_meshes):
    uvj = joined.uv_layers.active.data
    arr = np.empty(len(uvj) * 2, np.float32)
    uvj.foreach_get("uv", arr)
    arr = arr.reshape(-1, 2)
    polys = joined.polygons
    for (nm, p0, p1), (_, me) in zip(ranges, node_meshes):
        l0 = polys[p0].loop_start
        l1 = polys[p1 - 1].loop_start + polys[p1 - 1].loop_total
        assert l1 - l0 == len(me.loops), (nm, l1 - l0, len(me.loops))
        if not me.uv_layers:
            me.uv_layers.new(name="UVMap")
        me.uv_layers.active.data.foreach_set("uv", arr[l0:l1].ravel())


# 아틀라스 위쪽 띠(v 0.955 ~ 1)는 단색 칸 자리다. 펼친 섬은 0.955 배로 줄여 이 띠를 피한다.
SWATCH_V = 0.98
SWATCH_W = 0.04


def swatch_uv(k):
    """k 번째 단색 칸의 중심 UV."""
    return (SWATCH_W * (k + 0.5), SWATCH_V)


def set_swatch(me, k):
    """메시 꼭짓점 전부를 k 번째 단색 칸으로 모은다(줄, 긴 기둥처럼 질감이 필요 없는 곳)."""
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    u = swatch_uv(k)
    for d in me.uv_layers.active.data:
        d.uv = u


def set_swatch_faces(me, k, face_ids):
    uvl = me.uv_layers.active.data
    u = swatch_uv(k)
    for fi in face_ids:
        for li in me.polygons[fi].loop_indices:
            uvl[li].uv = u


# ---------------------------------------------------------------- 굽기
def bake_set(tex, low_obj, hi_objs, mr_of, prefix, bake, atlas, swatches=(), extrusion=0.005,
             ray=0.016, margin=10, ao_dist=0.12, ao_samples=40, ao_floor=0.50, uv_mr=True, hi_mats=()):
    """normal, color, ao 를 굽고 {prefix}_basecolor/_normal/_mr.png 를 쓴다.
    swatches: [(칸 번호, 선형 색(RGB), 거칠기, 금속성)]. mr_of: 재질 번호 -> (거칠기, 금속성).
    hi_mats: 색 굽는 동안 금속성을 0 으로 두어야 하는 하이폴리 재질 목록."""
    scene = bpy.context.scene
    C.setup_cycles_cpu(scene)
    out = {}
    for kind in ("normal", "color", "ao"):
        saved = []
        if kind == "color":
            for m in hi_mats:
                b = m.node_tree.nodes["Principled BSDF"]
                saved.append((b, b.inputs["Metallic"].default_value))
                b.inputs["Metallic"].default_value = 0.0
        out[kind] = C.bake_pass(scene, low_obj, hi_objs, kind, bake, os.path.join(tex, "bake_%s_%s.png" % (prefix, kind)),
                                extrusion=extrusion, ray=ray, margin=margin, ao_dist=ao_dist,
                                ao_samples=ao_samples)
        for b, v in saved:
            b.inputs["Metallic"].default_value = v
    nrm = C.read_png_np(out["normal"])
    ao = C.read_png_np(out["ao"])[..., :1]
    col = C.read_png_np(out["color"])
    aof = ao_floor + (1.0 - ao_floor) * np.clip(ao, 0, 1)
    col_lin = C.srgb_dec(col) * aof
    base = C.down2(C.srgb_enc(col_lin))
    nrm_d = C.down2(nrm)
    mr = None
    if uv_mr:
        mr = C.raster_mr([low_obj], mr_of, atlas)
        lum = base.mean(axis=2)
        lum = (lum - lum.mean()) * 0.20
        mr[..., 1] = np.clip(mr[..., 1] + lum, 0, 1)
    for k, color, rough, metal in swatches:
        c0 = int(round(SWATCH_W * k * atlas))
        c1 = int(round(SWATCH_W * (k + 1) * atlas))
        r1 = int(round((1.0 - 0.955) * atlas))
        base[0:r1, c0:c1] = C.srgb_enc(np.array(color))
        if mr is not None:
            mr[0:r1, c0:c1] = (1.0, rough, metal)
        nrm_d[0:r1, c0:c1] = (0.5, 0.5, 1.0)
    C.write_png(os.path.join(tex, prefix + "_basecolor.png"), base)
    C.write_png(os.path.join(tex, prefix + "_normal.png"), nrm_d)
    if mr is not None:
        C.write_png(os.path.join(tex, prefix + "_mr.png"), mr)
    return base, nrm_d, mr


def textured_material_const(name, tex, prefix, rough, metal):
    """베이스 컬러와 노멀만 텍스처로 꽂고 거칠기와 금속성은 값으로 둔 재질(glTF 로 나간다)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    bc = C.tex_node(nt, os.path.join(tex, prefix + "_basecolor.png"), "sRGB", (-700, 300))
    nn = C.tex_node(nt, os.path.join(tex, prefix + "_normal.png"), "Non-Color", (-700, -300))
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.location = (-400, -300)
    nt.links.new(bc.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(nn.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], b.inputs["Normal"])
    return m


# ---------------------------------------------------------------- 비교 렌더
def import_glb_clone(path, loc_g, rot_y_deg=0.0):
    """GLB 를 불러와 새 빈 노드 아래 두고 반환한다(렌더 비교용). loc_g 는 glTF 축 위치."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in new if o.parent is None]
    holder = bpy.data.objects.new("cmp_" + os.path.basename(path), None)
    bpy.context.scene.collection.objects.link(holder)
    holder.location = g2b(loc_g)
    holder.rotation_euler = (0, 0, math.radians(rot_y_deg))
    for r in roots:
        r.parent = holder
    return holder, new


def uv_island_info(objs):
    used, overlap = C.uv_stats(objs)
    return round(used, 3), round(overlap, 4)
