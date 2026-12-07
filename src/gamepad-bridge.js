// 컨트롤러 연결 계층: 브라우저의 패드(getGamepads)를 읽어 core/gamepad.js 규칙에 넣고,
// 나온 키 이벤트를 emit 으로 내보낸다(main.js 가 keydown, keyup 으로 바꿔 document.body 에 보낸다).
// DOM 을 직접 만지지 않는다: 읽기(getPads), 장면(context), 내보내기(emit)를 바깥에서 받는다.
// 패드가 없거나 API 가 없거나 읽다가 던져도 아무 일도 없다(키보드만 쓰는 사람은 이 모듈을 느끼지 못한다).
import {
  PAD_BUTTON,
  STICK_TUNE,
  createPadState,
  mergeSnapshots,
  padReleaseAll,
  padStep,
  snapshotOf,
} from './core/gamepad.js';

// 옵션(모두 생략해도 된다. 생략하면 STEP 15 와 같은 동작):
//   isEnabled(): false 면 패드는 연결되지 않은 것으로 친다(설정의 패드 끄기)
//   getTune(): 스틱 문턱 { on, off }(설정의 데드존). 매번 읽으니 설정을 바꾸면 바로 먹는다.
//   onActivity(): 새 버튼이나 스틱 눌림이 올 때(안내 표기를 패드로 바꾸는 신호). 매핑이 없는 버튼도 센다.
//   getPractice(): 박스에서 지금 연습 중인 운동의 키 코드(없으면 null). 같은 연습 버튼을 또 누르면 짝 운동으로 바뀐다(STEP 25-1).
export function createGamepadBridge({
  getPads,
  context,
  emit,
  onBackWhileBlocked,
  isEnabled,
  getTune,
  onActivity,
  getPractice,
}) {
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

  function enabledNow() {
    try {
      return isEnabled ? isEnabled() !== false : true;
    } catch {
      return true;
    }
  }

  function practiceNow() {
    try {
      return getPractice?.() ?? null;
    } catch {
      return null;
    }
  }

  function tuneNow() {
    try {
      return getTune?.() ?? STICK_TUNE.normal;
    } catch {
      return STICK_TUNE.normal;
    }
  }

  function backPressed(snap) {
    return !!snap?.buttons?.[PAD_BUTTON.b];
  }

  // 한 프레임에 한 번 부른다
  function poll() {
    if (disposed) return;
    // 패드 끄기: 패드가 없는 것과 같다(눌려 있던 것은 뗀다. 다시 켜면 처음 잡힌 패드처럼 한 번 떼었다 눌러야 먹는다)
    const snap = !enabledNow() ? null : injected !== undefined ? injected : readReal();
    const ctx = contextNow();
    const tune = tuneNow();
    // 진짜 패드가 처음 잡힌 읽기(첫 읽기, 뽑았다 다시 꽂음)에 이미 눌려 있던 버튼은 입력으로 치지 않는다.
    // 떼었다 다시 눌러야 먹는다(Chrome 은 첫 버튼을 눌러야 패드를 보여 주므로 그 눌림은 깨우는 용도다).
    // 개발 훅 주입은 첫 입력부터 먹는다.
    const firstRead = !!snap && !last && injected === undefined;
    const r = firstRead ? padReleaseAll(state, snap, tune) : padStep(state, snap, ctx, tune, { practice: practiceNow() });
    // 안내 표기를 패드로 바꾸는 신호: 새로 눌린 버튼이나 문턱을 넘은 스틱. 깨우는 첫 버튼(입력으로는 안 치는 눌림)도 센다.
    // 문턱 밑의 스틱 떨림은 눌림이 아니라서 세지 않는다.
    const fresh = firstRead
      ? r.state.suppress.length > 0
      : Object.keys(r.state.held).some((k) => !(k in state.held));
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
    if (fresh) {
      try {
        onActivity?.();
      } catch {
        // 바깥 처리가 던져도 패드 읽기는 계속된다
      }
    }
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

  // 연결된 표준 매핑 패드를 모두 떨게 한다(STEP 24). 세기는 0~1, 길이는 ms(1초까지).
  // 진동을 못 하는 패드(vibrationActuator 가 없음), API 가 없는 브라우저, 던지거나 거절해도 아무 일도 없다.
  // 패드를 끈 설정(isEnabled false)이면 떨지 않는다. 돌려주는 값은 진동을 건 패드 수(시험과 개발 훅용).
  function rumble({ duration = 0, strong = 0, weak = 0 } = {}) {
    if (disposed || (isEnabled && !isEnabled())) return 0;
    const unit = (v) => Math.min(1, Math.max(0, Number(v) || 0));
    const ms = Math.min(1000, Math.max(0, Number(duration) || 0));
    const strongMagnitude = unit(strong);
    const weakMagnitude = unit(weak);
    if (ms <= 0 || (strongMagnitude <= 0 && weakMagnitude <= 0)) return 0;
    let pads;
    try {
      pads = getPads?.();
    } catch {
      return 0;
    }
    let n = 0;
    for (const p of Array.from(pads ?? [])) {
      if (!p || p.connected === false || p.mapping !== 'standard') continue;
      const act = p.vibrationActuator;
      if (typeof act?.playEffect !== 'function') continue;
      try {
        const done = act.playEffect('dual-rumble', {
          startDelay: 0,
          duration: ms,
          strongMagnitude,
          weakMagnitude,
        });
        done?.catch?.(() => {});
        n += 1;
      } catch {
        // 이 패드는 진동을 거절했다. 다른 패드는 계속 떨게 한다.
      }
    }
    return n;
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
    rumble,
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
