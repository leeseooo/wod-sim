// 데드리프트 포즈 표. progress 0(바닥)에서 1(락아웃)까지의 키프레임이다.
// 길이는 m, 각도는 도. hipDrop 은 서 있을 때보다 골반이 내려간 높이,
// hipBack 은 골반이 뒤로 빠진 거리다. barY 는 바 중심의 높이,
// barZ 는 바가 뒤로 물러나지 않게 하는 바닥값(앞뒤 위치는 다리 앞면이 정하고, 이 값보다 뒤로는 가지 않는다).
// barGap 은 바가 허벅지와 정강이 앞면에서 떨어진 거리(0 이면 스친다)다.
// lean 은 상체가 앞으로 숙은 각도(음수는 뒤로 젖힘)의 예상값이다.
// 실제 숙임은 팔이 곧게 펴지는 값을 pose.js 가 풀어서 구한다. 이 값은 해가 둘일 때 고르는 기준이다.
// 바 앞뒤는 표가 아니라 다리 앞면이 정한다(바는 정강이와 허벅지에 스치며 오른다).
// 값은 화면을 보며 조정한다. 각도와 접촉은 pose.test.js 와 pose-deadlift.test.js 가 지킨다.
// prettier-ignore
export const DEADLIFT_KEYS = [
  { p: 0, hipDrop: 0.3, hipBack: 0.44, lean: 60, barY: 0.225, barZ: -0.1, barGap: 0.004, kneeOut: 0.3 },
  { p: 0.3, hipDrop: 0.27, hipBack: 0.42, lean: 54, barY: 0.38, barZ: 0, barGap: 0.004, kneeOut: 0.3 },
  { p: 0.55, hipDrop: 0.2, hipBack: 0.36, lean: 42, barY: 0.56, barZ: 0.09, barGap: 0.004, kneeOut: 0.25 },
  { p: 0.78, hipDrop: 0.08, hipBack: 0.16, lean: 20, barY: 0.72, barZ: 0.09, barGap: 0.006, kneeOut: 0.15 },
  { p: 1, hipDrop: 0, hipBack: 0, lean: 0, barY: 0.86, barZ: 0.09, barGap: 0.008, kneeOut: 0.1 },
];

// 몸 굵기(반지름, m). athlete.glb 피부 꼭짓점에서 뼈 축까지 잰 앞면 값이다: [관절에 가까운 쪽, 먼 쪽]
export const LEG_R = { thigh: [0.115, 0.085], shin: [0.055, 0.04] };
export const BAR_R = 0.014; // 바 샤프트 반지름(barbell.md)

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
