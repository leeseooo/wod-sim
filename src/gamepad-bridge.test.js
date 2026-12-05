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

describe('패드 켜기와 끄기, 데드존, 활동 알림(STEP 18)', () => {
  function make2(opts = {}) {
    const out = [];
    let activity = 0;
    const bridge = createGamepadBridge({
      context: () => opts.ctx ?? 'world',
      emit: (e) => out.push(`${e.type}:${e.code}`),
      isEnabled: opts.isEnabled,
      getTune: opts.getTune,
      onActivity: () => (activity += 1),
    });
    return { bridge, out, activity: () => activity };
  }
  it('끄면 주입한 패드도 없는 것으로 친다', () => {
    let on = false;
    const { bridge, out, activity } = make2({ isEnabled: () => on });
    bridge.inject(snap(['a']));
    expect(out).toEqual([]);
    expect(activity()).toBe(0);
    on = true;
    bridge.inject(snap([]));
    bridge.inject(snap(['a']));
    expect(out).toEqual(['down:KeyE']);
  });
  it('켜져 있던 중에 끄면 눌린 것을 뗀다', () => {
    let on = true;
    const { bridge, out } = make2({ isEnabled: () => on });
    bridge.inject(snap(['b']));
    expect(out).toEqual(['down:ShiftLeft']);
    on = false;
    bridge.poll();
    expect(out).toContain('up:ShiftLeft');
  });
  it('isEnabled 가 던져도 켜진 것으로 본다', () => {
    const { bridge, out } = make2({
      isEnabled: () => {
        throw new Error('x');
      },
    });
    bridge.inject(snap(['a']));
    expect(out).toEqual(['down:KeyE']);
  });
  it('새 버튼이 눌릴 때만 onActivity 를 부른다(매핑 없는 버튼도 센다)', () => {
    const { bridge, activity } = make2();
    bridge.inject(snap(['a']));
    expect(activity()).toBe(1);
    bridge.inject(snap(['a'])); // 계속 누름
    expect(activity()).toBe(1);
    bridge.inject(snap([]));
    expect(activity()).toBe(1);
    bridge.inject(snap(['lb'])); // world 에는 lb 매핑이 없지만 패드를 쓴 것은 맞다
    expect(activity()).toBe(2);
    bridge.inject(snap(['x']));
    expect(activity()).toBe(3);
  });
  // 진짜 패드(getPads)를 읽는 경로: 처음 잡힌 읽기에 이미 눌려 있던 버튼은 입력으로 안 치지만 패드를 쓴 신호는 준다
  function makeReal(opts = {}) {
    let pad = opts.pad ?? null;
    let on = true;
    const out = [];
    let activity = 0;
    const bridge = createGamepadBridge({
      getPads: () => (pad ? [{ connected: true, mapping: 'standard', ...pad }] : []),
      context: () => 'world',
      emit: (e) => out.push(`${e.type}:${e.code}`),
      isEnabled: () => on,
      onActivity: () => (activity += 1),
    });
    return {
      bridge,
      out,
      activity: () => activity,
      setPad: (p) => (pad = p),
      setOn: (v) => (on = v),
    };
  }
  it('패드를 깨우는 첫 버튼은 키는 안 보내지만 패드를 쓴 신호는 준다', () => {
    const r = makeReal({ pad: snap(['x']) });
    r.bridge.poll();
    expect(r.out).toEqual([]);
    expect(r.activity()).toBe(1);
    r.bridge.poll(); // 계속 쥐고 있어도 또 알리지 않는다
    expect(r.activity()).toBe(1);
    r.setPad(snap([]));
    r.bridge.poll();
    r.setPad(snap(['x']));
    r.bridge.poll();
    expect(r.out).toEqual(['down:KeyT']);
    expect(r.activity()).toBe(2);
  });
  it('깨울 때 문턱 밑의 스틱 떨림은 신호가 아니고 문턱을 넘은 스틱은 신호다', () => {
    const drift = makeReal({ pad: snap([], 0.3, -0.2) });
    drift.bridge.poll();
    expect(drift.activity()).toBe(0);
    const push = makeReal({ pad: snap([], 0, -0.9) });
    push.bridge.poll();
    expect(push.activity()).toBe(1);
    expect(push.out).toEqual([]); // 깨우는 눌림이라 걷지는 않는다
  });
  it('패드를 뽑았다 다시 꽂으며 쥔 버튼도 신호가 된다', () => {
    const r = makeReal({ pad: snap([]) });
    r.bridge.poll();
    r.setPad(null);
    r.bridge.poll();
    r.setPad(snap(['y']));
    r.bridge.poll();
    expect(r.activity()).toBe(1);
    expect(r.out).toEqual([]);
  });
  it('끈 채로 누른 버튼을 다시 켜도 입력으로 안 치고, 떼었다 눌러야 먹는다', () => {
    const r = makeReal({ pad: snap([]) });
    r.bridge.poll();
    r.setOn(false);
    r.setPad(snap(['a']));
    r.bridge.poll();
    expect(r.activity()).toBe(0);
    r.setOn(true);
    r.bridge.poll();
    expect(r.out).toEqual([]);
    r.setPad(snap([]));
    r.bridge.poll();
    r.setPad(snap(['a']));
    r.bridge.poll();
    expect(r.out).toEqual(['down:KeyE']);
  });
  it('스틱 데드존: 같은 기울기가 작게에서는 걷고 보통에서는 안 걷는다', () => {
    const small = make2({ getTune: () => ({ on: 0.4, off: 0.25 }) });
    small.bridge.inject(snap([], 0, -0.5));
    expect(small.out).toEqual(['down:ArrowUp']);
    const normal = make2();
    normal.bridge.inject(snap([], 0, -0.5));
    expect(normal.out).toEqual([]);
  });
});

describe('패드 진동(STEP 24)', () => {
  // vibrationActuator 가 부른 값을 적어 두는 가짜 패드
  const pad = (opts = {}) => {
    const calls = [];
    const p = {
      connected: true,
      mapping: 'standard',
      ...snap(),
      vibrationActuator: {
        playEffect(type, params) {
          calls.push({ type, ...params });
          if (opts.throws) throw new Error('거절');
          return opts.reject ? Promise.reject(new Error('거절')) : Promise.resolve('complete');
        },
      },
      ...opts.extra,
    };
    return { p, calls };
  };
  const bridgeWith = (pads, extra = {}) =>
    createGamepadBridge({ getPads: () => pads, context: () => 'gym', emit: () => {}, ...extra });

  it('연결된 표준 패드에 dual-rumble 을 건다', () => {
    const a = pad();
    const n = bridgeWith([a.p]).rumble({ duration: 90, strong: 0.55, weak: 0.3 });
    expect(n).toBe(1);
    expect(a.calls).toEqual([
      { type: 'dual-rumble', startDelay: 0, duration: 90, strongMagnitude: 0.55, weakMagnitude: 0.3 },
    ]);
  });

  it('세기는 0~1, 길이는 1초로 묶는다', () => {
    const a = pad();
    bridgeWith([a.p]).rumble({ duration: 5000, strong: 3, weak: -1 });
    expect(a.calls[0]).toMatchObject({ duration: 1000, strongMagnitude: 1, weakMagnitude: 0 });
  });

  it('세기나 길이가 0 이면 걸지 않는다', () => {
    const a = pad();
    const b = bridgeWith([a.p]);
    expect(b.rumble({ duration: 0, strong: 1 })).toBe(0);
    expect(b.rumble({ duration: 50, strong: 0, weak: 0 })).toBe(0);
    expect(b.rumble()).toBe(0);
    expect(a.calls).toEqual([]);
  });

  it('진동이 없는 패드, 표준이 아닌 패드, 뽑힌 패드는 건너뛴다', () => {
    const plain = { connected: true, mapping: 'standard', ...snap() };
    const odd = pad({ extra: { mapping: '' } });
    const gone = pad({ extra: { connected: false } });
    const ok = pad();
    const n = bridgeWith([null, plain, odd.p, gone.p, ok.p]).rumble({ duration: 40, strong: 0.3 });
    expect(n).toBe(1);
    expect(odd.calls).toEqual([]);
    expect(gone.calls).toEqual([]);
    expect(ok.calls.length).toBe(1);
  });

  it('패드를 끈 설정이면 떨지 않는다', () => {
    const a = pad();
    expect(bridgeWith([a.p], { isEnabled: () => false }).rumble({ duration: 50, weak: 1 })).toBe(0);
    expect(a.calls).toEqual([]);
  });

  it('던지거나 거절해도 게임은 그대로고 다른 패드는 떤다', async () => {
    const bad = pad({ throws: true });
    const rejecting = pad({ reject: true });
    const ok = pad();
    const b = bridgeWith([bad.p, rejecting.p, ok.p]);
    expect(() => b.rumble({ duration: 50, weak: 0.5 })).not.toThrow();
    expect(ok.calls.length).toBe(1);
    expect(rejecting.calls.length).toBe(1);
    await Promise.resolve(); // 거절된 약속이 잡히지 않은 거절로 새지 않는다
  });

  it('getGamepads 가 없거나 던져도 0 이고, 정리한 뒤에는 떨지 않는다', () => {
    expect(createGamepadBridge({ context: () => 'gym', emit: () => {} }).rumble({ duration: 50, weak: 1 })).toBe(0);
    const throwing = createGamepadBridge({
      getPads: () => {
        throw new Error('막힘');
      },
      context: () => 'gym',
      emit: () => {},
    });
    expect(throwing.rumble({ duration: 50, weak: 1 })).toBe(0);
    const a = pad();
    const b = bridgeWith([a.p]);
    b.dispose();
    expect(b.rumble({ duration: 50, weak: 1 })).toBe(0);
    expect(a.calls).toEqual([]);
  });
});
