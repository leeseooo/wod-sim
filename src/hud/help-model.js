// 도움말 창의 내용과 키 규칙. 순수 모듈이다(DOM, 시계를 모른다). 그리는 일은 help.js 가 한다.
// 키 설명은 main.js 의 keydown 과 같아야 한다. help-model.test.js 가 코드 이름을 한 번씩 확인한다.
// 키보드 글자와 패드 버튼 이름은 표기(mode)로 바꾼다(core/hints.js). 인수를 생략하면 지금까지의 키보드 글자다.
import { dirLabel, keyLabel, keyLabelStrict, keyLabels } from '../core/hints.js';
import { listKeyText } from './box-hint-model.js';

export const HELP_TITLE = '도움말';

// 한 줄: codes 는 누르는 키 코드(DIR 이면 걷기 방향), text 는 하는 일. 글자는 표기(mode)에 맞춰 만든다.
// keysOf 는 키 표에 없는 글자를 표기에 맞춰 만드는 함수다(WOD 목록의 위아래, STEP 27).
// 패드 버튼 이름은 여기 적지 않는다. 장면 ctx 에서 그 코드를 보내는 버튼을 core/hints.js 가 PAD_MAPS 에서 찾는다.
const DIR = 'dir';
const SECTION_SRC = Object.freeze([
  {
    id: 'walk',
    title: '동네 걷기',
    lead: '집에서 시작해 박스까지 걸어간다.',
    ctx: 'world',
    rows: [
      { codes: DIR, text: '걷기' },
      { codes: ['ShiftLeft'], text: '누르고 있으면 달리기' },
      { codes: ['KeyE'], text: '문, 침대, 옷장, 사람 앞에서 누르기' },
      { codes: ['KeyN'], text: '지도 크게 보기와 작게 보기' },
      { codes: ['KeyT'], text: '걷기 건너뛰고 박스 앞으로 가기' },
    ],
  },
  {
    id: 'gym',
    title: '박스 안 운동',
    lead: '와드는 시작하면 도중에 멈출 수 없다.',
    ctx: 'gym',
    rows: [
      { codes: ['Space'], text: '와드 시작, 막대와 표시에 맞춰 톡 누르기' },
      { keysOf: listKeyText, text: 'WOD 목록 펴고 고르기(시작 화면)' },
      { codes: ['KeyW'], text: '다음 WOD 고르기' },
      { codes: ['Digit1', 'Digit2', 'Digit3'], text: '데드리프트, 버피, 로잉 연습' },
      { codes: ['Digit8', 'Digit9', 'Digit0'], sep: ', ', text: '스키에르그, 월볼, 스러스터 연습' },
      { codes: ['KeyR'], text: '다시 준비하기' },
      { codes: ['Escape'], text: '박스에서 나가기' },
      { codes: ['KeyM'], text: '소리 켜고 끄기' },
      { codes: ['KeyT'], strict: true, text: '시간 압축 배속 바꾸기(실시간, 5배속, 10배속, 30배속). 시작 전에만' },
    ],
  },
  {
    // STEP 25-1: 크로스핏을 몰라도 여섯 운동이 무슨 동작이고 언제 1회가 되는지 한 줄씩
    id: 'moves',
    title: '운동 6가지',
    lead: '모두 막대가 밝은 구간에 오면 톡, 이어서 표시가 오면 톡 누른다.',
    ctx: 'gym',
    rows: [
      { keys: '데드리프트', text: '바닥의 바벨을 들고 끝까지 일어선다. 서면 1회.' },
      { keys: '버피', text: '엎드렸다 일어나 점프한다. 점프하면 1회.' },
      { keys: '로잉', text: '앉아서 손잡이를 몸쪽으로 당긴다. 거리(m)를 채우면 끝.' },
      { keys: '스키에르그', text: '서서 위의 손잡이를 끌어내린다. 거리(m)를 채우면 끝.' },
      { keys: '월볼', text: '앉았다 일어서며 공을 벽 표적에 던진다. 표적에 닿으면 1회.' },
      { keys: '스러스터', text: '앉았다 일어서며 바벨을 머리 위로 민다. 팔을 다 펴면 1회.' },
    ],
  },
  {
    id: 'words',
    title: '낱말 뜻',
    lead: '박스에서 쓰는 말을 쉬운 말로 풀었다.',
    ctx: 'gym',
    rows: [
      { keys: 'WOD', text: '오늘 할 운동 묶음' },
      { keys: 'AMRAP', text: '정해진 시간 안에 최대한 많이 돌기' },
      { keys: '포 타임', text: '정해진 양을 가장 빨리 끝내기' },
      { keys: "Rx'd", text: '정식 무게 그대로 하기' },
      { keys: 'Scaled', text: '무게를 가볍게 줄여서 하기' },
      { keys: 'NO REP', text: '동작이 모자라 1회로 안 셈. 지쳤으면 잠깐 쉬면 힘이 돌아온다' },
      { keys: 'PERFECT, GOOD', text: '누른 때(박자)가 맞았다는 뜻. 횟수를 셌는지는 NO REP 로 따로 알려 준다' },
      { keys: 'EMOM', text: '1분마다 정한 만큼 하고, 빨리 끝내면 남은 시간은 쉬기' },
    ],
  },
  {
    id: 'week',
    title: '하루와 일주일',
    lead: '침대에서 자야 다음 날이 된다.',
    ctx: 'world',
    rows: [
      { keys: '컨디션', text: '판을 할수록 닳고, 자면 돌아온다. 낮으면 쉬는 편이 좋다.' },
      { keys: '요일', text: '요일마다 오늘의 훈련이 다르고 일요일은 쉬는 날이다.' },
      { keys: '코치', text: '박스의 코치에게 말을 걸면 이번 주 목표를 알려 준다.' },
      { keys: '대회', text: '7일째에 박스 접수판에서 첫 대회 박스 오픈에 나갈 수 있다.' },
    ],
  },
]);

// 표기에 맞춘 도움말 묶음. 키보드는 지금까지의 글자 그대로다.
export function helpSections(mode = 'keyboard') {
  return SECTION_SRC.map((s) => ({
    id: s.id,
    title: s.title,
    lead: s.lead,
    rows: s.rows.map((r) => ({
      keys:
        r.keys ??
        r.keysOf?.(mode) ??
        (r.codes === DIR
          ? dirLabel(mode)
          : r.strict
            ? r.codes.map((c) => keyLabelStrict(c, s.ctx, mode)).join(' ')
            : keyLabels(r.codes, s.ctx, mode, mode === 'pad' && r.sep ? r.sep : ' ')),
      text: r.text,
    })),
  }));
}

export const HELP_SECTIONS = Object.freeze(helpSections('keyboard'));

// 창 맨 위 한 줄
export const helpSub = (mode = 'keyboard') =>
  mode === 'pad' ? 'Start 버튼으로 언제든 다시 열 수 있어요' : 'H 키로 언제든 다시 열 수 있어요';

// 창 안에서 누르는 키(메뉴 장면). 글자는 표기에 맞춘다.
export function helpKeyHints(mode = 'keyboard') {
  return [
    { keys: keyLabel('Digit1', 'menu', mode), text: '소리' },
    { keys: keyLabel('Digit2', 'menu', mode), text: '움직임 줄이기' },
    { keys: keyLabels(['KeyH', 'Escape', 'Enter'], 'menu', mode, ', '), text: '닫기' },
  ];
}
export const HELP_KEY_HINTS = Object.freeze(helpKeyHints('keyboard'));

export const HELP_CLOSE_CODES = Object.freeze(['KeyH', 'Escape', 'Enter']);

// 창이 열려 있을 때 키 하나가 뜻하는 것: 'close' | 'sound' | 'motion' | 'hint' | 'pad' | 'deadzone' | 'rumble' | null
// 3, 4, 5, 6(안내 글자, 패드 켜기, 스틱 데드존, 패드 진동)은 컨트롤러 설정이다. 패드로는 메뉴 매핑의 LT, Back, RT, R3 으로 누른다.
export function helpIntent(code) {
  if (HELP_CLOSE_CODES.includes(code)) return 'close';
  if (code === 'Digit1' || code === 'Numpad1') return 'sound';
  if (code === 'Digit2' || code === 'Numpad2') return 'motion';
  if (code === 'Digit3' || code === 'Numpad3') return 'hint';
  if (code === 'Digit4' || code === 'Numpad4') return 'pad';
  if (code === 'Digit5' || code === 'Numpad5') return 'deadzone';
  if (code === 'Digit6' || code === 'Numpad6') return 'rumble';
  return null;
}

// H 로 도움말을 열 수 있는 때인가. 판이 도는 중, 장면 전환 중, 다른 창이 떠 있을 때는 안 된다.
export function canOpenHelp({ phase, busy, otherOpen, helpOpen }) {
  if (helpOpen) return false;
  if (busy || otherOpen) return false;
  return phase !== 'run';
}

// 첫 방문 안내: 프로필이 없던(진짜 처음인) 사람에게, 아직 안 봤을 때만 자동으로 띄운다
export function shouldAutoOpenIntro({ wasNewPlayer, introSeen }) {
  return wasNewPlayer === true && introSeen !== true;
}
