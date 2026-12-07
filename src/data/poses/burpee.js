// 버피 포즈 표. 단계(phase)마다 progress 0에서 1까지의 키프레임 목록이다.
// 길이는 m(월드 좌표, 선수는 +Z 를 보고 왼쪽이 +X, 서 있을 때 발목 쪽이 원점), 각도는 도.
//
// 몸 전체
//   hipY, hipZ   골반 뼈의 월드 높이와 앞뒤 위치(서 있을 때 0.955, -0.043)
//   pitch        골반이 앞으로 숙은 각도(몸통과 다리 뼈대 전체가 같이 눕는다). 90 이면 수평
//   spine        척추 세 마디가 더 숙이는 합계 각도(음수는 젖힘)
//   neck         목이 더 숙이는 각도(음수는 고개를 든다)
// 손(손목 뼈의 월드 좌표)
//   handX        몸 중심에서 좌우 간격(왼손 +, 오른손 -)
//   handY, handZ 손목 높이와 앞뒤
//   handFlat     0 이면 자연스러운 손, 1 이면 손바닥을 바닥에 평평하게(손가락은 앞)
//   elbowOut, elbowUp, elbowBack  팔꿈치가 향할 방향(세 값의 비율만 쓴다)
//   handClap     0 이면 자연스러운 손, 1 이면 손가락이 위, 손바닥이 서로 마주 본다(박수)
//   curl         손가락 말기 각도
// 발(발볼 뼈의 월드 좌표)
//   ballY, ballZ 발볼 높이(바닥에서 0.02)와 앞뒤
//   toe          발끝을 아래로 꺾은 각도(발볼은 반대로 펴서 발가락은 바닥에 눕는다)
//   kneeOut, kneeUp, kneeFwd  무릎이 향할 방향
// 값은 화면을 보며 조정한다. 각도, 높이, 이어짐은 pose-burpee.test.js 가 지킨다.

import { sampleKeysEased, smootherstep } from './curve.js';

// 서 있기
export const STAND = {
  hipY: 0.955,
  hipZ: -0.043,
  pitch: 0,
  spine: 0,
  neck: 0,
  handX: 0.26,
  handY: 0.9,
  handZ: 0.0,
  handFlat: 0,
  handClap: 0,
  elbowOut: 0.3,
  elbowUp: 0,
  elbowBack: 0.5,
  curl: 18,
  ballY: 0.02,
  ballZ: 0.055,
  toe: 0,
  kneeOut: 0.1,
  kneeUp: 0,
  kneeFwd: 1,
};

const FLOOR = { handY: 0.045, handFlat: 1, curl: 0, ballY: 0.02 };

// 쪼그려 손 짚기(발 옆 바닥에 손을 짚은 자세). squat 끝, tuck 끝, jump 시작이 이 자세다.
export const SQUAT = {
  ...STAND,
  ...FLOOR,
  hipY: 0.44,
  hipZ: -0.2,
  pitch: 80,
  spine: 8,
  neck: -40,
  handX: 0.22,
  handZ: 0.3,
  toe: 15,
  elbowOut: 0.6,
  elbowUp: 0.2,
  elbowBack: 0.5,
  kneeOut: 0.5,
  kneeUp: 0.3,
  kneeFwd: 1,
};

// 플랭크(팔을 펴고 몸이 일직선, 발끝으로 선다)
export const PLANK = {
  ...SQUAT,
  hipY: 0.425,
  hipZ: -0.185,
  pitch: 72,
  spine: 0,
  neck: -30,
  elbowOut: 0.4,
  elbowUp: 0,
  elbowBack: 1,
  ballZ: -1.0,
  toe: 60,
  kneeOut: 0.1,
  kneeUp: -1,
  kneeFwd: 0,
};

// 가슴이 바닥 가까이 내려간 자세(발과 손은 그대로)
// hipZ 는 STEP 26-1 까지 -0.14 였다. 그러면 기준 몸(남)은 엉덩이에서 발목 목표까지가 다리 길이의 1.0049 배라
// 가슴 내리기 0.72 부터 IK 가 다리를 끝까지 펴고 멈췄고, 그 순간 무릎이 한 프레임에 1 cm 튀었다(STEP 27).
// 발끝을 축으로 몸이 돌면 엉덩이와 발 사이는 플랭크 때(0.994)와 거의 같아야 한다. -0.15 면 0.9937 이다.
export const CHEST = {
  ...PLANK,
  hipY: 0.2,
  hipZ: -0.15,
  pitch: 86.5,
  spine: -4,
  neck: -35,
  elbowOut: 0.6,
  elbowUp: 0.3,
  elbowBack: 1,
};

// 점프 위로 뛰어 박수를 칠 때(꼭대기). 발이 바닥에서 뜬다.
export const APEX = {
  ...STAND,
  hipY: 1.2,
  hipZ: -0.043,
  pitch: 0,
  spine: -4,
  neck: -8,
  handX: 0.09,
  handY: 2.3,
  handZ: 0.0,
  handClap: 1,
  elbowOut: 0.1,
  elbowUp: 0,
  elbowBack: 0.3,
  curl: 0,
  ballY: 0.3,
  toe: 35,
  kneeOut: 0.2,
  kneeFwd: 1,
};

// 단계 사이에서 한 번 거치는 자세들(중간 키)

// 두 자세 사이의 중간 값(t=0 이면 a, 1 이면 b). 중간 키는 이 값에서 모양만 덧칠한다.
const mix = (a, b, t) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + (b[k] - a[k]) * t]));
// 단계 진행 p 에서 두 자세 사이의 값(곡선이 지나는 자리). 가운데 키를 이 자리에 두면 모양만 덧칠된다.
const along = (a, b, p) => mix(a, b, smootherstep(p));

// 쪼그려 앉는 중간(서기와 쪼그림의 한가운데): 손이 몸보다 먼저 내려가면 팔이 끝까지 뻗어 손이 멈췄다가
// 닿는 거리 안으로 돌아오는 순간 팔꿈치가 훅 꺾인다. 손을 조금 높게 두어 팔이 끝까지 펴지지 않게 한다.
const SQUAT_MID = { ...along(STAND, SQUAT, 0.5), handY: 0.55, handZ: 0.15 };

// 뒤로 뻗는 중간(plank 의 한가운데): 손은 바닥에 둔 채 엉덩이를 들고, 발이 바닥에서 떠서 곧게 뒤로 날아간다.
// 발의 앞뒤(ballZ)는 두 끝의 가운데 값을 그대로 쓴다. 발이 단계 전체를 써서 가야 프레임마다 튀지 않는다.
const KICK_MID = {
  ...mix(SQUAT, PLANK, 0.5),
  hipY: 0.4331,
  hipZ: -0.1813,
  pitch: 76.407,
  spine: 6.304,
  neck: -36.835,
  ballY: 0.0276,
  ballZ: -0.4462,
  toe: 54.736,
  kneeOut: 0.8421,
  kneeUp: -0.5404,
  kneeFwd: 1.0694,
};

// 발을 당기는 중간(tuck 의 한가운데): 엉덩이를 들어 올려(접는 대신 들어 올린다) 발이 손 쪽으로 온다. 손은 바닥에 붙은 채다.
const TUCK_MID = {
  ...mix(PLANK, SQUAT, 0.5),
  hipY: 0.4537,
  hipZ: -0.1431,
  pitch: 81.818,
  spine: -1.902,
  neck: -35.59,
  ballY: 0.0205,
  ballZ: -0.4327,
  toe: 55.141,
  kneeOut: 1.0732,
  kneeUp: -1.127,
  kneeFwd: 1.3445,
};

// 점프 시작: 손을 떼고 몸을 세우며 발바닥은 평평하게 바닥을 민다.
// 팔꿈치는 옆으로 벌려 둔다(뒤나 아래로 두면 손이 올라오며 팔꿈치가 프레임 하나에 뒤집힌다).
const LAUNCH = {
  ...STAND,
  hipY: 0.72,
  hipZ: -0.2,
  pitch: 30,
  spine: 8,
  neck: -12,
  handX: 0.26,
  handY: 0.6,
  handZ: 0.35,
  elbowOut: 1,
  elbowUp: 0,
  elbowBack: 0.3,
  curl: 10,
  kneeOut: 0.3,
};

// 올라가는 중간: 팔을 휘둘러 올리고 발끝이 막 떠난다
const RISE = {
  ...APEX,
  hipY: 1.12,
  hipZ: -0.06,
  pitch: 4,
  spine: 0,
  neck: -4,
  handX: 0.2,
  handY: 1.9,
  handZ: 0.25,
  handClap: 0.6,
  elbowOut: 1,
  elbowUp: 0,
  elbowBack: 0.3,
  curl: 5,
  ballY: 0.12,
  toe: 45,
};

// 착지 충격을 받는 자세: 무릎을 굽히고 몸을 숙인다. 팔은 몸보다 늦게 어깨 높이 앞옆까지 내려와 있고(어깨에 바짝 붙으면 팔꿈치가 뒤집힌다), 선 자세에서 마저 내린다.
const ABSORB = {
  ...STAND,
  hipY: 0.8049,
  hipZ: -0.1576,
  pitch: 20.359,
  spine: -0.754,
  neck: -12.381,
  kneeOut: 0.6096,
  kneeUp: -0.1413,
  kneeFwd: 1.0716,
  handX: 0.4271,
  handY: 1.465,
  handZ: 0.1134,
  elbowOut: 0.5739,
  elbowUp: -0.0055,
  elbowBack: 0.9814,
  curl: 14.463,
};

// 단계마다 키프레임. 단계 끝 값이 다음 단계 첫 값과 같아야 포즈가 튀지 않는다.
export const BURPEE_KEYS = {
  stand: [{ p: 0, ...STAND }],
  squat: [
    { p: 0, ...STAND },
    { p: 0.5, ...SQUAT_MID },
    { p: 1, ...SQUAT },
  ],
  plank: [
    { p: 0, ...SQUAT },
    // 발이 바닥을 떠나자마자 발끝이 먼저 뻗는다(발목이 꺾이는 한도를 지키려고)
    { p: 0.3, ...along(SQUAT, PLANK, 0.3), hipY: 0.4612, hipZ: -0.2098, pitch: 79.186, spine: 5.805, neck: -37.779, ballY: 0.0202, ballZ: -0.1588, toe: 35.68, kneeOut: 0.4348, kneeUp: 0.1279, kneeFwd: 0.7684 },
    { p: 0.5, ...KICK_MID },
    { p: 1, ...PLANK },
  ],
  chest: [
    { p: 0, ...PLANK },
    { p: 1, ...CHEST },
  ],
  // 가슴이 닿은 자세에서 시작한다. 덜 내려가서 뗀 경우는 시작을 chestDepth 로 이어 붙인다.
  push: [
    { p: 0, ...CHEST },
    { p: 1, ...PLANK },
  ],
  // noRep 뒤 점프 없이 일어서는 단계. squat 을 거꾸로 쓴다(p=1 은 쪼그림, p=0 은 서 있기).
  rise: [
    { p: 0, ...STAND },
    { p: 0.5, ...SQUAT_MID },
    { p: 1, ...SQUAT },
  ],
  tuck: [
    { p: 0, ...PLANK },
    { p: 0.5, ...TUCK_MID },
    // 발이 바닥에 내려앉기 전까지 발끝은 뻗은 채 따라온다(plank 의 거울)
    { p: 0.7, ...along(PLANK, SQUAT, 0.7), hipY: 0.4763, hipZ: -0.1967, pitch: 80.978, spine: 4.316, neck: -36.56, ballY: 0.0303, ballZ: -0.1722, toe: 39.626, kneeOut: 0.3713, kneeUp: 0.0427, kneeFwd: 0.6922 },
    { p: 1, ...SQUAT },
  ],
  jump: [
    { p: 0, ...SQUAT },
    // 두 키의 몸과 팔 값은 실제 뼈대로 3차 차분을 재며 맞춘 값이다(LAUNCH, RISE 에서 곧은 길을 따라 덧칠한 모양)
    { p: 0.3, ...LAUNCH, hipY: 0.5688, hipZ: -0.1834, pitch: 59.9905, spine: 8.1723, neck: -22.8539, ballY: 0.0655, ballZ: 0.0461, toe: 9.436, kneeOut: 0.725, kneeUp: -0.1799, kneeFwd: 1.1466, handX: 0.26, handY: 0.503, handZ: 0.3324, elbowOut: 1.0323, elbowUp: -0.0161, elbowBack: 0.3189, curl: 14.0737 },
    { p: 0.65, ...RISE, hipY: 1.0323, hipZ: -0.0771, pitch: 7.0316, spine: -4.7321, neck: -8.548, ballY: 0.2073, ballZ: -0.0449, toe: 39.3266, kneeOut: 0.4826, kneeUp: 0.12, kneeFwd: 0.9913, handX: 0.1833, handY: 1.8968, handZ: 0.1659, elbowOut: 0.9765, elbowUp: 0.1076, elbowBack: 0.0195, curl: 7.9829 },
    { p: 1, ...APEX },
  ],
  // 내려오는 중(landing). p=1 은 꼭대기, p=0 은 서 있기다.
  land: [
    { p: 0, ...STAND },
    { p: 0.45, ...ABSORB },
    { p: 1, ...APEX },
  ],
};

// 키프레임 사이를 curve.js 의 곡선으로 이어서 한 시점의 값을 돌려준다(단계 하나 안에서만 쓴다).
// 단계의 처음과 끝에서는 속도와 가속이 0 이고, 가운데 키에서는 멈추지 않고 지나간다.
export function sampleBurpeeKeys(keys, p) {
  const x = Math.min(1, Math.max(0, p));
  if (keys.length === 1) return { ...keys[0], p: x };
  return sampleKeysEased(keys, x);
}

// 쪼그리기와 플랭크는 둘 다 저절로 넘어가는 단계라 한 동작으로 잇는다(STEP 27).
// 두 단계를 한 시간 축 tau(쪼그리기 0..1, 플랭크 1..2)에 놓고, 플랭크 동작(발 뒤로 뻗기)을 쪼그리기가
// KICK_OVERLAP 만큼 남았을 때부터 시작해 tau 2 에 끝낸다. 두 동작은 쪼그린 자세(SQUAT)에서 갈라지는 차이를 더해 겹친다.
// 플랭크 동작이 0.25 초에서 0.31 초로 길어져 발이 날아가는 동안의 프레임 사이 가속 변화가 한도(0.03 m) 아래로 내려간다.
// 쪼그리기 끝(tau 1)에서 발은 아직 거의 그대로다(플랭크 동작의 6% 쯤). 손이 바닥에 닿는 것과 발이 뒤로 가기 시작하는 것이 겹친다.
// 코어는 쪼그리기를 끝낸 걸음의 남은 몫을 버리고 플랭크를 0 부터 세므로, 그 몫(state.lead)을 tau 에 더해 걸음 간격을 고르게 한다.
export const KICK_OVERLAP = 0.25;

function squatPlankPose(keys, tau) {
  const squat = sampleBurpeeKeys(keys.squat, Math.min(1, tau));
  const kick = sampleBurpeeKeys(keys.plank, (tau - (1 - KICK_OVERLAP)) / (1 + KICK_OVERLAP));
  const base = keys.plank[0];
  const out = {};
  for (const k of Object.keys(squat)) out[k] = k === 'p' ? squat.p : squat[k] + kick[k] - base[k];
  return out;
}

// 버피 상태 하나에 맞는 포즈 값. 뼈를 모른다(시험하기 쉽게 render 와 나눴다).
// state: { phase, progress, landing, chestDepth, lead }
export function burpeePoseAt(state, keys = BURPEE_KEYS) {
  const p = state.progress ?? 0;
  const phase = state.phase in keys ? state.phase : 'stand';
  const x = Math.min(1, Math.max(0, p));
  if (phase === 'squat') return { ...squatPlankPose(keys, x), p: x };
  if (phase === 'plank') {
    const lead = Number.isFinite(state.lead) ? Math.max(0, state.lead) : 0;
    return { ...squatPlankPose(keys, 1 + x + lead), p: x };
  }
  if (phase === 'jump' && state.landing) return sampleBurpeeKeys(keys.land, p);
  if (phase !== 'push') return sampleBurpeeKeys(keys[phase], p);
  // 밀어 올림: 뗀 순간의 깊이(chestDepth)에서 시작해 끝(플랭크)으로 이어 간다
  const base = sampleBurpeeKeys(keys.push, p);
  const start = sampleBurpeeKeys(keys.chest, state.chestDepth ?? 1);
  const w = 1 - smootherstep(p);
  const out = { p: base.p };
  for (const k of Object.keys(base)) {
    if (k === 'p') continue;
    out[k] = base[k] + (start[k] - keys.push[0][k]) * w;
  }
  return out;
}
