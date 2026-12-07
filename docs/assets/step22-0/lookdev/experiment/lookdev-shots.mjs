// 룩 실험(STEP 22-0 증거 자료): 같은 장면을 룩 A(지금)와 룩 B(Warm Broadcast 제안)로 연달아 찍는다.
// 임시 워크트리의 src/main.js 에 window.__lookdev 핸들만 더한 개발 서버(5223)가 떠 있어야 한다(lookdev.patch 참고).
// 룩 B 는 전부 이 파일의 page.evaluate 안에서 켜고 끈다. 레포의 게임 소스는 고치지 않는다.
// 사용: node lookdev-shots.mjs [장면 이름 걸러내기(정규식)]
//   환경변수: URL(기본 http://127.0.0.1:5223/index.html), OUT(기본 이 파일의 상위 폴더), MODE=a 이면 룩 A 만 찍는다.
// 한계: CSS 필터와 비네팅은 후처리 셰이더 패스의 근사치다(정지 화면 증거용). 실제 구현은 나중에 셰이더 패스로 한다.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.OUT ?? path.resolve(HERE, '..');
const URL_ = process.env.URL ?? 'http://127.0.0.1:5223/index.html';
const ONLY = process.argv[2] ? new RegExp(process.argv[2]) : null;
const ONLY_A = process.env.MODE === 'a';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
fs.mkdirSync(OUT, { recursive: true });

// ---- 룩 B 값(최종 값은 PARAMS.md 에도 적는다) ----
const P = {
  toneMapping: process.env.TONE ?? 'ACESFilmicToneMapping', // TONE=AgXToneMapping 으로 바꿔 비교할 수 있다.
  // 'ACESFilmicToneMapping' | 'AgXToneMapping'
  exposure: 1.0,
  shadowType: 'PCFShadowMap', // r187 에서 PCFSoftShadowMap 은 제거돼 PCFShadowMap 으로 대체된다. 부드러움은 light.shadow.radius 로 낸다.
  shadowRadius: 4,
  sky: { zenith: '#6FB6F2', horizon: '#FFE3B3' },
  fogColor: '#FFE3B3',
  town: {
    sunColor: '#FFD9A0',
    sunMul: 1.15,
    sunOffset: [-8, 6.5, 6], // 지금은 [-8, 14, 6]. 높이만 낮춘다.
    hemiSky: '#BFE0FF',
    hemiGround: '#8A7A5A',
  },
  gym: {
    keyColor: '#FFD9B0',
    rimColor: '#6FA8FF',
    rimIntensity: 2.0,
    red: { color: '#FF4B3E', intensity: 3, distance: 6, decay: 2, back: 1.3, height: 1.25 },
  },
  outline: { color: '#101622', thickness: 0.012, depthBias: 0.03 }, // depthBias: 껍질을 시선 방향으로 뒤로 미는 거리(m). 얼굴 굴곡 사이로 껍질이 비쳐 지저분해지는 걸 막는다.
  css: { filter: 'saturate(1.12) contrast(1.06)', vignette: 0.35 },
};

// ---- 페이지 안에서 도는 룩 B 켜기, 끄기(page.evaluate 로 보낸다) ----
function installLookdev(P) {
  const L = window.__lookdev;
  const { THREE, scene, renderer, camera, canvas, game } = L;
  const S = { on: false, saved: null, hulls: new Set(), grad: null, red: null, vig: null };
  const uOutline = { value: P.outline.thickness };
  const uBias = { value: P.outline.depthBias ?? 0 };
  const hullMat = new THREE.MeshBasicMaterial({ color: P.outline.color, side: THREE.BackSide });
  hullMat.onBeforeCompile = (sh) => {
    sh.uniforms.uOutline = uOutline;
    sh.uniforms.uBias = uBias;
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'uniform float uOutline;\nuniform float uBias;\nvoid main() {')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  transformed += normalize(normal) * uOutline;',
      )
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  mvPosition.xyz += normalize(mvPosition.xyz) * uBias;\n  gl_Position = projectionMatrix * mvPosition;',
      );
  };

  const gymSet = new Set(L.view.gymLights);
  const find = () => {
    const dirs = [];
    const hemis = [];
    scene.traverse((o) => {
      if (o.isDirectionalLight) dirs.push(o);
      if (o.isHemisphereLight) hemis.push(o);
    });
    return {
      key: L.view.key,
      rim: dirs.find((d) => gymSet.has(d) && d !== L.view.key),
      sun: dirs.find((d) => !gymSet.has(d)),
      hemiW: hemis.find((h) => !gymSet.has(h)),
    };
  };
  const where = () => {
    const inWorld = game.scene === L.SCENE_WORLD;
    const place = inWorld ? game.world.place : 'gym';
    return place === 'town' ? 'town' : place === 'home' ? 'home' : 'gym';
  };

  // 선수와 박스 NPC 의 SkinnedMesh, 머리카락에 윤곽선 껍질을 입힌다(소품과 기구는 제외). 이미 있으면 건너뛴다.
  function ensureHulls() {
    const srcs = [];
    scene.traverse((o) => {
      if (o.userData.isHull) return;
      const n = o.name ?? '';
      const isSkin = o.isSkinnedMesh && (n === 'Body' || n === 'player-clothes' || n.startsWith('person-') || n.startsWith('dog-'));
      const isHair = o.isMesh && !o.isSkinnedMesh && n === 'player-hair';
      if ((isSkin || isHair) && !S.hulls.has(o.uuid + ':' + o.geometry.uuid)) srcs.push(o);
    });
    for (const o of srcs) {
      let hull;
      if (o.isSkinnedMesh) {
        hull = new THREE.SkinnedMesh(o.geometry, hullMat);
        hull.bindMode = o.bindMode;
        hull.bind(o.skeleton, o.bindMatrix);
      } else {
        hull = new THREE.Mesh(o.geometry, hullMat);
      }
      hull.name = `${o.name}-outline`;
      hull.userData.isHull = true;
      hull.frustumCulled = false;
      hull.castShadow = false;
      hull.receiveShadow = false;
      hull.visible = S.on;
      o.add(hull);
      S.hulls.add(o.uuid + ':' + o.geometry.uuid);
      o.userData.hull = hull;
    }
  }

  function makeGradient() {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 512;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, P.sky.zenith);
    gr.addColorStop(1, P.sky.horizon);
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 512);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function refreshMaterials() {
    scene.traverse((o) => {
      const m = o.material;
      if (!m) return;
      for (const mm of Array.isArray(m) ? m : [m]) mm.needsUpdate = true;
    });
  }

  function setHud(on) {
    let st = document.getElementById('lookdev-hide');
    if (!st) {
      st = document.createElement('style');
      st.id = 'lookdev-hide';
      st.textContent = 'body > *:not(#stage):not(#lookdev-vig):not(script){display:none !important}';
      document.head.appendChild(st);
    }
    st.disabled = !on;
  }

  // 룩 B 에서 프레임마다 다시 덮는 것: 월드가 매 프레임 해 위치를 되돌리고, 빨간 림 라이트는 선수 뒤를 따라간다.
  function perFrame() {
    if (!S.on) return;
    const w = where();
    const l = find();
    if (w === 'town' && l.sun) {
      l.sun.position.set(
        l.sun.target.position.x + P.town.sunOffset[0],
        P.town.sunOffset[1],
        l.sun.target.position.z + P.town.sunOffset[2],
      );
    }
    if (S.red) {
      const ath = game.model.player?.scene;
      if (ath && w !== 'town' && w !== 'home') {
        const dx = ath.position.x - camera.position.x;
        const dz = ath.position.z - camera.position.z;
        const len = Math.hypot(dx, dz) || 1;
        S.red.position.set(
          ath.position.x + (dx / len) * P.gym.red.back,
          P.gym.red.height,
          ath.position.z + (dz / len) * P.gym.red.back,
        );
        S.red.visible = true;
      } else S.red.visible = false;
    }
  }
  const origRender = renderer.render.bind(renderer);
  renderer.render = (s, c) => {
    perFrame();
    origRender(s, c);
  };

  function on(opts = {}) {
    if (S.on) off();
    const l = find();
    const w = where();
    S.saved = {
      tm: renderer.toneMapping,
      exp: renderer.toneMappingExposure,
      shadowType: renderer.shadowMap.type,
      bg: scene.background,
      fogColor: scene.fog ? scene.fog.color.clone() : null,
      fogRef: scene.fog,
      key: { color: l.key.color.clone(), radius: l.key.shadow.radius },
      rim: { color: l.rim.color.clone(), intensity: l.rim.intensity },
      sun: l.sun
        ? {
            color: l.sun.color.clone(),
            intensity: l.sun.intensity,
            pos: l.sun.position.clone(),
            radius: l.sun.shadow.radius,
          }
        : null,
      hemiW: l.hemiW
        ? { sky: l.hemiW.color.clone(), ground: l.hemiW.groundColor.clone() }
        : null,
    };
    S.on = true;
    renderer.toneMapping = THREE[P.toneMapping];
    renderer.toneMappingExposure = P.exposure;
    renderer.shadowMap.type = THREE[P.shadowType];
    renderer.shadowMap.needsUpdate = true;
    l.key.shadow.radius = P.shadowRadius;
    if (l.sun) l.sun.shadow.radius = P.shadowRadius;
    refreshMaterials();
    if (w === 'town') {
      S.grad ??= makeGradient();
      scene.background = S.grad;
      if (scene.fog) scene.fog.color.set(P.fogColor);
      if (l.sun) {
        l.sun.color.set(P.town.sunColor);
        l.sun.intensity = S.saved.sun.intensity * P.town.sunMul;
      }
      if (l.hemiW) {
        l.hemiW.color.set(P.town.hemiSky);
        l.hemiW.groundColor.set(P.town.hemiGround);
      }
    }
    if (w === 'gym') {
      l.key.color.set(P.gym.keyColor);
      l.rim.color.set(P.gym.rimColor);
      l.rim.intensity = P.gym.rimIntensity;
      if (!S.red) {
        const r = P.gym.red;
        S.red = new THREE.PointLight(r.color, r.intensity, r.distance, r.decay);
        scene.add(S.red);
      }
      S.red.color.set(P.gym.red.color);
      S.red.intensity = P.gym.red.intensity;
      S.red.visible = true;
    }
    uOutline.value = opts.thickness ?? P.outline.thickness;
    uBias.value = opts.bias ?? P.outline.depthBias ?? 0;
    ensureHulls();
    scene.traverse((o) => {
      if (o.userData.isHull) o.visible = true;
    });
    canvas.style.filter = P.css.filter;
    if (!S.vig) {
      S.vig = document.createElement('div');
      S.vig.id = 'lookdev-vig';
      S.vig.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:5;background:radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(0,0,0,${P.css.vignette}) 100%)`;
      document.body.appendChild(S.vig);
    }
    S.vig.style.display = 'block';
  }

  function off() {
    if (!S.on || !S.saved) return;
    const sv = S.saved;
    const l = find();
    S.on = false;
    renderer.toneMapping = sv.tm;
    renderer.toneMappingExposure = sv.exp;
    renderer.shadowMap.type = sv.shadowType;
    renderer.shadowMap.needsUpdate = true;
    l.key.shadow.radius = sv.key.radius;
    l.key.color.copy(sv.key.color);
    l.rim.color.copy(sv.rim.color);
    l.rim.intensity = sv.rim.intensity;
    if (l.sun && sv.sun) {
      l.sun.color.copy(sv.sun.color);
      l.sun.intensity = sv.sun.intensity;
      l.sun.position.copy(sv.sun.pos);
      l.sun.shadow.radius = sv.sun.radius;
    }
    if (l.hemiW && sv.hemiW) {
      l.hemiW.color.copy(sv.hemiW.sky);
      l.hemiW.groundColor.copy(sv.hemiW.ground);
    }
    scene.background = sv.bg;
    if (sv.fogRef && sv.fogColor) sv.fogRef.color.copy(sv.fogColor);
    if (S.red) S.red.visible = false;
    refreshMaterials();
    scene.traverse((o) => {
      if (o.userData.isHull) o.visible = false;
    });
    canvas.style.filter = '';
    if (S.vig) S.vig.style.display = 'none';
  }

  // 그림 한 장: 월드 갱신 없이 지금 장면 그대로 그린다(A, B 가 같은 위상이 되도록)
  function render() {
    renderer.render(scene, camera);
  }

  setHud(true);
  window.__look = { on, off, render, setHud, state: S, uOutline, uBias, find, where };
}

// ---- 장면 ----
// 게임 훅(window.__wodSim)은 옛 훅이 박스(체육관) 장면으로 바꾸고, 월드 훅(goto, walk)은 월드로 바꾼다.
const gymCam = (x, y, z, tx, ty, tz, fov = 38) =>
  `(() => { const L = window.__lookdev; L.camera.fov = ${fov}; L.camera.updateProjectionMatrix(); window.__wodSim.setCamera(${x}, ${y}, ${z}, ${tx}, ${ty}, ${tz}); })()`;

const SCENES = [
  {
    id: '01-town-box-door',
    note: '동네: 박스 입구 앞 보도를 걷는 선수',
    setup: `(() => {
      const W = window.__wodSim, G = window.__lookdev.game;
      G.manual = true;
      W.goto('town', 'gym-door');
      G.world.x = 9.6; G.world.z = 7.7;
      W.walk({ right: true }, 1.4);
    })()`,
    thick: 0.022,
    bias: 0.05,
  },
  {
    id: '02-town-home-street',
    note: '동네: 집 앞 거리',
    setup: `(() => {
      const W = window.__wodSim, G = window.__lookdev.game;
      G.manual = true;
      W.goto('town', 'home-door');
      W.walk({ right: true }, 1.3);
    })()`,
    thick: 0.022,
    bias: 0.05,
  },
  {
    id: '03-box-deadlift-lockout',
    note: '박스 안: 데드리프트 락아웃, 정면에 가까운 시점',
    setup: `(() => {
      const W = window.__wodSim;
      W.setManual(true);
      W.setExercise('deadlift');
      W.setProgress(1);
    })()`,
    after: gymCam(1.1, 1.15, 3.7, 0, 0.95, 0),
  },
  {
    id: '04-box-rowing',
    note: '박스 안: 로잉 중(구동 중간)',
    setup: `(() => {
      const W = window.__wodSim;
      W.setManual(true);
      W.setExercise('rowing');
      W.patchState({ pos: 0.5 });
    })()`,
    after: gymCam(3.6, 1.2, 2.6, 0, 0.7, 0.4),
  },
  {
    id: '05-closeup-male-deadlift',
    note: '선수 클로즈업(남): 데드리프트 상단',
    setup: `(() => {
      const W = window.__wodSim;
      W.setManual(true);
      W.setExercise('deadlift');
      W.setProgress(1);
    })()`,
    after: gymCam(1.5, 1.45, 2.3, 0, 1.2, 0, 30),
  },
  {
    id: '06-closeup-female-burpee',
    note: '선수 클로즈업(여): 버피 자세',
    sex: 'female',
    setup: `(() => {
      const W = window.__wodSim;
      W.setManual(true);
      W.setExercise('burpee');
      W.patchState({ phase: 'plank', progress: 1 });
    })()`,
    after: gymCam(2.4, 1.0, 1.8, 0, 0.45, 0.2, 30),
  },
  {
    id: '07-home-overview',
    note: '집 안 전경',
    setup: `(() => {
      const W = window.__wodSim, G = window.__lookdev.game;
      G.manual = true;
      W.goto('home', 'door');
      W.walk({ up: true }, 0.5);
    })()`,
    thick: 0.016,
  },
  {
    id: '08-box-npc-and-player',
    note: '박스 안: NPC 와 선수가 같이 나오는 컷',
    setup: `(() => {
      const W = window.__wodSim, G = window.__lookdev.game;
      G.manual = true;
      W.goto('box');
      W.npcAdvance(3);
      G.world.x = 1.7; G.world.z = 0.9; G.world.yaw = 2.32;
    })()`,
    after: `(() => {
      const L = window.__lookdev;
      L.camera.position.set(4.6, 2.3, 4.0);
      L.camera.lookAt(2.3, 0.95, 0.2);
      L.camera.updateMatrixWorld();
    })()`,
    thick: 0.012,
  },
  {
    id: '09-wardrobe-preview',
    note: '옷장 화면 시안 배경: 선 자세 남자, 몸을 오른쪽으로 30도 돌린 3/4, 캐릭터는 왼쪽 1/3(UI 판이 오른쪽 520 px 을 덮는다)',
    // 선 자세는 버피의 stand 단계(progress 0)다. 이때 바벨, 플랫폼, 로잉 머신이 모두 숨는다.
    setup: `(() => {
      const W = window.__wodSim;
      W.setManual(true);
      W.setExercise('burpee');
      W.patchState({ phase: 'stand', progress: 0 });
    })()`,
    // 카메라는 낮게(눈높이 0.55 m, 올려다봄). setViewOffset 으로 시야 창을 오른쪽으로 밀어 캐릭터를 화면 왼쪽에 둔다(시점은 안 기운다).
    // 몸은 카메라 정면에서 화면 오른쪽으로 30도 돌린다. setCamera 가 포즈를 다시 계산하므로 회전은 그 뒤에 준다.
    after: `(() => {
      const L = window.__lookdev;
      const cam = L.camera;
      const px = 0, pz = 0;
      const cx = 2.6, cy = 0.55, cz = 3.0;
      cam.fov = 38;
      cam.updateProjectionMatrix();
      window.__wodSim.setCamera(cx, cy, cz, px, 0.95, pz);
      cam.setViewOffset(1280, 720, 290, 0, 1280, 720);
      const phi = Math.atan2(cx - px, cz - pz);
      const ath = L.game.model.player.scene;
      ath.rotation.y = phi + (30 * Math.PI) / 180;
      ath.updateMatrixWorld(true);
      cam.updateMatrixWorld(true);
    })()`,
    thick: 0.012,
  },
];

async function main() {
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--use-gl=angle', '--ignore-gpu-blocklist'],
  });
  const errors = [];
  const results = [];
  try {
    let currentSex = null;
    let page = null;
    const open = async (sex) => {
      if (page) await page.close();
      page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        const t = m.text();
        if (t.includes('Failed to load resource')) return;
        if (m.type() === 'error' || m.type() === 'warning')
          errors.push(`${m.type()}: ${t.slice(0, 240)}`);
      });
      await page.addInitScript((s) => {
        try {
          localStorage.setItem(
            'wod-sim.profile',
            JSON.stringify({ created: true, name: '테스트', sex: s }),
          );
          localStorage.setItem('wod-sim.settings', JSON.stringify({ v: 1, introSeen: true }));
        } catch {
          /* 저장소를 못 쓰면 기본값으로 간다 */
        }
      }, sex);
      await page.goto(URL_);
      await page.waitForFunction(() => window.__lookdev && window.__wodSim, null, {
        timeout: 30000,
      });
      await page.waitForFunction(
        () => Object.values(window.__wodSim.loaded()).every(Boolean),
        null,
        { timeout: 30000 },
      );
      await page.waitForTimeout(1500);
      await page.evaluate(installLookdev, P);
      currentSex = sex;
    };
    const frame = () =>
      page.evaluate(
        () =>
          new Promise((r) => {
            window.__look.render();
            requestAnimationFrame(() => requestAnimationFrame(r));
          }),
      );

    for (const sc of SCENES) {
      if (ONLY && !ONLY.test(sc.id)) continue;
      const sex = sc.sex ?? 'male';
      if (sex !== currentSex) await open(sex);
      await page.evaluate(() => window.__look.off());
      await page.evaluate(() => {
        const L = window.__lookdev;
        L.camera.fov = 38;
        L.camera.clearViewOffset();
        L.camera.updateProjectionMatrix();
      });
      await page.evaluate(sc.setup);
      // NPC 와 월드가 자리를 잡도록 짧게 흘려 보낸 뒤(박스 NPC 는 dt 가 0 이면 첫 자세에 머문다) 카메라를 잡고 정지 상태로 그린다
      await page.evaluate(() => {
        for (let i = 0; i < 6; i++) window.__lookdev.draw(i < 5 ? 0.3 : 0.05);
      });
      if (sc.after) await page.evaluate(sc.after);
      await page.waitForTimeout(300);
      const thick = sc.thick ?? P.outline.thickness;
      for (const mode of ONLY_A ? ['a'] : ['a', 'b']) {
        if (mode === 'a') await page.evaluate(() => window.__look.off());
        else await page.evaluate((o) => window.__look.on(o), { thickness: thick, bias: sc.bias });
        await frame();
        await page.waitForTimeout(250);
        const file = path.join(OUT, `${sc.id}-${mode}.png`);
        await page.screenshot({ path: file });
        results.push(file);
        console.log('찍음', path.basename(file));
      }
      await page.evaluate(() => window.__look.off());
    }
  } finally {
    await browser.close();
  }
  console.log(`\n${results.length}장`);
  if (errors.length) {
    console.log('콘솔 오류/경고:');
    for (const e of [...new Set(errors)]) console.log(' ', e);
  } else console.log('콘솔 오류 없음');
}

await main();
