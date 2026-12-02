// HUD 의 DOM 쪽: hudModel 이 준 값을 요소에 옮긴다. 인라인 스크립트 없이 이 파일 하나로 돈다.

import { hudModel, noteText } from './model.js';

const $ = (id) => document.getElementById(id);

export function createHud() {
  const el = {
    hud: $('hud'),
    mode: $('mode'),
    timer: $('timer'),
    round: $('round'),
    exName: $('ex-name'),
    exCount: $('ex-count'),
    score: $('score'),
    staminaFill: $('stamina-fill'),
    staminaVal: $('stamina-val'),
    rhythm: $('rhythm'),
    rhythmWin: $('rhythm-win'),
    rhythmFill: $('rhythm-fill'),
    rhythmLock: $('rhythm-lock'),
    rhythmNote: $('rhythm-note'),
    help: $('help'),
    start: $('start'),
    startMode: $('start-mode'),
    result: $('result'),
    resScore: $('res-score'),
    resRounds: $('res-rounds'),
    resNoRep: $('res-norep'),
    resDeadlift: $('res-deadlift'),
    resBurpee: $('res-burpee'),
    resRow: $('res-row'),
    resMode: $('res-mode'),
  };

  let lastPhase = null;

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  return {
    // 판정 글(PERFECT 등)을 잠깐 띄운다. CSS 애니메이션을 다시 켜려고 클래스를 뗐다 붙인다.
    note(kind) {
      const text = noteText(kind);
      if (!text) return;
      el.rhythmNote.textContent = text;
      el.rhythmNote.dataset.kind = kind;
      el.rhythmNote.classList.remove('pop');
      void el.rhythmNote.offsetWidth;
      el.rhythmNote.classList.add('pop');
    },
    update(w) {
      const m = hudModel(w);
      if (m.phase !== lastPhase) {
        lastPhase = m.phase;
        el.start.hidden = m.phase !== 'ready';
        el.result.hidden = m.phase !== 'done';
        el.hud.dataset.phase = m.phase;
      }
      setText(el.mode, m.modeLabel);
      setText(el.startMode, m.modeLabel);
      setText(el.resMode, m.modeLabel);
      setText(el.help, m.help);
      setText(el.timer, m.time);
      setText(el.round, `ROUND ${m.round}`);
      setText(el.exName, m.transition ? 'NEXT...' : m.exLabel);
      setText(el.exCount, m.count);
      setText(el.score, `${m.points} 점`);
      el.staminaFill.style.width = `${(m.stamina * 100).toFixed(1)}%`;
      el.staminaFill.dataset.tone = m.tone;
      setText(el.staminaVal, m.depleted ? '바닥' : `${Math.round(m.stamina * 100)}%`);
      el.rhythm.hidden = !m.showRhythm;
      if (m.rhythm) {
        const r = m.rhythm;
        el.rhythm.dataset.state = r.state;
        el.rhythmFill.style.width = `${(r.fill * 100).toFixed(1)}%`;
        el.rhythmWin.style.left = `${(r.winStart * 100).toFixed(1)}%`;
        el.rhythmWin.style.width = `${((r.winEnd - r.winStart) * 100).toFixed(1)}%`;
        el.rhythmWin.hidden = r.state !== 'bar';
        el.rhythmLock.style.width = `${(r.lockRatio * 100).toFixed(1)}%`;
      }
      if (m.phase === 'done') {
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
