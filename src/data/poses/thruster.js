import { sampleKeys } from './curve.js';

// 스러스터 포즈 표(STEP 25). 순수 데이터와 함수라서 THREE 도 DOM 도 쓰지 않는다.
// 입력은 core/thruster.js 가 정하는 두 값이다: squat(0 서 있음, 1 가장 깊이 앉음)와 press(0 바가 어깨, 1 머리 위).
// 길이는 m, 각도는 도. 길이 값은 기준 몸(남성)이다. 다리가 짧은 몸은 pose-thruster.js 가 hipScale 로 줄인다.

// 앉는 자세. 앞으로 숙이는 상체(lean)는 프런트 스쿼트라서 곧게 세운다(22도).
// hipDrop 은 서 있을 때보다 골반이 내려간 높이, hipBack 은 골반이 뒤로 빠진 거리다.
// 바닥(squat 1)에서 골반이 무릎보다 낮고(허벅지가 수평 아래), 무릎은 발끝을 조금만 넘고, 바는 발 가운데 위에 있다.
// 표의 hipDrop 은 서 있을 때(squat 0) 0 이다. squatPoseAt 이 서 있는 무릎의 여유(STAND_SLACK)를 더해 돌려준다.
// prettier-ignore
export const SQUAT_KEYS = [
  { p: 0, hipDrop: 0, hipBack: 0, lean: 0, kneeOut: 0.1 },
  { p: 0.25, hipDrop: 0.13, hipBack: 0.07, lean: 6, kneeOut: 0.2 },
  { p: 0.5, hipDrop: 0.27, hipBack: 0.16, lean: 13, kneeOut: 0.28 },
  { p: 0.75, hipDrop: 0.41, hipBack: 0.22, lean: 19, kneeOut: 0.32 },
  { p: 1, hipDrop: 0.53, hipBack: 0.26, lean: 22, kneeOut: 0.34 },
];

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

// 서 있을 때는 다리가 끝까지 펴져 있어서 골반이 1mm 내려가도 무릎이 몇 cm 꺾인다(펴진 다리에서 꺾임은 내린 깊이의 제곱근에 비례한다).
// 그래서 앉기 처음 DROP_EASE 구간은 내려가는 깊이를 서서히 키워, 무릎이 한 프레임에 튀지 않게 한다.
export const DROP_EASE = 0.2;
// 서 있어도 무릎은 아주 조금 굽어 있다(m). 골반 높이를 다리가 닿는 끝에 맞추면 앉기 시작에서 무릎 방향이 한 번에 돌아간다.
export const STAND_SLACK = 0.008;

export function squatPoseAt(squat) {
  const k = sampleKeys(SQUAT_KEYS, squat);
  k.hipDrop = STAND_SLACK + k.hipDrop * smooth(squat / DROP_EASE);
  return k;
}

// 손과 바. 바 가운데에서 손목까지의 월드 벡터(y 위, z 앞)다.
// 랙: 바는 어깨 앞에 얹혀 있고 손목은 바 아래 뒤쪽이다(손목이 뒤로 젖혀져 손바닥이 바를 받친다).
// 머리 위: 팔이 곧게 서서 손목이 바 바로 아래다(손은 팔 방향으로 이어져 바를 받친다).
// 팔이 서는 만큼(press) 두 값 사이를 이어서, 바에서 손이 떨어지지 않는다. 손 간격(x)은 어느 때나 같다(rig.gripX).
export const RACK_GRIP = { y: -0.09, z: -0.06 };
export const OVER_GRIP = { y: -0.074, z: 0 };

export function gripOffset(press) {
  const w = smooth(press);
  return {
    y: RACK_GRIP.y + (OVER_GRIP.y - RACK_GRIP.y) * w,
    z: RACK_GRIP.z + (OVER_GRIP.z - RACK_GRIP.z) * w,
  };
}

// 랙에서 바가 쇄골(두 쇄골 가운데)에서 떨어진 거리: 몸통 기준으로 위(음수는 아래)와 앞(m)
export const RACK_BAR = { up: -0.025, fwd: 0.055 };
// 락아웃에서 바가 어깨 바로 위에서 앞뒤로 어긋난 거리(m, 앞이 +)
export const OVER_FWD = 0.0;
// 어깨에서 손목까지가 팔 길이에 이만큼 못 미치게 둔다(곧게 펴되 IK 가 팔꿈치를 꺾을 틈). 팔꿈치 굽힘 약 6도.
export const OVER_REACH = 0.9985;

// 바가 얼굴 앞을 지날 때 머리(Head 뼈)에서 앞으로 띄우는 거리(m). 얼굴 앞은 Head 뼈보다 0.1 m 앞이고 머리 꼭대기는 0.21 m 위다.
export const FACE_CLEAR = 0.17;
// 이 높이 구간(Head 뼈 기준, m)에서만 얼굴 앞을 지킨다: 턱 아래에서 서서히 켜지고, 머리 꼭대기를 넘어 락아웃 높이까지 천천히 꺼진다.
// (좁게 끄면 내릴 때 바가 한두 프레임에 얼굴 앞으로 튄다)
export const FACE_GATE = { inLo: -0.13, inHi: -0.05, outLo: 0.2, outHi: 0.42 };
// 바가 올라오는 동안 고개를 뒤로 젖히는 구간(press)과 각도(도)
export const HEAD_BACK_SPAN = 0.8;
export const HEAD_BACK = 8;

// 팔꿈치 방향(극점 벡터, 월드 기준 바깥 out, 위 up, 앞 fwd): 랙에서는 앞과 위, 바가 얼굴을 지날 때는 바깥,
// 그 뒤 밀 때는 아래와 앞, 머리 위에서는 앞(거의 펴져 있어 영향이 작다).
// 바가 오를 때 어깨에서 손목으로 가는 축이 앞을 향해서, 극점이 앞을 향하면 팔꿈치가 순식간에 뒤집힌다.
// 그래서 위에서 아래로 갈 때는 반드시 바깥을 거치게(축에 수직인 성분이 0 이 되지 않게) 키를 잡는다.
// prettier-ignore
export const ELBOW_KEYS = [
  { p: 0, out: 0.25, up: 0.77, fwd: 0.64 },
  { p: 0.16, out: 0.6, up: 0.45, fwd: 0.3 },
  { p: 0.34, out: 0.8, up: 0.0, fwd: 0.2 },
  { p: 0.52, out: 0.6, up: -0.5, fwd: 0.5 },
  { p: 0.7, out: 0.35, up: -0.5, fwd: 0.87 },
  { p: 0.86, out: 0.35, up: -0.57, fwd: 0.82 },
  { p: 1, out: 0.2, up: 0, fwd: 1 },
];
export const elbowAt = (press) => sampleKeys(ELBOW_KEYS, press);

// 무게감: strain(0..1)에 곱한다
export const TREMBLE_HZ = 17;
export const TREMBLE_M = 0.004; // m, 엉덩이 떨림(앉았을 때만: 펴진 다리에서는 1mm 가 무릎 몇 cm 가 된다)
export const TREMBLE_HIP_FROM = 0.35; // squat 이 이 값에 이르면 엉덩이 떨림이 다 켜진다
export const TREMBLE_BAR_M = 0.003; // m, 바와 어깨 떨림
export const NECK_DROP = 5; // 도, 무거울 때 고개가 살짝 숙는 각도

// 힘든 정도: 무게(0~1)에 앉아 있거나 밀고 있는 정도를 곱한 값
export function thrusterStrain(squat, press, loadRel) {
  const hold = Math.max(0.6 * smooth(squat), smooth(press / 0.3));
  return Math.pow(Math.min(1, Math.max(0, loadRel ?? 0)), 1.4) * hold;
}
