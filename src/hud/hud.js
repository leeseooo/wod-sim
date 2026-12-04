// HUD 의 DOM 쪽: hudModel 이 준 값을 요소에 옮긴다. 인라인 스크립트 없이 이 파일 하나로 돈다.

import { callText, comboText, hudModel, noteText } from './model.js';
import { speak } from './voice.js';
import {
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
    cmd: $('cmd'),
    cmdChips: $('cmd-chips'),
    cmdPre: $('cmd-pre'),
    cmdGood: $('cmd-good'),
    cmdPerfect: $('cmd-perfect'),
    cmdCenter: $('cmd-center'),
    cmdMarker: $('cmd-marker'),
    cmdNote: $('cmd-note'),
    help: $('help'),
    start: $('start'),
    startMode: $('start-mode'),
    startScale: $('start-scale'),
    startDesc: $('start-desc'),
    startWod: $('start-wod'),
    result: $('result'),
    resScore: $('res-score'),
    resRounds: $('res-rounds'),
    resNoRep: $('res-norep'),
    resDeadlift: $('res-deadlift'),
    resBurpee: $('res-burpee'),
    resRow: $('res-row'),
    resMode: $('res-mode'),
    resScale: $('res-scale'),
    resForm: $('res-form'),
    exButtons: [...document.querySelectorAll('#side button[data-ex]')],
    startKeys: $('start-keys'),
    startCta: $('start-cta'),
    resCta: $('res-cta'),
    resKeys: $('res-keys'),
    sideNote: $('side-note'),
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
  let lastCallId = 0;

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  // 단계 칩을 단계 수만큼 만든다(키 글자와 상태 글자 두 칸)
  function ensureChips(n) {
    while (el.cmdChips.children.length < n) {
      const chip = document.createElement('div');
      chip.className = 'cmd-chip';
      chip.append(document.createElement('b'), document.createElement('span'));
      el.cmdChips.append(chip);
    }
    while (el.cmdChips.children.length > n) el.cmdChips.lastChild.remove();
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

  const pct = (v) => `${(v * 100).toFixed(1)}%`;

  return {
    // 시작 단추 글(불러오기가 끝났을 때). 표기에 맞춰 쓴다.
    setStartReady() {
      if (el.startCta) el.startCta.textContent = startCtaText(getHintMode());
    },
    // 판정 글(PERFECT 등)을 잠깐 띄운다. CSS 애니메이션을 다시 켜려고 클래스를 뗐다 붙인다.
    // scheme: 'C' 면 조작 C, C2 의 글과 자리, 그 밖에는 B 리듬 막대. offsetMs 는 C2 의 일찍, 늦게 표시용.
    note(kind, scheme = 'B', offsetMs = null) {
      const text = noteText(kind, scheme, offsetMs);
      if (!text) return;
      const node = scheme === 'C' ? el.cmdNote : el.rhythmNote;
      node.textContent = text;
      node.dataset.kind = kind;
      node.classList.remove('pop');
      void node.offsetWidth;
      node.classList.add('pop');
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
        el.callout.classList.remove('pop');
        void el.callout.offsetWidth;
        el.callout.classList.add('pop');
        speak(c.say, c.tone);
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
      setText(el.exName, m.transition ? 'NEXT...' : m.exLabel);
      setText(el.exCount, m.count);
      setText(el.score, m.practice ? '' : `${m.points} 점`);
      el.staminaFill.style.width = `${(m.stamina * 100).toFixed(1)}%`;
      el.staminaFill.dataset.tone = m.tone;
      setText(el.staminaVal, m.depleted ? '바닥' : `${Math.round(m.stamina * 100)}%`);
      el.rhythm.hidden = !m.showRhythm;
      if (m.rhythm) {
        const r = m.rhythm;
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
      el.cmd.hidden = !m.cmd;
      if (m.cmd) {
        const c = m.cmd;
        ensureChips(c.chips.length);
        c.chips.forEach((chip, i) => {
          const node = el.cmdChips.children[i];
          node.dataset.state = chip.state;
          setText(node.firstChild, chip.label);
          setText(node.lastChild, chip.text);
        });
        const d = el.cmd.dataset;
        d.status = c.status;
        d.ready = String(c.ready);
        d.locked = String(c.locked);
        const x = c.win;
        el.cmdPre.style.width = pct(x.open);
        el.cmdGood.style.left = pct(x.goodStart);
        el.cmdGood.style.width = pct(x.goodEnd - x.goodStart);
        el.cmdPerfect.style.left = pct(x.perfectStart);
        el.cmdPerfect.style.width = pct(x.perfectEnd - x.perfectStart);
        el.cmdCenter.style.left = pct(x.center);
        el.cmdMarker.style.left = pct(c.marker);
        el.cmdMarker.hidden = !c.markerVisible;
      }
      if (m.phase === 'done') {
        setText(el.resForm, m.result.form ?? '');
        el.resForm.hidden = !m.result.form;
        const x = m.result;
        setText(el.resScore, `${x.points} 점`);
        setText(el.resRounds, x.text);
        setText(el.resNoRep, `${x.noReps} 회`);
        setText(el.resDeadlift, `${x.deadlift} 회`);
        setText(el.resBurpee, `${x.burpee} 회`);
        setText(el.resRow, `${x.rowM} m (${x.rowPoints} 점)`);
      }
    },
  };
}
