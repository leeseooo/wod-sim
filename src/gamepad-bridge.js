// 컨트롤러 연결 계층: 브라우저의 패드(getGamepads)를 읽어 core/gamepad.js 규칙에 넣고,
// 나온 키 이벤트를 emit 으로 내보낸다(main.js 가 keydown, keyup 으로 바꿔 document.body 에 보낸다).
// DOM 을 직접 만지지 않는다: 읽기(getPads), 장면(context), 내보내기(emit)를 바깥에서 받는다.
// 패드가 없거나 API 가 없거나 읽다가 던져도 아무 일도 없다(키보드만 쓰는 사람은 이 모듈을 느끼지 못한다).
import {
  PAD_BUTTON,
  createPadState,
  mergeSnapshots,
  padReleaseAll,
  padStep,
  snapshotOf,
} from './core/gamepad.js';

export function createGamepadBridge({ getPads, context, emit, onBackWhileBlocked }) {
  let state = createPadState();
  let injected; // undefined: 진짜 패드를 읽는다, null: 패드가 없는 것으로, 객체: 이 스냅샷을 패드로
  let last = null;
  let lastBack = false; // 장면이 막힌 동안 B 를 쥐고 있었나(새로 눌릴 때만 알린다)
  let disposed = false;
  const queue = [];
  let sending = false;

  // 연결된 표준 매핑 패드를 모두 합친다(버튼은 OR, 축은 센 쪽). 표준이 아니면 버튼 번호를 믿을 수 없어 쓰지 않는다.
  function readReal() {
    let pads;
    try {
      pads = getPads?.();
    } catch {
      return null;
    }
    const snaps = [];
    for (const p of Array.from(pads ?? [])) {
      if (p && p.connected !== false && p.mapping === 'standard') snaps.push(snapshotOf(p));
    }
    return mergeSnapshots(snaps);
  }

  // 이벤트는 큐에 모아 차례로 보낸다. emit 도중 blur 로 releaseAll 이 끼어들어도 옛 이벤트가 뒤늦게 나가지 않는다.
  function send(events) {
    queue.push(...events);
    if (sending) return;
    sending = true;
    try {
      while (queue.length) emit(queue.shift());
    } finally {
      sending = false;
    }
  }

  function contextNow() {
    try {
      return context();
    } catch {
      return null;
    }
  }

  function backPressed(snap) {
    return !!snap?.buttons?.[PAD_BUTTON.b];
  }

  // 한 프레임에 한 번 부른다
  function poll() {
    if (disposed) return;
    const snap = injected !== undefined ? injected : readReal();
    const ctx = contextNow();
    // 진짜 패드가 처음 잡힌 읽기(첫 읽기, 뽑았다 다시 꽂음)에 이미 눌려 있던 버튼은 입력으로 치지 않는다.
    // 떼었다 다시 눌러야 먹는다(Chrome 은 첫 버튼을 눌러야 패드를 보여 주므로 그 눌림은 깨우는 용도다).
    // 개발 훅 주입은 첫 입력부터 먹는다.
    const r =
      snap && !last && injected === undefined
        ? padReleaseAll(state, snap)
        : padStep(state, snap, ctx);
    state = r.state;
    last = snap;
    // 글 치는 칸에 포커스가 있어 패드가 막힌 동안의 B 는 바깥에 알린다(칸에서 빠져나오는 길, 키보드 Esc 와 같다)
    const back = ctx === null && backPressed(snap);
    if (back && !lastBack) {
      try {
        onBackWhileBlocked?.();
      } catch {
        // 바깥 처리가 던져도 패드 읽기는 계속된다
      }
    }
    lastBack = back;
    send(r.events);
  }

  // 창이 포커스를 잃었거나 가려졌을 때: 눌린 것을 모두 뗀다(걷기가 계속되는 일이 없게)
  function releaseAll() {
    if (disposed) return;
    const r = padReleaseAll(state, last);
    state = r.state;
    // 아직 못 보낸 새 눌림은 버린다(떼는 이벤트만 간다)
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].type === 'down') queue.splice(i, 1);
    send(r.events);
  }

  // 정리: 눌린 것을 떼고 더는 읽지도 보내지도 않는다
  function dispose() {
    if (disposed) return;
    releaseAll();
    disposed = true;
    queue.length = 0;
  }

  return {
    poll,
    releaseAll,
    dispose,
    // 개발 훅: 스냅샷을 패드 입력으로 주입하고 바로 한 번 읽는다. null 은 패드가 뽑힌 것.
    inject(snapshot) {
      injected = snapshot == null ? null : snapshotOf(snapshot);
      poll();
    },
    // 개발 훅: 주입을 끝내고 진짜 패드 읽기로 돌아간다(눌린 것은 모두 뗀다)
    clearInject() {
      injected = null;
      poll();
      injected = undefined;
    },
    // 시험용: 지금 눌려 있다고 알고 있는 키 코드들
    heldCodes: () => [...new Set(Object.values(state.held).filter(Boolean))],
  };
}
