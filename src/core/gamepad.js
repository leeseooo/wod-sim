// 컨트롤러(표준 매핑 Gamepad) 입력을 기존 키 입력으로 바꾸는 순수 규칙.
// DOM, navigator, 시계를 모른다: 바깥이 패드 스냅샷과 지금 장면(ctx)을 넣어 주고, 돌려받은 키 이벤트를
// keydown, keyup 으로 흘려 보낸다. 그래서 키보드와 같은 길(같은 key code)로 한 군데에서만 처리된다.
//
// 스냅샷: { buttons: [bool | number | { pressed, value }], axes: [lx, ly, rx, ry] }
// 표준 매핑 버튼 번호: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Back, 9 Start, 10 L3, 11 R3,
//                     12 십자 위, 13 아래, 14 왼쪽, 15 오른쪽.
//
// 규칙:
//   - 키 코드는 누른 순간 장면(ctx)으로 정해 두고, 뗄 때도 그 코드로 뗀다(누르는 사이 장면이 바뀌어도 안 걸린다).
//   - 새로 누른 keydown 은 한 번이다. 다만 월드 장면에서 눌려 있는 걷기와 달리기 키는 키보드의 키 반복처럼
//     프레임마다 repeat:true 로 다시 보낸다. 수면, 걷기 건너뛰기, 박스 드나들기가 걷기 키를 한 번 지워도
//     스틱을 민 채로 멈추지 않고 이어 걷게 하려는 것이다(키보드도 OS 키 반복이 같은 일을 한다).
//   - 왼쪽 스틱과 트리거는 히스테리시스를 둔다: 스틱은 STICK_ON 을 넘으면 눌림, STICK_OFF 밑으로 내려와야 뗌
//     (보통일 때. 설정의 스틱 데드존에 따라 STICK_TUNE 의 값을 쓴다).
//     트리거(LT, RT)는 TRIGGER_ON, TRIGGER_OFF.
//   - 박스와 메뉴의 방향 입력은 한 번 치는 입력(탭)이라 스틱이 대각선이면 한 축만 낸다. 버려진 축은 그 방향이
//     STICK_OFF(설정에 따라 다름) 밑으로 내려갈 때까지 다시 켜지지 않는다(고른 축을 먼저 놓아도 새 입력으로 튀어나오지 않는다).
//   - 포커스를 잃거나(blur) 장면이 없어(글 치는 중, 탭이 가려짐) 모두 뗄 때, 그때 눌려 있던 입력은 떼었다
//     다시 눌러야 먹는다. 메뉴가 열릴 때는 메뉴가 window 에 blur 를 보내 이 규칙이 걸린다. 닫힐 때는 아무 일도 없다.
//   - 패드가 여러 개면 표준 패드를 모두 합친다(버튼은 OR, 축은 절댓값이 큰 쪽).

export const PAD_BUTTON = Object.freeze({
  a: 0,
  b: 1,
  x: 2,
  y: 3,
  lb: 4,
  rb: 5,
  lt: 6,
  rt: 7,
  back: 8,
  start: 9,
  l3: 10,
  r3: 11,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
});

export const STICK_ON = 0.55; // 이 값을 넘으면 눌림
export const STICK_OFF = 0.35; // 이 값 밑으로 내려와야 뗌(데드존 겸 히스테리시스)
export const TRIGGER_ON = 0.6; // LT, RT 는 아날로그라 따로 문턱을 둔다
export const TRIGGER_OFF = 0.4;

// 스틱 데드존 크기(설정). normal 이 기존 값(STICK_ON, STICK_OFF)이라, 고르지 않으면 동작이 그대로다.
// small 은 살짝만 밀어도, large 는 스틱이 떨리는 패드라도 세게 밀어야 눌림. 트리거 문턱은 따로 둔다.
// large.on 은 둥근 게이트 패드의 45도 대각선(축마다 0.67~0.71)이 죽지 않게 0.65 아래로 둔다.
export const STICK_TUNE = Object.freeze({
  small: Object.freeze({ on: 0.4, off: 0.25 }),
  normal: Object.freeze({ on: STICK_ON, off: STICK_OFF }),
  large: Object.freeze({ on: 0.62, off: 0.45 }),
});
export const stickTuneOf = (name) => STICK_TUNE[name] ?? STICK_TUNE.normal;
// 월드에서 눌려 있는 동안 프레임마다 repeat 로 다시 보내는 키: 걷기(방향키)와 달리기(Shift). input.js 의 WALK, RUN 코드와 같다.
export const REPEAT_CODES = Object.freeze([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
]);

export const PAD_CTX = Object.freeze({ world: 'world', gym: 'gym', menu: 'menu' });

const DIRS = ['up', 'down', 'left', 'right'];
const ARROW = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
};

// 장면마다 버튼이 누르는 키. 문서(docs/gamepad-mapping.md)와 같아야 한다.
export const PAD_MAPS = Object.freeze({
  // 월드: 걷기는 누르고 있는 동안, E 는 한 번 눌림
  world: Object.freeze({
    ...ARROW,
    a: 'KeyE',
    b: 'ShiftLeft', // 누르고 있으면 달리기
    rt: 'ShiftRight',
    x: 'KeyT', // 걷기 건너뛰기
    y: 'KeyN', // 지도
    start: 'KeyH', // 도움말
  }),
  // 박스: 방향은 한 번 치는 입력, A 는 스페이스(시작, 당기기)
  gym: Object.freeze({
    ...ARROW,
    a: 'Space',
    b: 'Escape', // 박스에서 나가기
    x: 'KeyR', // 다시 준비하기
    y: 'KeyT', // 시간 압축 배속 바꾸기(시작 전)
    lb: 'Digit1', // 데드리프트 연습
    rb: 'Digit2', // 버피 연습
    lt: 'Digit3', // 로잉 연습
    rt: 'Enter', // 원판 끼우기
    l3: 'Backspace', // 바깥 원판 빼기
    r3: 'KeyM', // 소리
    back: 'KeyW', // 다음 WOD
    start: 'KeyH',
  }),
  // 메뉴(캐릭터 만들기, 옷장, 도움말): 확인과 닫기
  menu: Object.freeze({
    ...ARROW,
    a: 'Enter',
    b: 'Escape',
    x: 'Digit1', // 도움말의 소리
    y: 'Digit2', // 도움말의 움직임 줄이기
    lb: 'Tab',
    rb: 'Tab',
    lt: 'Digit3', // 도움말의 안내 글자(STEP 18). 옷장과 캐릭터 만들기는 3, 4, 5 를 아무 일 없이 삼킨다
    back: 'Digit4', // 도움말의 패드 켜기와 끄기(트리거보다 일부러 눌러야 하는 버튼)
    rt: 'Digit5', // 도움말의 스틱 데드존
    r3: 'Digit6', // 도움말의 패드 진동(STEP 24). 오른쪽 스틱 누르기라 일부러 눌러야 한다
    start: 'KeyH',
  }),
});

// 박스 연습의 짝 운동(STEP 25-1). 패드 버튼이 다 쓰여 새 운동(키보드 8 9 0)을 따로 둘 버튼이 없다.
// 그래서 연습 중인 운동의 버튼을 한 번 더 누르면 짝 운동으로 바뀐다: LB 데드리프트와 스러스터, RB 버피와 월볼, LT 로잉과 스키에르그.
// 키는 첫 운동의 코드이고 값은 짝 운동의 코드다(main.js 의 PRACTICE_KEY 와 같은 키 코드).
export const PRACTICE_PAIRS = Object.freeze({ Digit1: 'Digit0', Digit2: 'Digit9', Digit3: 'Digit8' });
const PAIR_FIRST = Object.freeze(
  Object.fromEntries(Object.entries(PRACTICE_PAIRS).map(([first, second]) => [second, first])),
);

// 짝 운동의 코드면 그 짝의 첫 운동 코드(패드로는 그 버튼을 두 번 누른다). 아니면 null.
export const practicePairFirstOf = (code) => PAIR_FIRST[code] ?? null;

// 패드 버튼이 보낼 연습 코드. current 는 지금 연습 중인 운동의 키 코드(연습이 아니면 null).
// 지금 하는 운동의 버튼을 또 누르면 짝으로, 그 밖에는 원래 코드(첫 누름은 STEP 25 와 같다).
export function padPracticeCode(code, current) {
  const second = PRACTICE_PAIRS[code];
  if (!second) return code;
  return current === code ? second : code;
}

const TAP_CTX = new Set(['gym', 'menu']);
const AXIS_OF = { up: 'v', down: 'v', left: 'h', right: 'h' };
const TRIGGERS = ['lt', 'rt'];
const REPEAT_SET = new Set(REPEAT_CODES);

export function createPadState() {
  return { held: {}, stick: {}, trig: {}, blocked: {}, tapDir: null, suppress: [] };
}

function buttonDown(b) {
  if (b == null) return false;
  if (typeof b === 'boolean') return b;
  if (typeof b === 'number') return b > 0.5;
  return !!b.pressed || (typeof b.value === 'number' && b.value > 0.5);
}

// 트리거 값(0~1). 아날로그 값이 있으면 그것을, 없으면 눌림 여부를 1 과 0 으로
function triggerValue(b) {
  if (b == null) return 0;
  if (typeof b === 'boolean') return b ? 1 : 0;
  if (typeof b === 'number') return Number.isFinite(b) ? b : 0;
  if (typeof b.value === 'number' && Number.isFinite(b.value)) return b.value;
  return b.pressed ? 1 : 0;
}

function axisOf(snap, i) {
  const v = snap?.axes?.[i];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

// 지금 스냅샷에서 눌린 입력 이름들: 'a', 'stick:up', 'dpad:left' 같은 것. 스틱과 트리거는 히스테리시스를 거친다.
// prev 는 지난 상태(stick, trig, blocked, tapDir). 돌려주는 값의 stick, trig, blocked, tapDir 이 다음 상태가 된다.
// tune: 스틱 문턱 { on, off }(데드존 설정). 없으면 기존 값.
function readSources(snap, prev, tap, tune = STICK_TUNE.normal) {
  const prevStick = prev.stick ?? {};
  const prevTrig = prev.trig ?? {};
  const prevBlocked = prev.blocked ?? {};
  const prevTapDir = prev.tapDir ?? null;
  const pressed = [];
  const stick = {};
  const blocked = {};
  const lx = axisOf(snap, 0);
  const ly = axisOf(snap, 1);
  const level = { up: -ly, down: ly, left: -lx, right: lx };
  for (const d of DIRS) {
    if (prevBlocked[d] && level[d] > tune.off) {
      blocked[d] = true; // 대각선에서 버려진 방향: STICK_OFF 밑으로 내려갈 때까지 켜지 않는다
      stick[d] = false;
    } else {
      stick[d] = prevStick[d] ? level[d] > tune.off : level[d] > tune.on;
    }
  }
  // 반대 방향이 함께 켜지면(극단 값 떨림) 센 쪽만 남긴다
  if (stick.up && stick.down) {
    if (level.up >= level.down) stick.down = false;
    else stick.up = false;
  }
  if (stick.left && stick.right) {
    if (level.left >= level.right) stick.right = false;
    else stick.left = false;
  }

  let kept = DIRS.filter((d) => stick[d]);
  let tapDir = null;
  if (tap && kept.length > 1) {
    // 대각선: 이미 쥐고 있던 축을 우선하고, 없으면 더 센 축 하나. 나머지 축은 눌림에서 빼고 막아 둔다.
    const prevAxis = prevTapDir ? AXIS_OF[prevTapDir] : null;
    const pick =
      kept.find((d) => AXIS_OF[d] === prevAxis) ?? [...kept].sort((p, q) => level[q] - level[p])[0];
    for (const d of kept) {
      if (AXIS_OF[d] === AXIS_OF[pick]) continue;
      stick[d] = false;
      blocked[d] = true;
    }
    kept = kept.filter((d) => AXIS_OF[d] === AXIS_OF[pick]);
    tapDir = pick;
  } else if (kept.length) {
    tapDir = kept[0];
  }
  for (const d of kept) pressed.push(`stick:${d}`);

  const trig = {};
  for (const name of TRIGGERS) {
    const v = triggerValue(snap?.buttons?.[PAD_BUTTON[name]]);
    trig[name] = prevTrig[name] ? v > TRIGGER_OFF : v > TRIGGER_ON;
    if (trig[name]) pressed.push(name);
  }

  for (const name of Object.keys(PAD_BUTTON)) {
    if (TRIGGERS.includes(name)) continue;
    if (buttonDown(snap?.buttons?.[PAD_BUTTON[name]])) {
      pressed.push(DIRS.includes(name) ? `dpad:${name}` : name);
    }
  }
  return { pressed, stick, trig, blocked, tapDir };
}

const mapKeyOf = (source) => source.slice(source.indexOf(':') + 1);

const codesOf = (held) => new Set(Object.values(held).filter((c) => c));

function diff(before, after) {
  const prev = codesOf(before);
  const next = codesOf(after);
  const events = [];
  for (const code of prev) if (!next.has(code)) events.push({ type: 'up', code });
  for (const code of next) if (!prev.has(code)) events.push({ type: 'down', code });
  return events;
}

// 한 번 읽기. snap 이 없거나 ctx 가 없으면 모두 뗀 것으로 친다(패드가 뽑힘, 글 치는 중, 창이 가려짐).
// tune: 스틱 문턱 { on, off }. 생략하면 기존 값(normal)이다.
// 돌려주는 값: { state, events: [{ type: 'down' | 'up', code, repeat? }] }
// practice: 박스에서 지금 연습 중인 운동의 키 코드(없으면 null). 연습 버튼을 또 누르면 짝 운동 코드를 보낸다.
export function padStep(state, snap, ctx, tune = STICK_TUNE.normal, { practice = null } = {}) {
  const map = PAD_MAPS[ctx];
  if (!snap || !map) return padReleaseAll(state, snap, tune);
  const tap = TAP_CTX.has(ctx);
  const { pressed, stick, trig, blocked, tapDir } = readSources(snap, state, tap, tune);

  const suppress = state.suppress.filter((s) => pressed.includes(s));
  const held = {};
  for (const [s, code] of Object.entries(state.held)) if (pressed.includes(s)) held[s] = code;
  for (const s of pressed) {
    if (s in held || suppress.includes(s)) continue;
    const code = map[mapKeyOf(s)] ?? null; // 매핑이 없는 버튼도 뗄 때까지는 자리를 잡아 둔다
    // 누를 때 정한 코드는 뗄 때까지 그대로다(누르는 사이 운동이 바뀌어도 같은 코드로 뗀다)
    held[s] = ctx === PAD_CTX.gym && code ? padPracticeCode(code, practice) : code;
  }
  const events = diff(state.held, held);
  if (ctx === PAD_CTX.world) {
    // 이미 눌려 있던 걷기와 달리기 키는 키 반복처럼 다시 보낸다(새로 눌린 것은 위 diff 가 보냈다)
    const before = codesOf(state.held);
    for (const code of codesOf(held)) {
      if (before.has(code) && REPEAT_SET.has(code))
        events.push({ type: 'down', code, repeat: true });
    }
  }
  return { state: { held, stick, trig, blocked, tapDir, suppress }, events };
}

// 눌린 것을 모두 뗀다. 그 순간 눌려 있던 입력은 한 번 떼기 전까지 다시 먹지 않는다.
export function padReleaseAll(state, snap, tune = STICK_TUNE.normal) {
  if (!snap) return { state: createPadState(), events: diff(state.held, {}) };
  const { pressed, stick, trig, blocked } = readSources(snap, state, false, tune);
  return {
    state: { held: {}, stick, trig, blocked, tapDir: null, suppress: pressed },
    events: diff(state.held, {}),
  };
}

// 브라우저 Gamepad(또는 시험용 객체)를 스냅샷 모양으로. 못 읽으면 null.
// 트리거(LT, RT)는 히스테리시스를 위해 아날로그 값을 남기고, 나머지 버튼은 눌림 여부만 남긴다.
export function snapshotOf(pad) {
  if (!pad || typeof pad !== 'object') return null;
  const trigIdx = new Set(TRIGGERS.map((n) => PAD_BUTTON[n]));
  const buttons = Array.from(pad.buttons ?? [], (b, i) =>
    trigIdx.has(i) ? triggerValue(b) : buttonDown(b),
  );
  const axes = Array.from(pad.axes ?? [], (v) =>
    typeof v === 'number' && Number.isFinite(v) ? v : 0,
  );
  return { buttons, axes };
}

// 스냅샷 여러 개를 하나로: 버튼은 OR(트리거는 큰 값), 축은 절댓값이 큰 쪽. 없으면 null.
export function mergeSnapshots(list) {
  const snaps = (list ?? []).filter(Boolean);
  if (snaps.length === 0) return null;
  if (snaps.length === 1) return snaps[0];
  const nb = Math.max(...snaps.map((s) => s.buttons.length));
  const na = Math.max(...snaps.map((s) => s.axes.length));
  const buttons = Array.from({ length: nb }, (_, i) => {
    const vs = snaps.map((s) => s.buttons[i]).filter((v) => v !== undefined);
    if (vs.some((v) => typeof v === 'number')) {
      return Math.max(...vs.map((v) => (typeof v === 'number' ? v : v ? 1 : 0)));
    }
    return vs.some(Boolean);
  });
  const axes = Array.from({ length: na }, (_, i) => {
    let best = 0;
    for (const s of snaps) {
      const v = s.axes[i] ?? 0;
      if (Math.abs(v) > Math.abs(best)) best = v;
    }
    return best;
  });
  return { buttons, axes };
}
