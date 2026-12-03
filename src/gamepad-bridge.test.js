import { describe, expect, it } from 'vitest';
import { createGamepadBridge } from './gamepad-bridge.js';
import { PAD_BUTTON } from './core/gamepad.js';

const snap = (names = [], lx = 0, ly = 0) => {
  const buttons = Array.from({ length: 17 }, () => false);
  for (const n of names) buttons[PAD_BUTTON[n]] = true;
  return { buttons, axes: [lx, ly, 0, 0] };
};

function make(opts = {}) {
  const out = [];
  let ctx = opts.ctx ?? 'world';
  const bridge = createGamepadBridge({
    getPads: opts.getPads,
    context: () => (typeof ctx === 'function' ? ctx() : ctx),
    emit: opts.emit ?? ((e) => out.push(`${e.type}:${e.code}`)),
  });
  return { bridge, out, setCtx: (c) => (ctx = c) };
}

describe('패드 연결 계층', () => {
  it('getGamepads 가 없어도 던지지 않고 아무 일도 없다', () => {
    const { bridge, out } = make({ getPads: undefined });
    expect(() => bridge.poll()).not.toThrow();
    expect(out).toEqual([]);
  });

  it('getGamepads 가 던져도 아무 일도 없다', () => {
    const { bridge, out } = make({
      getPads: () => {
        throw new Error('막힘');
      },
    });
    expect(() => bridge.poll()).not.toThrow();
    expect(out).toEqual([]);
  });

  it('패드 목록이 비었거나 null 자리뿐이어도 된다', () => {
    const { bridge, out } = make({ getPads: () => [null, null, undefined] });
    bridge.poll();
    expect(out).toEqual([]);
  });

  it('표준 매핑이 아닌 패드는 쓰지 않는다', () => {
    const pad = { connected: true, mapping: '', ...snap(['a']) };
    const { bridge, out } = make({ getPads: () => [pad] });
    bridge.poll();
    expect(out).toEqual([]);
  });

  it('표준 패드를 읽어 키 이벤트로 내보낸다. 뽑히면 뗀다', () => {
    let pads = [{ connected: true, mapping: 'standard', ...snap([]) }];
    const { bridge, out } = make({ getPads: () => pads });
    bridge.poll();
    pads = [{ connected: true, mapping: 'standard', ...snap(['a']) }];
    bridge.poll();
    bridge.poll();
    expect(out).toEqual(['down:KeyE']);
    pads = [];
    bridge.poll();
    expect(out).toEqual(['down:KeyE', 'up:KeyE']);
  });

  it('진짜 패드가 처음 잡힌 읽기에 이미 눌려 있던 버튼은 놓았다 다시 눌러야 먹는다', () => {
    let pads = [{ connected: true, mapping: 'standard', ...snap(['a']) }];
    const { bridge, out } = make({ getPads: () => pads });
    bridge.poll();
    bridge.poll();
    expect(out).toEqual([]);
    pads = [{ connected: true, mapping: 'standard', ...snap([]) }];
    bridge.poll();
    pads = [{ connected: true, mapping: 'standard', ...snap(['a']) }];
    bridge.poll();
    expect(out).toEqual(['down:KeyE']);
    // 뽑았다 다시 꽂을 때도 같다
    pads = [];
    bridge.poll();
    pads = [{ connected: true, mapping: 'standard', ...snap(['a']) }];
    bridge.poll();
    expect(out).toEqual(['down:KeyE', 'up:KeyE']);
  });

  it('개발 훅 주입은 첫 입력부터 먹는다', () => {
    const { bridge, out } = make({ getPads: () => [] });
    bridge.inject(snap(['a']));
    expect(out).toEqual(['down:KeyE']);
  });

  it('표준 패드가 여러 개면 모두 합친다(연결이 끊긴 패드는 뺀다)', () => {
    const pads = [
      { connected: true, mapping: 'standard', ...snap([]) },
      { connected: true, mapping: 'standard', ...snap([]) },
      { connected: false, mapping: 'standard', ...snap(['x']) },
      { connected: true, mapping: '', ...snap(['y']) },
    ];
    const { bridge, out } = make({ getPads: () => pads });
    bridge.poll();
    pads[0] = { connected: true, mapping: 'standard', ...snap([], 0, -0.9) };
    pads[1] = { connected: true, mapping: 'standard', ...snap(['a']) };
    bridge.poll();
    expect(out).toEqual(['down:ArrowUp', 'down:KeyE']);
    // 첫 패드를 놓아도 둘째 패드의 A 는 계속 눌려 있다
    pads[0] = { connected: true, mapping: 'standard', ...snap([]) };
    bridge.poll();
    expect(out).toEqual(['down:ArrowUp', 'down:KeyE', 'up:ArrowUp']);
    expect(bridge.heldCodes()).toEqual(['KeyE']);
  });

  it('월드에서 눌려 있는 걷기 키는 프레임마다 repeat 로 다시 간다', () => {
    const events = [];
    const bridge = createGamepadBridge({
      context: () => 'world',
      emit: (e) => events.push(e),
    });
    bridge.inject(snap([], 0, -1));
    bridge.inject(snap([], 0, -1));
    bridge.inject(snap([], 0, -1));
    expect(events).toEqual([
      { type: 'down', code: 'ArrowUp' },
      { type: 'down', code: 'ArrowUp', repeat: true },
      { type: 'down', code: 'ArrowUp', repeat: true },
    ]);
  });

  it('emit 이 던지면 남은 이벤트는 다음 읽기에 이어서 나가고 큐가 막히지 않는다', () => {
    const seen = [];
    let boom = true;
    const { bridge } = make({
      ctx: 'gym',
      emit: (e) => {
        seen.push(e.code);
        if (boom) {
          boom = false;
          throw new Error('x');
        }
      },
    });
    expect(() => bridge.inject(snap(['a', 'b']))).toThrow();
    expect(seen).toEqual(['Space']);
    bridge.inject(snap(['a', 'b']));
    expect(seen).toEqual(['Space', 'Escape']);
  });

  it('emit 도중 releaseAll 이 끼어들어도 옛 눌림이 뒤늦게 나가 키가 걸리지 않는다', () => {
    const out = [];
    let bridge;
    bridge = createGamepadBridge({
      context: () => 'world',
      emit: (e) => {
        out.push(`${e.type}:${e.code}`);
        if (e.type === 'down' && e.code === 'KeyE') bridge.releaseAll(); // 첫 이벤트를 처리하다 blur
      },
    });
    bridge.inject(snap(['a', 'b']));
    // 어떤 키도 마지막 이벤트가 down 으로 남지 않는다
    const lastOf = {};
    for (const o of out) lastOf[o.split(':')[1]] = o.split(':')[0];
    expect(Object.values(lastOf).every((t) => t === 'up')).toBe(true);
    expect(out[0]).toBe('down:KeyE');
    expect(out).not.toContain('down:ShiftLeft');
    expect(bridge.heldCodes()).toEqual([]);
  });

  it('dispose 뒤에는 눌린 것을 떼고, 더는 읽지도 보내지도 않는다', () => {
    const { bridge, out } = make({ getPads: () => [] });
    bridge.inject(snap(['a']));
    bridge.dispose();
    expect(out).toEqual(['down:KeyE', 'up:KeyE']);
    bridge.inject(snap(['a']));
    bridge.poll();
    bridge.releaseAll();
    bridge.dispose();
    expect(out).toEqual(['down:KeyE', 'up:KeyE']);
  });

  it('장면이 막힌 동안 B 를 새로 누르면 바깥에 알린다(칸에서 빠져나오는 길)', () => {
    let calls = 0;
    let ctx = null;
    const bridge = createGamepadBridge({
      context: () => ctx,
      emit: () => {},
      onBackWhileBlocked: () => {
        calls += 1;
      },
    });
    bridge.inject(snap(['b']));
    bridge.inject(snap(['b']));
    expect(calls).toBe(1);
    bridge.inject(snap([]));
    bridge.inject(snap(['b']));
    expect(calls).toBe(2);
    // 막히지 않았을 때의 B 는 알리지 않는다
    ctx = 'world';
    bridge.inject(snap([]));
    bridge.inject(snap(['b']));
    expect(calls).toBe(2);
  });

  it('onBackWhileBlocked 가 던져도 읽기는 계속된다', () => {
    const out = [];
    let ctx = null;
    const bridge = createGamepadBridge({
      context: () => ctx,
      emit: (e) => out.push(e.code),
      onBackWhileBlocked: () => {
        throw new Error('x');
      },
    });
    expect(() => bridge.inject(snap(['b']))).not.toThrow();
    ctx = 'world';
    bridge.inject(snap([]));
    bridge.inject(snap(['a']));
    expect(out).toEqual(['KeyE']);
  });

  it('주입: 눌림과 놓음, null 은 뽑힘', () => {
    const { bridge, out } = make();
    bridge.inject(snap([], 0, -1));
    expect(bridge.heldCodes()).toEqual(['ArrowUp']);
    bridge.inject(null);
    expect(bridge.heldCodes()).toEqual([]);
    expect(out).toEqual(['down:ArrowUp', 'up:ArrowUp']);
  });

  it('releaseAll 뒤에는 누르고 있어도 눌림으로 치지 않는다', () => {
    const { bridge, out } = make();
    bridge.inject(snap([], 0, -1));
    bridge.releaseAll();
    bridge.inject(snap([], 0, -1));
    bridge.inject(snap([], 0, -1));
    expect(out).toEqual(['down:ArrowUp', 'up:ArrowUp']);
    expect(bridge.heldCodes()).toEqual([]);
  });

  it('장면이 null 이면(글 치는 중) 이벤트가 없고 눌린 것은 뗀다', () => {
    const { bridge, out, setCtx } = make();
    bridge.inject(snap(['a']));
    setCtx(null);
    bridge.inject(snap(['a']));
    expect(out).toEqual(['down:KeyE', 'up:KeyE']);
  });

  it('clearInject 는 주입을 끝내고 진짜 패드 읽기로 돌아간다', () => {
    const { bridge, out } = make({ getPads: () => [] });
    bridge.inject(snap(['a']));
    bridge.clearInject();
    expect(out).toEqual(['down:KeyE', 'up:KeyE']);
    bridge.poll(); // 진짜 패드는 없다
    expect(out).toHaveLength(2);
  });
});
