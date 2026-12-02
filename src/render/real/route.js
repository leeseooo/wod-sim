// 길 안내선: 땅 위에 은은하게 빛나는 화살표가 흘러가는 띠. data.route.pts([x,z]) 를 따라간다.
const VERT = `
  varying vec2 vUv;
  varying vec3 vWp;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWp = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const FRAG = `
  uniform float uTime;
  uniform vec3 uPlayer;
  uniform vec4 uPitA;
  uniform vec2 uPitB;
  varying vec2 vUv;
  varying vec3 vWp;
  void main() {
    { vec2 d = vWp.xz - uPitA.xy; float pu = dot(d, uPitA.zw); float pv = dot(d, vec2(-uPitA.w, uPitA.z));
      if (uPitB.y > 0.0 && abs(pu) < uPitB.x + 0.3 && abs(pv) < uPitB.y + 0.3) discard; }
    float x = (vUv.x - 0.5) * 2.0;              // -1..1 가로
    float ax = abs(x);
    float cyc = vUv.y / 2.6 - uTime * 0.5;       // 한 칸 2.6m, 앞으로 흐른다
    float f = fract(cyc);
    // 화살표(진행 방향 +v): 가운데가 앞으로 튀어나온 갈매기 무늬
    float chev = f - ax * 0.42;
    float band = smoothstep(0.0, 0.05, chev) * (1.0 - smoothstep(0.17, 0.24, chev));
    band *= 1.0 - smoothstep(0.78, 1.0, ax);
    // 가장자리 은은한 빛줄
    float edge = smoothstep(0.78, 0.96, ax) * (1.0 - smoothstep(0.96, 1.0, ax)) * 0.16;
    float core = (1.0 - smoothstep(0.0, 0.9, ax)) * 0.1;
    float a = clamp(band * 0.6 + edge + core, 0.0, 1.0);
    float d = distance(vWp.xz, uPlayer.xz);
    a *= 1.0 - smoothstep(55.0, 95.0, d);
    vec3 c = mix(vec3(0.35, 0.85, 1.0), vec3(0.9, 0.97, 0.8), band);
    gl_FragColor = vec4(c * (0.8 + 0.4 * band), a * 0.8);
  }`;

export function createRoute(
  THREE,
  route,
  heightAt = () => 0,
  { step = 1.2, width = 1.0, pit = null } = {},
) {
  const group = new THREE.Group();
  group.name = 'real-route';
  const pts = route?.pts ?? [];
  if (pts.length < 2) return { group, update() {}, dispose() {}, length: 0 };
  // 일정 간격으로 다시 찍는다
  const samples = [];
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const l = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(l / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      samples.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, s: acc + l * t });
    }
    acc += l;
  }
  const last = pts[pts.length - 1];
  samples.push({ x: last[0], z: last[1], s: acc });
  const pos = [];
  const uv = [];
  const idx = [];
  const hw = width / 2;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[Math.max(0, i - 1)];
    const b = samples[Math.min(samples.length - 1, i + 1)];
    let dx = b.x - a.x;
    let dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const p = samples[i];
    const lx = -dz * hw;
    const lz = dx * hw;
    // 가로로 높이가 다를 수 있어(연석) 양 끝에서 따로 잰다
    const yl =
      Math.max(heightAt(p.x + lx, p.z + lz), heightAt(p.x - lx, p.z - lz), heightAt(p.x, p.z)) +
      0.05;
    pos.push(p.x - lx, yl, p.z - lz, p.x + lx, yl, p.z + lz);
    uv.push(0, p.s, 1, p.s);
    if (i + 1 < samples.length) {
      const o = i * 2;
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const uniforms = {
    uTime: { value: 0 },
    uPlayer: { value: new THREE.Vector3() },
    uPitA: pit?.pitA ?? { value: new THREE.Vector4(0, 0, 1, 0) },
    uPitB: pit?.pitB ?? { value: new THREE.Vector2(0, 0) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  group.add(mesh);
  return {
    group,
    length: acc,
    update(time, player) {
      uniforms.uTime.value = time;
      if (player) uniforms.uPlayer.value.set(player.x, 0, player.z);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      group.removeFromParent();
    },
  };
}
