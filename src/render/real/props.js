// 소품 만들기: 고정 소품은 청크 메시에 합치고, 나무와 자동차는 인스턴스로 그린다.
import { MeshData } from './mesh-data.js';
import { planProps } from './props-plan.js';
import {
  addBike,
  addBusStop,
  addNamePlate,
  addRecycling,
  addSignalPole,
  addStreetLamp,
  addUtilityPole,
  addWireSpan,
  buildCarKind,
  buildTreeKind,
  CAR_KINDS,
  col,
  TREE_KINDS,
} from './props-geom.js';
import { sidewalkHeightAt } from './roads.js';
import { linearRgb } from './rng.js';
import { toGeometry } from './to-geometry.js';

const AD_COLORS = [0xe9e4d6, 0xf2d27a, 0xbcd8ee, 0xe9b8b0, 0xcfe6cf].map((h) => col(h));

// 고정 소품을 청크 싱크에 쌓는다. plan 은 planProps 의 결과.
export function emitProps(sink, plan, { signs, heightAt }) {
  const P = (x, z) => sink.mesh('props', x, z);
  const S = (x, z) => sink.mesh('signs', x, z);
  for (const l of plan.lamps) addStreetLamp(P(l.x, l.z), { ...l, y: heightAt(l.x, l.z) });
  for (const s of plan.signals) addSignalPole(P(s.x, s.z), { ...s, y: heightAt(s.x, s.z) });
  for (const p of plan.plates) {
    addNamePlate(P(p.x, p.z), {
      x: p.x,
      z: p.z,
      y: heightAt(p.x, p.z),
      nx: p.nx,
      nz: p.nz,
      uv: signs.uv(p.text, 'plate'),
      ms: S(p.x, p.z),
    });
  }
  for (const b of plan.busStops) {
    addBusStop(P(b.x, b.z), {
      ...b,
      y: heightAt(b.x, b.z),
      uv: signs.uv(b.name, 'bus'),
      adCol: AD_COLORS[b.ad % AD_COLORS.length],
      ms: S(b.x, b.z),
    });
  }
  for (const p of plan.poles) addUtilityPole(P(p.x, p.z), { ...p, y: heightAt(p.x, p.z) });
  for (const w of plan.wires) {
    const arm = (p, lx, yy) => {
      const cs = Math.cos(p.ry);
      const sn = Math.sin(p.ry);
      return [p.x + lx * cs, yy, p.z - lx * sn];
    };
    // 팔 끝 세 곳과 아래 팔 두 곳을 잇는다
    const m = P((w.a.x + w.b.x) / 2, (w.a.z + w.b.z) / 2);
    for (const [lx, yy] of [
      [-0.9, 7.9],
      [0, 7.9],
      [0.9, 7.9],
      [-0.65, 7.3],
      [0.65, 7.3],
    ]) {
      addWireSpan(m, arm(w.a, lx, yy), arm(w.b, lx, yy), w.sag);
    }
  }
  for (const b of plan.bikes)
    addBike(P(b.x, b.z), { ...b, y: heightAt(b.x, b.z), c: col(b.color) });
  for (const r of plan.recycles) addRecycling(P(r.x, r.z), { ...r, y: heightAt(r.x, r.z) });
}

// 인스턴스 묶음: 가까운 것만 골라 행렬을 채운다. fade 가 있으면 인스턴스마다 디더 값(aFade)을 둔다.
export class InstSet {
  constructor(
    THREE,
    geometry,
    material,
    items,
    { fade = false, tint = false, shadow = true } = {},
  ) {
    this.THREE = THREE;
    this.items = items;
    this.cap = Math.max(1, items.length);
    this.mesh = new THREE.InstancedMesh(geometry, material, this.cap);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.vis = [];
    this.fadeAttr = null;
    this.tintAttr = null;
    if (fade) {
      this.fadeAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.cap).fill(1), 1);
      this.fadeAttr.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aFade', this.fadeAttr);
    }
    if (tint) {
      this.tintAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3).fill(1), 3);
      this.tintAttr.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aTint', this.tintAttr);
    }
    this.fades = new Float32Array(this.cap).fill(1);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  refresh(px, pz, R) {
    const R2 = R * R;
    this.vis.length = 0;
    let n = 0;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      const dx = it.x - px;
      const dz = it.z - pz;
      if (dx * dx + dz * dz > R2) continue;
      this._p.set(it.x, it.y ?? 0, it.z);
      this._q.setFromAxisAngle(this._up, it.ry ?? 0);
      this._s.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
      this._m.compose(this._p, this._q, this._s);
      this.mesh.setMatrixAt(n, this._m);
      if (this.tintAttr) {
        const t = it.tint;
        this.tintAttr.setXYZ(n, t[0], t[1], t[2]);
      }
      if (this.fadeAttr) this.fadeAttr.setX(n, 1);
      this.fades[n] = 1;
      this.vis.push(i);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.tintAttr) this.tintAttr.needsUpdate = true;
    if (this.fadeAttr) this.fadeAttr.needsUpdate = true;
  }

  // 인스턴스마다 목표 디더 값을 받아 부드럽게 따라간다. targetOf(item, 보이는 번호) -> 0..1
  fadeStep(targetOf, dt, rate = 9) {
    if (!this.fadeAttr) return;
    const k = 1 - Math.exp(-rate * Math.max(0, dt));
    let dirty = false;
    for (let n = 0; n < this.vis.length; n++) {
      const t = targetOf(this.items[this.vis[n]], n);
      const cur = this.fades[n];
      if (Math.abs(cur - t) < 0.004 && cur === t) continue;
      const nv = Math.abs(t - cur) < 0.01 ? t : cur + (t - cur) * k;
      if (nv !== cur) {
        this.fades[n] = nv;
        this.fadeAttr.setX(n, nv);
        dirty = true;
      }
    }
    if (dirty) this.fadeAttr.needsUpdate = true;
  }
}

// 나무와 자동차 인스턴스를 만든다. 돌려주는 값: { group, plan, trees(InstSet[]), cars(InstSet[]), refresh, dispose }
export function createInstancedProps(THREE, plan, mats, heightAt = () => 0) {
  const group = new THREE.Group();
  group.name = 'real-instanced';
  const geos = [];
  const sets = { trees: [], cars: [] };

  TREE_KINDS.forEach((kind, ki) => {
    const items = plan.trees
      .filter((t) => t.kind === kind)
      .map((t) => {
        const s = Math.min(1.9, Math.max(0.6, t.h / 7)) * (0.92 + ((t.seed >> 5) % 16) / 100);
        return {
          x: t.x,
          y: heightAt(t.x, t.z),
          z: t.z,
          ry: t.rot,
          sx: s,
          sy: s * (0.95 + ((t.seed >> 11) % 10) / 100),
          sz: s,
          h: t.h,
          kind,
        };
      });
    const md = new MeshData();
    buildTreeKind(md, kind, ki + 1);
    const geo = toGeometry(THREE, md);
    geos.push(geo);
    const set = new InstSet(THREE, geo, mats.tree, items, { fade: true });
    set.kind = kind;
    group.add(set.mesh);
    sets.trees.push(set);
  });

  CAR_KINDS.forEach((kind) => {
    const items = plan.cars
      .filter((c) => c.kind === kind)
      .map((c) => ({
        x: c.x,
        y: 0.0,
        z: c.z,
        ry: c.ry,
        tint: linearRgb(c.color).map((v) => Math.max(0.045, v)),
      }));
    const md = new MeshData();
    buildCarKind(md, kind);
    const geo = toGeometry(THREE, md);
    geos.push(geo);
    const set = new InstSet(THREE, geo, mats.car, items, { tint: true });
    set.kind = kind;
    group.add(set.mesh);
    sets.cars.push(set);
  });

  return {
    group,
    plan,
    trees: sets.trees,
    cars: sets.cars,
    refresh(px, pz, R) {
      for (const s of sets.trees) s.refresh(px, pz, R);
      for (const s of sets.cars) s.refresh(px, pz, R * 1.05);
    },
    dispose() {
      for (const g of geos) g.dispose();
      for (const s of [...sets.trees, ...sets.cars]) s.mesh.dispose();
      group.removeFromParent();
    },
  };
}

export { planProps, sidewalkHeightAt };
