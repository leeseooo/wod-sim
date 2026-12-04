// 사람 동작을 한 프레임씩 풀어 PoseBuf 로 돌려준다. THREE 를 쓰지 않는다(뼈에 쓰는 일은 glb-person.js 가 한다).
//
// const driver = createPoseDriver(spec, d)     // d 는 치수(dims.js 의 poseDims 와 같은 모양)
// const buf = driver.step(dt, { anim: 'walk', speed: 1.3, talk: 0.8 })   // 매 프레임
//
// pose 값(모두 선택)
//   anim   'idle' | 'walk' | registerPose 로 등록한 이름 (바뀌면 0.25초 섞인다)
//   speed  걷는 속도 m/s. 걸음 위상은 이 속도에 맞춰 스스로 돌아 발이 땅에서 미끄러지지 않는다
//   u      반복 동작의 진행(0~1, 스쿼트 등)
//   talk   0~1 말하는 정도(고개, 손짓)
//   wave   0~1 손 흔드는 정도
import { smooth01 } from './dims.js';
import { BASE_POSES, PoseBuf, blendBufs, talkLayer, waveLayer, walkRate } from './poses.js';

const FADE = 0.25;
// 말하기와 손 흔들기는 어떤 기본 동작 위에도 얹는다
const LAYERS = [talkLayer, waveLayer];

export function hash(s) {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function createPoseDriver(spec, d) {
  const st = { t: 0, phase: 0, anim: 'idle', fade: 1 };
  const seed = (hash(spec.id) % 628) / 100;
  const cur = new PoseBuf();
  const tmp = new PoseBuf();
  const from = new PoseBuf();
  const mix = new PoseBuf();

  function step(dt, pose = {}) {
    const anim = pose.anim ?? 'idle';
    const speed = pose.speed ?? 0;
    st.t += dt;
    st.phase = (st.phase + walkRate(speed, d, spec.gait) * dt) % 1;
    const ctx = {
      t: st.t,
      dt,
      d,
      phase: st.phase,
      speed,
      gait: spec.gait,
      u: pose.u ?? 0,
      talk: pose.talk ?? 0,
      wave: pose.wave ?? 0,
      blink: 0,
      seed,
    };
    const fn = BASE_POSES[anim] ?? BASE_POSES.idle;
    tmp.clear();
    fn(tmp, ctx);
    for (const layer of LAYERS) layer(tmp, ctx);

    if (anim !== st.anim) {
      blendBufs(cur, cur, 0, from);
      st.anim = anim;
      st.fade = 0;
    }
    let out = tmp;
    if (st.fade < 1) {
      st.fade = Math.min(1, st.fade + dt / FADE);
      out = blendBufs(from, tmp, smooth01(st.fade), mix);
    }
    blendBufs(out, out, 0, cur);
    return out;
  }

  return { step, state: st };
}
