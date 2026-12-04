// HUD 가 그릴 값을 wod 상태에서 뽑는다. DOM 을 모르는 순수 함수라 시험할 수 있다.

import { clockText, progressOf, wodScore, wodTimeScale, TUNE as WOD } from '../core/wod.js';
import { timeScaleLabel } from '../core/timescale.js';
import { TUNE as STAMINA } from '../core/stamina.js';
import { COMMAND_EXERCISES, cueWindow, formScore, hasFormScore } from '../core/command.js';
import { COMMANDS, CMD_TUNE, HOLD_STEPS } from '../data/commands.js';
import { BEAT_EXERCISES, BEAT_TUNE } from '../data/beats.js';
import { FIRST_WOD_ID } from '../data/wods.js';
import { HOLD_EXERCISES, holdWindow } from '../core/hold.js';
import {
  firstWodTip,
  modeHelpOf,
  modeLabelOf,
  resultScaleText,
  scaleLineOf,
} from './box-hint-model.js';

export const MODE_LABEL = {
  A: '후보 A  스페이스를 누르고 있기',
  B: '후보 B  리듬 막대',
  C: '후보 C  방향키 커맨드',
  C2: '후보 C2  방향키 쥐고 갈아 누르기',
  S: '후보 S  스페이스를 박자에 맞춰 누르기',
};

// 시작 화면의 한 줄 설명. 정의에서 만든다.
const EX_NAME = { deadlift: '데드리프트', burpee: '버피', rowing: '로잉' };
export function wodDesc(def) {
  const moves = def.movements
    .map((m) => `${EX_NAME[m.ex]} ${m.target}${m.ex === 'rowing' ? 'm' : ''}`)
    .join(', ');
  if (def.type === 'fortime') {
    return `${def.rounds}라운드 포 타임 (${Math.round(def.timeCapSec / 60)}분 제한): ${moves} 를 한 라운드로 가장 빨리 끝낸다`;
  }
  return `${Math.round(def.timeCapSec / 60)}분 AMRAP: ${moves} 를 한 라운드로 돈다`;
}

// 박스 벽 화이트보드 5줄(제목, WOD 이름, 운동 3줄). 정의에서 만든다.
const BOARD_EX = { deadlift: 'DEADLIFT', burpee: 'BURPEE', rowing: 'ROW' };
export function boardLinesOf(def) {
  const title =
    def.type === 'fortime'
      ? `${def.rounds} ROUNDS FOR TIME`
      : `AMRAP ${clockLabel(def.timeCapSec)}`;
  const moves = def.movements.map((m) =>
    m.ex === 'rowing' ? `${m.target} m  ${BOARD_EX[m.ex]}` : `${m.target}  ${BOARD_EX[m.ex]}`,
  );
  return ['TODAY WOD', title, ...moves];
}

const clockLabel = (sec) =>
  `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

// 조작 C2 설명(키보드 문구는 box-hint-model 과 같은 글을 쓴다)
const HELP_C2 = modeHelpOf('C2');

export const MODE_HELP = {
  A: '데드리프트: 누르고 있다가 락아웃에서 놓는다. 버피: 누르고 가슴이 닿으면 놓고, 일어나 발을 당긴 뒤 다시 누르면 점프. 로잉: 당기고 놓고를 되풀이.',
  B: '막대가 차오를 때 초록 구간에서 스페이스를 한 번 누른다. 너무 일찍 누르면 막대가 잠긴다. 버피는 두 박(내리기, 점프), 로잉은 한 번에 한 박.',
  C2: HELP_C2,
  S: modeHelpOf('S'),
};

const KIND_TEXT = {
  perfect: 'PERFECT',
  early: '빠름',
  late: '늦음',
  locked: '잠김',
  miss: '놓침',
};

// 조작 S 의 판정 글(실패가 없어서 늦음도 「동작은 나갔다」는 뜻이다)
const BEAT_KIND_TEXT = {
  perfect: 'PERFECT',
  good: 'GOOD',
  late: '늦음',
  early: '너무 빠름',
  miss: '놓침',
};

// 조작 C, C2 의 판정 글(B 와 같은 낱말 early, miss 의 뜻이 달라서 따로 둔다)
const CMD_KIND_TEXT = {
  perfect: 'PERFECT',
  good: 'GOOD',
  bad: 'BAD',
  early: 'EARLY',
  wrong: 'WRONG KEY',
  locked: '잠김',
  miss: 'MISS',
};

const CHIP_TEXT = { done: '완료', now: '지금', next: '다음', wait: '대기' };

export const EX_LABEL = { deadlift: 'DEADLIFT', burpee: 'BURPEE', rowing: 'ROW' };

// 체력 막대 색 단계
export function staminaTone(ratio, depleted) {
  if (depleted || ratio <= 0.15) return 'empty';
  if (ratio < 0.4) return 'low';
  return 'ok';
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// 조작 S 가 도는 운동인가(세 운동 모두. 막대는 B 와 같은 자리에 그린다)
export function usesBeatHud(w) {
  return w.mode === 'S' && BEAT_EXERCISES.includes(w.ex);
}

// 조작 C, C2 가 도는 운동인가(C 는 데드리프트만, 나머지는 B 막대로 돈다. C2 는 세 운동 모두)
export function usesCommandHud(w) {
  if (w.mode === 'C2') return HOLD_EXERCISES.includes(w.ex);
  return w.mode === 'C' && COMMAND_EXERCISES.includes(w.ex);
}

// 단계 칩, 타이밍 막대(창은 0..timeout 을 0..1 로 편 비율), 마커, 잠김. 커맨드 조작이 아니면 null.
export function cmdModel(w) {
  if (!usesCommandHud(w)) return null;
  const hold = w.mode === 'C2';
  const c = w.cmd;
  const steps = hold ? HOLD_STEPS[w.ex] : COMMANDS[w.ex];
  const win = hold ? holdWindow(c, w.ex, w.lim) : cueWindow(c, w.ex, w.lim);
  const T = win.timeout;
  const r = (sec) => clamp01(sec / T);
  const lowering = c.status === 'lower';
  const chips = steps.map((st, i) => {
    const state = lowering ? 'wait' : i < c.step ? 'done' : i === c.step ? 'now' : 'next';
    return { id: st.id, label: st.label, state, text: CHIP_TEXT[state] };
  });
  const moving = c.status === 'move';
  // C2: 데드리프트는 갈아 누를 자리에 닿으면(arm) 바로, 버피와 로잉은 코어가 신호(ready)를 낸 뒤에야 표식이 선다
  const armed = hold ? c.status === 'arm' && (w.ex === 'deadlift' || c.ready) : c.status === 'arm';
  return {
    status: c.status,
    step: c.step,
    label: win.step.label,
    cue: win.step.cue,
    chips,
    win: {
      open: r(win.open),
      center: r(win.center),
      goodStart: r(win.center - win.good),
      goodEnd: r(win.center + win.good),
      perfectStart: r(win.center - win.perfect),
      perfectEnd: r(win.center + win.perfect),
    },
    marker: r(c.cueT),
    markerVisible: armed,
    ready: armed && c.cueT >= win.open, // 키 표시가 떴다(지금 눌러도 된다)
    moving,
    locked: c.lock > 0,
    lockRatio: clamp01(c.lock / CMD_TUNE.lockMaxSec),
  };
}

// 결과 카드용 기술 점수 줄. stats 는 C 가 센 판정(PERFECT, GOOD, BAD, MISS).
export function formText(stats) {
  const score = formScore(stats);
  const head = score === null ? '기술 -' : `기술 ${score}점`;
  return `${head}  PERFECT ${stats.perfect}  GOOD ${stats.good}  BAD ${stats.bad}  MISS ${stats.miss}`;
}

// totals: 운동이 바뀔 때 w.cmd 가 새로 만들어지므로, 바깥이 한 판 동안 센 판정 합계를 넘길 수 있다(없으면 w.cmd.stats)
// mode: 안내 글자 표기('keyboard' 기본 | 'pad'). 조작 후보 이름과 설명의 키 글자가 바뀐다.
export function hudModel(w, totals = null, mode = 'keyboard') {
  const prog = progressOf(w);
  const ratio = Math.max(0, Math.min(1, w.st.W / STAMINA.wMax));
  const sc = wodScore(w);
  const r = w.rhythm;
  const cmd = cmdModel(w);
  const beat = usesBeatHud(w);
  const showRhythm = w.mode === 'B' || (w.mode === 'C' && !cmd) || beat;
  const scale = wodTimeScale(w); // 연습과 자유 모드는 1
  // 첫 WOD 가 도는 동안은 지금 운동의 조작 안내가 도움말 자리에 나온다(STEP 21-3). 조작 A, S 만 있다.
  const tip =
    w.phase === 'run' && !w.practice && w.def.id === FIRST_WOD_ID
      ? firstWodTip(w.ex, w.mode, mode)
      : undefined;
  let rhythm = null;
  if (beat) {
    // 조작 S: 같은 막대에 좋음 구간(바깥)과 완벽 구간(안)을 그린다. 일찍 눌러 멈춘 동안은 wait.
    // 동작이 도는 동안(act)에는 막대가 동작 진행률을 채우고, 다음 후속 박의 창과 박 표시(notes)가 올라온다(STEP 21-3).
    const b = w.cmd;
    const bar = b.state === 'bar' && b.win;
    const act = b.state === 'act';
    const win = (bar || (act && b.win)) && b.win;
    rhythm = {
      scheme: 'S',
      state: b.state,
      fill: b.state === 'bar' ? b.fill : act ? b.pos : 0,
      showWin: !!win,
      winStart: win ? win.goodStart : 0,
      winEnd: win ? win.goodEnd : 0,
      perfectStart: win ? win.perfectStart : null,
      perfectEnd: win ? win.perfectEnd : null,
      lockRatio: b.state === 'wait' ? Math.min(1, Math.max(0, b.wait / BEAT_TUNE.restartSec)) : 0,
      unit: b.unit,
      streak: b.streak,
      notes: act ? b.notes.map((n) => ({ at: n.at, kind: n.kind })) : [],
      combo: b.combo,
    };
  } else if (showRhythm) {
    const lockRatio =
      r.state === 'locked' && r.lockTotal > 0 ? Math.min(1, r.lock / r.lockTotal) : 0;
    rhythm = {
      scheme: 'B',
      state: r.state,
      fill: r.state === 'bar' ? r.fill : 0,
      showWin: r.state === 'bar',
      winStart: r.state === 'bar' ? r.winStart : 0,
      winEnd: r.state === 'bar' ? r.winEnd : 0,
      perfectStart: null,
      perfectEnd: null,
      lockRatio,
      unit: r.unit,
      streak: r.streak,
      notes: [],
      combo: 0,
    };
  }
  return {
    phase: w.phase,
    practice: !!w.practice,
    ex: w.ex,
    mode: w.mode,
    modeLabel: mode === 'keyboard' ? MODE_LABEL[w.mode] : modeLabelOf(w.mode, mode),
    help: tip ?? (mode === 'keyboard' ? MODE_HELP[w.mode] : modeHelpOf(w.mode, mode)),
    helpTip: tip !== undefined, // 첫 WOD 안내가 도움말 자리에 나오는 중이면 true(눈에 띄게 그린다)
    time: clockText(w),
    scale,
    scaleChip: scale === 1 ? null : timeScaleLabel(scale), // 판이 도는 동안 시계 옆에 붙는 글
    scaleLine: scaleLineOf(w.timeScale, mode), // 시작 화면의 한 줄(고르는 배속은 연습 중이어도 보인다)
    round: w.round + 1,
    roundLabel:
      w.def.type === 'fortime'
        ? `ROUND ${Math.min(w.round + 1, w.def.rounds)} / ${w.def.rounds}`
        : `ROUND ${w.round + 1}`,
    wodName: w.def.name,
    wodDesc: wodDesc(w.def),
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
    cmd,
    result: {
      points: sc.points,
      text: sc.text,
      completed: !!sc.completed,
      wodName: w.def.name,
      noReps: w.noRepCount,
      deadlift: w.reps.deadlift,
      burpee: w.reps.burpee,
      rowM: Math.floor(w.rowMeters),
      rowPoints: Math.floor(w.rowMeters / WOD.rowMetersPerPoint),
      form: hasFormScore(w.mode) ? formText(totals ?? w.cmd.stats) : null,
      scaleText: resultScaleText(w.timeScale),
    },
  };
}

// 연속 성공(콤보) 글. 3 부터 보인다.
export function comboText(n) {
  return n >= 3 ? `${n} COMBO` : '';
}

// 판정 사건을 짧은 글로
// scheme 'C' 는 조작 C, C2 의 글, 그 밖에는 B 리듬 막대의 글
// offsetMs: 중심에서 벗어난 시간(음수가 일찍). 주면 GOOD 과 BAD 에 「일찍 120ms」, 「늦게 250ms」를 붙인다.
export function noteText(kind, scheme = 'B', offsetMs = null) {
  const table = scheme === 'C' ? CMD_KIND_TEXT : scheme === 'S' ? BEAT_KIND_TEXT : KIND_TEXT;
  const text = table[kind] ?? '';
  if (scheme !== 'C' || offsetMs === null || (kind !== 'good' && kind !== 'bad')) return text;
  return `${text} ${offsetMs < 0 ? '일찍' : '늦게'} ${Math.abs(offsetMs)}ms`;
}

// 옆 사람이 외치는 말. call 은 wod.call({ kind, n, target }). 렙은 숫자, 마지막 렙은 느낌표, 노렙은 NO REP!, 로잉은 거리.
export function callText(call) {
  if (!call) return null;
  const meters = call.ex === 'rowing';
  if (call.kind === 'noRep') return { text: 'NO REP!', say: 'No rep!', tone: 'bad' };
  const num = meters ? `${call.n}m` : String(call.n);
  if (call.kind === 'last') return { text: `${num}!`, say: `${call.n}! Time!`, tone: 'last' };
  return { text: num, say: String(call.n), tone: 'rep' };
}
