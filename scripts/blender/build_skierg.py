"""공기저항식 스키에르그(바닥 스탠드형) GLB 를 처음부터 다시 굽는 스크립트.

실행:
  blender -b --factory-startup -P scripts/blender/build_skierg.py -- --work <작업폴더>
  blender -b --factory-startup -P scripts/blender/build_skierg.py -- --work <작업폴더> --stages verify

단계(--stages, 쉼표로 이음. 기본 build,export,render):
  build   하이폴리 원본, 로우폴리 노드 8개(UV 한 장), 노멀 + 색 + AO 베이크, 재질, .blend 저장
  export  public/models/skierg.glb 내보내기
  render  검수용 렌더(정면, 측면, 후면, 3/4, 게임 시점, 클레이, 하이폴리 비교, 로잉과 나란히)
  verify  내보낸 GLB 를 새 씬으로 다시 읽어 삼각형 수와 노드 이름 확인(별도 실행 권장)

좌표(glTF 축): Y 위, 단위 미터. 선수는 모델 앞(-Z 쪽)에 서서 +Z 를 본다(선수의 왼쪽이 +X).
원점은 기둥 앞면(선수 쪽 면) 아래 바닥, 좌우 가운데(x=0, y=0, z=0). 스탠드는 기둥 뒤(+Z)와 옆으로 뻗는다.
발 자리(z -0.7 ~ -0.2, x -0.35 ~ 0.35)는 바닥에 아무것도 없다.
"""
import argparse
import json
import math
import os
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib.geo import Part, Q, T, rot, g2b  # noqa: E402
from lib import common as C  # noqa: E402
from lib import gear as G  # noqa: E402
from lib.gear import obox, cyl  # noqa: E402

# ---------------------------------------------------------------- 치수(glTF 축, 미터)
COL_HW = 0.055            # 기둥 반폭(x)
COL_Z1 = 0.135            # 기둥 뒷면 z (앞면 z=0)
COL_TOP = 1.74
HC = (0.0, 1.92, 0.0)     # 하우징 중심(z 는 0 으로 두고 면마다 z 를 직접 쓴다)
HR = 0.205                # 하우징 바깥 반지름
HZ0, HZ1 = -0.10, 0.12    # 하우징 앞면, 뒷면
FW = (0.0, 1.92, -0.03)   # 플라이휠 원점(회전축은 Z)
PUL_X = 0.14
PUL_C = (PUL_X, 2.115, -0.15)   # 도르래 중심(왼쪽, 오른쪽은 x 부호 반대)
PUL_R = 0.026
CABLE_Y = PUL_C[1] - PUL_R      # 줄이 도르래에서 나오는 높이 2.049
CABLE_O = (PUL_X, CABLE_Y, PUL_C[2])
CABLE_REST_LEN = 0.04
ATT_Y = 0.113             # 손잡이 로컬 +Y 쪽 줄이 걸리는 점(손잡이 원점에서의 거리)
HANDLE_REST = (PUL_X, CABLE_Y - CABLE_REST_LEN - ATT_Y, PUL_C[2])
# 손 자리(손바닥 가운데). 어깨 높이 1.456(남), 팔 길이 0.645 로 닿는 곳을 계산한 값이다.
REACH_UP = (0.17, 2.00, -0.27)       # 위로 뻗은 손(선수 왼쪽 손, 오른쪽은 x 부호 반대)
REACH_LOW = (0.23, 0.82, -0.58)      # 당겨서 엉덩이 옆에 온 손
MONITOR = (0.0, 1.50, -0.205)
MONITOR_TILT = 12.0
MON_W, MON_H = 0.200, 0.155
SCR_W, SCR_H = 0.150, 0.092
ATLAS = 1024
BAKE = 2048

(M_FRAME, M_HOUSE, M_STEEL, M_FLY, M_RUBBER, M_RED, M_BEZEL, M_SCREEN, M_PLASTIC, M_CABLE,
 M_ALU) = range(11)
MAT_SPEC = {
    # (색, 거칠기, 금속성, 색 변화)
    M_FRAME: ((0.050, 0.052, 0.058), 0.50, 0.45, 0.30),
    M_HOUSE: ((0.085, 0.088, 0.096), 0.48, 0.0, 0.25),
    M_STEEL: ((0.58, 0.59, 0.61), 0.30, 0.90, 0.15),
    M_FLY: ((0.22, 0.225, 0.245), 0.38, 0.75, 0.25),
    M_RUBBER: ((0.022, 0.022, 0.024), 0.85, 0.0, 0.25),
    M_RED: ((0.55, 0.045, 0.035), 0.40, 0.0, 0.0),
    M_BEZEL: ((0.022, 0.022, 0.026), 0.30, 0.0, 0.0),
    M_SCREEN: ((0.01, 0.012, 0.015), 0.2, 0.0, 0.0),
    M_PLASTIC: ((0.13, 0.135, 0.145), 0.55, 0.0, 0.25),
    M_CABLE: ((0.42, 0.43, 0.45), 0.55, 0.0, 0.0),
    M_ALU: ((0.25, 0.255, 0.27), 0.45, 0.50, 0.18),
}
NODE_ORDER = ["Frame", "Flywheel", "Monitor", "Handle_L"]
ASSEMBLED = ["Frame", "Flywheel", "Monitor", "Handle_L", "Handle_R", "Cable_L", "Cable_R"]


def parse():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=os.path.abspath(os.path.join(here, "..", "..")))
    ap.add_argument("--work", default=os.path.join(tempfile.gettempdir(), "skierg_work"))
    ap.add_argument("--stages", default="build,export,render")
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--res", type=int, default=1280)
    ap.add_argument("--views", default="all")
    ap.add_argument("--quality", type=int, default=80)
    ap.add_argument("--engine", default="CYCLES")
    return ap.parse_args(argv)


# ---------------------------------------------------------------- 부품
def part_frame(q):
    """고정 부분 전부: 바닥 스탠드, 기둥, 하우징 껍데기와 앞면 그릴, 도르래, 모니터 팔, 댐퍼 레버."""
    p = Part(q)
    n = q.n
    # --- 바닥 스탠드: 앞 가로대(옆으로), 뒤로 벌어지는 다리 둘, 뒤 가로대, 기둥 뒤 버팀대
    p.box((0, 0.036, 0.06), (0.64, 0.048, 0.15), M_FRAME, bevel=0.016, segs=n(3, 4))
    p.box((0, 0.036, 0.62), (0.68, 0.048, 0.11), M_FRAME, bevel=0.016, segs=n(3, 4))
    for sx in (-1, 1):
        p.box((sx * 0.33, 0.020, 0.06), (0.044, 0.040, 0.158), M_RUBBER, bevel=0.012, segs=n(2, 3))
        p.box((sx * 0.35, 0.020, 0.62), (0.044, 0.040, 0.118), M_RUBBER, bevel=0.012, segs=n(2, 3))
        obox(p, (sx * 0.265, 0.036, 0.125), (sx * 0.305, 0.036, 0.595), (0.052, 0.048), M_FRAME,
             bevel=0.014, segs=n(2, 3))
    obox(p, (0, 1.16, 0.115), (0, 0.062, 0.605), (0.046, 0.062), M_FRAME, bevel=0.012, segs=n(2, 3),
         up=(1, 0, 0))
    p.box((0, 1.16, COL_Z1 + 0.012), (0.082, 0.150, 0.034), M_HOUSE, bevel=0.012, segs=n(2, 3))
    p.box((0, 0.075, 0.585), (0.060, 0.080, 0.060), M_FRAME, bevel=0.010, segs=2)
    # --- 기둥과 아랫 받침
    p.box((0, (0.05 + COL_TOP) / 2, COL_Z1 / 2), (2 * COL_HW, COL_TOP - 0.05, COL_Z1), M_FRAME,
          bevel=0.016, segs=n(2, 4))
    p.box((0, 0.15, 0.08), (0.150, 0.220, 0.190), M_HOUSE, bevel=0.022, segs=n(2, 4))
    p.box((0, 0.99, COL_Z1 + 0.0105), (0.070, 1.30, 0.021), M_ALU, bevel=0.009, segs=n(1, 3))
    for y in (0.42, 0.78, 1.48):
        p.box((0, y, COL_Z1 + 0.015), (0.098, 0.020, 0.030), M_FRAME, bevel=0.007, segs=2)
    p.box((0, 1.70, COL_Z1 / 2), (0.128, 0.070, COL_Z1 + 0.030), M_HOUSE, bevel=0.012, segs=2)
    # --- 하우징: 테두리 통, 앞 은색 테, 앞 그릴(고리 둘, 허브, 방사 날), 둥근 뒷덮개
    hx, hy, _ = HC
    nr = n(40, 96)
    p.lathe([(HZ0, HR - 0.018), (HZ0, HR), (HZ1, HR), (HZ1, HR - 0.018)], nr, M_HOUSE, axis="z",
            center=HC, bevel=0.003, segs=n(1, 2))
    p.lathe([(HZ0 - 0.010, 0.172), (HZ0 - 0.010, HR + 0.004), (HZ0 + 0.012, HR + 0.004),
             (HZ0 + 0.012, 0.172)], nr, M_ALU, axis="z", center=HC, bevel=0.003, segs=n(1, 2))
    for r0, r1 in ((0.121, 0.135), (0.062, 0.074)):
        p.lathe([(HZ0, r0), (HZ0, r1), (HZ0 + 0.014, r1), (HZ0 + 0.014, r0)], n(32, 72), M_HOUSE,
                axis="z", center=HC, bevel=0.002, segs=n(1, 2))
    p.lathe([(HZ0 - 0.009, 0), (HZ0 - 0.009, 0.050), (HZ0 + 0.014, 0.050), (HZ0 + 0.014, 0)], n(20, 48),
            M_HOUSE, axis="z", center=HC, bevel=0.004, segs=n(1, 2))
    p.lathe([(HZ0 - 0.016, 0), (HZ0 - 0.016, 0.022), (HZ0 - 0.008, 0.022), (HZ0 - 0.008, 0)], n(12, 28),
            M_STEEL, axis="z", center=HC, bevel=0.002, segs=1)
    for k in range(18):
        a = k * 20.0 + 5.0
        p.box((0, 0, 0), (0.130, 0.0105, 0.014), M_HOUSE, bevel=0.002, segs=1,
              xf=T(hx, hy, HZ0 + 0.004) @ rot("Z", a) @ T(0.108, 0, 0))
    p.lathe([(HZ1 - 0.020, 0), (HZ1 - 0.020, HR - 0.014), (HZ1, HR), (HZ1 + 0.018, 0.165),
             (HZ1 + 0.030, 0.090), (HZ1 + 0.030, 0)], nr, M_HOUSE, axis="z", center=HC, bevel=0.002,
            segs=1)
    p.lathe([(HZ1 + 0.021, 0.118), (HZ1 + 0.021, 0.128), (HZ1 + 0.029, 0.128), (HZ1 + 0.029, 0.118)],
            n(24, 64), M_FRAME, axis="z", center=HC, bevel=0.002, segs=1)
    p.lathe([(HZ1 + 0.030, 0), (HZ1 + 0.030, 0.052), (HZ1 + 0.040, 0.052), (HZ1 + 0.040, 0)], n(16, 40),
            M_ALU, axis="z", center=HC, bevel=0.003, segs=n(1, 2))
    # --- 도르래(좌우): 받침 판 둘, 바퀴, 축, 하우징에 붙는 받침 블록
    for sx in (-1, 1):
        px, py, pz = sx * PUL_X, PUL_C[1], PUL_C[2]
        for ox in (-0.0105, 0.0105):
            p.box((px + ox, py + 0.002, pz + 0.002), (0.005, 0.058, 0.054), M_FRAME, bevel=0.002, segs=1)
        p.lathe([(-0.006, 0), (-0.006, PUL_R), (-0.002, PUL_R - 0.004), (0.002, PUL_R - 0.004),
                 (0.006, PUL_R), (0.006, 0)], n(14, 36), M_STEEL, axis="x", center=(px, py, pz),
                bevel=0.0008, segs=1)
        cyl(p, "x", (px, py, pz), 0.0065, 0.030, n(8, 16), M_STEEL, bevel=0.001)
        p.box((px, py - 0.015, -0.1075), (0.040, 0.052, 0.035), M_HOUSE, bevel=0.005, segs=2)
    # --- 댐퍼 레버(선수 왼쪽 +X 면. 게임 카메라에서 보이도록): 빨간 원판과 레버, 고무 손잡이
    cyl(p, "x", (0.206, hy, 0.03), 0.042, 0.034, n(18, 40), M_RED, bevel=0.003, segs=2)
    obox(p, (0.222, hy, 0.03), (0.227, hy + 0.072, -0.012), (0.012, 0.022), M_RED, bevel=0.004, segs=2,
         up=(1, 0, 0))
    cyl(p, "x", (0.230, hy + 0.072, -0.012), 0.016, 0.028, n(10, 20), M_RUBBER, bevel=0.004, segs=2)
    # --- 모니터 팔: 기둥 앞면 고정구, 팔, 목
    p.box((0, 1.60, -0.016), (0.100, 0.090, 0.032), M_HOUSE, bevel=0.010, segs=n(1, 2))
    obox(p, (0, 1.595, -0.030), (0, 1.535, -0.150), (0.052, 0.046), M_FRAME, bevel=0.010, segs=n(1, 2),
         up=(1, 0, 0))
    cyl(p, "x", (0, 1.595, -0.030), 0.020, 0.062, n(10, 20), M_STEEL, bevel=0.002)
    return p


def part_flywheel(q):
    """회전하는 팬(임펠러). 원점은 회전축 위 한 점이고 축은 Z 다."""
    p = Part(q)
    n = q.n
    c = FW
    p.lathe([(0.041, 0.0), (0.041, 0.170), (0.049, 0.170), (0.049, 0.0)], n(28, 64), M_FLY, axis="z",
            center=c, bevel=0.0015, segs=n(1, 2))
    p.lathe([(-0.050, 0.0), (-0.050, 0.036), (0.056, 0.036), (0.056, 0.0)], n(16, 36), M_FLY, axis="z",
            center=c, bevel=0.005, segs=n(1, 2))
    cyl(p, "z", (c[0], c[1], c[2] + 0.02), 0.011, 0.150, n(10, 20), M_STEEL, bevel=0.0012)
    for k in range(14):
        a = k * 360.0 / 14
        p.box((0, 0, 0), (0.112, 0.0045, 0.082), M_FLY, bevel=0.0012, segs=1,
              xf=T(*c) @ rot("Z", a) @ T(0.105, 0, 0) @ rot("X", 22))
    p.lathe([(-0.041, 0.158), (0.041, 0.158), (0.041, 0.168), (-0.041, 0.168)], n(28, 64), M_FLY,
            axis="z", center=c, bevel=0.002, segs=n(1, 2))
    return p


def monitor_frame():
    th = math.radians(MONITOR_TILT)
    right = Vector((-1, 0, 0))
    up = Vector((0, math.cos(th), math.sin(th)))
    return Vector(MONITOR), right, up


def part_monitor(q):
    """모니터 머리. 원점은 화면 중심. 화면은 선수 쪽(-z)을 보고 위로 MONITOR_TILT 도 젖혀 있다."""
    p = Part(q)
    n = q.n
    xf = T(*MONITOR) @ rot("X", MONITOR_TILT)
    p.box((0, 0, 0.028), (MON_W, MON_H, 0.020), M_BEZEL, bevel=0.007, segs=n(2, 3), xf=xf)
    fy = (MON_H - SCR_H) / 2
    fx = (MON_W - SCR_W) / 2
    p.box((0, MON_H / 2 - fy / 2, 0.008), (MON_W, fy, 0.024), M_BEZEL, bevel=0.0045, segs=n(1, 2), xf=xf)
    p.box((0, -MON_H / 2 + 0.019, 0.008), (MON_W, 0.038, 0.024), M_BEZEL, bevel=0.0045, segs=n(1, 2),
          xf=xf)
    for sx in (-1, 1):
        p.box((sx * (MON_W / 2 - fx / 2), 0, 0.008), (fx, MON_H, 0.024), M_BEZEL, bevel=0.0045,
              segs=n(1, 2), xf=xf)
    for k in range(4):
        bx = -0.054 + k * 0.036
        p.lathe([(0, 0), (0, 0.0075), (-0.0035, 0.0075), (-0.0035, 0)], n(8, 16), M_RUBBER, axis="z",
                center=(bx, -MON_H / 2 + 0.0185, -0.004), bevel=0.0012, segs=1, xf=xf)
    p.box((0, -0.008, 0.050), (0.070, 0.070, 0.026), M_FRAME, bevel=0.008, segs=n(1, 2), xf=xf)
    z = 0.0165
    corners = [(-SCR_W / 2, -SCR_H / 2, z), (-SCR_W / 2, SCR_H / 2, z), (SCR_W / 2, SCR_H / 2, z),
               (SCR_W / 2, -SCR_H / 2, z)]
    p.quad([tuple(xf @ Vector(c)) for c in corners], M_SCREEN, smooth=False)
    return p


def grip_profile(hi):
    if not hi:
        ys = [-0.065, -0.040, 0.0, 0.040, 0.065]
        rs = [0.0165, 0.0176, 0.0172, 0.0176, 0.0165]
        return [(ys[0], 0.0)] + list(zip(ys, rs)) + [(ys[-1], 0.0)]
    pts = [(-0.065, 0.0), (-0.065, 0.0165)]
    for k in range(1, 64):
        y = -0.065 + 0.13 * k / 64
        base = 0.0172 + 0.0006 * math.cos(math.pi * y / 0.065)
        g = 0.0
        if abs(y) < 0.052:
            ph = ((y + 0.052) / 0.0075) % 1.0
            g = 0.00085 * math.exp(-((ph - 0.5) / 0.16) ** 2)
        pts.append((y, base - g))
    pts += [(0.065, 0.0165), (0.065, 0.0)]
    return pts


def part_handle(q, origin):
    """손잡이 하나. 로컬 원점은 손바닥 가운데, +Y 가 줄이 붙는 위쪽 끝. origin 은 조립 좌표."""
    p = Part(q)
    n = q.n
    seg = n(12, 36)
    p.lathe(grip_profile(q.hi), seg, M_RUBBER, axis="y", bevel=0.0, segs=1)
    # 아랫 받침(손이 미끄러지지 않게 퍼진 끝)과 빨간 띠
    p.lathe([(-0.082, 0), (-0.082, 0.014), (-0.075, 0.0215), (-0.064, 0.0225), (-0.064, 0)], seg, M_RUBBER,
            axis="y", bevel=0.0025, segs=n(1, 2))
    p.lathe([(-0.052, 0.0168), (-0.052, 0.0190), (-0.040, 0.0190), (-0.040, 0.0168)], seg, M_RED,
            axis="y", bevel=0.0015, segs=1)
    # 위 마개와 쇠 목, 줄 고리
    p.lathe([(0.060, 0), (0.060, 0.0185), (0.072, 0.0195), (0.084, 0.0125), (0.084, 0)], seg, M_FRAME,
            axis="y", bevel=0.0025, segs=n(1, 2))
    cyl(p, "y", (0, 0.092, 0), 0.0075, 0.030, n(8, 14), M_STEEL, bevel=0.0008)
    ring_c, ring_r = 0.098, 0.0145
    na = n(10, 22)
    path = [(0.0, ring_c + ring_r * math.cos(2 * math.pi * k / na), ring_r * math.sin(2 * math.pi * k / na))
            for k in range(na)]
    p.sweep(path, [(0.0035 * math.cos(t), 0.0035 * math.sin(t))
                   for t in [2 * math.pi * k / n(6, 10) for k in range(n(6, 10))]], M_STEEL,
            up=(1, 0, 0), closed=True)
    p.shift(Vector(origin))
    return p


def part_cable_hi(q, origin):
    """하이폴리 줄(쉬는 길이 그대로). 로우폴리 줄은 길이 1 m 짜리 한 가닥을 늘려 쓴다."""
    p = Part(q)
    ox, oy, oz = origin
    cyl(p, "y", (ox, oy - CABLE_REST_LEN / 2, oz), 0.003, CABLE_REST_LEN, 10, M_CABLE)
    return p


def part_cable_low(q):
    """원점(줄이 나오는 점)에서 -z 로 1 m, 지름 0.006 인 가는 줄."""
    p = Part(q)
    p.lathe([(0, 0), (0, 0.003), (-1.0, 0.003), (-1.0, 0)], q.n(6, 10), M_CABLE, axis="z", center=(0, 0, 0))
    return p


NODE_ORIGIN = {
    "Frame": (0, 0, 0),
    "Flywheel": FW,
    "Monitor": MONITOR,
    "Handle_L": HANDLE_REST,
    "Handle_R": (-HANDLE_REST[0], HANDLE_REST[1], HANDLE_REST[2]),
    "Cable_L": CABLE_O,
    "Cable_R": (-CABLE_O[0], CABLE_O[1], CABLE_O[2]),
}


def build_node_part(name, q):
    if name == "Frame":
        return part_frame(q)
    if name == "Flywheel":
        return part_flywheel(q)
    if name == "Monitor":
        return part_monitor(q)
    if name == "Handle_L":
        return part_handle(q, NODE_ORIGIN["Handle_L"])
    raise KeyError(name)


# ---------------------------------------------------------------- 재질(하이폴리)
def make_hi_materials():
    mats = []
    for i in range(11):
        col, rough, metal, var = MAT_SPEC[i]
        mats.append(C.hi_material("HI_%d" % i, col, rough, metal, var=var, scale=60.0, seed=i * 3.7))
    return mats


# ---------------------------------------------------------------- 화면 텍스처(7세그먼트 흉내)
SEG = {
    "0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg", "5": "acdfg", "6": "acdefg",
    "7": "abc", "8": "abcdefg", "9": "abcdfg",
}


def draw_digit(img, ch, x0, y0, w, h, t, col):
    segs = SEG.get(ch, "")

    def rect(x, y, ww, hh):
        img[int(y):int(y + hh), int(x):int(x + ww)] = col
    for s in segs:
        if s == "a": rect(x0 + t, y0, w - 2 * t, t)
        if s == "g": rect(x0 + t, y0 + h / 2 - t / 2, w - 2 * t, t)
        if s == "d": rect(x0 + t, y0 + h - t, w - 2 * t, t)
        if s == "f": rect(x0, y0 + t, t, h / 2 - t)
        if s == "b": rect(x0 + w - t, y0 + t, t, h / 2 - t)
        if s == "e": rect(x0, y0 + h / 2, t, h / 2 - t)
        if s == "c": rect(x0 + w - t, y0 + h / 2, t, h / 2 - t)


def make_screen_texture(path):
    """512 x 256. 화면 비율(1.63)에 맞춰 숫자는 가로를 좁게 그렸다. 글자와 상표 없음. 숫자는 모형."""
    w, h = 512, 256
    img = np.zeros((h, w, 3), np.float32)
    img[:] = (0.020, 0.040, 0.050)
    bright = np.array((0.55, 0.95, 0.85), np.float32)
    dim = np.array((0.10, 0.30, 0.30), np.float32)
    x = 34
    for ch in "205":
        draw_digit(img, ch, x, 26, 70, 118, 14, bright)
        x += 90
        if ch == "2":
            img[56:72, x - 8:x - 2] = bright
            img[100:116, x - 8:x - 2] = bright
            x += 12
    x = 34
    for ch in "0437":
        draw_digit(img, ch, x, 168, 36, 64, 8, bright)
        x += 52
    x = 300
    for ch in "128":
        draw_digit(img, ch, x, 168, 36, 64, 8, bright)
        x += 52
    for k in range(7):
        hh = 18 + (k * 41) % 72
        img[150 - hh:150, 352 + k * 20:352 + k * 20 + 14] = dim if k % 2 else bright * 0.7
    img[3:6, 3:w - 3] = dim
    img[h - 6:h - 3, 3:w - 3] = dim
    C.write_png(path, np.clip(img, 0, 1))


def set_screen_uv(me):
    o, right, up = monitor_frame()
    uvl = me.uv_layers.active.data
    for poly in me.polygons:
        if poly.material_index != M_SCREEN:
            continue
        for li in poly.loop_indices:
            vb = me.vertices[me.loops[li].vertex_index].co
            pg = Vector((vb.x, vb.z, -vb.y)) + Vector(NODE_ORIGIN["Monitor"])
            d = pg - o
            uvl[li].uv = (d.dot(right) / SCR_W + 0.5, d.dot(up) / SCR_H + 0.5)


# ---------------------------------------------------------------- 빌드
def build_hi_object(coll):
    parts = [build_node_part(nm, Q(True)) for nm in NODE_ORDER]
    parts.append(part_handle(Q(True), NODE_ORIGIN["Handle_R"]))
    parts.append(part_cable_hi(Q(True), NODE_ORIGIN["Cable_L"]))
    parts.append(part_cable_hi(Q(True), NODE_ORIGIN["Cable_R"]))
    big = parts[0]
    for pp in parts[1:]:
        big.absorb(pp)
    me = big.finish("SkiErg_HI", 30)
    for m in make_hi_materials():
        me.materials.append(m)
    return C.new_obj("SkiErg_HI", me, coll)


def build(args):
    work, tex = args.work, os.path.join(args.work, "tex")
    os.makedirs(tex, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c_game = C.get_coll("GAME")
    c_hi = C.get_coll("HIGH_SOURCE")
    stats = {}
    hi = build_hi_object(c_hi)
    stats["hi_tris"] = C.tri_count(hi.data)

    node_meshes = [(nm, build_node_part(nm, Q(False)).finish(nm, 38)) for nm in NODE_ORDER]
    cable_me = part_cable_low(Q(False)).finish("Cable", 38)

    joined, ranges = G.join_for_bake(node_meshes, "SkiErg_bake")
    jo = C.new_obj("SkiErg_bake", joined, c_game)
    stats["low_tris_atlas"] = C.tri_count(joined)
    C.unwrap_multi([jo], angle=66.0, margin=0.004)
    G.scale_uv(joined, 0.955)
    used, overlap = C.uv_stats([jo])
    stats["uv_used"] = round(used, 3)
    stats["uv_overlap"] = round(overlap, 4)

    idx = [pp.material_index for pp in joined.polygons]
    C.bake_bake_mat(jo)
    for pp, i in zip(joined.polygons, idx):
        pp.material_index = i
    mr_of = {i: (MAT_SPEC[i][1], MAT_SPEC[i][2]) for i in range(11)}
    G.bake_set(tex, jo, [hi], mr_of, "skierg", BAKE, ATLAS,
               swatches=[(0, MAT_SPEC[M_CABLE][0], MAT_SPEC[M_CABLE][1], MAT_SPEC[M_CABLE][2])],
               extrusion=0.005, ray=0.016, margin=10, ao_dist=0.12, ao_samples=40,
               hi_mats=list(hi.data.materials))
    make_screen_texture(os.path.join(tex, "skierg_screen.png"))

    G.copy_uv_back(joined, ranges, node_meshes)
    G.set_swatch(cable_me, 0)

    root = C.new_empty("SkiErg", c_game, (0, 0, 0), size=0.2)
    mat_r = C.textured_material("M_SkiErg", tex, "skierg")
    mat_s = bpy.data.materials.new("M_Screen")
    mat_s.use_nodes = True
    nt = mat_s.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.01, 0.012, 0.015, 1)
    b.inputs["Roughness"].default_value = 0.2
    b.inputs["Metallic"].default_value = 0.0
    st = C.tex_node(nt, os.path.join(tex, "skierg_screen.png"), "sRGB", (-700, -300))
    nt.links.new(st.outputs["Color"], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 1.0

    meshes = dict(node_meshes)
    meshes["Cable_L"] = cable_me
    meshes["Cable_R"] = cable_me          # 같은 메시 데이터를 둘이 나눠 쓴다
    meshes["Handle_R"] = meshes["Handle_L"]
    tris = {}
    done = set()
    for nm in ASSEMBLED:
        me = meshes[nm]
        o_g = Vector(g2b(NODE_ORIGIN[nm]))
        if id(me) not in done:
            # 같은 데이터를 두 번 옮기지 않는다. 손잡이와 줄의 왼쪽을 기준으로 원점을 뺀다
            if me is not cable_me:      # 줄 메시는 처음부터 원점에 있다
                me.transform(Matrix.Translation(-Vector(g2b(NODE_ORIGIN[nm]))))
            if nm == "Monitor":
                set_screen_uv(me)
            scr = [pp.material_index == M_SCREEN for pp in me.polygons]
            me.materials.clear()
            me.materials.append(mat_r)
            if nm == "Monitor":
                me.materials.append(mat_s)
            for pp, is_scr in zip(me.polygons, scr):
                pp.material_index = 1 if (nm == "Monitor" and is_scr) else 0
                pp.use_smooth = True
            done.add(id(me))
            tris[nm] = C.tri_count(me)
        o = C.new_obj(nm, me, c_game, tuple(o_g))
        if nm.startswith("Cable"):
            o.rotation_euler = (math.radians(-90.0), 0, 0)     # 쉬는 줄: -Z 쪽이 아래(-Y)를 보게
            o.scale = (1.0, CABLE_REST_LEN, 1.0)               # Blender Y = glTF Z. 쉬는 길이
        o.parent = root
    stats["tris_per_node"] = tris
    stats["low_tris"] = (tris["Frame"] + tris["Flywheel"] + tris["Monitor"] + 2 * tris["Handle_L"]
                         + 2 * tris["Cable_L"])
    stats["materials"] = ["M_SkiErg", "M_Screen"]
    with open(os.path.join(work, "stats.json"), "w") as f:
        json.dump(stats, f, indent=1)
    print("STATS", json.dumps(stats))
    bpy.data.objects.remove(jo)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(work, "skierg.blend"))


def export(args):
    bpy.ops.wm.open_mainfile(filepath=os.path.join(args.work, "skierg.blend"))
    out = os.path.join(args.repo, "public", "models", "skierg.glb")
    objs = [o for o in bpy.data.collections["GAME"].objects]
    C.export_glb(objs, out, args.quality)


# ---------------------------------------------------------------- 렌더
# 장비는 모델 원점에 있고 선수는 모델 z = -0.55 에 선다(렌더러가 월드 z 0.55 에 놓는 것과 같다).
ATH = (0.0, 0.0, -0.55)
LIGHTS = [
    ("key", (2.6, 3.8, 3.0), (0, 1.0, 0.0), (3.0, 3.0), 520, (1.0, 0.96, 0.90)),
    ("fill", (-3.4, 2.4, -1.5), (0, 1.0, 0.0), (3.0, 3.0), 200, (0.85, 0.92, 1.0)),
    ("rim", (0.5, 3.0, 2.6), (0, 1.0, 0.0), (3.0, 1.5), 380, (1.0, 1.0, 1.0)),
    ("rim2", (-1.6, 2.4, -3.4), (0, 1.0, 0.0), (2.0, 2.0), 240, (1.0, 0.98, 0.95)),
]
_gt = Vector((0.0, 1.05, -0.50))
_go = Vector((1.9, 0.45, 2.45)) * 1.8
_gp = _gt + _go
VIEWS = {
    "front": ((0.0, 1.2, -5.2), (0, 1.1, 0.1), 32),             # 선수 쪽에서 본 앞면
    "side": ((4.8, 1.2, 0.1), (0, 1.1, 0.1), 30),
    "back": ((0.0, 1.3, 5.2), (0, 1.1, 0.2), 32),
    "persp": ((2.9, 1.7, -3.6), (0, 1.1, 0.1), 34),                # 선수 쪽 3/4
    "persp_back": ((-3.0, 1.8, 3.7), (0, 1.1, 0.2), 34),           # 뒤쪽 3/4
    "game": ((_gp.x, _gp.y, _gp.z), (_gt.x, _gt.y, _gt.z), 36),     # 게임 카메라 방향(선수 앞 오른쪽 위)
    "game_front": ((2.3, 1.7, -4.3), (0, 1.05, -0.2), 38),         # 선수 쪽에서 같은 높이로
    "top": ((0.0, 6.0, -0.05), (0, 0.0, 0.0), 30),
    "head": ((0.55, 2.0, -0.95), (0, 1.9, -0.05), 36),
    "monitor": ((0.55, 1.65, -0.8), (0, 1.52, -0.2), 38),
    "handle": ((0.45, 1.95, -0.65), (0.14, 1.93, -0.13), 36),
    "back_close": ((1.2, 1.85, 1.35), (0, 1.75, 0.1), 36),
}


def add_athlete(c_r):
    """키 비교용 선수(T 포즈). 손 높이 표식 구도 함께 둔다."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "models",
                        "athlete.glb")
    holder, new = G.import_glb_clone(os.path.abspath(path), ATH)
    return holder, new


def render(args):
    bpy.ops.wm.open_mainfile(filepath=os.path.join(args.work, "skierg.blend"))
    out = os.path.join(args.work, "render")
    os.makedirs(out, exist_ok=True)
    scene, cam, cam_d = C.render_setup(args, LIGHTS)
    bg = bpy.data.worlds["W"].node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.30, 0.32, 0.36, 1)
    bg.inputs[1].default_value = 0.9
    c_r = C.get_coll("RENDER_ONLY")
    fm = bpy.data.meshes.new("floor")
    fm.from_pydata([(-14, -14, 0), (14, -14, 0), (14, 14, 0), (-14, 14, 0)], [], [(0, 1, 2, 3)])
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
    root = bpy.data.objects["SkiErg"]
    if args.views == "all" or "reach" in args.views:
        # 선수(T 포즈)와 손 자리 표식: 위(초록), 아래(주황), 쉬는 자리(파랑)
        holder, new = add_athlete(c_r)
        for (loc, col) in ((REACH_UP, (0.1, 0.9, 0.2)), ((-REACH_UP[0],) + REACH_UP[1:], (0.1, 0.9, 0.2)),
                           (REACH_LOW, (1.0, 0.5, 0.05)), ((-REACH_LOW[0],) + REACH_LOW[1:], (1.0, 0.5, 0.05))):
            bm = bpy.data.meshes.new("mk")
            import bmesh as _b
            b_ = _b.new()
            _b.ops.create_uvsphere(b_, u_segments=12, v_segments=8, radius=0.03)
            b_.to_mesh(bm)
            b_.free()
            mo = C.new_obj("mk", bm, c_r, g2b(loc))
            mo.data.materials.append(C.mat_simple("mk", col, 0.5, 0.0, emit=col, emit_strength=1.5))
        C.shoot(scene, cam, cam_d, (3.4, 1.4, -1.8), (0, 1.0, -0.15), 34, os.path.join(out, "reach_side.png"))
        C.shoot(scene, cam, cam_d, (_gp.x, _gp.y, _gp.z), (_gt.x, _gt.y, _gt.z), 36,
                os.path.join(out, "reach_game.png"))
        C.shoot(scene, cam, cam_d, (0.0, 1.3, -4.0), (0, 1.0, 0.0), 32, os.path.join(out, "reach_front.png"))
        for o in new + [holder]:
            o.hide_render = True
        for o in c_r.objects:
            if o.name.startswith("mk"):
                o.hide_render = True
    if args.views == "all" or "clay" in args.views:
        clay = C.mat_simple("clay", (0.55, 0.53, 0.50), 0.8, 0.0)
        bpy.context.view_layer.material_override = clay
        fo.hide_render = True
        for nm, key in (("clay", "persp"), ("clay_side", "side"), ("clay_back", "persp_back")):
            pos, tgt, fov = VIEWS[key]
            C.shoot(scene, cam, cam_d, pos, tgt, fov, os.path.join(out, nm + ".png"))
        bpy.context.view_layer.material_override = None
        fo.hide_render = False
    if args.views == "all" or "compare" in args.views:
        hi = bpy.data.objects["SkiErg_HI"]
        r = 0.7071 * 0.9
        root.location = g2b((-r, 0, -r))
        hi.location = g2b((r, 0, r))
        hi.hide_render = False
        C.shoot(scene, cam, cam_d, (3.4, 2.6, -3.0), (0, 1.0, 0.0), 36, os.path.join(out, "compare.png"))
        C.shoot(scene, cam, cam_d, (2.3, 2.3, -2.0), (0, 1.8, 0.0), 30, os.path.join(out, "compare_close.png"))
        hi.hide_render = True
        root.location = (0, 0, 0)
    if args.views == "all" or "withrow" in args.views:
        # 기존 로잉 머신, 바벨과 나란히(같은 조명, 같은 바닥)
        rp = os.path.abspath(os.path.join(args.repo, "public", "models", "rowing.glb"))
        bp = os.path.abspath(os.path.join(args.repo, "public", "models", "barbell.glb"))
        root.location = g2b((-1.0, 0, 0.0))
        h1, _ = G.import_glb_clone(rp, (0.8, 0, -1.4))
        h2, _ = G.import_glb_clone(bp, (1.0, 0.0, 1.2))
        C.shoot(scene, cam, cam_d, (2.6, 2.0, -4.2), (0.0, 0.8, 0.0), 42, os.path.join(out, "withrow.png"))
        C.shoot(scene, cam, cam_d, (-3.8, 2.2, -3.6), (0.0, 0.8, 0.0), 42, os.path.join(out, "withrow2.png"))


def verify(args):
    rep = C.verify_glb(os.path.join(args.repo, "public", "models", "skierg.glb"))
    with open(os.path.join(args.work, "verify.json"), "w") as f:
        json.dump(rep, f, indent=1, default=str)


def main():
    args = parse()
    os.makedirs(args.work, exist_ok=True)
    for st in args.stages.split(","):
        {"build": build, "export": export, "render": render, "verify": verify}[st.strip()](args)


main()
