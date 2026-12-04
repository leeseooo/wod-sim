// 포즈 키프레임 사이를 잇는 곡선. 순수 함수라서 THREE 도 DOM 도 쓰지 않는다.
// 데드리프트(deadlift.js)와 버피(burpee.js)가 같이 쓴다.
//
// keys: [{ p: 0..1 오름차순, 이름: 숫자 ... }]. 필드마다 따로 잇는다.

// 키 사이를 단조 3차 곡선(Fritsch-Carlson)으로 이어서 한 시점의 값을 돌려준다.
// 키마다 속도가 0 으로 멈추지 않고 이어지며, 키 값 밖으로 넘치지 않는다. 처음과 끝에서만 속도가 0 이다.
function slopes(keys, name, natural = false) {
  const n = keys.length;
  const d = [];
  for (let i = 0; i < n - 1; i += 1)
    d.push((keys[i + 1][name] - keys[i][name]) / (keys[i + 1].p - keys[i].p));
  const m = [natural ? d[0] : 0];
  for (let i = 1; i < n - 1; i += 1) {
    if (d[i - 1] * d[i] <= 0) m.push(0);
    else {
      const h0 = keys[i].p - keys[i - 1].p;
      const h1 = keys[i + 1].p - keys[i].p;
      const w0 = 2 * h1 + h0;
      const w1 = h1 + 2 * h0;
      m.push((w0 + w1) / (w0 / d[i - 1] + w1 / d[i]));
    }
  }
  m.push(natural ? d[n - 2] : 0);
  return m;
}

function hermite(keys, x, natural) {
  let i = 0;
  while (i < keys.length - 2 && x > keys[i + 1].p) i += 1;
  const a = keys[i];
  const b = keys[i + 1];
  const h = b.p - a.p;
  const t = Math.min(1, Math.max(0, (x - a.p) / h));
  const t2 = t * t;
  const t3 = t2 * t;
  const out = { p: x };
  for (const k of Object.keys(a)) {
    if (k === 'p') continue;
    const m = slopes(keys, k, natural);
    out[k] =
      (2 * t3 - 3 * t2 + 1) * a[k] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * b[k] +
      (t3 - t2) * h * m[i + 1];
  }
  return out;
}

export function sampleKeys(keys, p) {
  return hermite(keys, Math.min(1, Math.max(0, p)), false);
}

// 진행 0..1 을 한 번에 이어 가는 동작의 시간 곡선(최소 저크). 처음과 끝에서 속도와 가속도가 모두 0 이다.
// 단계가 바뀌는 자리에서 가속이 계단처럼 튀지 않는다. smoothstep 은 가속이 0 이 아니라서 그 자리에서 3~5cm 튀었다.
export const smootherstep = (t) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

const warped = new WeakMap();

// 키의 p 는 "그 진행에서 이 자세"라는 뜻이다. 진행을 smootherstep 으로 먼저 휘고(w), 키도 같이 휜 자리에 놓아
// 그 위에서 단조 3차 곡선으로 잇는다. 그래서 키 값은 정확히 지나고, 처음과 끝은 속도와 가속이 0 이며,
// 키 두 개짜리 단계는 시작에서 끝까지 곧게 가는 최소 저크 동작이 된다. 가운데 키에서는 멈추지 않는다.
export function sampleKeysEased(keys, p) {
  const x = Math.min(1, Math.max(0, p));
  let wk = warped.get(keys);
  if (!wk) {
    wk = keys.map((k) => ({ ...k, p: smootherstep(k.p) }));
    warped.set(keys, wk);
  }
  return { ...hermite(wk, smootherstep(x), true), p: x };
}

// 둘 중 큰 값을 꺾임 없이 고른다(max 의 부드러운 판). 항상 max(a, b) 이상이라 어느 쪽도 파고들지 않는다.
// 두 값이 같을 때만 최대 round/2 만큼 더 크고, 차이가 round 의 몇 배만 돼도 max 와 거의 같다.
// round 는 모서리를 둥글게 할 폭(같은 단위)이다. 0 이면 그냥 max 다.
export function softMax(a, b, round) {
  if (!(round > 0)) return Math.max(a, b);
  const d = a - b;
  return (a + b + Math.sqrt(d * d + round * round)) / 2;
}
