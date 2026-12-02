// 조작 후보 A-1(페이스 다이얼).
//
// 스페이스는 A 와 똑같이 당김 신호다. 방향키 위(ArrowUp)가 강도를 한 단계 올리고 아래(ArrowDown)가 한 단계 내린다.
// 강도가 높을수록 빠르지만 체력(W)과 부위 피로가 더 빨리 쌓인다. 체력 막대를 보며 올렸다 내렸다 하는 판단이 재미다.
//   - 동작은 끊기지 않는다. 계층은 스페이스 신호를 그대로 돌려주고, 속도와 출력과 피로 배율만 바꾼다.
//   - 체력이 바닥나면(st.depleted) 강도가 자동으로 편하게로 떨어지고, 바닥난 동안은 올릴 수 없다.
//     연습(input.practice)은 체력이 늘 가득이라 이 규칙이 없고 속도 차이만 나타난다.
//   - 시계, DOM, Math.random 을 모른다.
// input: { raw, keys, held, st, practice } / 돌려주는 값: { signal, limits, powerMul, fatigueMul, events, extra }
//   events: 'a1Up' | 'a1Down' | 'a1Forced'(체력이 바닥나 강제로 내려감) | 'a1Denied'(바닥난 동안 올리려 함)

// 강도 3단계. speed 는 속도 배율, power 는 W 에서 빼는 출력 배율, fatigue 는 렙당 부위 피로 배율이다.
// 수치는 봇 비교(scripts/a1-compare.mjs)로 정했다. 한 단계가 압도적으로 이기지 않게 맞춘 값이다.
export const TIERS = [
  { id: 'easy', label: '편하게', speed: 0.7, power: 0.8, fatigue: 0.9 },
  { id: 'push', label: '밀어붙이기', speed: 1, power: 1, fatigue: 1 },
  { id: 'max', label: '전력', speed: 1.25, power: 1.3, fatigue: 1.1 },
];
export const START_LEVEL = 1; // 시작은 가운데 단계

const KEY_UP = 'ArrowUp';
const KEY_DOWN = 'ArrowDown';

export function createA1() {
  return { level: START_LEVEL };
}

const clampLevel = (v) => Math.max(0, Math.min(TIERS.length - 1, v));

// 로잉은 속도가 곧 출력(드라이브가 빠를수록 같은 일을 짧게 해 출력이 커진다)이라, 속도로 이미 커진 만큼은 나눠 준다.
function powerMulOf(ex, tier) {
  return ex === 'rowing' ? tier.power / tier.speed : tier.power;
}

// input: { raw, keys, held, st, practice }
export function stepA1(s, ex, core, input, lim, dt) {
  void core;
  void dt;
  const events = [];
  const depleted = !input.practice && !!input.st?.depleted;
  if (depleted) {
    if (s.level > 0) {
      s.level = 0;
      events.push('a1Forced');
    }
    if ((input.keys ?? []).includes(KEY_UP)) events.push('a1Denied');
  } else {
    for (const k of input.keys ?? []) {
      const before = s.level;
      if (k === KEY_UP) s.level = clampLevel(s.level + 1);
      else if (k === KEY_DOWN) s.level = clampLevel(s.level - 1);
      else continue;
      if (s.level !== before) events.push(s.level > before ? 'a1Up' : 'a1Down');
    }
  }
  const tier = TIERS[s.level];
  // 버피와 로잉은 단계 최소 시간(minTimeMul), 데드리프트는 speedMul 을 읽는다. 둘 다 같은 비율로 바꾼다.
  const limits = {
    ...lim,
    speedMul: lim.speedMul * tier.speed,
    minTimeMul: lim.minTimeMul / tier.speed,
  };
  return {
    signal: !!input.raw,
    limits,
    powerMul: powerMulOf(ex, tier),
    fatigueMul: tier.fatigue,
    events,
    extra: [],
  };
}
