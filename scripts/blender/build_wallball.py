"""월볼 표적 틀과 메디신볼 GLB 를 처음부터 다시 굽는 스크립트.

실행:
  blender -b --factory-startup -P scripts/blender/build_wallball.py -- --work <작업폴더>
  blender -b --factory-startup -P scripts/blender/build_wallball.py -- --work <작업폴더> --stages verify

단계(--stages, 쉼표로 이음. 기본 build,export,render):
  build   하이폴리 원본(틀, 공), 로우폴리 노드(Target, Ball), UV, 노멀 + 색 + AO 베이크, 재질, .blend 저장
  export  public/models/wallball.glb 내보내기
  render  검수용 렌더(정면, 측면, 후면, 3/4, 게임 시점, 클레이, 하이폴리 비교, 선수와 키 비교)
  verify  내보낸 GLB 를 새 씬으로 다시 읽어 삼각형 수와 노드 이름 확인(별도 실행 권장)

좌표(glTF 축): Y 위, 단위 미터. 선수는 모델 앞(-Z 쪽)에 서서 +Z 를 본다(선수의 왼쪽이 +X).
원점은 기둥 발 가운데(x=0, y=0, z=0). 표적 판은 기둥 앞면(-Z 쪽)에 붙고 앞면이 -Z 를 본다.
"""
import argparse
import json
import math
import os
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib.geo import Part, Q, T, rot, g2b  # noqa: E402
from lib import common as C  # noqa: E402
from lib import gear as G  # noqa: E402
from lib.gear import obox, cyl  # noqa: E402

# ---------------------------------------------------------------- 치수(glTF 축, 미터)
COL_HW = 0.0375            # 기둥 단면 0.075 x 0.075
COL_H = 3.60
BASE_Z0, BASE_Z1 = -0.14, 0.50
BASE_W, BASE_T = 0.34, 0.012
BOARD_W, BOARD_Y0, BOARD_Y1, BOARD_T = 0.62, 2.60, 3.38, 0.018
BOARD_FRONT = -COL_HW - BOARD_T            # -0.0555
DISC_C = (0.0, 3.05)                       # 남자 10 ft (3.05 m)
DISC_R = 0.25
DISC_T = 0.012
DISC_FRONT = BOARD_FRONT - DISC_T          # -0.0675
RING_UP = 0.0015                           # 하얀 고리와 안쪽 빨간 고리가 튀어나온 두께
TAPE_Y = 2.74                              # 여자 9 ft (2.74 m)
TAPE_H, TAPE_T = 0.026, 0.003
MARK_M = (0.0, DISC_C[1], DISC_FRONT - RING_UP)
MARK_F = (0.0, TAPE_Y, BOARD_FRONT - TAPE_T)
BALL_R = 0.178                             # 지름 0.356
BALL_POS = (0.55, BALL_R, -1.10)
ATLAS = 512
BAKE = 1024
BALL_TEX = 512
BALL_N = 14                                # 팔면체 한 칸을 14 x 14 로 나눈다(삼각형 1568)
BALL_ORANGE = (0.62, 0.125, 0.012)
BALL_CHAR = (0.026, 0.028, 0.034)
BALL_SEAM = (0.03, 0.026, 0.024)
BALL_THREAD = (0.82, 0.72, 0.52)

(R_STEEL, R_PLATE, R_BOARD, R_RED, R_WHITE, R_TAPE, R_RUBBER, R_BOLT, R_RED2) = range(9)
MAT_SPEC = {
    # (색, 거칠기, 금속성, 색 변화)
    R_STEEL: ((0.060, 0.064, 0.074), 0.50, 0.40, 0.25),
    R_PLATE: ((0.30, 0.31, 0.33), 0.38, 0.70, 0.20),
    R_BOARD: ((0.085, 0.092, 0.110), 0.60, 0.20, 0.20),
    R_RED: ((0.58, 0.040, 0.030), 0.46, 0.0, 0.0),
    R_WHITE: ((0.78, 0.78, 0.76), 0.52, 0.0, 0.0),
    R_TAPE: ((0.90, 0.68, 0.06), 0.62, 0.0, 0.0),
    R_RUBBER: ((0.020, 0.020, 0.022), 0.85, 0.0, 0.0),
    R_BOLT: ((0.46, 0.47, 0.49), 0.32, 0.85, 0.12),
    R_RED2: ((0.58, 0.040, 0.030), 0.46, 0.0, 0.0),     # 안쪽 빨간 고리(로우폴리에서 단색 칸을 쓴다)
}
# 단색 칸(아틀라스 위쪽 띠): 칸 번호 -> 재질 번호. 고리와 테이프는 가장자리가 또렷해야 해서 굽지 않는다
SWATCH_OF = {R_WHITE: 0, R_RED2: 1, R_RED: 1, R_TAPE: 2}


def parse():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=os.path.abspath(os.path.join(here, "..", "..")))
    ap.add_argument("--work", default=os.path.join(tempfile.gettempdir(), "wallball_work"))
    ap.add_argument("--stages", default="build,export,render")
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--res", type=int, default=1280)
    ap.add_argument("--views", default="all")
    ap.add_argument("--quality", type=int, default=80)
    ap.add_argument("--engine", default="CYCLES")
    return ap.parse_args(argv)


# ---------------------------------------------------------------- 표적 틀
def tri_prism_x(p, pts_zy, x, th, mat):
    """옆에서 본 삼각 보강판. pts_zy 는 (z, y) 세 점, x 는 판 가운데, th 는 두께."""
    poly = [(-z, y) for z, y in pts_zy]
    area = sum(poly[i][0] * poly[(i + 1) % 3][1] - poly[(i + 1) % 3][0] * poly[i][1] for i in range(3))
    if area < 0:
        poly = poly[::-1]
    p.prism(poly, -th / 2, th / 2, mat, bevel=0.003, segs=1, xf=T(x, 0, 0) @ rot("Y", 90))


def part_target(q):
    p = Part(q)
    n = q.n
    hi = q.hi
    # --- 바닥판과 볼트
    zc = (BASE_Z0 + BASE_Z1) / 2
    p.box((0, BASE_T / 2, zc), (BASE_W, BASE_T, BASE_Z1 - BASE_Z0), R_PLATE, bevel=0.005, segs=n(1, 2))
    for sx in (-1, 1):
        for zb in (BASE_Z0 + 0.04, BASE_Z1 - 0.04):
            cyl(p, "y", (sx * 0.125, BASE_T + 0.007, zb), 0.014, 0.014, n(6, 12), R_BOLT, bevel=0.002)
            cyl(p, "y", (sx * 0.125, BASE_T + 0.0015, zb), 0.021, 0.003, n(8, 16), R_PLATE)
    # --- 기둥(0.075 각관)과 윗 마개
    p.box((0, BASE_T + (COL_H - BASE_T) / 2, 0), (2 * COL_HW, COL_H - BASE_T, 2 * COL_HW), R_STEEL,
          bevel=0.007, segs=n(1, 3))
    p.box((0, COL_H + 0.005, 0), (0.084, 0.012, 0.084), R_STEEL, bevel=0.003, segs=n(1, 2))
    p.box((0, BASE_T + 0.016, 0), (0.092, 0.032, 0.092), R_PLATE, bevel=0.004, segs=n(1, 2))
    # --- 보강판(옆 둘 x 앞뒤 둘)과 뒤 버팀대
    for sx in (-1, 1):
        x = sx * (COL_HW + 0.004)
        tri_prism_x(p, [(COL_HW, BASE_T), (COL_HW, 0.46), (0.27, BASE_T)], x, 0.008, R_STEEL)
        tri_prism_x(p, [(-COL_HW, BASE_T), (-COL_HW, 0.34), (-0.115, BASE_T)], x, 0.008, R_STEEL)
    obox(p, (0, 1.60, COL_HW + 0.012), (0, BASE_T + 0.014, BASE_Z1 - 0.07), (0.044, 0.030), R_STEEL,
         bevel=0.005, segs=n(1, 2), up=(1, 0, 0))
    p.box((0, 1.60, COL_HW + 0.006), (0.062, 0.070, 0.012), R_PLATE, bevel=0.003, segs=n(1, 2))
    p.box((0, BASE_T + 0.012, BASE_Z1 - 0.07), (0.07, 0.024, 0.07), R_PLATE, bevel=0.004, segs=n(1, 2))
    # --- 판(합판 느낌의 어두운 철판)과 가장자리 테두리
    bzc = BOARD_FRONT + BOARD_T / 2
    byc = (BOARD_Y0 + BOARD_Y1) / 2
    p.box((0, byc, bzc), (BOARD_W, BOARD_Y1 - BOARD_Y0, BOARD_T), R_BOARD, bevel=0.007, segs=n(1, 3))
    lip = 0.004
    p.box((0, BOARD_Y1 - 0.009, BOARD_FRONT - lip / 2), (BOARD_W, 0.018, lip), R_PLATE, bevel=0.0015, segs=1)
    p.box((0, BOARD_Y0 + 0.009, BOARD_FRONT - lip / 2), (BOARD_W, 0.018, lip), R_PLATE, bevel=0.0015, segs=1)
    for sx in (-1, 1):
        p.box((sx * (BOARD_W / 2 - 0.009), byc, BOARD_FRONT - lip / 2),
              (0.018, BOARD_Y1 - BOARD_Y0 - 0.036, lip), R_PLATE, bevel=0.0015, segs=1)
    # 판 뒤쪽 보강 리브(기둥 옆으로 뻗는 날개 뒷면)
    for sx in (-1, 1):
        for y in (2.72, 3.28):
            p.box((sx * 0.175, y, -COL_HW + 0.012), (0.24, 0.032, 0.024), R_STEEL, bevel=0.004, segs=n(1, 2))
    # 판을 기둥에 물리는 볼트 머리(앞면) 네 개
    for sx in (-1, 1):
        for y in (2.67, 3.33):
            cyl(p, "z", (sx * 0.27, y, BOARD_FRONT - lip - 0.003), 0.010, 0.006, n(6, 12), R_BOLT, bevel=0.0012)
    # --- 테이프 줄(여자 9 ft)
    p.box((0, TAPE_Y, BOARD_FRONT - TAPE_T / 2), (BOARD_W - 0.04, TAPE_H, TAPE_T), R_TAPE, bevel=0.0005,
          segs=1)
    # --- 원형 표적: 빨간 바탕 + 하얀 고리 + 안쪽 빨간 고리 + 하얀 중심, 둘레 쇠 테
    dx, dy = DISC_C
    nz = n(32, 96)
    p.lathe([(BOARD_FRONT, 0), (BOARD_FRONT, DISC_R), (DISC_FRONT, DISC_R), (DISC_FRONT, 0)], nz, R_RED,
            axis="z", center=(dx, dy, 0), bevel=0.0018, segs=n(1, 2))
    for r0, r1, mat in ((0.13, 0.19, R_WHITE), (0.0, 0.07, R_WHITE), (0.07, 0.13, R_RED2)):
        prof = [(DISC_FRONT, r0), (DISC_FRONT, r1), (DISC_FRONT - RING_UP, r1), (DISC_FRONT - RING_UP, r0)]
        p.lathe(prof, nz, mat, axis="z", center=(dx, dy, 0), bevel=0.0004, segs=1)
    p.lathe([(DISC_FRONT + 0.0005, DISC_R - 0.004), (DISC_FRONT + 0.0005, DISC_R + 0.010),
             (DISC_FRONT - 0.003, DISC_R + 0.010), (DISC_FRONT - 0.003, DISC_R - 0.004)], nz, R_PLATE,
            axis="z", center=(dx, dy, 0), bevel=0.0015, segs=n(1, 2))
    for k in range(4):
        a = math.radians(45 + 90 * k)
        cyl(p, "z", (dx + (DISC_R + 0.003) * math.cos(a), dy + (DISC_R + 0.003) * math.sin(a), DISC_FRONT - 0.005),
            0.0075, 0.005, n(6, 12), R_BOLT, bevel=0.0008)
    if hi:
        # 기둥 앞면 구멍 줄(판 아래쪽, 색만 구워 넣는 얕은 홈)
        for k in range(27):
            y = 0.42 + k * 0.078
            p.box((0, y, -COL_HW - 0.0006), (0.020, 0.040, 0.0012), R_RUBBER, bevel=0.0004, segs=1)
    return p


# ---------------------------------------------------------------- 공
OCT = [(sx, sy, sz) for sz in (1, -1) for sy in (1, -1) for sx in (1, -1)]


def ball_low_arrays(N, R):
    """팔면체를 N x N 으로 나눈 구. 이음선이 팔면체 모서리(큰 원 세 개)에 놓이고 칸마다 UV 섬이 하나다.
    반환: 꼭짓점 목록, 면(꼭짓점 번호 셋), 면 모서리별 UV."""
    s, shrink = 0.4, 0.92
    h = s * math.sqrt(3) / 2
    verts, vmap, faces, uvs = [], {}, [], []

    def vid(co):
        key = (round(co[0], 6), round(co[1], 6), round(co[2], 6))
        if key not in vmap:
            vmap[key] = len(verts)
            verts.append(co)
        return vmap[key]

    for k, (sx, sy, sz) in enumerate(OCT):
        X, Y, Z = Vector((sx, 0, 0)), Vector((0, sy, 0)), Vector((0, 0, sz))
        if (Y - X).cross(Z - X).dot(X + Y + Z) < 0:
            Y, Z = Z, Y
        r, c = k // 4, k % 4
        x0, y0 = c * s / 2 + 0.0, r * (h + 0.04) + 0.02
        if c % 2 == 0:
            P = [Vector((x0, y0)), Vector((x0 + s, y0)), Vector((x0 + s / 2, y0 + h))]
        else:
            P = [Vector((x0, y0 + h)), Vector((x0 + s / 2, y0)), Vector((x0 + s, y0 + h))]
        cen = (P[0] + P[1] + P[2]) / 3
        P = [cen + (q - cen) * shrink for q in P]

        def at(i, j):
            a, b = i / N, j / N
            cc = 1 - a - b
            pos = (X * a + Y * b + Z * cc).normalized() * R
            uv = P[0] * a + P[1] * b + P[2] * cc
            return pos, uv

        tris = []
        for i in range(N):
            for j in range(N - i):
                tris.append(((i, j), (i + 1, j), (i, j + 1)))
                if j <= N - 2 - i:
                    tris.append(((i + 1, j), (i + 1, j + 1), (i, j + 1)))
        for t in tris:
            ps = [at(*ij) for ij in t]
            faces.append(tuple(vid(tuple(pu[0])) for pu in ps))
            uvs.append([tuple(pu[1]) for pu in ps])
    return verts, faces, uvs


def build_ball_low(coll):
    verts, faces, uvs = ball_low_arrays(BALL_N, BALL_R)
    me = bpy.data.meshes.new("Ball")
    me.from_pydata([g2b(v) for v in verts], [], [list(f) for f in faces])
    me.update()
    uvl = me.uv_layers.new(name="UVMap")
    flat = [uv for f in uvs for uv in f]
    for i, uv in enumerate(flat):
        uvl.data[i].uv = uv
    for pp in me.polygons:
        pp.use_smooth = True
    return me


def hash01(ix, iy, iz):
    h = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)
    h = (h ^ (h >> 13)) * 1274126177
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def build_ball_hi(coll):
    bm = bmesh.new()
    try:
        bmesh.ops.create_icosphere(bm, subdivisions=7, radius=1.0)
    except TypeError:
        bmesh.ops.create_icosphere(bm, subdivisions=7, diameter=1.0)
    co = np.array([v.co[:] for v in bm.verts], np.float64)
    u = co / np.linalg.norm(co, axis=1, keepdims=True)
    R = BALL_R
    ab = np.abs(u)
    pl = ab.argmin(axis=1)                       # 가장 가까운 큰 원(x=0, y=0, z=0)
    d = ab.min(axis=1)
    dm = d * R                                   # 이음선까지 거리(미터)
    phi = np.where(pl == 0, np.arctan2(u[:, 2], u[:, 1]),
                   np.where(pl == 1, np.arctan2(u[:, 2], u[:, 0]), np.arctan2(u[:, 1], u[:, 0])))
    groove = 0.0021 * np.exp(-(dm / 0.0032) ** 2)
    welt = 0.0006 * np.exp(-((dm - 0.0058) / 0.0022) ** 2)
    pillow = 0.0032 * (1.0 - np.exp(-(dm / 0.045) ** 2))
    pitch = 0.0065
    t = phi * R / pitch
    da = (t - np.floor(t) - 0.5) * pitch
    stitch = 0.0007 * np.exp(-(da / 0.0019) ** 2) * np.exp(-((dm - 0.0085) / 0.0012) ** 2)
    cell = 0.0026
    q = np.floor(u * R / cell).astype(np.int64)
    grain = (hash01(q[:, 0], q[:, 1], q[:, 2]) - 0.5) * 0.00032
    rad = R + pillow - groove + welt + stitch + grain
    pos = u * rad[:, None]
    for v, pnew in zip(bm.verts, pos):
        v.co = (pnew[0], -pnew[2], pnew[1])      # glTF 축을 Blender 축으로
    # 색: 두 칸씩 엇갈린 주황, 숯색. 이음선은 어둡게, 바느질 자국은 연한 실 색
    parity = np.sign(u[:, 0]) * np.sign(u[:, 1]) * np.sign(u[:, 2])
    panel = np.where((parity > 0)[:, None], np.array(BALL_ORANGE)[None, :], np.array(BALL_CHAR)[None, :])
    seam_m = np.exp(-(dm / 0.0050) ** 2)[:, None]
    col = panel * (1 - seam_m) + np.array(BALL_SEAM)[None, :] * seam_m
    th = np.clip(stitch / 0.0006, 0, 1)[:, None]
    col = col * (1 - th) + np.array(BALL_THREAD)[None, :] * th
    me = bpy.data.meshes.new("Ball_HI")
    bm.to_mesh(me)
    bm.free()
    attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    rgba = np.concatenate([col, np.ones((len(col), 1))], axis=1).astype(np.float32)
    attr.data.foreach_set("color", rgba.ravel())
    for pp in me.polygons:
        pp.use_smooth = True
    m = bpy.data.materials.new("HI_Ball")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    an = nt.nodes.new("ShaderNodeAttribute")
    an.attribute_name = "Col"
    an.attribute_type = "GEOMETRY"
    nt.links.new(an.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.6
    b.inputs["Metallic"].default_value = 0.0
    me.materials.append(m)
    return me


# ---------------------------------------------------------------- 빌드
def build_hi_rig(coll):
    p = part_target(Q(True))
    me = p.finish("Target_HI", 30)
    for i in range(len(MAT_SPEC)):
        col, rough, metal, var = MAT_SPEC[i]
        me.materials.append(C.hi_material("HIR_%d" % i, col, rough, metal, var=var, scale=60.0, seed=i * 3.1))
    return C.new_obj("Target_HI", me, coll)


def build(args):
    work, tex = args.work, os.path.join(args.work, "tex")
    os.makedirs(tex, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c_game = C.get_coll("GAME")
    c_hi = C.get_coll("HIGH_SOURCE")
    stats = {}
    hi_rig = build_hi_rig(c_hi)
    hi_ball = C.new_obj("Ball_HI", build_ball_hi(c_hi), c_hi)
    stats["hi_tris_rig"] = C.tri_count(hi_rig.data)
    stats["hi_tris_ball"] = C.tri_count(hi_ball.data)

    # --- 틀: 한 아틀라스(512)
    tgt_me = part_target(Q(False)).finish("Target", 38)
    jo = C.new_obj("Target_bake", tgt_me, c_game)
    C.unwrap_multi([jo], angle=66.0, margin=0.006)
    G.scale_uv(tgt_me, 0.955)
    used, overlap = C.uv_stats([jo])
    stats["uv_used_rig"] = round(used, 3)
    stats["uv_overlap_rig"] = round(overlap, 4)
    idx = [pp.material_index for pp in tgt_me.polygons]
    C.bake_bake_mat(jo)
    for pp, i in zip(tgt_me.polygons, idx):
        pp.material_index = i
    mr_of = {i: (MAT_SPEC[i][1], MAT_SPEC[i][2]) for i in range(len(MAT_SPEC))}
    for mi, k in SWATCH_OF.items():
        G.set_swatch_faces(tgt_me, k, [pp.index for pp in tgt_me.polygons if idx[pp.index] == mi])
    sw = [(k, MAT_SPEC[mi][0], MAT_SPEC[mi][1], MAT_SPEC[mi][2]) for mi, k in SWATCH_OF.items() if mi != R_RED]
    G.bake_set(tex, jo, [hi_rig], mr_of, "wallball", BAKE, ATLAS, swatches=sw, extrusion=0.004, ray=0.014,
               margin=8, ao_dist=0.10, ao_samples=40, hi_mats=list(hi_rig.data.materials))

    # --- 공: 따로 512
    ball_me = build_ball_low(c_game)
    stats["low_tris_ball"] = C.tri_count(ball_me)
    bo = C.new_obj("Ball_bake", ball_me, c_game)
    C.bake_bake_mat(bo)
    scene = bpy.context.scene
    C.setup_cycles_cpu(scene)
    outs = {}
    for kind in ("normal", "color"):
        outs[kind] = C.bake_pass(scene, bo, [hi_ball], kind, 1024, os.path.join(tex, "bake_ball_%s.png" % kind),
                                 extrusion=0.012, ray=0.03, margin=10)
    C.write_png(os.path.join(tex, "ball_basecolor.png"), C.down2(C.read_png_np(outs["color"])))
    C.write_png(os.path.join(tex, "ball_normal.png"), C.down2(C.read_png_np(outs["normal"])))

    # --- 재질과 노드
    root = C.new_empty("WallBall", c_game, (0, 0, 0), size=0.2)
    mat_t = C.textured_material("M_Target", tex, "wallball")
    mat_b = G.textured_material_const("M_Ball", tex, "ball", 0.6, 0.0)
    tgt_me.materials.clear()
    tgt_me.materials.append(mat_t)
    for pp in tgt_me.polygons:
        pp.material_index = 0
        pp.use_smooth = True
    ball_me.materials.clear()
    ball_me.materials.append(mat_b)
    bpy.data.objects.remove(jo)
    bpy.data.objects.remove(bo)
    tgt = C.new_obj("Target", tgt_me, c_game)
    ball = C.new_obj("Ball", ball_me, c_game, g2b(BALL_POS))
    mk_m = C.new_empty("TargetMark_M", c_game, g2b(MARK_M), kind="ARROWS", size=0.06)
    mk_f = C.new_empty("TargetMark_F", c_game, g2b(MARK_F), kind="ARROWS", size=0.06)
    for o in (tgt, ball, mk_m, mk_f):
        o.parent = root
    stats["low_tris_rig"] = C.tri_count(tgt_me)
    stats["low_tris"] = stats["low_tris_rig"] + stats["low_tris_ball"]
    stats["materials"] = ["M_Target", "M_Ball"]
    with open(os.path.join(work, "stats.json"), "w") as f:
        json.dump(stats, f, indent=1)
    print("STATS", json.dumps(stats))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(work, "wallball.blend"))


def export(args):
    bpy.ops.wm.open_mainfile(filepath=os.path.join(args.work, "wallball.blend"))
    out = os.path.join(args.repo, "public", "models", "wallball.glb")
    objs = [o for o in bpy.data.collections["GAME"].objects]
    C.export_glb(objs, out, args.quality)


# ---------------------------------------------------------------- 렌더
ATH = (0.0, 0.0, -0.85)          # 렌더러가 선수를 월드 z 0, 장비를 0.85 에 놓는 것과 같은 상대 위치
LIGHTS = [
    ("key", (3.2, 5.5, 3.5), (0, 1.8, 0.0), (4.0, 4.0), 900, (1.0, 0.96, 0.90)),
    ("fill", (-4.0, 3.0, -2.5), (0, 1.8, 0.0), (4.0, 4.0), 320, (0.85, 0.92, 1.0)),
    ("rim", (0.5, 4.5, 3.4), (0, 1.8, 0.0), (3.0, 2.0), 520, (1.0, 1.0, 1.0)),
    ("rim2", (-1.6, 3.4, -4.4), (0, 1.8, 0.0), (3.0, 3.0), 360, (1.0, 0.98, 0.95)),
]
_gt = Vector((0.0, 1.05, ATH[2] + 0.05))
_go = Vector((1.9, 0.45, 2.45))
_gp = _gt + _go * 2.4
_gc_t = Vector((0.0, 2.6, 0.0))
_gc = _gc_t + _go * 1.7
VIEWS = {
    "front": ((0.0, 1.9, -9.0), (0, 1.8, 0.0), 30),
    "side": ((9.0, 1.9, 0.0), (0, 1.8, 0.0), 30),
    "back": ((0.0, 1.9, 9.0), (0, 1.8, 0.0), 30),
    "persp": ((4.2, 2.6, -6.0), (0, 1.7, 0.0), 34),
    "persp_back": ((-4.0, 2.8, 6.2), (0, 1.7, 0.0), 34),
    "game": ((_gp.x, _gp.y, _gp.z), (_gt.x, _gt.y, _gt.z), 36),
    "game_close": ((_gc.x, _gc.y, _gc.z), (_gc_t.x, _gc_t.y, _gc_t.z), 36),
    "top": ((0.0, 8.0, -0.05), (0, 0.0, 0.0), 30),
    "disc": ((0.9, 3.05, -2.4), (0, 2.95, 0.0), 30),
    "disc_back": ((-1.2, 3.3, 2.0), (0, 2.9, 0.0), 32),
    "base": ((1.3, 0.9, -1.3), (0, 0.35, 0.1), 36),
    "ball": ((BALL_POS[0] + 0.45, 0.40, BALL_POS[2] - 0.60), (BALL_POS[0], 0.19, BALL_POS[2]), 30),
}


def render(args):
    bpy.ops.wm.open_mainfile(filepath=os.path.join(args.work, "wallball.blend"))
    out = os.path.join(args.work, "render")
    os.makedirs(out, exist_ok=True)
    scene, cam, cam_d = C.render_setup(args, LIGHTS)
    bg = bpy.data.worlds["W"].node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.30, 0.32, 0.36, 1)
    bg.inputs[1].default_value = 0.9
    c_r = C.get_coll("RENDER_ONLY")
    fm = bpy.data.meshes.new("floor")
    fm.from_pydata([(-16, -16, 0), (16, -16, 0), (16, 16, 0), (-16, 16, 0)], [], [(0, 1, 2, 3)])
    fo = C.new_obj("floor", fm, c_r, (0, 0, -0.0005))
    fo.data.materials.append(C.mat_simple("floor", (0.17, 0.165, 0.16), 0.85, 0.0))
    want = list(VIEWS) if args.views == "all" else args.views.split(",")
    for o in bpy.data.collections["HIGH_SOURCE"].objects:
        o.hide_render = True
    for name in want:
        if name not in VIEWS:
            continue
        pos, tgt, fov = VIEWS[name]
        C.shoot(scene, cam, cam_d, pos, tgt, fov, os.path.join(out, name + ".png"))
    root = bpy.data.objects["WallBall"]
    if args.views == "all" or "scale" in args.views:
        holder, new = G.import_glb_clone(os.path.abspath(os.path.join(args.repo, "public", "models", "athlete.glb")), ATH)
        for loc, col in ((MARK_M, (0.1, 0.9, 0.2)), (MARK_F, (1.0, 0.5, 0.05))):
            bm = bpy.data.meshes.new("mk")
            b_ = bmesh.new()
            bmesh.ops.create_uvsphere(b_, u_segments=12, v_segments=8, radius=0.03)
            b_.to_mesh(bm)
            b_.free()
            mo = C.new_obj("mk", bm, c_r, g2b((loc[0] + 0.2, loc[1], loc[2] - 0.06)))
            mo.data.materials.append(C.mat_simple("mk", col, 0.5, 0.0, emit=col, emit_strength=1.5))
        C.shoot(scene, cam, cam_d, (4.2, 1.9, -3.4), (0, 1.7, -0.3), 40, os.path.join(out, "scale_side.png"))
        C.shoot(scene, cam, cam_d, (-3.2, 2.2, -4.6), (0, 1.7, -0.3), 40, os.path.join(out, "scale_front.png"))
        C.shoot(scene, cam, cam_d, (_gp.x * 0.8, _gp.y, _gp.z * 0.8), (_gt.x, _gt.y + 0.5, _gt.z), 38,
                os.path.join(out, "scale_game.png"))
        for o in new + [holder]:
            o.hide_render = True
        for o in list(c_r.objects):
            if o.name.startswith("mk"):
                o.hide_render = True
    if args.views == "all" or "clay" in args.views:
        clay = C.mat_simple("clay", (0.55, 0.53, 0.50), 0.8, 0.0)
        bpy.context.view_layer.material_override = clay
        fo.hide_render = True
        for nm, key in (("clay", "persp"), ("clay_game", "game"), ("clay_back", "persp_back")):
            pos, tgt, fov = VIEWS[key]
            C.shoot(scene, cam, cam_d, pos, tgt, fov, os.path.join(out, nm + ".png"))
        bpy.context.view_layer.material_override = None
        fo.hide_render = False
    if args.views == "all" or "compare" in args.views:
        hr = bpy.data.objects["Target_HI"]
        hb = bpy.data.objects["Ball_HI"]
        r = 0.9
        root.location = g2b((-r, 0, 0))
        hr.location = g2b((r, 0, 0))
        hr.hide_render = False
        C.shoot(scene, cam, cam_d, (0.0, 2.9, -4.4), (0, 2.6, 0.0), 40, os.path.join(out, "compare_rig.png"))
        C.shoot(scene, cam, cam_d, (0.0, 3.4, -2.0), (0, 3.0, 0.0), 38, os.path.join(out, "compare_disc.png"))
        hr.hide_render = True
        root.location = (0, 0, 0)
        hb.location = g2b((BALL_POS[0] + 0.40, BALL_POS[1], BALL_POS[2]))
        hb.hide_render = False
        C.shoot(scene, cam, cam_d, (BALL_POS[0] + 0.18, 0.55, BALL_POS[2] - 0.70),
                (BALL_POS[0] + 0.2, 0.19, BALL_POS[2]), 26, os.path.join(out, "compare_ball.png"))
        hb.hide_render = True
        hb.location = (0, 0, 0)
    if args.views == "all" or "withrow" in args.views:
        rp = os.path.abspath(os.path.join(args.repo, "public", "models", "rowing.glb"))
        sp = os.path.abspath(os.path.join(args.repo, "public", "models", "skierg.glb"))
        root.location = g2b((-1.2, 0, 0.0))
        h1, _ = G.import_glb_clone(rp, (1.4, 0, -1.6))
        h2, _ = G.import_glb_clone(sp, (0.4, 0, 0.2))
        C.shoot(scene, cam, cam_d, (3.4, 2.4, -6.0), (0.0, 1.4, 0.0), 40, os.path.join(out, "withrow.png"))


def verify(args):
    rep = C.verify_glb(os.path.join(args.repo, "public", "models", "wallball.glb"))
    with open(os.path.join(args.work, "verify.json"), "w") as f:
        json.dump(rep, f, indent=1, default=str)


def main():
    args = parse()
    os.makedirs(args.work, exist_ok=True)
    for st in args.stages.split(","):
        {"build": build, "export": export, "render": render, "verify": verify}[st.strip()](args)


main()
