// 코어가 자세 값을 한 걸음에 바꿔 버릴 때 그림만 이어 주는 도구. 순수 함수라서 THREE 도 DOM 도 쓰지 않는다.
//
// 로잉과 스키에르그 연습은 목표 거리를 채우면 코어를 새로 만들어 캐치 자세부터 다시 시작한다(core/wod.js 의 stepFree).
// 거리는 젓는 단계와 상관없이 쌓여서 목표는 아무 자세에서나 채워진다. 그대로 그리면 그 프레임에 팔과 손잡이가 튄다.
// 코어는 그대로 두고 그리는 값만 「새 값 + 차이」로 그린다(게임 애니메이션의 관성 이어 주기, inertialization).
// 차이는 바뀌기 직전에 그리던 값과 새 값의 차에서 출발해 그리던 빠르기를 이어 받고, 임계 감쇠로 0 이 된다.
// 그래서 위치도 빠르기도 끊기지 않는다(STEP 27). 판정과 수치는 코어 값 그대로다.

export const CARRY_TIME = 0.25; // 초. 차이가 대부분 사라지는 시간의 눈금(감쇠 빠르기 2/CARRY_TIME). 클수록 느긋하게 돌아온다
const VEL_STALE = 0.25; // 초. 지난 그림이 이보다 오래됐으면 빠르기를 모르는 것으로 보고 0 으로 친다

export function createCarry() {
  return { t0: null, off: {}, vel: {}, prev: null };
}

// 새 판이 시작할 때 이어 주던 차이와 지난 그림을 버린다
export function resetCarry(c) {
  c.t0 = null;
  c.off = {};
  c.vel = {};
  c.prev = null;
}

// t(초) 에서 이어 주던 차이의 크기. 이어 주는 중이 아니면 빈 객체
function offsetAt(c, t) {
  if (c.t0 === null) return {};
  const tau = Math.max(0, t - c.t0);
  const w = 2 / CARRY_TIME;
  const e = Math.exp(-w * tau);
  const out = {};
  for (const k of Object.keys(c.off)) {
    const a = c.off[k];
    out[k] = (a + (c.vel[k] + w * a) * tau) * e;
  }
  return out;
}

// 그릴 값. raw 는 지금 코어 값(키마다 수). 이어 주는 중이면 차이를 더해 돌려준다. raw 는 바꾸지 않는다
export function carryAt(c, t, raw) {
  // 차이가 눈에 안 보일 만큼 줄었으면(백만분의 몇) 이어 주기를 끝낸다
  if (c.t0 !== null && t - c.t0 > CARRY_TIME * 8) {
    c.t0 = null;
    c.off = {};
    c.vel = {};
  }
  const off = offsetAt(c, t);
  const out = { ...raw };
  for (const k of Object.keys(off)) if (k in out) out[k] += off[k];
  return out;
}

// 그린 값을 적어 둔다. 다음에 값이 바뀌면 이것으로 그리던 빠르기를 구한다
export function noteDrawn(c, t, drawn) {
  c.prev = { t, values: { ...drawn } };
}

// t 에 코어 값이 from(옛 코어가 이 걸음까지 간 값)에서 to(새 코어 값)로 바뀌었다.
// 그리던 값은 이어 주던 차이까지 더한 from 이고, 빠르기는 지난 그림에서 구한다. 새 코어는 멈춘 데서 시작한다고 본다
export function startCarry(c, t, from, to) {
  const drawnFrom = carryAt(c, t, from);
  const p = c.prev;
  const dt = p ? t - p.t : 0;
  const fresh = p && dt > 0 && dt <= VEL_STALE;
  c.off = {};
  c.vel = {};
  for (const k of Object.keys(to)) {
    if (!(k in drawnFrom)) continue;
    c.off[k] = drawnFrom[k] - to[k];
    c.vel[k] = fresh && k in p.values ? (drawnFrom[k] - p.values[k]) / dt : 0;
  }
  c.t0 = t;
}
