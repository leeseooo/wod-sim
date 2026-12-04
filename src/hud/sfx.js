// 조작 S 의 효과음을 낸다(STEP 21-3). 에셋과 의존성 없이 Web Audio 로 짧은 음을 합성한다.
// 렙 외침(voice.js)과 같은 음소거(M)를 따른다. 오디오가 막힌 환경은 조용히 넘어간다.

import { sfxFor } from './sfx-model.js';
import { isMuted } from './voice.js';

let ctx = null;

function context() {
  if (ctx) return ctx;
  const Ctor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

export function playSfx(kind, combo = 0) {
  if (isMuted()) return;
  const s = sfxFor(kind, combo);
  if (!s) return;
  try {
    const ac = context();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume();
    const t0 = ac.currentTime;
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = s.wave;
    osc.frequency.setValueAtTime(s.freq, t0);
    if (s.slide !== 1) osc.frequency.exponentialRampToValueAtTime(s.freq * s.slide, t0 + s.dur);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(s.gain, t0 + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + s.dur);
    osc.connect(amp).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + s.dur + 0.02);
  } catch {
    // 소리가 막힌 환경은 화면 반응만 보인다
  }
}
