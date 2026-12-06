// 스키에르그 포즈 표. 입력은 코어(core/ski.js)의 arms, hinge, knees(각 0..1)다.
// 길이는 m, 각도는 도. 월드 좌표로 적는다(선수는 원점에서 +Z 를 본다, 머신이 앞 +Z 에 선다).
// 값의 근거는 skierg.glb 의 손 자리(build_skierg.py 의 REACH_UP, REACH_LOW)와 실제 스키에르그 기술이다.
// 각도와 접촉은 pose-ski.test.js 가 지킨다.

// 머신 치수(skierg.glb, 루트 SkiErg 안의 로컬 좌표). 줄이 도르래에서 나오는 점과 손잡이 줄 거는 점
export const MACHINE = {
  exitL: [0.14, 2.089, -0.15], // Cable_L 노드 원점(줄이 시작하는 곳). 오른쪽은 x 부호만 반대
  attY: 0.113, // 손잡이 원점(손바닥 가운데)에서 손잡이 로컬 +Y 로 줄 거는 점까지(m)
  flywheelRadPerM: 8, // 플라이휠이 거리 1 m 당 도는 각도(rad). 보기 좋게 정한 값이다
};

// 손 치수(m): 손목에서 주먹 가운데까지 아래팔 방향 fist, 손바닥 쪽으로 palm
export const GRIP = { fist: 0.075, palm: 0.03 };

export const SKI = {
  // 몸통 숙임(도): hinge 0 에서 1 까지. 캐치는 곧게 서서 아주 조금 젖힌다
  lean: [-2, 52],
  // 무릎 굽힘(도, 0 이면 곧게): knees 0 에서 1 까지. 캐치에서도 살짝 굽어 있다
  kneeFlex: [10, 34],
  // 엉덩이가 발목 위에서 뒤로 빠지는 거리(m): hinge 0 에서 1 까지
  hipBack: [-0.07, 0.13],
  // 고개: 숙인 몸통의 이 비율만큼 목을 들어 시선을 앞 아래로 둔다
  neckShare: 0.55,
  // 손(쥐는 점)이 지나는 월드 길: 손잡이가 당겨진 비율 u(= handleM / travel)의 함수다.
  // 높이는 u 에 비례해 캐치 높이에서 피니시 높이로 내려오고(낙차가 코어의 handleM 과 같다), 앞뒤(z)와 높이, 좌우의 덧셈 곡선은
  // 몇 군데 값을 Catmull-Rom 으로 매끄럽게 이은 것이다. 캐치는 도르래 아래, 피니시는 엉덩이 옆이다.
  // 값은 가장 빠른 S 박자(드라이브 1.25배)에서도 팔꿈치와 손의 3차 차분이 낮도록(0.016 m 안) 다듬었다:
  // 팔 길이 밖은 IK 가 부드럽게 눌러 닿는 데까지만 간다.
  travel: 1.17,
  handY: [1.95, 0.8],
  handZ: [0.36, 0.396, 0.415, 0.378, 0.243, -0.09],
  // 높이와 좌우에 더하는 곡선(키 간격은 handZ 와 같고 양 끝은 0). 높이는 곧게 내려오는 선 위에, 좌우는 곧게 넓어지는 선 위에 얹는다
  handYAdd: [0, -0.028, -0.04, -0.043, 0.002, 0],
  handXAdd: [0, 0.009, 0.014, 0.006, 0.002, 0],
  // 팔꿈치가 접힐 쪽(극 방향): 아래와 뒤, 바깥
  elbowPole: [0.712, -0.656, -0.394],
  // 손 간격(쥐는 점의 x): 캐치는 줄 나오는 곳(0.14)에 맞추고 피니시는 허벅지 바깥(rig.gripX - 0.03)으로 벌린다
  handXCatch: 0.14,
  handXFinishInset: 0.03,
  // 발끝이 바깥으로(도)
  toeOut: 8,
};

const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
const pair = ([a, b], t) => mix(a, b, clamp01(t));

// 값들을 같은 간격 u 에 놓고 Catmull-Rom 곡선으로 잇는다(양 끝은 끝값을 되풀이한다)
export function catmull(values, t) {
  const n = values.length - 1;
  const x = clamp01(t) * n;
  const i = Math.min(n - 1, Math.floor(x));
  const f = x - i;
  const p0 = values[Math.max(0, i - 1)];
  const p1 = values[i];
  const p2 = values[i + 1];
  const p3 = values[Math.min(n, i + 2)];
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * f +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f +
      (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f)
  );
}

// 코어 상태에서 포즈 목표를 만든다. 같은 상태면 같은 값이 나온다.
export function skiTargets(state) {
  const hinge = clamp01(state.hinge);
  const knees = clamp01(state.knees);
  const u = clamp01((state.handleM ?? 0) / SKI.travel);
  return {
    u,
    lean: pair(SKI.lean, hinge),
    kneeFlex: pair(SKI.kneeFlex, knees),
    hipBack: pair(SKI.hipBack, hinge),
    gripY: pair(SKI.handY, u) + catmull(SKI.handYAdd, u),
    gripXAdd: catmull(SKI.handXAdd, u),
    gripZ: catmull(SKI.handZ, u),
  };
}
