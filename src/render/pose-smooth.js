// 포즈에 넣는 값(progress 등)을 부드럽게 따라가게 하는 도구. 순수 함수라서 THREE 도 DOM 도 쓰지 않는다.
//
// 코어는 속도가 계단처럼 바뀌는 곳이 있다. 데드리프트는 락아웃에서 초당 0.9 로 가다 갑자기 0 이 되고,
// 내림은 0 에서 바로 1.25 로 출발한다. 그대로 그리면 그 한 프레임에 머리와 팔이 3~5cm 튄다.
// 그리는 쪽에서만 목표를 임계 감쇠(스프링)로 따라가게 하면 속도가 서서히 붙고 서서히 멈춘다.
// 코어의 판정과 수치는 건드리지 않는다. 대신 그림이 코어보다 smoothTime 만큼 늦는다.

export const SMOOTH_TIME = 0.09; // 초. 클수록 부드럽지만 코어보다 늦게 따라온다. 0.07 에서는 여자 데드리프트의 머리 튐이 기준 0.03 을 넘어서 0.09 로 키웠다(STEP 22)

export function createFollower() {
  return { x: 0, v: 0, t: null };
}

// 지금 값으로 바로 맞춘다(개발 훅이 progress 를 직접 지정할 때, 새 판이 시작할 때)
export function snapFollower(f, value = f.x) {
  f.x = value;
  f.v = 0;
  f.t = null;
}

// target 을 향해 t(초, 시계 값)까지 따라간다. 돌려주는 값이 지금 그릴 값이다.
// 시계가 멈췄으면(일시정지) 그대로 두고, 거꾸로 갔거나 처음이면(새 판) 바로 맞춘다.
// target 과 snapAbove 이상 벌어져 있으면 텔레포트로 보고 바로 맞춘다.
export function followTo(f, target, t, { smoothTime = SMOOTH_TIME, snapAbove = 0.4 } = {}) {
  if (f.t === null || t < f.t || Math.abs(target - f.x) > snapAbove) {
    f.x = target;
    f.v = 0;
    f.t = t;
    return f.x;
  }
  const dt = t - f.t;
  f.t = t;
  if (!(dt > 0)) return f.x;
  // Game Programming Gems 4 의 SmoothDamp(최대 속도 제한 없음). dt 가 커도 터지지 않는다.
  const omega = 2 / smoothTime;
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = f.x - target;
  const temp = (f.v + omega * change) * dt;
  f.v = (f.v - omega * temp) * decay;
  f.x = target + (change + temp) * decay;
  return f.x;
}
