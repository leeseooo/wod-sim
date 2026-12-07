// 시작 화면의 WOD 목록(STEP 27). 순수 모듈이다(DOM, 시계를 모른다).
// 난이도 묶음(입문, 일반, 도전, 정식) 순서로 WOD 를 늘어놓고, 줄마다 이름, 예상 시간, 운동 구성, 목적을 쓴다.
// 고르기는 목록 순서로 한 칸씩 위아래(끝에서 넘어가면 반대 끝으로). W 와 패드 Back 의 돌리기(nextWodId, 정의 순서)는
// 따로 그대로 둔다. 무엇을 골랐는지는 wod.def.id 하나뿐이라 두 길이 섞여도 어긋나지 않는다.

import { WODS, getWod, scaleForWod } from '../data/wods.js';
import { exNameOf } from '../data/exercises.js';
import { TIME_SCALES } from '../data/timescale.js';
import { sanitizeTimeScale } from '../core/timescale.js';
import { playTimeText, TIER_LABEL, wodDesc } from './model.js';

// 묶음 순서: 처음 하는 사람이 위에서부터 내려오게 쉬운 것부터
export const LIST_TIERS = Object.freeze(['intro', 'normal', 'challenge', 'full']);

// 목록 순서의 WOD id. 묶음 안에서는 정의(data/wods.js) 순서다. 모르는 난이도는 맨 뒤에 붙는다(빠지지 않게)
export function listOrder(wods = WODS) {
  const defs = Object.values(wods);
  const known = LIST_TIERS.flatMap((t) => defs.filter((d) => d.tier === t));
  const rest = defs.filter((d) => !LIST_TIERS.includes(d.tier));
  return [...known, ...rest].map((d) => d.id);
}

const ORDER = Object.freeze(listOrder());

// 목록에서 한 칸 위(dir -1)나 아래(dir 1). 목록에 없는 id 면 맨 위(또는 맨 아래)부터
export function stepListId(id, dir, order = ORDER) {
  const n = order.length;
  if (!n) return id;
  const i = order.indexOf(id);
  const d = dir < 0 ? -1 : 1;
  if (i < 0) return d > 0 ? order[0] : order[n - 1];
  return order[(i + d + n) % n];
}

// 반 분 단위로 둥근 짧은 시간 글(1분, 1분 반, 4분). 1분 아래는 5초 단위(40초)
function roughText(sec) {
  if (sec < 60) return `${Math.max(5, Math.round(sec / 5) * 5)}초`;
  const half = Math.round(sec / 30) / 2;
  const whole = Math.floor(half);
  return half === whole ? `${whole}분` : `${whole}분 반`;
}

// 목록 한 칸에 맞는 짧은 예상 시간. AMRAP, EMOM 과 봇 실측이 없는 판은 시작 화면 안내와 같은 글이고,
// 봇 실측 범위(playSec)만 둥글게 줄인다(약 3분 54초~5분 8초 를 약 4~5분 으로). 정확한 값은 고른 줄 아래 안내에 있다
export function listTimeText(def, scale = 1) {
  const sc = scale > 0 ? scale : 1;
  if (def.type === 'amrap' || def.type === 'emom' || !Array.isArray(def.playSec)) {
    return playTimeText(def, sc);
  }
  const [a, b] = def.playSec.map((x) => roughText(x / sc));
  if (a === b) return `약 ${a}`;
  // 같은 단위면 앞 단위를 접는다(약 4~5분, 약 40~45초)
  const unit = (t) => (t.endsWith('초') ? '초' : t.endsWith('분') ? '분' : '');
  if (unit(a) && unit(a) === unit(b)) return `약 ${a.slice(0, -1)}~${b}`;
  return `약 ${a}~${b}`;
}

// 운동 구성(이름만, 나온 순서). 여섯 운동을 다 쓰는 판은 한 칸에 안 들어가서 줄여 쓴다
export function movesText(def) {
  const names = [...new Set(def.movements.map((m) => m.ex))].map(exNameOf);
  return names.length >= 6 ? `여섯 운동 모두(${names.length}가지)` : names.join(', ');
}

// 이 WOD 가 실제로 도는 배속(배속 한도에 걸리면 낮춘다). core/wod.js 의 runTimeScale 과 같은 식이다
const runScaleOf = (def, timeScale) => scaleForWod(def, sanitizeTimeScale(timeScale), TIME_SCALES);

// 목록 그림 값. currentId 는 지금 고른 WOD, timeScale 은 고른 배속(1, 5, 10, 30).
// rows 의 on 은 지금 고른 줄. detail 은 고른 WOD 의 쉬운 목표(없으면 한 줄 설명)
export function wodListModel(currentId, timeScale = 1, wods = WODS) {
  const order = listOrder(wods);
  const rowOf = (id) => {
    const def = wods[id];
    return {
      id,
      name: def.short ?? def.name,
      time: listTimeText(def, runScaleOf(def, timeScale)),
      moves: movesText(def),
      purpose: def.purpose ?? '',
      on: id === currentId,
    };
  };
  const tiers = [...LIST_TIERS, ...new Set(order.map((id) => wods[id].tier).filter((t) => !LIST_TIERS.includes(t)))];
  const groups = tiers
    .map((tier) => ({
      tier,
      label: TIER_LABEL[tier] ?? '기타',
      rows: order.filter((id) => wods[id].tier === tier).map(rowOf),
    }))
    .filter((g) => g.rows.length);
  const cur = wods[currentId] ?? getWod(currentId);
  const pos = order.indexOf(currentId);
  return {
    groups,
    pos: pos + 1, // 1부터(목록에 없으면 0)
    total: order.length,
    detail: cur ? cur.goal || wodDesc(cur) : '',
    key: `${currentId}|${sanitizeTimeScale(timeScale)}`,
  };
}
