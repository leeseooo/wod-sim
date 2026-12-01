import { resetPose } from './pose.js';

// 버피 상태(core/burpee.js)를 캐릭터 뼈에 적용한다. 아직 휴식 자세만 둔다.
export function applyBurpee(rig, state, opts = {}) {
  void state;
  void opts;
  resetPose(rig);
}
