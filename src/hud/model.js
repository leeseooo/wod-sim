// HUD 가 그릴 값을 wod 상태에서 뽑는다. DOM 을 모르는 순수 함수라 시험할 수 있다.

import {
  clockText,
  effLoadOf,
  progressOf,
  wodScore,
  wodTimeScale,
  TUNE as WOD,
} from '../core/wod.js';
import { timeScaleLabel } from '../core/timescale.js';
import { limits, TUNE as STAMINA } from '../core/stamina.js';
import { formScore, hasFormScore } from '../core/beat.js';
import { BEAT_EXERCISES, BEAT_TUNE } from '../data/beats.js';
import { EXERCISE_IDS, exBoardOf, exNameOf, isMeterEx } from '../data/exercises.js';
import {
  exerciseTip,
  modeHelpOf,
  modeLabelOf,
  resultScaleText,
  scaleLineOf,
} from './box-hint-model.js';
import { cueOf, narrowOf, reasonOf, restAdviceOf, staminaText } from './workout-ux-model.js';

// 조작은 S 하나다(STEP 21-4). 예전 저장의 일지에 남은 A, B, C, C2 는 이름만 읽고 그리지 않는다.
export const MODE_LABEL = {
  S: '조작  스페이스를 박자에 맞춰 누르기',
};

// 시작 화면의 한 줄 설명. 정의에서 만든다.
export function wodDesc(def) {
  const moves = def.movements
    .map((m) => `${exNameOf(m.ex)} ${m.target}${isMeterEx(m.ex) ? 'm' : ''}`)
    .join(', ');
  if (def.type === 'fortime') {
    return `${def.rounds}라운드 포 타임(빨리 끝내기, ${Math.round(def.timeCapSec / 60)}분 제한): ${moves} 를 한 라운드로 가장 빨리 끝낸다`;
  }
  return `${Math.round(def.timeCapSec / 60)}분 AMRAP(시간 안에 최대한 많이): ${moves} 를 한 라운드로 돈다`;
}

// 박스 벽 화이트보드 5줄(제목, WOD 이름, 운동 3줄). 정의에서 만든다.
export function boardLinesOf(def) {
  const title =
    def.type === 'fortime'
      ? `${def.rounds} ROUNDS FOR TIME`
      : `AMRAP ${clockLabel(def.timeCapSec)}`;
  const moves = def.movements.map((m) =>
    isMeterEx(m.ex) ? `${m.target} m  ${exBoardOf(m.ex)}` : `${m.target}  ${exBoardOf(m.ex)}`,
  );
  return ['TODAY WOD', title, ...moves];
}

const clockLabel = (sec) =>
  `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

export const MODE_HELP = {
  S: modeHelpOf('S'),
};

// 조작 S 의 판정 글(실패가 없어서 늦음도 「동작은 나갔다」는 뜻이다)
const BEAT_KIND_TEXT = {
  perfect: 'PERFECT',
  good: 'GOOD',
  late: '늦음',
  early: '너무 빠름',
  miss: '놓침',
};

export const EX_LABEL = Object.fromEntries(EXERCISE_IDS.map((ex) => [ex, exBoardOf(ex)]));

// 체력 막대 색 단계
export function staminaTone(ratio, depleted) {
  if (depleted || ratio <= 0.15) return 'empty';
  if (ratio < 0.4) return 'low';
  return 'ok';
}

// 조작 S 가 도는 운동인가(모든 운동)
export function usesBeatHud(w) {
  return w.mode === 'S' && BEAT_EXERCISES.includes(w.ex);
}

// 결과 카드용 기술 점수 줄. stats 는 S 가 센 판정(PERFECT, GOOD, BAD, MISS).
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
  const beat = usesBeatHud(w);
  const showRhythm = beat;
  const scale = wodTimeScale(w); // 연습과 자유 모드는 1
  // 판이 돌거나 연습하는 동안은 지금 운동의 한 줄 안내가 도움말 자리에 나온다(STEP 21-3 첫 WOD, 25 새 운동, 25-1 여섯 운동 모두).
  const tip = w.phase === 'run' || w.practice ? exerciseTip(w.ex, w.mode, mode) : undefined;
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
    // STEP 23: 지금 눌러야 할 것(cue)과 구간이 좁아진 까닭(narrow). 판이 돌거나 연습 중일 때만 말한다(시작 화면에서는 안 한다).
    const playing = w.phase === 'run' || !!w.practice;
    rhythm.cue = playing ? cueOf(rhythm, mode) : { text: '', tone: 'none' };
    // STEP 25-1: 월볼 노렙이 이어지면 쉬는 동안 막대 안내 대신 쉬라는 안내를 남긴다(동작 중에는 후속 박 안내가 먼저다)
    rhythm.rest = playing ? restAdviceOf(w) : null;
    if (rhythm.rest && rhythm.state !== 'act') rhythm.cue = { text: rhythm.rest.text, tone: rhythm.rest.tone };
    rhythm.narrow = playing ? narrowOf(w.ex, limits(w.st), effLoadOf(w)) : null;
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
    staminaText: staminaText(ratio, staminaTone(ratio, w.st.depleted), w.st.depleted),
    transition: !!w.trans,
    showRhythm,
    rhythm,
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
      // STEP 25 새 운동. 이 WOD 에 들어 있거나 센 것이 있을 때만 결과 카드에 줄이 보인다(extra[ex].show)
      extra: {
        skierg: {
          text: `${Math.floor(w.skiMeters)} m (${Math.floor(w.skiMeters / WOD.rowMetersPerPoint)} 점)`,
          show: w.skiMeters > 0 || hasMove(w.def, 'skierg'),
        },
        wallball: { text: `${w.reps.wallball} 회`, show: w.reps.wallball > 0 || hasMove(w.def, 'wallball') },
        thruster: { text: `${w.reps.thruster} 회`, show: w.reps.thruster > 0 || hasMove(w.def, 'thruster') },
      },
      form: hasFormScore(w.mode) ? formText(totals ?? w.cmd.stats) : null,
      scaleText: resultScaleText(w.timeScale),
    },
  };
}

const hasMove = (def, ex) => !!def?.movements?.some((m) => m.ex === ex);

// 연속 성공(콤보) 글. 3 부터 보인다.
export function comboText(n) {
  return n >= 3 ? `${n} COMBO` : '';
}

// 판정 사건을 짧은 글로(조작 S 의 글)
export function noteText(kind) {
  return BEAT_KIND_TEXT[kind] ?? '';
}

// 판정 이유 한 줄(STEP 23). last 는 코어의 b.last. kind 가 사건과 다르면(오래된 값) 말하지 않는다.
// resting: 노렙 뒤 쉬는 중이면 true. 쉬느라 막대가 그냥 찬 것(놓침)은 탓하지 않는다(STEP 25-1)
export function noteReason(kind, last, resting = false) {
  if (resting && kind === 'miss' && last?.where === 'bar') return '';
  return last && last.kind === kind ? reasonOf(last) : '';
}

// 옆 사람이 외치는 말. call 은 wod.call({ kind, n, target }). 렙은 숫자, 마지막 렙은 느낌표, 노렙은 NO REP!, 거리 운동은 거리.
export function callText(call) {
  if (!call) return null;
  const meters = isMeterEx(call.ex);
  if (call.kind === 'noRep') return { text: 'NO REP!', say: 'No rep!', tone: 'bad' };
  const num = meters ? `${call.n}m` : String(call.n);
  if (call.kind === 'last') return { text: `${num}!`, say: `${call.n}! Time!`, tone: 'last' };
  return { text: num, say: String(call.n), tone: 'rep' };
}
