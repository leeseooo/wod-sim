// 로잉 포즈 표. 입력은 코어(core/rowing.js)의 legs, body, arms(각 0..1)다.
// 길이는 m, 각도는 도. 머신 좌표(rowing.glb 의 Rower 안, 선수가 +Z 를 본다)로 적는다.
// 값의 근거는 docs/assets/rowing.md 의 캐치, 피니시 치수다. 화면을 보며 조정한다.
// 각도와 접촉은 pose-rowing.test.js 가 지킨다.

export const ROWING = {
  // 좌석 윗면 높이와 좌석 위치 s(Seat 원점의 z)
  seatTop: 0.38,
  seatCatch: 1.24,
  // 코어의 seatTravel(0.75)은 레일(0.50)보다 길다. 레일이 실물 한계라 legs 비율로 0.50 만 쓴다
  seatTravel: 0.5,
  // 손잡이 위치. 캐치는 플라이휠에 가장 가깝고 피니시는 가슴 아래다
  handleCatch: { y: 0.5, z: 1.85 },
  handleFinish: { y: 0.74, z: 0.95 },
  // 손잡이가 당겨 나오는 거리를 다리, 몸통, 팔이 나눠 갖는다(합 0.90 = 캐치에서 피니시까지)
  handleTravel: { legs: 0.5, body: 0.33, arms: 0.07 },
  // 발목 목표(발판 노드 원점에서 뒤로 0.15, 판 위로 발목 높이만큼 뜬 곳)
  ankle: { x: 0.14, y: 0.267, z: 1.59 },
  plateTilt: 35,
  // 선수 뼈대 길이(athlete.md): 엉덩이 관절에서 어깨까지 위로 0.485, 어깨 간격 한쪽 0.212, 팔 어깨에서 손목 0.56
  shoulderUp: 0.485,
  shoulderX: 0.212,
  armLength: 0.56,
};

// 엉덩이 관절이 좌석 위에 놓이는 높이와 앞뒤(좌석 원점 기준)
// leanDrop: 몸통이 앞으로 숙으면 골반이 굴러 엉덩이 바닥이 올라가서, 숙인 각도(도)당 이만큼 낮춘다
export const HIP = { above: 0.085, forward: 0.025, leanDrop: 0.001 };

const smooth = (t) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a + (b - a) * t;

// 키(x 오름차순)를 부드럽게 이어서 한 값을 돌려준다.
export function sampleCurve(keys, x) {
  const v = Math.min(keys[keys.length - 1][0], Math.max(keys[0][0], x));
  let i = 0;
  while (i < keys.length - 2 && v > keys[i + 1][0]) i += 1;
  const [x0, y0] = keys[i];
  const [x1, y1] = keys[i + 1];
  return mix(y0, y1, smooth((v - x0) / (x1 - x0)));
}

// 몸통 숙임(도, 양수는 앞으로): body 에 따라 캐치에서 피니시로 젖힌다
export const LEAN_KEYS = [
  [0, 28],
  [0.5, 4],
  [1, -20],
];
// 무릎이 벌어지는 정도(극 방향의 x): 캐치에서는 팔이 무릎 바깥으로 지나가도록 오히려 모은다
export const KNEE_OUT_KEYS = [
  [0, -0.1],
  [1, 0.05],
];
// 팔꿈치가 접힐 쪽(극 방향) 세 성분, arms 에 따라. 캐치는 위와 바깥(무릎 위로 지나감), 피니시는 뒤와 아래
export const ELBOW_OUT_KEYS = [
  [0, 0.5],
  [1, 0.45],
];
export const ELBOW_UP_KEYS = [
  [0, 0.8],
  [0.3, 0],
  [1, -0.5],
];
export const ELBOW_BACK_KEYS = [
  [0, -0.2],
  [1, -1],
];

// 한 시점의 목표 값. 몸이 이것을 따라간다.
export function rowingTargets({ legs = 0, body = 0, arms = 0 }) {
  const seatS = ROWING.seatCatch - ROWING.seatTravel * legs;
  const lean = sampleCurve(LEAN_KEYS, body);
  const hipY = ROWING.seatTop + HIP.above - HIP.leanDrop * Math.max(0, lean);
  const hipZ = seatS + HIP.forward;
  const T = ROWING.handleTravel;
  const handleZ = ROWING.handleCatch.z - (T.legs * legs + T.body * body + T.arms * arms);
  const handleY = ROWING.handleCatch.y + 0.06 * body + 0.18 * arms;
  return {
    seatS,
    hip: { y: hipY, z: hipZ },
    lean,
    kneeOut: sampleCurve(KNEE_OUT_KEYS, legs),
    elbowPole: {
      out: sampleCurve(ELBOW_OUT_KEYS, arms),
      up: sampleCurve(ELBOW_UP_KEYS, arms),
      back: sampleCurve(ELBOW_BACK_KEYS, arms),
    },
    handle: { y: handleY, z: handleZ },
  };
}
