// 도움말 창: H 키로 열고 닫는다. 조작 키, 하루와 일주일 흐름, 소리와 움직임 줄이기 설정을 한 화면에 둔다.
// 내용과 키 규칙은 help-model.js(순수)가 하고, 여기는 DOM 과 키 가로채기만 한다.
// 열려 있는 동안 키는 모두 여기서 끝낸다: window 캡처 단계에서 가로채 게임의 keydown 으로 새지 않는다.
// 단추는 tabindex -1 이고 눌린 뒤 blur 한다(스페이스, Enter 가 단추를 다시 누르지 않게).
//
// const help = createHelp({ getView, onToggle, onClose })
//   getView(): { sound: '켬' | '끔', motion: '줄임 ...' } 지금 설정 글.
//   onToggle('sound' | 'motion'): 설정을 바꾸고 저장하는 일은 부르는 쪽이 한다. 바뀐 뒤 help.refresh() 가 글을 다시 그린다.
//   onClose(): 닫혔을 때(첫 안내를 봤다고 적는 일 등)
//   save: { exportSave, prepareImport, quarantine? } 저장 내보내기와 가져오기, 깨져서 보관된 저장 내려받기(hud/save-panel.js). 없으면 그 칸을 만들지 않는다.
// help.open() / close() / refresh() / isOpen()
import { HELP_KEY_HINTS, HELP_SECTIONS, HELP_TITLE, helpIntent } from './help-model.js';
import { createSavePanel } from './save-panel.js';

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function button(cls, text, onClick) {
  const b = el('button', cls, text);
  b.type = 'button';
  b.tabIndex = -1;
  b.addEventListener('click', () => {
    onClick();
    b.blur();
  });
  return b;
}

export function createHelp({ getView, onToggle, onClose, save = null }) {
  let root = null;
  let nodes = null;

  function build() {
    root = el('div', 'hp');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', HELP_TITLE);
    const panel = el('div', 'hp-panel');

    const head = el('div', 'hp-head');
    head.append(
      el('h2', 'hp-title', HELP_TITLE),
      el('div', 'hp-sub', 'H 키로 언제든 다시 열 수 있어요'),
    );

    const body = el('div', 'hp-body');
    for (const s of HELP_SECTIONS) {
      const sec = el('section', 'hp-sec');
      sec.append(el('h3', 'hp-sec-title', s.title), el('p', 'hp-lead', s.lead));
      const list = el('div', 'hp-rows');
      for (const r of s.rows) {
        const row = el('div', 'hp-row');
        row.append(el('kbd', 'hp-keys', r.keys), el('span', 'hp-text', r.text));
        list.append(row);
      }
      sec.append(list);
      body.append(sec);
    }

    const set = el('section', 'hp-sec hp-set');
    set.append(el('h3', 'hp-sec-title', '설정'));
    const sound = button('hp-toggle', '', () => onToggle('sound'));
    const motion = button('hp-toggle', '', () => onToggle('motion'));
    sound.dataset.setting = 'sound';
    motion.dataset.setting = 'motion';
    set.append(sound, motion);
    body.append(set);
    if (save) body.append(createSavePanel(save).el);

    const foot = el('div', 'hp-foot');
    const hints = el('div', 'hp-hints');
    for (const h of HELP_KEY_HINTS) {
      const s = el('span', 'hp-hint');
      s.append(el('b', '', h.keys), document.createTextNode(` ${h.text}`));
      hints.append(s);
    }
    foot.append(hints, button('hp-close', '닫기', close));

    panel.append(head, body, foot);
    root.append(panel);
    document.body.append(root);
    nodes = { sound, motion };
  }

  function refresh() {
    if (!root) return;
    const v = getView();
    nodes.sound.textContent = `1  소리: ${v.sound}`;
    nodes.motion.textContent = `2  움직임 줄이기: ${v.motion}`;
  }

  function onKey(e) {
    e.stopImmediatePropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return; // 브라우저 단축키는 그대로 둔다
    e.preventDefault();
    if (e.repeat) return;
    const intent = helpIntent(e.code);
    if (intent === 'close') close();
    else if (intent === 'sound' || intent === 'motion') {
      onToggle(intent);
      refresh();
    }
  }

  function open() {
    if (root) return;
    window.dispatchEvent(new Event('blur')); // 눌려 있던 게임 키를 놓는다
    build();
    window.addEventListener('keydown', onKey, true);
    refresh();
    root.querySelector('.hp-panel')?.scrollTo?.(0, 0);
  }

  function close() {
    if (!root) return;
    window.removeEventListener('keydown', onKey, true);
    root.remove();
    root = null;
    nodes = null;
    onClose?.();
  }

  return { open, close, refresh, isOpen: () => root !== null };
}
