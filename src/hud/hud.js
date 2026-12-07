// HUD 의 DOM 쪽: hudModel 이 준 값을 요소에 옮긴다. 인라인 스크립트 없이 이 파일 하나로 돈다.

import { callText, comboText, hudModel, noteReason, noteText } from './model.js';
import { noRepReasonOf } from './workout-ux-model.js';
import { speak } from './voice.js';
import {
  listHeadText,
  practiceKeys,
  resultCtaText,
  resultKeyLines,
  sideNoteText,
  startCtaText,
  startKeyLines,
} from './box-hint-model.js';
import { getHintMode } from './hint-mode.js';

const $ = (id) => document.getElementById(id);

export function createHud() {
  const el = {
    hud: $('hud'),
    mode: $('mode'),
    timer: $('timer'),
    round: $('round'),
    tscale: $('tscale'),
    exName: $('ex-name'),
    exCount: $('ex-count'),
    score: $('score'),
    staminaFill: $('stamina-fill'),
    staminaVal: $('stamina-val'),
    callout: $('callout'),
    rhythm: $('rhythm'),
    rhythmWin: $('rhythm-win'),
    rhythmPerfect: $('rhythm-perfect'),
    rhythmFill: $('rhythm-fill'),
    rhythmLock: $('rhythm-lock'),
    rhythmNote: $('rhythm-note'),
    rhythmNotes: $('rhythm-notes'),
    rhythmCombo: $('rhythm-combo'),
    rhythmCue: $('rhythm-cue'),
    rhythmNarrow: $('rhythm-narrow'),
    rhythmReason: $('rhythm-reason'),
    abortHint: $('abort-hint'),
    help: $('help'),
    start: $('start'),
    startMode: $('start-mode'),
    startScale: $('start-scale'),
    startDesc: $('start-desc'),
    startWod: $('start-wod'),
    startInfo: $('start-info'), // STEP 26: 난이도, 예상 시간, 쉬운 목표, 필요한 능력
    startList: $('start-list'), // STEP 27: WOD 목록(위아래로 펴고 고른다)
    result: $('result'),
    resScore: $('res-score'),
    resRounds: $('res-rounds'),
    resNoRep: $('res-norep'),
    resDeadlift: $('res-deadlift'),
    resBurpee: $('res-burpee'),
    resRow: $('res-row'),
    resExtra: {
      skierg: $('res-skierg'),
      wallball: $('res-wallball'),
      thruster: $('res-thruster'),
    },
    resMode: $('res-mode'),
    resScale: $('res-scale'),
    resForm: $('res-form'),
    exButtons: [...document.querySelectorAll('#side button[data-ex]')],
    startKeys: $('start-keys'),
    startCta: $('start-cta'),
    resCta: $('res-cta'),
    resKeys: $('res-keys'),
    sideNote: $('side-note'),
    tint: $('feel-tint'),
  };
  // 정적 글(시작 화면, 결과 화면, 연습 패널의 키 안내)은 index.html 에 키보드 글자로 들어 있다.
  // 표기가 바뀔 때만 다시 쓴다(처음 키보드 표기에서는 손대지 않아 지금까지와 똑같다).
  let paintedMode = 'keyboard';
  const setLines = (node, lines) => {
    if (!node) return;
    const nodes = [];
    lines.forEach((t, i) => {
      if (i) nodes.push(document.createElement('br'));
      nodes.push(document.createTextNode(t));
    });
    node.replaceChildren(...nodes);
  };
  function paintHints(mode) {
    if (mode === paintedMode) return;
    paintedMode = mode;
    setLines(el.startKeys, startKeyLines(mode));
    setLines(el.resKeys, resultKeyLines(mode));
    if (el.resCta) el.resCta.textContent = resultCtaText(mode);
    if (el.sideNote) el.sideNote.textContent = sideNoteText(mode);
    // 시작 단추는 불러오는 중에는 그 글 그대로 둔다(불러온 뒤의 글일 때만 바꾼다)
    const cta = el.startCta;
    if (cta && [startCtaText('keyboard'), startCtaText('pad')].includes(cta.textContent))
      cta.textContent = startCtaText(mode);
    const keys = practiceKeys(mode);
    el.exButtons.forEach((b, i) => {
      const kbd = b.querySelector('kbd');
      if (kbd && keys[i]) kbd.textContent = keys[i];
    });
  }

  let lastKey = null;
  let lastRunKey = null; // 판(phase, 연습, 운동)이 바뀌면 지난 판정 이유를 지운다(STEP 23)
  let lastCallId = 0;
  let resting = false; // 월볼 노렙 뒤 쉬는 중(STEP 25-1). 쉬느라 그냥 찬 막대는 탓하지 않는다
  let lastTint = '0.000'; // 가장자리 색 막의 지금 opacity(STEP 24)

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  // 조작 S 의 후속 박 표시: 막대 위에 박마다 작은 세로 막대를 세운다(안 친 박은 흰색, 친 박은 판정 색)
  function paintNotes(notes) {
    const box = el.rhythmNotes;
    while (box.children.length < notes.length) box.append(document.createElement('i'));
    while (box.children.length > notes.length) box.lastChild.remove();
    notes.forEach((n, i) => {
      const mark = box.children[i];
      const left = `${(n.at * 100).toFixed(1)}%`;
      if (mark.style.left !== left) mark.style.left = left;
      const kind = n.kind ?? 'wait';
      if (mark.dataset.kind !== kind) mark.dataset.kind = kind;
    });
  }

  // WOD 목록(STEP 27). list 는 wod-list-model 의 wodListModel 값이고 null 이면 접는다.
  // 고른 줄이나 배속, 표기가 바뀔 때만 다시 그린다(매 프레임 불려도 DOM 을 건드리지 않는다)
  let listKey = null;
  function paintWodList(list) {
    const box = el.startList;
    if (!box) return;
    const open = !!list;
    el.start.classList.toggle('listing', open);
    box.hidden = !open;
    if (!open) {
      listKey = null;
      return;
    }
    const mode = getHintMode();
    const key = `${list.key}|${mode}`;
    if (key === listKey) return;
    listKey = key;
    const div = (cls, text) => {
      const d = document.createElement('div');
      d.className = cls;
      if (text != null) d.textContent = text;
      return d;
    };
    const row = (cells, cls = 'wl-row') => {
      const r = div(cls);
      for (const c of cells) {
        const sp = document.createElement('span');
        sp.textContent = c;
        sp.title = c; // 칸이 좁아 잘려도 마우스를 올리면 다 보인다
        r.append(sp);
      }
      return r;
    };
    const nodes = [div('wl-head', listHeadText(mode)), row(['이름', '예상 시간', '운동', '목적'], 'wl-row wl-cols')];
    let onRow = null;
    for (const g of list.groups) {
      nodes.push(div('wl-group', g.label));
      for (const x of g.rows) {
        const r = row([x.name, x.time, x.moves, x.purpose]);
        r.dataset.id = x.id;
        r.dataset.on = x.on ? '1' : '0';
        if (x.on) onRow = r;
        nodes.push(r);
      }
    }
    nodes.push(div('wl-detail', `${list.pos}/${list.total}  ${list.detail}`));
    box.replaceChildren(...nodes);
    // 화면이 낮아 카드가 스크롤되면 고른 줄이 보이게 한다
    onRow?.scrollIntoView?.({ block: 'nearest' });
  }

  return {
    paintWodList,
    // 시작 단추 글(불러오기가 끝났을 때). 표기에 맞춰 쓴다.
    setStartReady() {
      if (el.startCta) el.startCta.textContent = startCtaText(getHintMode());
    },
    // 판정 글(PERFECT 등)을 잠깐 띄운다. CSS 애니메이션을 다시 켜려고 클래스를 뗐다 붙인다.
    // last(코어의 b.last)를 같이 주면 그 판정의 이유 한 줄을 콤보 줄 아래에 조금 더 오래 띄운다(STEP 23).
    note(kind, last = null) {
      const text = noteText(kind);
      if (!text) return;
      const node = el.rhythmNote;
      node.textContent = text;
      node.dataset.kind = kind;
      node.classList.remove('pop');
      void node.offsetWidth;
      node.classList.add('pop');
      const why = el.rhythmReason;
      if (!why) return;
      const reason = noteReason(kind, last, resting);
      why.classList.remove('show');
      why.textContent = reason;
      if (reason) {
        void why.offsetWidth;
        why.classList.add('show');
      }
    },
    // 판정과 렙의 화면 가장자리 색(STEP 24). t 는 feel-model 의 tint({ kind, alpha }) 또는 null(지운다).
    tint(t) {
      const node = el.tint;
      if (!node) return;
      const alpha = t && t.alpha > 0 ? Math.min(1, t.alpha) : 0;
      const opacity = alpha.toFixed(3);
      // 브라우저가 opacity 글을 고쳐 적어서(0.000 → 0) 지난 값은 따로 기억해 둔다
      if (lastTint !== opacity) {
        lastTint = opacity;
        node.style.opacity = opacity;
      }
      if (alpha > 0 && node.dataset.kind !== t.kind) node.dataset.kind = t.kind;
    },
    // 도는 판을 포기하려는 확인 글. 글이 없으면 숨긴다.
    abortHint(text) {
      if (!el.abortHint) return;
      el.abortHint.hidden = !text;
      setText(el.abortHint, text ?? '');
    },
    update(w, totals = null) {
      const mode = getHintMode();
      paintHints(mode);
      const m = hudModel(w, totals, mode);
      const call = w.call && w.call.id !== lastCallId ? w.call : null;
      if (w.call) lastCallId = w.call.id;
      else lastCallId = 0;
      if (call) {
        const c = callText(call);
        el.callout.textContent = c.text;
        el.callout.dataset.tone = c.tone;
        el.callout.dataset.sub = c.sub ?? '';
        el.callout.classList.remove('pop');
        void el.callout.offsetWidth;
        el.callout.classList.add('pop');
        speak(c.say, c.tone);
        // STEP 25: 노렙이면 까닭 한 줄을 판정 이유 자리에 띄운다(월볼, 스러스터). 25-1: 이어지면 쉬는 시간까지 말한다
        const why = call.kind === 'noRep' ? noRepReasonOf(call.ex, w.noRepStreak, m.scale) : '';
        if (why && el.rhythmReason) {
          el.rhythmReason.classList.remove('show');
          el.rhythmReason.textContent = why;
          void el.rhythmReason.offsetWidth;
          el.rhythmReason.classList.add('show');
        }
      }
      const key = `${m.phase}:${m.practice}`;
      if (key !== lastKey) {
        lastKey = key;
        // 연습 중에는 시작 안내를 치우고 화면을 다 보여 준다
        el.start.hidden = m.phase !== 'ready' || m.practice;
        el.result.hidden = m.phase !== 'done';
        el.hud.dataset.phase = m.phase;
        el.hud.dataset.practice = String(m.practice);
      }
      // 숨었던 막대가 다시 보일 때 지난 판의 이유 글이 다시 흐르지 않게 한다
      const runKey = `${key}:${m.ex}`;
      if (runKey !== lastRunKey) {
        lastRunKey = runKey;
        if (el.rhythmReason) {
          el.rhythmReason.classList.remove('show');
          el.rhythmReason.textContent = '';
        }
      }
      for (const b of el.exButtons) b.classList.toggle('on', m.practice && b.dataset.ex === m.ex);
      setText(el.mode, m.modeLabel);
      setText(el.startMode, m.modeLabel);
      setText(el.resMode, m.modeLabel);
      // 시간 압축: 시작 줄은 늘 보이고(실시간이어도 고르는 법을 알려 준다), 시계 옆 칩과 결과 안내는 압축 판에만 있다
      if (el.startScale) setText(el.startScale, m.scaleLine);
      if (el.tscale) {
        el.tscale.hidden = !m.scaleChip || m.phase === 'ready';
        setText(el.tscale, m.scaleChip ?? '');
      }
      if (el.resScale) {
        el.resScale.hidden = !m.result.scaleText;
        setText(el.resScale, m.result.scaleText ?? '');
      }
      setText(el.help, m.help);
      el.help.dataset.tip = m.helpTip ? 'on' : '';
      setText(el.timer, m.practice ? '연습' : m.time);
      setText(el.round, m.practice ? '점수 없음' : m.roundLabel);
      setText(el.startDesc, m.wodDesc);
      setText(el.startWod, `WOD: ${m.wodName}`);
      if (el.startInfo) {
        const info = m.wodInfo;
        setText(el.startInfo, [info.head, info.goal, info.tail].filter(Boolean).join('\n'));
      }
      setText(el.exName, m.transition ? 'NEXT...' : m.exLabel);
      setText(el.exCount, m.count);
      setText(el.score, m.practice ? '' : `${m.points} 점`);
      el.staminaFill.style.width = `${(m.stamina * 100).toFixed(1)}%`;
      el.staminaFill.dataset.tone = m.tone;
      setText(el.staminaVal, m.staminaText);
      el.rhythm.hidden = !m.showRhythm;
      resting = !!m.rhythm?.rest;
      if (m.rhythm) {
        const r = m.rhythm;
        setText(el.rhythmCue, r.cue.text);
        if (el.rhythmCue.dataset.tone !== r.cue.tone) el.rhythmCue.dataset.tone = r.cue.tone;
        el.rhythmNarrow.hidden = !r.narrow;
        setText(el.rhythmNarrow, r.narrow ? r.narrow.text : '');
        el.rhythm.dataset.state = r.state;
        el.rhythm.dataset.scheme = r.scheme;
        el.rhythmFill.style.width = `${(r.fill * 100).toFixed(1)}%`;
        el.rhythmWin.style.left = `${(r.winStart * 100).toFixed(1)}%`;
        el.rhythmWin.style.width = `${((r.winEnd - r.winStart) * 100).toFixed(1)}%`;
        el.rhythmWin.hidden = !r.showWin;
        // 조작 S: 좋음 구간(rhythmWin) 안에 완벽 구간을 한 번 더 그린다
        const showPerfect = r.perfectStart !== null && r.showWin;
        el.rhythmPerfect.hidden = !showPerfect;
        if (showPerfect) {
          el.rhythmPerfect.style.left = `${(r.perfectStart * 100).toFixed(1)}%`;
          el.rhythmPerfect.style.width = `${((r.perfectEnd - r.perfectStart) * 100).toFixed(1)}%`;
        }
        el.rhythmLock.style.width = `${(r.lockRatio * 100).toFixed(1)}%`;
        paintNotes(r.notes);
        setText(el.rhythmCombo, comboText(r.combo));
        el.rhythmCombo.dataset.hot = r.combo >= 8 ? '1' : '0';
      }
      if (m.phase === 'done') {
        setText(el.resForm, m.result.form ?? '');
        el.resForm.hidden = !m.result.form;
        const x = m.result;
        setText(el.resScore, `${x.points} 점`);
        setText(el.resRounds, x.text);
        // 조작 S 는 노렙이 없다(STEP 23). 센 노렙이 없으면 이 줄을 접는다.
        setText(el.resNoRep, `${x.noReps} 회`);
        if (el.resNoRep.parentElement) el.resNoRep.parentElement.hidden = x.noReps === 0;
        setText(el.resDeadlift, `${x.deadlift} 회`);
        setText(el.resBurpee, `${x.burpee} 회`);
        setText(el.resRow, `${x.rowM} m (${x.rowPoints} 점)`);
        // STEP 25 새 운동 줄: 이 WOD 에 있거나 센 것이 있을 때만 보인다
        for (const [ex, cell] of Object.entries(el.resExtra)) {
          const e = x.extra?.[ex];
          if (!cell || !e) continue;
          setText(cell, e.text);
          if (cell.parentElement) cell.parentElement.hidden = !e.show;
        }
      }
    },
  };
}
