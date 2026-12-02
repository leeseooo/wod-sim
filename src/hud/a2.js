// A-2(버티기 이벤트) 전용 HUD. DOM 은 이 파일이 직접 만들어 #hud 안에 붙인다(index.html 은 건드리지 않는다).
// 화면 가운데 약간 위에 위기 글, 키 글자, 진행 게이지, 남은 시간 막대를 띄운다. 색만으로 구분하지 않고 글자도 같이 쓴다.
import './a2.css';
import { eventView } from '../core/a2.js';

const RESULT_TEXT = {
  SAVE: { ok: true, title: 'SAVE', sub: '성공 가속' },
  SLIP: { ok: false, title: 'SLIP', sub: '실패 바가 미끄러짐' },
  CALM: { ok: true, title: 'CALM', sub: '성공 숨 돌렸다' },
  GASP: { ok: false, title: 'GASP', sub: '실패 숨이 참' },
};

// HUD 가 그릴 값. DOM 을 모르는 순수 함수라 시험할 수 있다.
// 돌려주는 값: { visible, event, result }
//   event:  { kind, title, hint, key, progress, left, count, pips, urgent } 이벤트가 떠 있을 때
//   result: { id, name, ok, title, sub } 이벤트가 끝나고 잠깐
export function a2Model(w) {
  const none = { visible: false, event: null, result: null };
  const a = w.a2;
  if (!a || w.mode !== 'A2') return none;
  // 시작 대기 화면과 결과 화면에서는 이벤트가 없다(연습과 자유 연습은 시작 대기 중에도 돈다)
  if (w.phase === 'done') return none;
  if (w.phase !== 'run' && !w.practice && !w.free) return none;
  const v = eventView(a);
  let event = null;
  if (v) {
    const grip = v.kind === 'grip';
    event = {
      kind: v.kind,
      title: grip ? 'GRIP!' : '숨 고르기',
      hint: grip ? 'G 를 빠르게' : 'H 를 꾹',
      key: grip ? 'G' : 'H',
      progress: v.progress,
      left: v.left,
      count: grip ? `${v.n} / ${v.need}` : v.progress > 0 ? '누르는 중' : '누르세요',
      pips: grip ? v.need : 0,
      urgent: v.left < 0.35,
    };
  }
  let result = null;
  const r = a.result;
  if (!event && r && r.left > 0) {
    const t = RESULT_TEXT[r.name];
    result = { id: r.id, name: r.name, ok: t.ok, title: t.title, sub: t.sub };
  }
  return { visible: !!(event || result), event, result };
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function mountA2(root) {
  const box = el('div', 'a2');
  box.hidden = true;
  box.setAttribute('aria-hidden', 'true');

  const ev = el('div', 'a2-event');
  const title = el('div', 'a2-title');
  const row = el('div', 'a2-row');
  const key = el('div', 'a2-key');
  const gauge = el('div', 'a2-gauge');
  const pips = el('div', 'a2-pips');
  const hold = el('div', 'a2-hold');
  const holdFill = el('div', 'a2-hold-fill');
  hold.append(holdFill);
  gauge.append(pips, hold);
  const hint = el('span', 'a2-hint');
  row.append(key, gauge);
  const count = el('span', 'a2-count');
  const time = el('div', 'a2-time');
  const timeFill = el('div', 'a2-time-fill');
  time.append(timeFill);
  const info = el('div', 'a2-info');
  info.append(hint, count);
  ev.append(title, row, info, time);

  const res = el('div', 'a2-result');
  const resTitle = el('b', 'a2-res-title');
  const resSub = el('span', 'a2-res-sub');
  res.append(resTitle, resSub);
  box.append(ev, res);
  root.append(box);

  const state = { pips: 0, resultId: 0, visible: false };
  const set = (node, text) => {
    if (node.textContent !== text) node.textContent = text;
  };

  function ensurePips(n) {
    if (state.pips === n) return;
    state.pips = n;
    while (pips.children.length < n) pips.append(el('i'));
    while (pips.children.length > n) pips.lastChild.remove();
  }

  return {
    // 매 프레임: w 는 wod 상태. 이 모드가 아닐 때는 숨긴다
    update(w) {
      const m = a2Model(w);
      if (m.visible !== state.visible) {
        state.visible = m.visible;
        box.hidden = !m.visible;
      }
      if (!m.visible) return;
      ev.hidden = !m.event;
      res.hidden = !m.result;
      if (m.event) {
        const e = m.event;
        ev.dataset.kind = e.kind;
        ev.dataset.urgent = String(e.urgent);
        set(title, e.title);
        set(key, e.key);
        set(hint, e.hint);
        set(count, e.count);
        pips.hidden = e.kind !== 'grip';
        hold.hidden = e.kind !== 'breathe';
        if (e.kind === 'grip') {
          ensurePips(e.pips);
          for (let i = 0; i < pips.children.length; i += 1) {
            pips.children[i].dataset.on = String(i < Math.round(e.progress * e.pips));
          }
        } else {
          holdFill.style.width = `${(e.progress * 100).toFixed(1)}%`;
        }
        timeFill.style.width = `${(e.left * 100).toFixed(1)}%`;
      }
      if (m.result) {
        const r = m.result;
        res.dataset.ok = String(r.ok);
        set(resTitle, r.title);
        set(resSub, r.sub);
        if (r.id !== state.resultId) {
          // 새 결과: CSS 애니메이션을 다시 켠다
          state.resultId = r.id;
          res.classList.remove('pop');
          void res.offsetWidth;
          res.classList.add('pop');
        }
      }
    },
    // 화면은 상태(w.a2)에서 그리므로 사건 이름으로 따로 할 일은 없다
    event(name, w) {
      void name;
      void w;
    },
  };
}
