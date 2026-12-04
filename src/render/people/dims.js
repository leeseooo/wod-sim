// 동작 함수(poses.js, poses-box.js)가 쓰는 치수와 보간 도우미. THREE 를 쓰지 않는 순수 계산이다.
// 좌표: +Y 위, +Z 앞(정면), +X 는 캐릭터의 왼쪽(선수 모델과 같다). 원점은 두 발 가운데 바닥이다.
//
// 실제 NPC 몸은 GLB 뼈에서 치수를 잰다(glb-person.js 의 rigDims). poseDims 는 키만 알 때 쓰는 비례 추정이라
// 동작 함수 시험이 THREE 와 GLB 없이 돌 수 있게 해 준다.

export const BASE_POSTURE = {
  lean: 0,
  headPitch: 0,
  headTilt: 0,
  armOut: 6,
  legSpread: 0,
  shoulderRoll: 0,
};

export const clamp01 = (t) => Math.min(1, Math.max(0, t));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth01 = (t) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

// 동작 함수가 읽는 값: H(키), posture, hipY(엉덩이 관절 높이), ankleY, thigh, shin, legLen(엉덩이에서 발목까지),
// ballLen(발목에서 앞꿈치까지 앞쪽 거리), ballDrop(발목이 앞꿈치보다 높은 만큼)
export function poseDims(spec) {
  const H = spec.height;
  const posture = { ...BASE_POSTURE, ...spec.posture };
  const hipY = 0.52 * H;
  const ankleY = 0.04 * H;
  const legLen = hipY - ankleY;
  const thigh = legLen * 0.505;
  return {
    H,
    posture,
    hipY,
    ankleY,
    thigh,
    shin: legLen - thigh,
    legLen,
    ballLen: 0.085 * H,
    ballDrop: 0.034 * H,
  };
}
