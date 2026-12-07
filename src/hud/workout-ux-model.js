// 운동 중 화면의 안내 글(STEP 23). 순수 모듈이다(DOM, 시계를 모른다).
// 처음 보는 사람이 설명 없이 「지금 무엇을 눌러야 하나」와 「방금 왜 그 판정이었나」를 알게 하는 글만 만든다.
// 판정과 점수는 코어(core/beat.js)가 정한다. 여기서는 읽기만 한다.
import { windowFactors } from '../core/beat.js';
import { NO_REP_REST, restLeftOf } from '../core/norep-rest.js';
import { keyLabel, withReul } from '../core/hints.js';
import { isBarbellEx, WALLBALL_LB } from '../data/exercises.js';

// 안내에 쓰는 박 키 이름. 키보드는 기존 안내 문구처럼 「스페이스」, 패드는 그 장면의 버튼 이름(A).
export function pressName(mode = 'keyboard') {
  return mode === 'pad' ? keyLabel('Space', 'gym', mode) : '스페이스';
}

// 「스페이스를」 「A 를」처럼 조사가 붙은 말(기존 안내 문구와 같은 모양)
const pressReul = (mode) => (mode === 'pad' ? withReul(pressName(mode)) : '스페이스를');

// 운동에서 막대 단위를 정한다(창이 무게에 얼마나 흔들리는지만 알면 되어서 대표 단위 하나면 된다)
const UNIT_OF = {
  deadlift: 'lift',
  burpee: 'down',
  rowing: 'stroke',
  skierg: 'pole',
  wallball: 'throw',
  thruster: 'thrust',
};

// 지금 눌러야 할 것을 한 줄로. rhythm 은 hudModel 의 rhythm 값이다.
// tone: wait(기다리기) | go(지금 누르기) | late(늦어 가는 중) | rest(쉬거나 동작 중) | none(안내 없음)
export function cueOf(rhythm, mode = 'keyboard') {
  if (!rhythm) return { text: '', tone: 'none' };
  const key = pressName(mode);
  if (rhythm.state === 'wait') return { text: '너무 일렀어요. 잠깐 쉬어요', tone: 'rest' };
  if (rhythm.state === 'bar') {
    if (!rhythm.showWin) return { text: '', tone: 'none' };
    if (rhythm.fill < rhythm.winStart) return { text: '밝은 구간까지 기다려요', tone: 'wait' };
    if (rhythm.fill > rhythm.winEnd) return { text: `${pressReul(mode)} 눌러요`, tone: 'late' };
    return { text: `지금 ${key}!`, tone: 'go' };
  }
  if (rhythm.state === 'act') {
    const total = rhythm.notes.length;
    const done = rhythm.notes.filter((n) => n.kind).length;
    if (done >= total) return { text: '동작 중', tone: 'rest' };
    const nth = `${2 + done}/${1 + total}`;
    if (rhythm.showWin && rhythm.fill >= rhythm.winStart && rhythm.fill <= rhythm.winEnd)
      return { text: `지금 ${key}! (${nth})`, tone: 'go' };
    return { text: `표시가 오면 ${key} (${nth})`, tone: 'wait' };
  }
  return { text: '', tone: 'none' };
}

// 방금 판정의 이유 한 줄. last 는 코어의 b.last({ kind, side, where }). 완벽은 이유가 필요 없다.
export function reasonOf(last) {
  if (!last) return '';
  const follow = last.where === 'follow';
  switch (last.kind) {
    case 'good':
      if (last.side < 0) return '조금 일렀어요';
      if (last.side > 0) return '조금 늦었어요';
      return '';
    case 'late':
      return follow ? '표시가 지난 뒤에 눌렀어요' : '구간이 지난 뒤에 눌렀어요';
    case 'early':
      return follow ? '표시보다 일렀어요' : '너무 일렀어요. 밝은 구간까지 기다려요';
    case 'miss':
      return follow ? '표시를 놓쳤어요' : '막대가 다 찼어요. 밝은 구간에서 눌러요';
    default:
      return '';
  }
}

// 노렙이 난 까닭과 다음 행동 한 줄(STEP 25, 25-1). 크로스핏을 몰라도 무엇이 모자랐고 어떻게 하면 되는지 알게 한다.
// 조작 S 에서 노렙이 나는 운동은 월볼(공이 표적에 못 닿음)과 스러스터(머리 위에서 버티기 전에 놓음)뿐이다.
// 월볼 노렙은 지쳤을 때만 난다. 그래서 박을 맞추라는 말을 하고, 이어지면 쉬는 시간을 정해 준다(core/norep-rest.js).
const NO_REP_WHY = {
  wallball: '노렙(1회로 안 셈): 지쳐서 공이 표적에 못 닿았어요. 박을 가운데에 맞추거나 잠깐 쉬어요',
  thruster: '노렙(1회로 안 셈): 머리 위에서 팔을 다 펴고 버텨야 해요',
};
// scale: 판의 시간 압축 배속. 1 보다 크면 쉬는 시간(게임 시간) 뒤에 실제로 기다리는 시간을 붙인다(STEP 26)
export function noRepReasonOf(ex, streak = 1, scale = 1) {
  if (ex === NO_REP_REST.ex && streak >= NO_REP_REST.streak)
    return `노렙 ${streak}번 연속. 손을 떼고 ${NO_REP_REST.sec}초${realSecText(NO_REP_REST.sec, scale)} 쉬면 힘이 돌아와요`;
  return NO_REP_WHY[ex] ?? '';
}

// 게임 시간 sec 초를 실제로 기다리는 시간 글로(STEP 26). 1 배속이면 빈 글이라 예전 문구 그대로다.
// 압축 판은 시계가 배속만큼 빨리 가서, 게임 20초가 30배속에서는 실제 1초도 안 된다.
export function realSecText(sec, scale = 1) {
  if (!(scale > 1)) return '';
  const real = sec / scale;
  return real < 1 ? '(실제 1초 안)' : `(실제 약 ${Math.ceil(real - 1e-9)}초)`;
}

// 월볼 노렙이 이어진 뒤 쉬는 동안의 안내. w 는 wod 상태. 쉴 때가 아니면 null. left 는 남은 초(올림).
// scale: 판의 시간 압축 배속(1 보다 크면 실제로 기다리는 시간을 붙인다, STEP 26)
export function restAdviceOf(w, scale = 1) {
  const rest = restLeftOf(w);
  if (rest <= 0) return null;
  const left = Math.ceil(rest - 1e-9);
  return { left, text: `손을 떼고 쉬어요. 힘이 돌아오는 중 ${left}초${realSecText(rest, scale)}`, tone: 'rest' };
}

// EMOM 에서 이 구간을 끝내고 쉬는 동안의 안내(STEP 26). info 는 core/wod.emomInfo. 쉬는 중이 아니면 null.
// 마지막 구간이면 다음 1분이 없고 판이 시간 제한에 끝나므로 그때까지 쉬라고 한다(STEP 26-1)
export function emomRestOf(info, scale = 1) {
  if (!info?.resting) return null;
  const left = Math.ceil(info.left - 1e-9);
  const lastMin = Number.isFinite(info.of) && info.interval >= info.of;
  const until = lastMin ? '마지막 1분이 끝날 때까지' : '다음 1분이 올 때까지';
  return {
    left,
    text: `성공! ${until} 쉬어요 ${left}초${realSecText(info.left, scale)}`,
    tone: 'rest',
  };
}

// 구간이 좁아진 까닭. 10% 보다 덜 좁으면 말하지 않는다. lim 은 stamina.limits, loadRel 은 선수가 느끼는 중량.
// 숙련(skillWiden)은 창을 따로 넓히는 곱이라 넣지 않는다. 여기 % 는 무게와 피로가 깎은 몫만 뜻한다.
export const NARROW_MIN = 0.1;
export function narrowOf(ex, lim, loadRel) {
  const unit = UNIT_OF[ex];
  if (!unit) return null;
  const f = windowFactors(unit, lim, loadRel);
  const lostWeight = 1 - f.weight;
  const lostFatigue = 1 - f.fatigue;
  const total = 1 - f.weight * f.fatigue;
  if (total < NARROW_MIN) return null;
  const heavy = lostWeight >= NARROW_MIN * 0.5;
  const tired = lostFatigue >= NARROW_MIN * 0.5;
  const cause = heavy && tired ? 'both' : heavy ? 'weight' : 'fatigue';
  const why = { both: '무게와 피로', weight: '무게', fatigue: '피로' }[cause];
  return {
    cause,
    pct: Math.round(total * 100),
    text: `구간 ${Math.round(total * 100)}% 좁음 (${why})`,
  };
}

// 스태미나 옆 글. 비율과 말(여유, 지침, 한계). 바닥나면 「바닥」만.
const WORD = { ok: '여유', low: '지침', empty: '한계' };
export function staminaText(ratio, tone, depleted) {
  if (depleted) return '바닥';
  return `${Math.round(ratio * 100)}% ${WORD[tone] ?? ''}`.trim();
}

// 기록이 걸린 판이 도는 중에 뜨는 글. action 은 'restart'(R 을 한 번 눌렀다: 한 번 더 누르면 포기) |
// 'leave'(Esc 로는 나갈 수 없다: 도는 중에는 막혀 있고, 나가려면 R 두 번으로 포기해야 한다).
export function abortText(action, mode = 'keyboard') {
  const r = keyLabel('KeyR', 'gym', mode);
  if (action === 'restart') return `${r} 한 번 더 누르면 이 판을 포기하고 처음부터 해요`;
  if (action === 'leave') return `도는 중에는 나갈 수 없어요. ${r} 두 번 누르면 이 판을 포기해요`;
  return '';
}

// 와드 중 무게 자리 글(STEP 25-1). 바벨 운동이면 null(바벨 무게를 그대로 보인다).
// 바벨을 안 쓰는 운동에 「바벨 135 lb」 가 남지 않게 그 운동이 쓰는 것을 적는다.
const GEAR_TEXT = { burpee: '맨몸 운동', rowing: '로잉 기구', skierg: '스키에르그 기구' };
export function exWeightText(ex, sex = 'male') {
  if (isBarbellEx(ex)) return null;
  if (ex === 'wallball') return `월볼 공 ${WALLBALL_LB[sex] ?? WALLBALL_LB.male} lb`;
  return GEAR_TEXT[ex] ?? '';
}
