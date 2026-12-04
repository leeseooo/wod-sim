// 시계 규칙: 코어는 dt 만 받는다. 실제 경과 시간을 잘게 나눠도 합은 그대로여야 한다.
// 탭이 가려져도, 프레임이 밀려도 기록에 이득이나 손해가 없게 하는 바탕이다.

export const MAX_STEP = 1 / 60;

// dt 를 maxStep 이하 조각으로 나눈다. 조각의 합은 dt 와 같다.
export function splitDt(dt, maxStep = MAX_STEP) {
  if (!(dt > 0)) return [];
  const n = Math.ceil(dt / maxStep - 1e-9);
  const out = new Array(n).fill(dt / n);
  return out;
}

// 한 프레임에 시뮬레이션할 시간. 경쟁 판(realtime)은 실제 경과 시간을 그대로 따라가고(남은 시간 이상은 의미 없어 거기까지만),
// 연습과 자유 모드는 가려졌다 돌아와도 한 프레임에 maxFrame 만 간다. 입력이 끊긴 사이는 쉬는 것으로 센다.
export const MAX_FRAME_SEC = 0.25;

export function frameDt(elapsedSec, { realtime = false, remainingSec = Infinity } = {}) {
  if (!(elapsedSec > 0)) return 0;
  if (!realtime) return Math.min(elapsedSec, MAX_FRAME_SEC);
  return Math.min(elapsedSec, Math.max(0, remainingSec) + MAX_STEP);
}

// 한 판의 시계. 시간 제한을 넘으면 done 이 된다. 일시정지는 따로 두지 않는다.
// t 는 게임 시간(점수, 회복, 이동이 읽는다), real 은 실제로 흐른 시간(애니메이션, 봇이 읽는다).
// 시간 압축 판(STEP 21-2)에서만 둘이 다르고, 1 배속에서는 같다.
export function createClock(timeCapSec) {
  return { t: 0, real: 0, timeCapSec, done: false };
}

// dt 는 실제로 흐른 시간, scale 은 게임 시간이 몇 배 빠른가(기본 1)
export function tickClock(clock, dt, scale = 1) {
  if (clock.done) return clock;
  clock.real += dt;
  clock.t = Math.min(clock.t + dt * scale, clock.timeCapSec);
  if (clock.t >= clock.timeCapSec) clock.done = true;
  return clock;
}
