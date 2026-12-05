// 판정과 렙의 「손맛」 연출 값(STEP 24). 순수 모듈이다(THREE, DOM, 시계, Math.random 을 모른다).
// 효과 사건(core/fx.js 의 이름)을 시각과 같이 받아 두고, 아무 시각에나 지금 걸린 연출을 숫자로 돌려준다.
//   cam  : 카메라를 옮길 양 [오른쪽, 위, 앞](m). 흔들림은 사인 몇 개를 겹친 것이라 같은 시각이면 같은 값이다.
//   slow : 그림이 얼마나 느려졌는가(0 그대로, 1 멈춤. 히트스톱). 코어는 실시간으로 계속 돈다. 느려지는 것은 그림뿐이다.
//   delay: 그래서 데드리프트 그림이 코어보다 몇 초 늦었는가. 그리는 쪽은 코어의 「delay 초 전」 자세를 그린다.
//   bar  : 바벨을 위아래로 옮길 양(m). 락아웃의 출렁임과 바닥에 닿을 때의 작은 튕김.
//   tint : 화면 가장자리 색({ kind, alpha }) 또는 null.
// 효과마다 그 사건이 난 운동(ex)을 같이 적어 둔다. 운동 그림에 붙는 느려짐, 늦어짐, 바 출렁임은 지금 그리는 운동의
// 사건만 받는다(로잉 마지막 스트로크의 완벽이 바로 이어지는 데드리프트 그림을 늦추지 않게, STEP 24-1).
// 화면 전체에 걸리는 카메라와 색은 운동이 바뀌어도 끝까지 간다. 운동이 없는 효과(ex 없음)는 어느 운동에나 걸린다.
// 「움직임 줄이기」가 켜져 있으면 카메라와 바 움직임을 0 으로 둔다. 느려짐과 색은 남겨서 세 순간(완벽, 실패, 락아웃)을
// 여전히 구별할 수 있게 한다. 패드 진동 세기도 이 표에 같이 둔다(진동은 설정에서 따로 끈다).

// 쉽게 말하면 효과마다 「얼마나, 얼마 동안」을 적은 표다. 숫자를 바꿀 때는 이 표만 고친다.
//   hold: 그림이 늦어지는 시간(초). 딱 멈추지 않고 hold 의 두 배 동안 스르륵 느려졌다가(가운데에서 멈춤) 돌아오고,
//         밀린 hold 초는 CATCH_UP 초 동안 스르륵 따라잡는다.
//   cam.type: punch(앞으로 짧게 밀었다 돌아옴, 살짝 확대처럼 보임) | shake(좌우 위아래 흔들림) | dip(아래로 꾹)
//   bar.type: whip(멈춘 뒤 출렁이다 가라앉음) | bounce(바닥에서 작게 한 번 튐)
export const FEEL_PROFILE = Object.freeze({
  'beat.perfect': {
    cam: { type: 'punch', amp: 0.12, dur: 0.16 },
    hold: 0.05,
    tint: { kind: 'perfect', alpha: 0.35, dur: 0.22 },
    rumble: { duration: 50, strong: 0, weak: 0.35 },
  },
  'beat.good': {
    cam: { type: 'punch', amp: 0.04, dur: 0.12 },
    rumble: { duration: 35, strong: 0, weak: 0.2 },
  },
  'beat.late': {
    cam: { type: 'shake', amp: 0.008, dur: 0.12 },
    rumble: { duration: 30, strong: 0, weak: 0.12 },
  },
  'beat.early': {
    cam: { type: 'shake', amp: 0.008, dur: 0.12 },
    rumble: { duration: 30, strong: 0, weak: 0.12 },
  },
  'beat.miss': {
    cam: { type: 'shake', amp: 0.035, dur: 0.28 },
    tint: { kind: 'miss', alpha: 0.4, dur: 0.3 },
    rumble: { duration: 140, strong: 0.5, weak: 0.2 },
  },
  'rep.lockout': {
    cam: { type: 'dip', amp: 0.025, dur: 0.22 },
    hold: 0.07,
    bar: { type: 'whip', amp: 0.012, hz: 8, dur: 0.4 },
    tint: { kind: 'lockout', alpha: 0.38, dur: 0.24 },
    rumble: { duration: 90, strong: 0.55, weak: 0.3 },
  },
  'rep.count': {
    cam: { type: 'dip', amp: 0.012, dur: 0.16 },
    rumble: { duration: 50, strong: 0.25, weak: 0 },
  },
  'bar.touch': {
    cam: { type: 'dip', amp: 0.008, dur: 0.14 },
    bar: { type: 'bounce', amp: 0.006, hz: 4, dur: 0.25 },
    rumble: { duration: 40, strong: 0.3, weak: 0 },
  },
});

// 겹쳐도 화면이 크게 튀지 않게 묶는 한도(m). 카메라 거리 약 3.6 m 에서 옆 0.04 m 는 화면 높이의 1.6% 쯤이다.
export const CAM_SIDE_MAX = 0.04;
export const CAM_FWD_MAX = 0.15;
export const BAR_MAX = 0.02;
const MAX_LIVE = 16; // 기억해 둘 효과 수. 넘치면 오래된 것부터 버린다.
const SHAKE_HZ = [14, 11]; // 좌우, 위아래. 서로 나눠떨어지지 않게 골라 같은 모양이 반복돼 보이지 않게 한다.
const SHAKE_UP = 0.6; // 위아래는 좌우보다 덜 흔든다

// 히트스톱으로 밀린 그림을 따라잡는 시간(초). 짧으면 따라잡을 때 그림이 확 빨라져 튄다.
// 멈춤이 풀리자마자 따라가기 스프링에게 맡겼더니 락아웃 뒤 내리기에서 여자 머리가 0.05 m 튀었다(한도 0.03).
export const CATCH_UP = 0.3;

// 효과 하나가 끝나는 데 걸리는 시간(초). 멈춤 뒤에 시작하는 바 출렁임과 따라잡기까지 넣는다.
export function feelDuration(name) {
  const p = FEEL_PROFILE[name];
  if (!p) return 0;
  const hold = p.hold ?? 0;
  return Math.max(p.cam?.dur ?? 0, hold + (p.bar?.dur ?? 0), p.tint?.dur ?? 0, hold > 0 ? hold * 2 + CATCH_UP : 0);
}

// 패드 진동 세기. 표에 없으면 null.
export function rumbleOf(name) {
  return FEEL_PROFILE[name]?.rumble ?? null;
}

export function createFeel() {
  return { live: [], lastT: null };
}

// 지금 걸린 효과를 모두 지운다(새 판, 장면 이동)
export function resetFeel(feel) {
  feel.live.length = 0;
  feel.lastT = null;
}

// 효과 사건 하나를 시각 t(초, 연출 시계)에 건다. 표에 없는 이름은 무시한다. ex 는 그 사건이 난 운동이다.
// 시계가 거꾸로 갔으면(새 판) 지난 효과는 다 지운다.
export function pushFeel(feel, name, t, { ex = null } = {}) {
  if (!FEEL_PROFILE[name] || !Number.isFinite(t)) return false;
  if (feel.lastT !== null && t < feel.lastT) feel.live.length = 0;
  feel.lastT = t;
  for (let i = feel.live.length - 1; i >= 0; i -= 1) {
    const e = feel.live[i];
    if (t - e.t0 >= feelDuration(e.name)) feel.live.splice(i, 1);
  }
  feel.live.push({ name, t0: t, ex });
  while (feel.live.length > MAX_LIVE) feel.live.shift();
  return true;
}

// 효과 하나의 느려짐(0~1). 길이 2*hold 동안 sin² 모양이라 넓이가 hold 이고, 처음과 끝에서 기울기가 0 이다.
function slowOf(hold, age) {
  const w = hold * 2;
  if (!(age > 0 && age < w)) return 0;
  const s = Math.sin((Math.PI * age) / w);
  return s * s;
}

// 이 효과가 운동 ex 의 그림에 걸리는가. ex 를 안 주면(개발 훅, 옛 호출) 모두 걸린다.
const drawsOn = (e, ex) => ex == null || e.ex == null || e.ex === ex;

// 시각 t 의 느려짐. 겹치면 센 쪽을 따른다(더하면 1 을 넘어 그림 시계가 거꾸로 갈 수 있다).
function slowAt(feel, t, ex) {
  let m = 0;
  for (const e of feel.live) {
    if (!drawsOn(e, ex)) continue;
    const h = FEEL_PROFILE[e.name].hold ?? 0;
    if (h > 0) m = Math.max(m, slowOf(h, t - e.t0));
  }
  return m;
}

// 효과 하나로 그림이 늦은 시간(초). 처음 2*hold 동안은 느려짐(sin²)을 쌓은 넓이라 hold 까지 늘고,
// 그다음 CATCH_UP 동안 smootherstep 으로 0 까지 줄어든다. 이음매에서 값, 기울기, 굽음이 모두 맞아서
// 그림의 빠르기(1 - 기울기)가 계단 없이 바뀐다. 따라잡는 동안 그림은 코어보다 조금(락아웃 약 1.4배까지) 빠르다.
function delayOf(hold, age) {
  if (!(age > 0)) return 0;
  const w = hold * 2;
  if (age < w) return age / 2 - (w / (4 * Math.PI)) * Math.sin((2 * Math.PI * age) / w);
  const u = (age - w) / CATCH_UP;
  if (u >= 1) return 0;
  return hold * (1 - u * u * u * (u * (u * 6 - 15) + 10));
}

// 시각 t 에 그림이 코어보다 늦은 시간(초). 겹치면 큰 쪽을 따른다.
// 더하면 늦어짐이 1초에 1초보다 빨리 늘 수 있어서 그림이 거꾸로 간다. 큰 쪽만 따르면 그럴 일이 없고, 한 번 늦은 만큼 이상 쌓이지도 않는다.
function delayAt(feel, t, ex) {
  let m = 0;
  for (const e of feel.live) {
    if (!drawsOn(e, ex)) continue;
    const h = FEEL_PROFILE[e.name].hold ?? 0;
    if (h > 0) m = Math.max(m, delayOf(h, t - e.t0));
  }
  return m;
}

// 0 에서 1 로 빨리 올라갔다가 천천히 0 으로 내려오는 모양. u 는 0~1.
function attackDecay(u, attack = 0.15) {
  if (u <= 0 || u >= 1) return 0;
  if (u < attack) {
    const x = u / attack;
    return x * x * (3 - 2 * x);
  }
  const d = 1 - (u - attack) / (1 - attack);
  return d * d;
}

const TAU = Math.PI * 2;

function camOf(cam, age) {
  const u = age / cam.dur;
  if (u <= 0 || u >= 1) return null;
  // 앞으로 미는 것은 한 프레임에 확 당기면 화면이 튀어 보여서 오르는 구간을 길게 둔다
  if (cam.type === 'punch') return [0, 0, cam.amp * attackDecay(u, 0.3)];
  if (cam.type === 'dip') return [0, -cam.amp * attackDecay(u), 0];
  // shake: 처음 값이 0 이고 끝도 0 이라 앞뒤로 튀지 않는다
  const fade = (1 - u) * (1 - u);
  return [
    cam.amp * fade * Math.sin(TAU * SHAKE_HZ[0] * age),
    cam.amp * SHAKE_UP * fade * Math.sin(TAU * SHAKE_HZ[1] * age),
    0,
  ];
}

function barOf(bar, age) {
  const u = age / bar.dur;
  if (u <= 0 || u >= 1) return 0;
  if (bar.type === 'whip') {
    const fade = (1 - u) ** 3;
    return bar.amp * fade * Math.sin(TAU * bar.hz * age);
  }
  // bounce: 바닥 아래로는 가지 않는다(절댓값)
  return bar.amp * (1 - u) * (1 - u) * Math.abs(Math.sin(TAU * bar.hz * age * 0.5));
}

function tintAlpha(tint, age) {
  const u = age / tint.dur;
  if (u < 0 || u >= 1) return 0;
  return tint.alpha * (u < 0.1 ? u / 0.1 : 1 - (u - 0.1) / 0.9);
}

// 시각 t 에 걸린 연출을 모두 더한 값. reduced 이면 카메라와 바는 0 이다.
// 바 출렁임은 가장 느린 순간(hold 초)부터 시작한다. ex 를 주면 느려짐, 늦어짐, 바는 그 운동의 효과만 센다.
export function sampleFeel(feel, t, { reduced = false, ex = null } = {}) {
  const cam = [0, 0, 0];
  let bar = 0;
  let tint = null;
  for (const e of feel.live) {
    const age = t - e.t0;
    if (age < 0) continue;
    const p = FEEL_PROFILE[e.name];
    const holdFor = p.hold ?? 0;
    if (!reduced && p.cam) {
      const c = camOf(p.cam, age);
      if (c) {
        cam[0] += c[0];
        cam[1] += c[1];
        cam[2] += c[2];
      }
    }
    if (!reduced && p.bar && drawsOn(e, ex)) bar += barOf(p.bar, age - holdFor);
    if (p.tint) {
      const a = tintAlpha(p.tint, age);
      if (a > 0 && (!tint || a > tint.alpha)) tint = { kind: p.tint.kind, alpha: a };
    }
  }
  const side = Math.hypot(cam[0], cam[1]);
  if (side > CAM_SIDE_MAX) {
    cam[0] *= CAM_SIDE_MAX / side;
    cam[1] *= CAM_SIDE_MAX / side;
  }
  cam[2] = Math.min(CAM_FWD_MAX, Math.max(-CAM_FWD_MAX, cam[2]));
  bar = Math.min(BAR_MAX, Math.max(-BAR_MAX, bar));
  return { cam, slow: slowAt(feel, t, ex), delay: delayAt(feel, t, ex), bar, tint };
}
