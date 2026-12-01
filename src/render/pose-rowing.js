import { resetPose } from './pose.js';

// 로잉 상태(core/rowing.js)를 캐릭터 뼈와 머신 노드(Seat, Handle, Chain, Flywheel)에 적용한다.
// machine 은 rowing.glb 의 최상위 노드다. 아직 휴식 자세만 둔다.
export function applyRowing(rig, machine, state, opts = {}) {
  void machine;
  void state;
  void opts;
  resetPose(rig);
}
