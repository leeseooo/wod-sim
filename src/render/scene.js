import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  TextureLoader,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// 카메라 맞춤: 보는 방향은 고정하고, 서 있는 선수(머리 위 여유 포함)와 바벨 폭이
// 화면 비율에 상관없이 다 들어오는 거리로 물린다. 세로 폰은 멀어지고 가로로 넓은 화면은 그대로다.
export const FRAME = {
  target: [0, 0.95, 0.05], // 보는 점(m). 서 있는 키의 가운데쯤
  dir: [1.9, 0.45, 2.45], // 보는 점에서 카메라로 가는 방향
  height: 2.5, // 화면에 꼭 들어와야 하는 높이(m): 키 1.9 + 점프와 HUD 여유
  width: 2.6, // 화면에 꼭 들어와야 하는 폭(m): 바벨 끝과 끝
};
// 운동마다 화면에 꼭 들어와야 하는 높이가 다르다(STEP 25). 보는 점과 높이를 바꾼다.
//   월볼: 바닥부터 표적(남 3.05 m, 여 2.74 m)과 공이 가장 높이 오르는 자리(표적 위 약 0.3 m)까지.
//     표적 기둥이 선수 앞(+Z)에 서 있어서 기존 방향(앞 오른쪽)으로 보면 기둥이 선수를 가린다. 그래서 선수 왼쪽 옆에서 본다
//   스키에르그: 머리 위로 뻗은 손과 머신 윗부분(도르래 약 2.1 m)까지. 머신도 선수 앞에 서 있어 기둥과 바퀴가 몸을 가리고,
//     당기기는 앞뒤로 숙이는 동작이라 옆에서 봐야 보인다. 그래서 월볼처럼 선수 왼쪽 옆에서 본다
// 다른 운동은 기존 FRAME 그대로다.
export const FRAME_OF = {
  wallball: { ...FRAME, target: [0, 1.8, 0.35], dir: [2.5, 0.5, -0.35], height: 3.95, width: 2.2 },
  skierg: { ...FRAME, target: [0, 1.15, 0.2], dir: [2.5, 0.45, -0.45], height: 2.85, width: 2.0 },
};
export const frameFor = (ex) => FRAME_OF[ex] ?? FRAME;
// 가로로 아주 넓은 화면(폰 가로 등)은 높이가 빠듯해 가까운 아래쪽(로잉 머신 휠)이 잘린다.
// 그런 화면은 보는 점을 내려 장면을 위로 올린다. 머리 위쪽은 여유가 남는다.
export function wideDrop(aspect) {
  return Math.min(0.15, Math.max(0, (aspect - 1.9) * 0.35));
}
export function frameCamera(camera, frame = FRAME) {
  const half = Math.tan((camera.fov * Math.PI) / 360);
  const dist = Math.max(frame.height / 2 / half, frame.width / 2 / (half * camera.aspect));
  const len = Math.hypot(...frame.dir);
  const [tx, ty, tz] = frame.target;
  const y = ty - wideDrop(camera.aspect);
  camera.position.set(
    tx + (frame.dir[0] / len) * dist,
    y + (frame.dir[1] / len) * dist,
    tz + (frame.dir[2] / len) * dist,
  );
  camera.lookAt(tx, y, tz);
}

// 장면 뼈대: 어두운 바닥, 키 라이트와 림 라이트, 카메라.
export function createScene(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.localClippingEnabled = true; // 월드 건물의 단면 뚫기(재질 쪽 평면)에 쓴다

  const scene = new Scene();
  scene.background = new Color(0x0c0c0e);
  scene.fog = new Fog(0x0c0c0e, 8, 22);

  const camera = new PerspectiveCamera(38, 1, 0.1, 60);
  frameCamera(camera);

  const gymLights = []; // 박스 장면 전용 조명: 월드 장면에서는 끈다
  const hemi = new HemisphereLight(0xcfd8ff, 0x1a1410, 0.55);
  const ambient = new AmbientLight(0xffffff, 0.12);
  gymLights.push(hemi, ambient);
  scene.add(hemi, ambient);
  const key = new DirectionalLight(0xfff0dd, 2.4);
  key.position.set(3, 5, 2.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  // 피부에 물결무늬(자기 그림자)가 생기지 않게 편향을 준다
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  key.shadow.camera.left = -3;
  key.shadow.camera.right = 3;
  key.shadow.camera.top = 3;
  key.shadow.camera.bottom = -3;
  scene.add(key);
  const rim = new DirectionalLight(0x9fb8ff, 1.2);
  rim.position.set(-3, 2.5, -3);
  scene.add(rim);
  gymLights.push(key, rim);

  const floor = new Mesh(
    new PlaneGeometry(40, 40),
    new MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.92, metalness: 0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  // 바닥, 방, 플랫폼은 env 한 묶음에 둔다. 선수와 바는 y=0 에 그대로 두고
  // 플랫폼 위에 설 때는 env 를 플랫폼 두께만큼 내려서 윗면이 y=0 에 오게 한다.
  const env = new Group();
  env.add(floor);
  scene.add(env);

  // mode: 'gym' 은 고정 카메라(frameCamera), 'world' 는 월드 뷰가 카메라를 직접 움직인다.
  // frame: 박스 장면의 카메라 맞춤(frameFor(운동)). 바꾸면 resize() 로 다시 맞춘다.
  const api = {
    renderer,
    scene,
    camera,
    resize: null,
    env,
    floor,
    gymLights,
    key,
    mode: 'gym',
    frame: FRAME,
  };
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (api.mode === 'gym') frameCamera(camera, api.frame);
    camera.updateProjectionMatrix();
  }
  api.resize = resize;
  window.addEventListener('resize', resize);
  resize();

  return api;
}

const loader = new GLTFLoader();
const texLoader = new TextureLoader();

// 질감 한 장: 없는 파일이면 null(색만으로 그린다)
export async function loadTexture(url) {
  try {
    return await texLoader.loadAsync(url);
  } catch (err) {
    console.warn(`[wod-sim] 질감을 못 읽음: ${url}`, err);
    return null;
  }
}

// 없는 파일이면 null 을 돌려준다(에셋이 아직 없어도 화면은 뜬다).
export async function loadModel(url) {
  try {
    const gltf = await loader.loadAsync(url);
    gltf.scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return gltf;
  } catch (err) {
    console.warn(`[wod-sim] 모델을 못 읽음: ${url}`, err);
    return null;
  }
}
