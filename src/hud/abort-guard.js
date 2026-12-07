// 도는 판을 실수로 날리지 않게 하는 확인(STEP 23). 순수 모듈이다(DOM, 시계를 모른다. 시각은 부르는 쪽이 넘긴다).
// 기록이 걸린 판은 시계가 멈추지 않아서(core/clock.js) 일시정지가 없다. 그 대신 포기(R)는 두 번 눌러야 한다.
// 같은 동작을 ABORT_CONFIRM_SEC 안에 한 번 더 누르면 실행하고, 다른 동작이거나 시간이 지났으면 처음부터 센다.

export const ABORT_CONFIRM_SEC = 2;

export function createAbortGuard(confirmSec = ABORT_CONFIRM_SEC) {
  let armed = null; // { action, at }
  return {
    // 'arm'(한 번 눌렀다. 확인 글을 띄운다) | 'go'(두 번째라 실행한다)
    press(action, nowSec) {
      if (armed && armed.action === action && nowSec - armed.at <= confirmSec) {
        armed = null;
        return 'go';
      }
      armed = { action, at: nowSec };
      return 'arm';
    },
    // 지금 확인을 기다리는 동작(없거나 시간이 지났으면 null)
    pending(nowSec) {
      if (armed && nowSec - armed.at > confirmSec) armed = null;
      return armed ? armed.action : null;
    },
    cancel() {
      armed = null;
    },
  };
}
