// 조작 S 의 효과음 값(STEP 21-3). 판정과 콤보를 소리 한 알(높이, 길이, 크기)로 바꾼다. 소리는 sfx.js 가 낸다.
// 맞출수록 음이 오르는 음계로 이어 쳐서 리듬을 타는 맛을 주고, 못 맞춘 소리는 낮고 작고 짧아 벌주는 느낌이 없다.

// 도(C5) 위로 올라가는 펜타토닉(반음 수). 콤보 1 이 첫 음, 마지막 음에서 멈춘다.
export const SFX_SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const BASE_HZ = 523.25;

const HIT = { perfect: 0.15, good: 0.1 };
const SOFT = {
  late: { freq: 262, wave: 'triangle', gain: 0.07, dur: 0.08, slide: 1 },
  early: { freq: 247, wave: 'triangle', gain: 0.07, dur: 0.08, slide: 1 },
  bad: { freq: 247, wave: 'triangle', gain: 0.07, dur: 0.08, slide: 1 },
  miss: { freq: 196, wave: 'sine', gain: 0.08, dur: 0.14, slide: 0.6 },
};

// kind: 'perfect' | 'good' | 'late' | 'early' | 'bad' | 'miss'. combo: 이 박까지 이어진 연속 성공 수.
export function sfxFor(kind, combo = 0) {
  if (kind in HIT) {
    const i = Math.min(Math.max(combo, 1), SFX_SCALE.length) - 1;
    return {
      freq: BASE_HZ * 2 ** (SFX_SCALE[i] / 12),
      wave: 'sine',
      gain: HIT[kind],
      dur: 0.11,
      slide: 1,
    };
  }
  return SOFT[kind] ? { ...SOFT[kind] } : null;
}
