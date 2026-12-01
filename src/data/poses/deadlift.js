// 데드리프트 포즈 표. progress 0(바닥)에서 1(락아웃)까지의 키프레임이다.
// 길이는 m, 각도는 도. hipDrop 은 서 있을 때보다 골반이 내려간 높이,
// hipBack 은 골반이 뒤로 빠진 거리, lean 은 상체가 앞으로 숙은 각도(음수는 뒤로 젖힘).
// barY 는 바 중심의 높이, barZ 는 발목에서 앞으로 나간 거리다.
// 값은 화면을 보며 조정한다. 각도와 접촉은 pose.test.js 가 지킨다.
export const DEADLIFT_KEYS = [
  { p: 0, hipDrop: 0.33, hipBack: 0.36, lean: 78, barY: 0.225, barZ: 0.1, kneeOut: 0.3 },
  { p: 0.45, hipDrop: 0.26, hipBack: 0.28, lean: 66, barY: 0.5, barZ: 0.12, kneeOut: 0.25 },
  { p: 1, hipDrop: 0, hipBack: -0.02, lean: -3, barY: 0.78, barZ: 0.14, kneeOut: 0.1 },
];

const smooth = (t) => t * t * (3 - 2 * t);

// 키프레임 사이를 부드럽게 이어서 한 시점의 값을 돌려준다.
export function sampleKeys(keys, p) {
  const x = Math.min(1, Math.max(0, p));
  let i = 0;
  while (i < keys.length - 2 && x > keys[i + 1].p) i += 1;
  const a = keys[i];
  const b = keys[i + 1];
  const t = smooth(Math.min(1, Math.max(0, (x - a.p) / (b.p - a.p))));
  const out = { p: x };
  for (const k of Object.keys(a)) {
    if (k === 'p') continue;
    out[k] = a[k] + (b[k] - a[k]) * t;
  }
  return out;
}
