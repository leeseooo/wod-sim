import { describe, expect, it } from 'vitest';
import { PAD_MAPS } from './gamepad.js';
import {
  DIR_LABEL,
  KEY_LABEL,
  PAD_LABEL,
  createEmitGuard,
  createMouseGate,
  dirLabel,
  dirRo,
  hintModeOf,
  keyLabel,
  keyLabelStrict,
  keyLabels,
  padButtonOf,
  padCanPress,
  withReul,
  withRo,
} from './hints.js';

describe('표기 정하기', () => {
  it('설정이 키보드나 패드면 장치와 상관없이 그대로', () => {
    expect(hintModeOf('keyboard', 'pad')).toBe('keyboard');
    expect(hintModeOf('pad', 'keyboard')).toBe('pad');
  });
  it('자동이면 마지막 입력 장치를 따른다(모르면 키보드)', () => {
    expect(hintModeOf('auto', 'pad')).toBe('pad');
    expect(hintModeOf('auto', 'keyboard')).toBe('keyboard');
    expect(hintModeOf('auto', undefined)).toBe('keyboard');
    expect(hintModeOf(undefined, undefined)).toBe('keyboard');
  });
});

describe('키 코드에서 패드 버튼 찾기(PAD_MAPS 를 거꾸로 읽는다)', () => {
  it('이름 있는 버튼마다 장면별로 되찾는 버튼이 정확히 이렇다', () => {
    // 같은 코드를 여러 버튼이 보내면 표에서 먼저 나온 것(메뉴의 Tab 은 lb)
    const expected = {
      world: { KeyE: 'a', ShiftLeft: 'b', ShiftRight: 'rt', KeyT: 'x', KeyN: 'y', KeyH: 'start' },
      gym: {
        Space: 'a',
        Escape: 'b',
        KeyR: 'x',
        KeyT: 'y',
        Digit1: 'lb',
        Digit2: 'rb',
        Digit3: 'lt',
        Enter: 'rt',
        Backspace: 'l3',
        KeyM: 'r3',
        KeyW: 'back',
        KeyH: 'start',
      },
      menu: {
        Enter: 'a',
        Escape: 'b',
        Digit1: 'x',
        Digit2: 'y',
        Tab: 'lb',
        Digit3: 'lt',
        Digit4: 'back',
        Digit5: 'rt',
        Digit6: 'r3',
        KeyH: 'start',
      },
    };
    for (const [ctx, table] of Object.entries(expected)) {
      for (const [code, btn] of Object.entries(table)) {
        expect(padButtonOf(code, ctx), `${ctx} ${code}`).toBe(btn);
      }
    }
    // 이름 있는 버튼은 빠짐없이 위 표에 들어 있다(PAD_MAPS 에 버튼이 늘면 여기서 걸린다)
    for (const [ctx, map] of Object.entries(PAD_MAPS)) {
      const named = Object.keys(map).filter((btn) => PAD_LABEL[btn]);
      const covered = new Set(Object.values(expected[ctx]));
      for (const btn of named) {
        if (['rb'].includes(btn) && ctx === 'menu') continue; // 메뉴의 RB 는 LB 와 같은 Tab 이라 LB 로 보인다
        expect(covered.has(btn), `${ctx} ${btn}`).toBe(true);
      }
    }
  });
  it('장면마다 같은 키도 다른 버튼이다', () => {
    expect(keyLabel('KeyE', 'world', 'pad')).toBe('A');
    expect(keyLabel('Space', 'gym', 'pad')).toBe('A');
    expect(keyLabel('Escape', 'gym', 'pad')).toBe('B');
    expect(keyLabel('KeyR', 'gym', 'pad')).toBe('X');
    // 박스의 Y 는 비었다(조작 바꾸기가 없어졌다, STEP 21-4). 메뉴의 Tab 은 그대로 LB
    expect(keyLabel('Tab', 'gym', 'pad')).toBe('Tab');
    expect(keyLabel('Tab', 'menu', 'pad')).toBe('LB');
    expect(keyLabel('Digit1', 'menu', 'pad')).toBe('X');
    expect(keyLabel('Digit1', 'gym', 'pad')).toBe('LB');
    expect(keyLabel('KeyH', 'world', 'pad')).toBe('Start');
    // 도움말의 3, 4, 5 는 메뉴에서 LT, Back, RT
    expect(keyLabels(['Digit3', 'Digit4', 'Digit5'], 'menu', 'pad')).toBe('LT Back RT');
    expect(keyLabels(['Digit3', 'Digit4', 'Digit5'], 'menu', 'keyboard')).toBe('3 4 5');
  });
  it('없는 장면이나 없는 키는 null', () => {
    expect(padButtonOf('KeyE', 'nowhere')).toBeNull();
    expect(padButtonOf('KeyZ', 'world')).toBeNull();
    expect(padCanPress('KeyE', 'world')).toBe(true);
    expect(padCanPress('KeyE', 'gym')).toBe(false);
  });
});

describe('박스 연습의 짝 운동 표기(STEP 25-1)', () => {
  it('새 운동 키는 박스 패드 표기에서 짝 버튼 두 번이다', () => {
    expect(keyLabel('Digit0', 'gym', 'pad')).toBe('LB 두 번');
    expect(keyLabel('Digit9', 'gym', 'pad')).toBe('RB 두 번');
    expect(keyLabel('Digit8', 'gym', 'pad')).toBe('LT 두 번');
    expect(padCanPress('Digit0', 'gym')).toBe(true);
    expect(keyLabelStrict('Digit0', 'gym', 'pad')).toBe('LB 두 번');
  });

  it('키보드 표기와 다른 장면은 그대로다', () => {
    expect(keyLabel('Digit0', 'gym', 'keyboard')).toBe('0');
    expect(keyLabel('Digit0', 'menu', 'pad')).toBe('0');
    expect(padCanPress('Digit0', 'menu')).toBe(false);
    expect(padButtonOf('Digit0', 'gym')).toBe(null);
  });
});

describe('패드 이벤트 표시와 마우스 문턱', () => {
  it('emit 표시는 안에서만 켜지고 끝나면 이전 값으로 돌아간다', () => {
    const g = createEmitGuard();
    expect(g.isEmitting()).toBe(false);
    expect(g.run(() => g.isEmitting())).toBe(true);
    expect(g.isEmitting()).toBe(false);
  });
  it('겹쳐 불러도 안쪽이 바깥 표시를 꺼 버리지 않는다', () => {
    const g = createEmitGuard();
    g.run(() => {
      g.run(() => expect(g.isEmitting()).toBe(true));
      expect(g.isEmitting()).toBe(true);
    });
    expect(g.isEmitting()).toBe(false);
  });
  it('던져도 표시가 남지 않는다', () => {
    const g = createEmitGuard();
    expect(() =>
      g.run(() => {
        throw new Error('x');
      }),
    ).toThrow('x');
    expect(g.isEmitting()).toBe(false);
  });
  it('움직임 0 이나 이상한 값은 마우스를 쓴 것이 아니다', () => {
    const m = createMouseGate();
    expect(m.feed(0, 0, 1)).toBe(false);
    expect(m.feed(undefined, undefined, 2)).toBe(false);
    expect(m.feed(NaN, NaN, 3)).toBe(false);
  });
  it('작은 떨림 하나는 안 치고, 짧은 시간에 합쳐 문턱(3px)을 넘으면 친다', () => {
    const m = createMouseGate();
    expect(m.feed(1, 0, 100)).toBe(false);
    expect(m.feed(0, 1, 120)).toBe(false);
    expect(m.feed(1, 1, 140)).toBe(true); // 합 4
    expect(m.feed(1, 0, 160)).toBe(false); // 다시 처음부터 센다
  });
  it('시간이 한참 지난 떨림은 합치지 않는다', () => {
    const m = createMouseGate();
    expect(m.feed(2, 0, 0)).toBe(false);
    expect(m.feed(2, 0, 1000)).toBe(false); // 창(250ms)을 넘어 따로 센다
    expect(m.feed(3, 0, 1010)).toBe(true);
  });
  it('한 번에 크게 움직이면 바로 친다', () => {
    expect(createMouseGate().feed(10, -4, 5)).toBe(true);
  });
});

describe('안내 글자', () => {
  it('키보드 표기는 지금까지의 글자다', () => {
    expect(keyLabel('KeyE', 'world')).toBe('E');
    expect(keyLabel('Escape', 'gym')).toBe('Esc');
    expect(keyLabel('ShiftLeft', 'world')).toBe('Shift');
    expect(keyLabel('Digit3', 'gym')).toBe('3');
    expect(keyLabel('KeyZ', 'gym')).toBe('KeyZ'); // 모르는 코드는 이름 그대로
    for (const code of Object.keys(KEY_LABEL))
      expect(keyLabel(code, 'gym', 'keyboard')).toBe(KEY_LABEL[code]);
  });
  it('패드 표기인데 그 장면에 버튼이 없으면 키보드 글자를 둔다', () => {
    expect(keyLabel('KeyE', 'gym', 'pad')).toBe('E');
  });
  it('엄격 표기는 패드 버튼이 없는 키에 「키보드」를 붙인다', () => {
    expect(keyLabelStrict('KeyB', 'gym', 'pad')).toBe('키보드 B');
    expect(keyLabelStrict('KeyB', 'gym', 'keyboard')).toBe('B');
    expect(keyLabelStrict('KeyR', 'gym', 'pad')).toBe('X');
  });
  it('여러 키를 이어 붙인다', () => {
    expect(keyLabels(['Digit1', 'Digit2', 'Digit3'], 'gym')).toBe('1 2 3');
    expect(keyLabels(['Digit1', 'Digit2', 'Digit3'], 'gym', 'pad')).toBe('LB RB LT');
    expect(keyLabels(['KeyH', 'Escape', 'Enter'], 'menu', 'keyboard', ', ')).toBe('H, Esc, Enter');
    expect(keyLabels(['KeyH', 'Escape', 'Enter'], 'menu', 'pad', ', ')).toBe('Start, B, A');
  });
  it('방향 글자', () => {
    expect(dirLabel()).toBe(DIR_LABEL.keyboard);
    expect(dirLabel('keyboard')).toBe('방향키');
    expect(dirLabel('pad')).toBe('왼쪽 스틱');
    expect(dirRo('keyboard')).toBe('방향키로');
    expect(dirRo('pad')).toBe('왼쪽 스틱으로');
  });
  it('조사: 받침이 있으면 으로와 을, 없으면 로와 를', () => {
    expect(withRo('E')).toBe('E 로');
    expect(withRo('N')).toBe('N 으로');
    expect(withRo('Tab')).toBe('Tab 으로');
    expect(withRo('Back')).toBe('Back 으로');
    expect(withRo('A')).toBe('A 로');
    expect(withReul('A')).toBe('A 를');
    expect(withReul('Back')).toBe('Back 을');
  });
  it('조사는 글자를 한국어로 읽은 끝소리로 정한다(라벨이 늘면 여기서 걸린다)', () => {
    // 받침이 있게 읽히는 글자: 엔, 엠, 탭, 삼, 백, 스틱. 알(R)과 일(1)의 ㄹ 받침은 로를 쓴다.
    const batchim = {
      E: false,
      T: false,
      N: true,
      H: false,
      R: false,
      W: false,
      M: true,
      B: false,
      Space: false,
      Tab: true,
      Esc: false,
      Enter: false,
      Backspace: false,
      Delete: false,
      Shift: false,
      1: false,
      2: false,
      3: true,
      4: false,
      5: false,
      6: true,
      8: false,
      9: false,
      0: true,
      A: false,
      X: false,
      Y: false,
      LB: false,
      RB: false,
      LT: false,
      RT: false,
      Back: true,
      Start: false,
      L3: false,
      R3: false,
      방향키: false,
      '왼쪽 스틱': true,
    };
    const labels = new Set([
      ...Object.values(KEY_LABEL),
      ...Object.values(PAD_LABEL),
      ...Object.values(DIR_LABEL),
    ]);
    expect([...labels].sort()).toEqual(Object.keys(batchim).sort());
    for (const [label, has] of Object.entries(batchim)) {
      expect(withRo(label), label).toBe(`${label} ${has ? '으로' : '로'}`);
      expect(withReul(label), label).toBe(`${label} ${has ? '을' : '를'}`);
    }
  });
  it('사람이 읽는 글자에 가운뎃점과 줄표가 없다', () => {
    const all = JSON.stringify([KEY_LABEL, PAD_LABEL, DIR_LABEL]);
    expect(all).not.toMatch(/[·—]/);
  });
});
