// 월볼 포즈 표(STEP 25). 순수 값과 곡선만 있고 THREE 도 DOM 도 모른다.
// 길이는 m(월드 좌표: 선수는 원점에서 +Z 를 보고, 왼쪽이 +X, 위가 +Y). 각도는 도.
// 렌더(render/pose-wallball.js)가 이 표와 곡선으로 몸과 공의 자리를 만든다.
// 값은 화면을 보며 조정한다. 접촉, 깊이, 이어짐은 pose-wallball.test.js 가 지킨다.

import { smootherstep } from './curve.js';

// ---- 몸 ----
export const BODY = {
  topStraight: 0.985, // 서 있을 때 다리를 이 비율까지만 편다(완전히 펴면 무릎이 한 프레임에 확 꺾인다)
  bottomHipY: 0.37, // 가장 앉았을 때 골반 높이(기준 몸 m). 무릎보다 낮아야 한다
  bottomHipZ: -0.3, // 그때 골반의 월드 앞뒤(발목은 -0.09 쯤, 엉덩이를 뒤로 뺀다)
  bottomLean: 24, // 가장 앉았을 때 상체 숙임(도)
  toeOut: 14, // 발끝이 바깥으로(도)
  kneeOut: 0.5, // 가장 앉았을 때 무릎이 향하는 바깥 정도(발끝 방향을 따른다)
  catchDip: 0.1, // 공을 받을 때 무릎이 흡수하는 깊이(앉은 깊이 대비)
  split: { pelvis: 0.85, spine_01: 0.05, spine_02: 0.05, spine_03: 0.05 }, // 숙임 분배(합 1)
};

// ---- 공(어깨 가운데 S 와 상체 숙임을 따라가는 위치, m) ----
// 가슴에 안은 자리, 놓는 자리(머리 위, 팔이 거의 펴진다), 받는 자리(얼굴 앞)
export const HOLD_OFF = [0, -0.12, 0.33];
export const RELEASE_OFF = [0, 0.34, 0.34];
export const CATCH_OFF = [0, 0.1, 0.34];
// 공이 얼굴 앞을 지날 때 앞으로 더 내미는 양(머리와 부딪치지 않게)
export const PASS_BUMP = 0.1;
// 받는 손이 떨어지는 공을 기다리다 마지막에 내려오는 높이(m)와 구간(떨어지는 진행 비율)
export const DIP = 0.12;
export const DIP_WINDOW = 0.15;

// ---- 손바닥이 공에 닿는 방향 ----
// c: 공 가운데에서 왼손바닥 닿는 점으로 가는 방향(오른손은 x 를 뒤집는다), f: 손가락이 향하는 쪽 힌트
export const HOLD_GRIP = { c: [0.93, -0.25, -0.27], f: [0, 0.5, 0.85] }; // 양옆 아래, 조금 뒤
export const PUSH_GRIP = { c: [0.55, -0.82, -0.15], f: [0, 0.2, 1] }; // 공 밑에 받쳐 민다
export const CATCH_GRIP = { c: [0.75, -0.55, -0.3], f: [0, 0.45, 0.9] }; // 떨어지는 공을 받는다

// ---- 곡선 ----
const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smoother = smootherstep;

// 단계와 진행에서 몸이 앉은 정도(0 서기, 1 가장 앉음). 공을 받을 때는 작게 흡수했다 돌아온다.
export function depthAt(phase, progress) {
  const p = clamp01(progress);
  if (phase === 'squat') return smootherstep(p);
  if (phase === 'drive') return 1 - smootherstep(p);
  if (phase === 'catch') {
    const s = Math.sin(Math.PI * p);
    return BODY.catchDip * s * s;
  }
  return 0;
}

// 일어서며 공이 어깨 기준 가슴 자리에서 놓는 자리로 가는 정도(0..1). A+B=1 이라 끝이 1 이다. 처음 속도 0, 끝 속도 DRIVE_END.
// 단계가 바뀌는 프레임은 시간이 한 프레임 안에서 어긋나므로(코어는 남은 시간을 넘기지 않는다) 경계의 속도가 크면
// 3차 차분이 튄다. 그래서 공은 이 끝에서 천천히(약 0.6 m/s) 떠나고, 더 빠른 속도는 다음 단계(flight)에서 붙는다.
export const DRIVE_A = 2.4;
export const DRIVE_B = -1.4;
export const DRIVE_END = 2 * DRIVE_A + 3 * DRIVE_B; // 0.6
export const driveEase = (p) => {
  const x = clamp01(p);
  return DRIVE_A * x * x + DRIVE_B * x * x * x;
};

// 에르미트 3차: p0 에서 p1 로, 시작 기울기 m0, 끝 기울기 m1(진행 1 당 변위). s 는 0..1.
export function hermite(p0, p1, m0, m1, s) {
  const t = clamp01(s);
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * p0 +
    (t3 - 2 * t2 + t) * m0 +
    (-2 * t3 + 3 * t2) * p1 +
    (t3 - t2) * m1
  );
}

// 공이 오르는 비율(0..1). 시작 속도 k·거리/시간, 끝 속도 0. k 는 놓는 순간 손의 속도에 맞춘다.
export const flightFrac = (s, k) => hermite(0, 1, k, 0, s);

// 공이 떨어지는 비율(0..1). 4차 곡선: 시작 속도 0, 처음에 가속해 3/4 쯤에서 가장 빠르고,
// 끝에서는 FALL_END·거리/시간 으로 느려져 손에 닿는다(받는 손이 같이 내려가며 받는다).
export const FALL_ALPHA = 1.5;
export const FALL_END = 0.35;
export const fallFrac = (q) => {
  const x = clamp01(q);
  const gamma = FALL_END + FALL_ALPHA - 3;
  const beta = 4 - 2 * FALL_ALPHA - FALL_END;
  return FALL_ALPHA * x * x + beta * x * x * x + gamma * x * x * x * x;
};
// 앞뒤는 멈췄다 가고 끝에서 수직으로 들어온다
export const smoothFrac = (q) => hermite(0, 1, 0, 0, q);

// 받는 손이 마지막에 내려오는 높이 보정(m). q 는 떨어지는 진행. 구간 밖에서는 DIP 로 가만히 있고,
// 끝에서 0 이 되며 공과 같은 속도(아래로 FALL_END·fallDist/fallSec)로 만난다.
export function dipAt(q, fallDist) {
  const u = clamp01((q - (1 - DIP_WINDOW)) / DIP_WINDOW);
  const m1 = -FALL_END * fallDist * DIP_WINDOW; // u 당 변위
  return hermite(DIP, 0, 0, Math.max(m1, -3 * DIP), u);
}
