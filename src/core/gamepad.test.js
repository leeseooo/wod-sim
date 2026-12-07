import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WALK_CODES, RUN_CODES, INTERACT_CODE } from '../world/input.js';
import { SKIP_CODE } from '../world/walk-skip.js';
import { WORLD_BLOCKED_KEYS } from '../world/flow.js';
import { keyAction as creatorKey } from '../hud/creator-model.js';
import { keyAction as platesKey } from '../hud/plates-model.js';
import { helpIntent } from '../hud/help-model.js';
import { createWallet } from './economy.js';
import { SLOTS } from '../data/shop-items.js';
import { reduceKey } from '../hud/wardrobe-model.js';
import {
  PAD_BUTTON,
  PAD_MAPS,
  REPEAT_CODES,
  STICK_OFF,
  STICK_ON,
  STICK_TUNE,
  stickTuneOf,
  TRIGGER_OFF,
  TRIGGER_ON,
  createPadState,
  mergeSnapshots,
  padReleaseAll,
  padPracticeCode,
  padStep,
  practicePairFirstOf,
  PRACTICE_PAIRS,
  snapshotOf,
} from './gamepad.js';

// 스냅샷 만들기: 눌린 버튼 이름 목록과 왼쪽 스틱
const snap = (names = [], lx = 0, ly = 0) => {
  const buttons = Array.from({ length: 17 }, () => false);
  for (const n of names) buttons[PAD_BUTTON[n]] = true;
  return { buttons, axes: [lx, ly, 0, 0] };
};

// 여러 스냅샷을 차례로 넣고 이벤트를 모은다
function run(ctx, frames, state = createPadState()) {
  const all = [];
  let st = state;
  for (const f of frames) {
    const r = padStep(st, f, ctx);
    st = r.state;
    all.push(...r.events);
  }
  return { state: st, events: all };
}
const d = (code) => ({ type: 'down', code });
const u = (code) => ({ type: 'up', code });
const rep = (code) => ({ type: 'down', code, repeat: true });
// 트리거는 아날로그 값으로 넣는다
const analog = (name, v) => {
  const s = snap();
  s.buttons[PAD_BUTTON[name]] = v;
  return s;
};

describe('컨트롤러: 버튼 매핑', () => {
  it('월드: 십자키는 방향키, A 는 E, B 는 Shift', () => {
    const { events } = run('world', [snap(['up']), snap(['up', 'a', 'b']), snap([])]);
    expect(events).toEqual([
      d('ArrowUp'),
      d('KeyE'),
      d('ShiftLeft'),
      rep('ArrowUp'), // 이미 눌려 있던 걷기 키는 키 반복처럼 다시 간다
      u('ArrowUp'),
      u('KeyE'),
      u('ShiftLeft'),
    ]);
  });

  it('박스: A 는 스페이스, 메뉴: A 는 Enter, B 는 Escape', () => {
    expect(run('gym', [snap(['a']), snap([])]).events).toEqual([d('Space'), u('Space')]);
    expect(run('menu', [snap(['a', 'b'])]).events).toEqual([d('Enter'), d('Escape')]);
  });

  it('누르고 있어도 새 keydown 은 한 번이다(E 와 박스 키는 반복이 없다)', () => {
    const frames = Array.from({ length: 30 }, () => snap(['a']));
    expect(run('world', frames).events).toEqual([d('KeyE')]);
    expect(run('gym', frames).events).toEqual([d('Space')]);
    // 박스에서는 방향키도 반복하지 않는다
    expect(
      run(
        'gym',
        Array.from({ length: 5 }, () => snap(['up'])),
      ).events,
    ).toEqual([d('ArrowUp')]);
  });

  it('월드에서 눌려 있는 걷기와 달리기 키는 프레임마다 repeat 로 다시 간다', () => {
    const r = run('world', [snap(['up', 'b']), snap(['up', 'b']), snap(['up', 'b'])]);
    expect(r.events).toEqual([
      d('ShiftLeft'),
      d('ArrowUp'),
      rep('ShiftLeft'),
      rep('ArrowUp'),
      rep('ShiftLeft'),
      rep('ArrowUp'),
    ]);
    // 장면이 박스로 바뀌면 다시 보내지 않고, 뗄 때는 처음 코드로 뗀다
    const g = run('gym', [snap(['up', 'b'])], r.state);
    expect(g.events).toEqual([]);
    expect(padStep(g.state, snap(), 'gym').events).toEqual([u('ShiftLeft'), u('ArrowUp')]);
  });

  it('repeat 로 보내는 코드는 월드 입력이 아는 걷기와 달리기 코드와 같다', () => {
    expect([...REPEAT_CODES].sort()).toEqual(
      [...Object.keys(WALK_CODES), ...Object.keys(RUN_CODES)].sort(),
    );
  });

  it('스틱을 민 채 월드 입력이 지워져도 다음 프레임에 repeat 로 다시 이어진다', () => {
    const a = padStep(createPadState(), snap([], 0, -0.9), 'world');
    expect(a.events).toEqual([d('ArrowUp')]);
    // (바깥이 걷기 상태를 지운 프레임) 패드는 계속 눌려 있고 repeat 만 다시 간다
    expect(padStep(a.state, snap([], 0, -0.9), 'world').events).toEqual([rep('ArrowUp')]);
  });

  it('매핑이 없는 버튼은 아무 이벤트도 만들지 않는다', () => {
    expect(run('world', [snap(['lb', 'back']), snap([])]).events).toEqual([]);
  });

  it('누른 순간의 장면으로 코드를 정하고, 뗄 때도 그 코드로 뗀다', () => {
    const a = padStep(createPadState(), snap(['a']), 'world');
    expect(a.events).toEqual([d('KeyE')]);
    // 누르고 있는 사이 메뉴가 떠도 새로 눌리지 않고, 뗄 때 KeyE 를 뗀다
    const b = padStep(a.state, snap(['a']), 'menu');
    expect(b.events).toEqual([]);
    expect(padStep(b.state, snap([]), 'menu').events).toEqual([u('KeyE')]);
  });

  it('십자키와 스틱이 같은 방향을 함께 눌러도 keydown, keyup 은 한 번씩이다', () => {
    const r = run('world', [snap(['left'], -0.9, 0), snap(['left']), snap([], -0.9, 0), snap([])]);
    expect(r.events).toEqual([d('ArrowLeft'), rep('ArrowLeft'), rep('ArrowLeft'), u('ArrowLeft')]);
  });

  it('트리거는 TRIGGER_ON 을 넘으면 눌리고 TRIGGER_OFF 밑으로 내려와야 뗀다', () => {
    const r = run('gym', [
      analog('rt', TRIGGER_ON - 0.05), // 문턱 밑: 아직 아니다
      analog('rt', 0.7),
      analog('rt', 0.5),
      analog('rt', TRIGGER_OFF + 0.05),
      analog('rt', 0.55),
      analog('rt', TRIGGER_OFF - 0.05),
      analog('rt', 0.5), // 다시 문턱 밑이라 눌리지 않는다
      analog('rt', 0.65),
    ]);
    expect(r.events).toEqual([d('Enter'), u('Enter'), d('Enter')]);
  });

  it('트리거가 불리언이나 객체로 와도 읽는다', () => {
    expect(run('gym', [snap(['lt']), snap([])]).events).toEqual([d('Digit3'), u('Digit3')]);
    const obj = snapshotOf({
      buttons: Array.from({ length: 8 }, (_, i) => (i === 7 ? { value: 0.9 } : {})),
    });
    expect(obj.buttons[7]).toBe(0.9);
    expect(run('gym', [obj]).events).toEqual([d('Enter')]);
  });
});

describe('컨트롤러: 여러 패드', () => {
  it('버튼은 OR, 축은 절댓값이 큰 쪽, 트리거는 큰 값으로 합친다', () => {
    const a = snapshotOf({ buttons: [true, false], axes: [0.2, -0.9] });
    const b = snapshotOf({
      buttons: [false, true, false, false, false, false, 0.3, 0.8],
      axes: [-0.6, 0.1],
    });
    const m = mergeSnapshots([a, null, b]);
    expect(m.buttons.slice(0, 2)).toEqual([true, true]);
    expect(m.buttons[6]).toBe(0.3);
    expect(m.buttons[7]).toBe(0.8);
    expect(m.axes).toEqual([-0.6, -0.9]);
  });

  it('하나뿐이면 그대로, 없으면 null', () => {
    const a = snapshotOf({ buttons: [true], axes: [0.5] });
    expect(mergeSnapshots([a])).toBe(a);
    expect(mergeSnapshots([])).toBeNull();
    expect(mergeSnapshots([null])).toBeNull();
    expect(mergeSnapshots(undefined)).toBeNull();
  });
});

describe('컨트롤러: 스틱', () => {
  it('데드존 안은 아무 입력도 아니다', () => {
    const r = run('world', [snap([], 0.3, -0.3), snap([], -STICK_OFF, 0), snap([], 0, STICK_ON)]);
    expect(r.events).toEqual([]);
  });

  it('위로 밀면 ArrowUp, 놓으면 뗀다(월드는 대각선도 둘 다)', () => {
    expect(run('world', [snap([], 0, -0.9), snap([], 0, 0)]).events).toEqual([
      d('ArrowUp'),
      u('ArrowUp'),
    ]);
    const diag = run('world', [snap([], 0.8, -0.8)]).events;
    expect(diag).toEqual(expect.arrayContaining([d('ArrowUp'), d('ArrowRight')]));
  });

  it('히스테리시스: 문턱 근처에서 떨려도 눌림이 한 번만 난다', () => {
    const wobble = [0.6, 0.5, 0.58, 0.45, 0.56, 0.4, 0.57, 0.5, 0.6];
    const r = run(
      'gym',
      wobble.map((v) => snap([], 0, -v)),
    );
    expect(r.events).toEqual([d('ArrowUp')]); // 한 번 눌린 뒤 STICK_OFF 밑으로 안 내려왔다
    const rel = padStep(r.state, snap([], 0, -(STICK_OFF - 0.05)), 'gym');
    expect(rel.events).toEqual([u('ArrowUp')]);
  });

  it('연타처럼 보이는 떨림은 STICK_ON 위, STICK_OFF 아래를 오갈 때만 센다', () => {
    const frames = [0.9, 0.2, 0.9, 0.2].map((v) => snap([], v, 0));
    expect(run('gym', frames).events).toEqual([
      d('ArrowRight'),
      u('ArrowRight'),
      d('ArrowRight'),
      u('ArrowRight'),
    ]);
  });

  it('박스와 메뉴의 대각선은 한 축만 낸다(이미 쥔 축이 먼저)', () => {
    const r = run('gym', [snap([], 0.9, -0.6), snap([], 0.95, -0.7)]);
    expect(r.events).toEqual([d('ArrowRight')]);
    // 위쪽이 더 세졌어도 이미 쥔 오른쪽 축을 유지한다
    const r2 = run('gym', [snap([], 0.9, -0.6), snap([], 0.6, -0.95)]);
    expect(r2.events).toEqual([d('ArrowRight')]);
  });

  it('대각선에서 버려진 축은 고른 축을 놓아도 새 입력으로 튀어나오지 않는다', () => {
    // 위 0.9 + 오른쪽 0.6: 위가 더 세서 위만 눌린다. 위부터 놓아도 오른쪽은 켜지지 않는다.
    const r = run('gym', [
      snap([], 0.6, -0.9),
      snap([], 0.6, -0.9),
      snap([], 0.6, 0),
      snap([], 0.6, 0),
    ]);
    expect(r.events).toEqual([d('ArrowUp'), u('ArrowUp')]);
    expect(r.state.stick.right).toBe(false);
    expect(r.state.blocked.right).toBe(true);
  });

  it('스프링백(놓을 때 반대로 튕김)이 있어도 버려진 축이 눌리지 않는다', () => {
    const r = run('gym', [
      snap([], 0.6, -0.9),
      snap([], 0.6, -0.5),
      snap([], 0.3, 0.1), // 둘 다 문턱 밑으로
      snap([], -0.3, 0.4), // 반대쪽으로 튕김
      snap([], 0, 0),
    ]);
    expect(r.events).toEqual([d('ArrowUp'), u('ArrowUp')]);
    // 데드존 밑으로 내려왔으니 막힘이 풀렸다: 이제 오른쪽을 밀면 새 입력이다
    expect(padStep(r.state, snap([], 0.9, 0), 'gym').events).toEqual([d('ArrowRight')]);
  });

  it('메뉴에서도 같다. 월드는 대각선을 둘 다 내서 막는 일이 없다', () => {
    const m = run('menu', [snap([], 0.9, 0.6), snap([], 0.9, 0), snap([], 0.9, 0)]);
    expect(m.events).toEqual([d('ArrowRight')]);
    const w = run('world', [snap([], 0.6, -0.9), snap([], 0.6, 0)]);
    expect(w.events).toEqual([d('ArrowUp'), d('ArrowRight'), u('ArrowUp'), rep('ArrowRight')]);
  });

  it('값이 이상해도(NaN, 없음) 던지지 않는다', () => {
    expect(() => run('world', [{ buttons: [], axes: [NaN, undefined] }, {}])).not.toThrow();
    expect(run('world', [{ buttons: [], axes: [NaN, undefined] }]).events).toEqual([]);
  });
});

describe('컨트롤러: 모두 뗌과 막아 둠', () => {
  it('패드가 뽑히면(스냅샷 없음) 눌린 것을 모두 뗀다', () => {
    const a = run('world', [snap(['up', 'a'])]);
    const r = padStep(a.state, null, 'world');
    expect(r.events).toEqual(expect.arrayContaining([u('ArrowUp'), u('KeyE')]));
    expect(r.events).toHaveLength(2);
    expect(r.state.held).toEqual({});
  });

  it('장면이 없으면(글 치는 중) 눌린 것을 떼고, 계속 눌려 있어도 다시 먹지 않는다', () => {
    const a = run('world', [snap([], 0, -0.9)]);
    const off = padStep(a.state, snap([], 0, -0.9), null);
    expect(off.events).toEqual([u('ArrowUp')]);
    const back = padStep(off.state, snap([], 0, -0.9), 'world');
    expect(back.events).toEqual([]);
    // 한 번 놓았다 다시 밀면 먹는다
    const rel = padStep(back.state, snap(), 'world');
    expect(padStep(rel.state, snap([], 0, -0.9), 'world').events).toEqual([d('ArrowUp')]);
  });

  it('포커스를 잃어 모두 뗀 뒤 누르고 있던 버튼은 한 번 놓기 전까지 입력이 아니다', () => {
    const a = run('world', [snap(['right', 'a'])]);
    const rel = padReleaseAll(a.state, snap(['right', 'a']));
    expect(rel.events).toEqual(expect.arrayContaining([u('ArrowRight'), u('KeyE')]));
    const still = run('world', [snap(['right', 'a']), snap(['right', 'a'])], rel.state);
    expect(still.events).toEqual([]);
    const next = run('world', [snap([]), snap(['a'])], still.state);
    expect(next.events).toEqual([d('KeyE')]);
  });

  it('아무것도 눌리지 않았으면 모두 뗌은 이벤트가 없다', () => {
    expect(padReleaseAll(createPadState(), snap()).events).toEqual([]);
    expect(padReleaseAll(createPadState(), null).events).toEqual([]);
  });
});

describe('컨트롤러: 스냅샷 읽기', () => {
  it('Gamepad 모양(pressed, value 객체)과 불리언, 숫자를 모두 읽는다', () => {
    const s = snapshotOf({
      buttons: [{ pressed: true, value: 1 }, { pressed: false, value: 0.8 }, true, 0.2],
      axes: [0.5, NaN],
    });
    expect(s.buttons).toEqual([true, true, true, false]);
    expect(s.axes).toEqual([0.5, 0]);
  });

  it('객체가 아니면 null', () => {
    expect(snapshotOf(null)).toBeNull();
    expect(snapshotOf(undefined)).toBeNull();
    expect(snapshotOf('x')).toBeNull();
  });
});

describe('컨트롤러: 매핑 코드는 기존 키 처리가 아는 코드다', () => {
  const codes = (ctx) => Object.values(PAD_MAPS[ctx]);

  it('월드: 걷기, 달리기, E, T, N, H', () => {
    const known = new Set([
      ...Object.keys(WALK_CODES),
      ...Object.keys(RUN_CODES),
      INTERACT_CODE,
      SKIP_CODE,
      'KeyN',
      'KeyH',
    ]);
    for (const c of codes('world')) expect(known.has(c), c).toBe(true);
  });

  it('박스: 방향키와 박스 키와 원판 패널 키', () => {
    const arrows = new Set(Object.keys(WALK_CODES));
    // KeyT: 시간 압축 배속(박스의 T. 패드 Y 는 STEP 23 에 더했다)
    const gymKeys = new Set([...WORLD_BLOCKED_KEYS, 'Escape', 'KeyW', 'KeyH', 'KeyT']);
    for (const c of codes('gym')) {
      expect(arrows.has(c) || gymKeys.has(c) || platesKey(c) !== null, c).toBe(true);
    }
  });

  // 메뉴(캐릭터 만들기, 옷장, 도움말)마다 메뉴 맵의 코드 하나가 무엇을 하는지 정확히 못 박는다
  it('메뉴: 코드마다 세 메뉴가 하는 일이 정확히 이렇다', () => {
    const wardrobe = (code) => {
      const before = { slot: SLOTS[1], tab: 'shop', index: 1 };
      const r = reduceKey(before, createWallet(), code);
      if (r.intent) return r.intent;
      return JSON.stringify(r.state) === JSON.stringify(before) ? 'none' : 'nav';
    };
    const creator = (code) => creatorKey(code)?.type ?? 'none';
    const help = (code) => helpIntent(code) ?? 'none';
    const expected = {
      ArrowUp: { creator: 'row', help: 'none', wardrobe: 'nav' },
      ArrowDown: { creator: 'row', help: 'none', wardrobe: 'nav' },
      ArrowLeft: { creator: 'value', help: 'none', wardrobe: 'nav' },
      ArrowRight: { creator: 'value', help: 'none', wardrobe: 'nav' },
      Enter: { creator: 'confirm', help: 'close', wardrobe: 'act' },
      Escape: { creator: 'cancel', help: 'close', wardrobe: 'close' },
      Tab: { creator: 'row', help: 'none', wardrobe: 'nav' },
      Digit1: { creator: 'none', help: 'sound', wardrobe: 'none' },
      Digit2: { creator: 'none', help: 'motion', wardrobe: 'none' },
      Digit3: { creator: 'none', help: 'hint', wardrobe: 'none' },
      Digit4: { creator: 'none', help: 'pad', wardrobe: 'none' },
      Digit5: { creator: 'none', help: 'deadzone', wardrobe: 'none' },
      Digit6: { creator: 'none', help: 'rumble', wardrobe: 'none' },
      KeyH: { creator: 'none', help: 'close', wardrobe: 'none' },
    };
    // 메뉴 맵이 쓰는 코드는 이 표와 정확히 같다(빠지거나 늘면 여기서 걸린다)
    expect([...new Set(codes('menu'))].sort()).toEqual(Object.keys(expected).sort());
    for (const [code, want] of Object.entries(expected)) {
      expect({ creator: creator(code), help: help(code), wardrobe: wardrobe(code) }, code).toEqual(
        want,
      );
    }
  });
});

// docs/gamepad-mapping.md 의 버튼 표가 PAD_MAPS 와 같은지 지킨다
// STEP 25-1: 패드 버튼이 다 쓰여 새 운동 셋은 짝 운동 버튼을 또 눌러 고른다
describe('컨트롤러: 박스 연습의 짝 운동', () => {
  const press = (name, practice, state = createPadState()) => {
    const r1 = padStep(state, snap([name]), 'gym', STICK_TUNE.normal, { practice });
    const r2 = padStep(r1.state, snap(), 'gym', STICK_TUNE.normal, { practice });
    return [...r1.events, ...r2.events];
  };

  it('연습이 아니거나 다른 운동 연습 중이면 첫 누름은 전과 같다', () => {
    expect(press('lb', null)).toEqual([d('Digit1'), u('Digit1')]);
    expect(press('rb', 'Digit1')).toEqual([d('Digit2'), u('Digit2')]);
    expect(press('lt', 'Digit9')).toEqual([d('Digit3'), u('Digit3')]);
    // practice 를 안 주면 STEP 25 와 똑같다
    expect(run('gym', [snap(['lb']), snap()]).events).toEqual([d('Digit1'), u('Digit1')]);
  });

  it('그 운동 연습 중에 같은 버튼을 또 누르면 짝 운동이다', () => {
    expect(press('lb', 'Digit1')).toEqual([d('Digit0'), u('Digit0')]);
    expect(press('rb', 'Digit2')).toEqual([d('Digit9'), u('Digit9')]);
    expect(press('lt', 'Digit3')).toEqual([d('Digit8'), u('Digit8')]);
  });

  it('짝 운동 연습 중에 또 누르면 첫 운동으로 돌아온다(두 운동을 번갈아 고른다)', () => {
    expect(press('lb', 'Digit0')).toEqual([d('Digit1'), u('Digit1')]);
    expect(press('rb', 'Digit9')).toEqual([d('Digit2'), u('Digit2')]);
    expect(press('lt', 'Digit8')).toEqual([d('Digit3'), u('Digit3')]);
  });

  it('누르는 사이 운동이 바뀌어도 뗄 때는 누른 코드 그대로다', () => {
    const r1 = padStep(createPadState(), snap(['lb']), 'gym', STICK_TUNE.normal, { practice: 'Digit1' });
    const r2 = padStep(r1.state, snap(['lb']), 'gym', STICK_TUNE.normal, { practice: 'Digit0' });
    const r3 = padStep(r2.state, snap(), 'gym', STICK_TUNE.normal, { practice: 'Digit0' });
    expect([...r1.events, ...r2.events, ...r3.events]).toEqual([d('Digit0'), u('Digit0')]);
  });

  it('박스가 아닌 장면과 연습 버튼이 아닌 버튼은 바뀌지 않는다', () => {
    const menu = padStep(createPadState(), snap(['x']), 'menu', STICK_TUNE.normal, { practice: 'Digit1' });
    expect(menu.events).toEqual([d('Digit1')]);
    expect(press('a', 'Digit1')).toEqual([d('Space'), u('Space')]);
    expect(padPracticeCode('Space', 'Space')).toBe('Space');
  });

  it('짝 표: 첫 운동은 박스 패드 버튼이 있고, 짝 운동 코드는 어느 버튼도 직접 보내지 않는다', () => {
    const gymCodes = new Set(Object.values(PAD_MAPS.gym));
    for (const [first, second] of Object.entries(PRACTICE_PAIRS)) {
      expect(gymCodes.has(first), first).toBe(true);
      expect(gymCodes.has(second), second).toBe(false);
      expect(practicePairFirstOf(second)).toBe(first);
    }
    expect(practicePairFirstOf('Digit1')).toBe(null);
  });
});

describe('컨트롤러: 문서의 버튼 표와 PAD_MAPS 가 같다', () => {
  const shown = (code) => {
    if (code === undefined) return '없음';
    if (code.startsWith('Arrow')) return '방향키';
    if (code.startsWith('Shift')) return 'Shift';
    if (code === 'Escape') return 'Esc';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    return code; // Space, Enter, Tab, Backspace
  };
  const doc = readFileSync(new URL('../../docs/gamepad-mapping.md', import.meta.url), 'utf8');
  const rows = doc
    .split('\n')
    .filter((l) => l.startsWith('|') && !l.startsWith('|---'))
    .map((l) =>
      l
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim()),
    )
    .filter((cells) => cells.length === 4 && cells[0] !== '버튼');
  const firstToken = (cell) => cell.split(/[ (]/)[0];
  const buttonOf = (label) =>
    label.startsWith('왼쪽 스틱')
      ? 'up'
      : label.startsWith('오른쪽 스틱')
        ? null
        : label.split(' ')[0].toLowerCase();

  it('버튼 열은 모두 알려진 버튼이다', () => {
    const names = rows.map((r) => buttonOf(r[0])).filter(Boolean);
    expect(names.sort()).toEqual(
      ['a', 'b', 'back', 'l3', 'lb', 'lt', 'r3', 'rb', 'rt', 'start', 'x', 'y', 'up'].sort(),
    );
  });

  for (const [col, ctx] of [
    [1, 'world'],
    [2, 'gym'],
    [3, 'menu'],
  ]) {
    it(`${ctx} 열이 PAD_MAPS.${ctx} 와 같다`, () => {
      for (const r of rows) {
        const name = buttonOf(r[0]);
        if (name === null) {
          expect(firstToken(r[col])).toBe('안');
          continue;
        }
        expect(firstToken(r[col]), `${ctx} ${r[0]}`).toBe(shown(PAD_MAPS[ctx][name]));
      }
      // 표에 없는 버튼을 PAD_MAPS 에 몰래 넣지 않았다
      const inDoc = new Set(rows.map((r) => buttonOf(r[0])).filter(Boolean));
      // 방향 네 개는 표의 「왼쪽 스틱, 십자키」 한 줄이 대신한다
      for (const dir of ['up', 'down', 'left', 'right']) {
        expect(shown(PAD_MAPS[ctx][dir]), dir).toBe('방향키');
        inDoc.add(dir);
      }
      for (const name of Object.keys(PAD_MAPS[ctx])) expect(inDoc.has(name), name).toBe(true);
    });
  }
});

describe('도움말 컨트롤러 설정을 패드로 누른다(STEP 18)', () => {
  it('메뉴: LT 는 3, Back 은 4, RT 는 5', () => {
    const r = run('menu', [analog('lt', 1), snap(['back']), analog('rt', 1)]);
    expect(r.events).toEqual([d('Digit3'), u('Digit3'), d('Digit4'), u('Digit4'), d('Digit5')]);
    expect(helpIntent('Digit3')).toBe('hint');
    expect(helpIntent('Digit4')).toBe('pad');
    expect(helpIntent('Digit5')).toBe('deadzone');
  });
});

describe('스틱 데드존(STEP 18)', () => {
  it('보통은 지금까지의 문턱과 같다', () => {
    expect(STICK_TUNE.normal).toEqual({ on: STICK_ON, off: STICK_OFF });
    expect(stickTuneOf('normal')).toBe(STICK_TUNE.normal);
    expect(stickTuneOf('nope')).toBe(STICK_TUNE.normal);
    expect(stickTuneOf(undefined)).toBe(STICK_TUNE.normal);
  });
  it('작게는 더 쉽게, 크게는 더 어렵게 눌린다', () => {
    expect(STICK_TUNE.small.on).toBeLessThan(STICK_ON);
    expect(STICK_TUNE.large.on).toBeGreaterThan(STICK_ON);
    for (const t of Object.values(STICK_TUNE)) expect(t.off).toBeLessThan(t.on);
  });
  it('크게의 문턱은 둥근 게이트 패드의 대각선(0.68, 0.68)을 죽이지 않는다', () => {
    expect(STICK_TUNE.large.on).toBeLessThan(0.65);
    const r = padStep(createPadState(), snap([], 0.68, -0.68), 'world', STICK_TUNE.large);
    expect(r.events).toEqual([d('ArrowUp'), d('ArrowRight')]);
    const g = padStep(createPadState(), snap([], 0.68, -0.68), 'gym', STICK_TUNE.large);
    expect(g.events).toHaveLength(1); // 박스는 대각선에서 한 축만 낸다(그래도 죽지 않는다)
  });
  it('tune.off: 한 번 눌린 스틱은 작게 0.25, 보통 0.35, 크게 0.45 밑으로 내려와야 뗀다', () => {
    const hold = (tune, press, mid, low) => {
      const r = run1(tune, [press, mid]);
      const held = r.events.every((e) => e.type === 'down');
      const r2 = run1(tune, [press, mid, low]);
      return { held, released: r2.events.some((e) => e.type === 'up') };
    };
    const run1 = (tune, frames) => {
      let st = createPadState();
      const events = [];
      for (const f of frames) {
        const r = padStep(st, snap([], 0, f), 'world', tune);
        st = r.state;
        events.push(...r.events);
      }
      return { events };
    };
    // 위로 민다(ly 음수가 위)
    expect(hold(STICK_TUNE.small, -0.45, -0.3, -0.2)).toEqual({ held: true, released: true });
    expect(hold(STICK_TUNE.small, -0.45, -0.2, -0.2)).toEqual({ held: false, released: true });
    expect(hold(STICK_TUNE.large, -0.7, -0.5, -0.4)).toEqual({ held: true, released: true });
    expect(hold(STICK_TUNE.large, -0.7, -0.4, -0.4)).toEqual({ held: false, released: true });
    expect(hold(STICK_TUNE.normal, -0.7, -0.4, -0.3)).toEqual({ held: true, released: true });
  });
  it('대각선 필터와 막힘 해제도 튜닝의 문턱을 쓴다', () => {
    const large = STICK_TUNE.large;
    // 크게: 위 0.9 + 오른쪽 0.7 은 위만 눌리고 오른쪽은 막힌다
    let st = padStep(createPadState(), snap([], 0.7, -0.9), 'gym', large).state;
    expect(st.blocked.right).toBe(true);
    // 오른쪽이 0.5(크게의 off 0.45 위)면 막힘이 유지된다. 보통의 off 0.35 로 봐도 위라 같지만
    st = padStep(st, snap([], 0.5, 0), 'gym', large).state;
    expect(st.blocked.right).toBe(true);
    // 0.4 는 크게의 off(0.45) 밑이라 풀린다. 보통에서는 0.4 가 off(0.35) 위라 계속 막힌다
    const freed = padStep(st, snap([], 0.4, 0), 'gym', large).state;
    expect(freed.blocked.right).toBeFalsy();
    const still = padStep(st, snap([], 0.4, 0), 'gym', STICK_TUNE.normal).state;
    expect(still.blocked.right).toBe(true);
  });
  it('같은 기울기가 작게에서는 걷고(0.5), 크게에서는 안 걷는다(0.6, 보통은 걷는다)', () => {
    const small = padStep(createPadState(), snap([], 0, -0.5), 'world', STICK_TUNE.small);
    expect(small.events.some((e) => e.type === 'down' && e.code === 'ArrowUp')).toBe(true);
    const large = padStep(createPadState(), snap([], 0, -0.6), 'world', STICK_TUNE.large);
    expect(large.events).toEqual([]);
    const normal = padStep(createPadState(), snap([], 0, -0.6), 'world', STICK_TUNE.normal);
    expect(normal.events.some((e) => e.type === 'down' && e.code === 'ArrowUp')).toBe(true);
  });
});
