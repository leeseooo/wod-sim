import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// 장면 뼈대: 어두운 바닥, 키 라이트와 림 라이트, 카메라.
export function createScene(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;

  const scene = new Scene();
  scene.background = new Color(0x0c0c0e);
  scene.fog = new Fog(0x0c0c0e, 8, 22);

  const camera = new PerspectiveCamera(38, 1, 0.1, 60);
  camera.position.set(1.9, 1.1, 2.5);
  camera.lookAt(0, 0.65, 0.05);

  scene.add(new HemisphereLight(0xcfd8ff, 0x1a1410, 0.55));
  scene.add(new AmbientLight(0xffffff, 0.12));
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

  const floor = new Mesh(
    new PlaneGeometry(40, 40),
    new MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.92, metalness: 0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  return { renderer, scene, camera, resize };
}

const loader = new GLTFLoader();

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
