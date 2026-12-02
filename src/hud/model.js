// HUD 가 그릴 값을 wod 상태에서 뽑는다. DOM 을 모르는 순수 함수라 시험할 수 있다.

import { progressOf, timeLeftText, wodScore, TUNE as WOD } from '../core/wod.js';
import { TUNE as STAMINA } from '../core/stamina.js';

export const MODE_LABEL = {
  A: '후보 A  스페이스를 누르고 있기',
  B: '후보 B  리듬 막대',
};

export const MODE_HELP = {
  A: '데드리프트: 누르고 있다가 락아웃에서 놓는다. 버피: 누르고 가슴이 닿으면 놓고, 일어나 발을 당긴 뒤 다시 누르면 점프. 로잉: 당기고 놓고를 되풀이.',
  B: '막대가 차오를 때 초록 구간에서 스페이스를 한 번 누른다. 너무 일찍 누르면 막대가 잠긴다. 버피는 두 박(내리기, 점프), 로잉은 한 번에 한 박.',
};

const KIND_TEXT = {
  perfect: 'PERFECT',
  early: '빠름',
  late: '늦음',
  locked: '잠김',
  miss: '놓침',
};

export const EX_LABEL = { deadlift: 'DEADLIFT', burpee: 'BURPEE', rowing: 'ROW' };

// 체력 막대 색 단계
export function staminaTone(ratio, depleted) {
  if (depleted || ratio <= 0.15) return 'empty';
  if (ratio < 0.4) return 'low';
  return 'ok';
}

export function hudModel(w) {
  const prog = progressOf(w);
  const ratio = Math.max(0, Math.min(1, w.st.W / STAMINA.wMax));
  const sc = wodScore(w);
  const r = w.rhythm;
  const showRhythm = w.mode === 'B';
  let rhythm = null;
  if (showRhythm) {
    const lockRatio =
      r.state === 'locked' && r.lockTotal > 0 ? Math.min(1, r.lock / r.lockTotal) : 0;
    rhythm = {
      state: r.state,
      fill: r.state === 'bar' ? r.fill : 0,
      winStart: r.state === 'bar' ? r.winStart : 0,
      winEnd: r.state === 'bar' ? r.winEnd : 0,
      lockRatio,
      unit: r.unit,
      streak: r.streak,
    };
  }
  return {
    phase: w.phase,
    practice: !!w.practice,
    ex: w.ex,
    mode: w.mode,
    modeLabel: MODE_LABEL[w.mode],
    help: MODE_HELP[w.mode],
    time: timeLeftText(w),
    round: w.round + 1,
    exLabel: prog.label,
    count: prog.unit
      ? `${prog.done} / ${prog.target} ${prog.unit}`
      : `${prog.done} / ${prog.target}`,
    points: w.points,
    stamina: ratio,
    tone: staminaTone(ratio, w.st.depleted),
    depleted: w.st.depleted,
    transition: !!w.trans,
    showRhythm,
    rhythm,
    result: {
      points: sc.points,
      text: sc.text,
      noReps: w.noRepCount,
      deadlift: w.reps.deadlift,
      burpee: w.reps.burpee,
      rowM: Math.floor(w.rowMeters),
      rowPoints: Math.floor(w.rowMeters / WOD.rowMetersPerPoint),
    },
  };
}

// 판정 사건을 짧은 글로
export function noteText(kind) {
  return KIND_TEXT[kind] ?? '';
}
