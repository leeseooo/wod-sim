// 도움말 창: H 키로 열고 닫는다. 조작 키, 하루와 일주일 흐름, 소리와 움직임 줄이기 설정을 한 화면에 둔다.
// 내용과 키 규칙은 help-model.js(순수)가 하고, 여기는 DOM 과 키 가로채기만 한다.
// 열려 있는 동안 키는 모두 여기서 끝낸다: window 캡처 단계에서 가로채 게임의 keydown 으로 새지 않는다.
// 단추는 tabindex -1 이고 눌린 뒤 blur 한다(스페이스, Enter 가 단추를 다시 누르지 않게).
//
// const help = createHelp({ getView, onToggle, onClose })
//   getView(): { sound, motion, hint, pad, deadzone, rumble } 지금 설정 글(소리, 움직임, 안내 글자, 패드, 스틱 데드존, 패드 진동).
//   onToggle('sound' | 'motion' | 'hint' | 'pad' | 'deadzone' | 'rumble'): 설정을 바꾸고 저장하는 일은 부르는 쪽이 한다. 바뀐 뒤 help.refresh() 가 글을 다시 그린다.
// 키 글자는 안내 표기(hint-mode.js)를 따른다. 열려 있는 동안 표기가 바뀌면 글자만 바꿔 그린다.
//   onClose(): 닫혔을 때(첫 안내를 봤다고 적는 일 등)
//   save: { exportSave, prepareImport, quarantine? } 저장 내보내기와 가져오기, 깨져서 보관된 저장 내려받기(hud/save-panel.js). 없으면 그 칸을 만들지 않는다.
// help.open() / close() / refresh() / isOpen()
import { HELP_TITLE, helpIntent, helpKeyHints, helpSections, helpSub } from './help-model.js';
import { keyLabel } from '../core/hints.js';
import { getHintMode, onHintMode } from './hint-mode.js';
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
  let unsub = null;

  function build() {
    root = el('div', 'hp');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', HELP_TITLE);
    const panel = el('div', 'hp-panel');

    const head = el('div', 'hp-head');
    const sub = el('div', 'hp-sub');
    head.append(el('h2', 'hp-title', HELP_TITLE), sub);

    const body = el('div', 'hp-body');
    const keyEls = []; // 표기가 바뀔 때 글자만 바꿀 칸(구역, 줄 순서)
    helpSections().forEach((s, si) => {
      const sec = el('section', 'hp-sec');
      sec.append(el('h3', 'hp-sec-title', s.title), el('p', 'hp-lead', s.lead));
      const list = el('div', 'hp-rows');
      s.rows.forEach((r, ri) => {
        const row = el('div', 'hp-row');
        const k = el('kbd', 'hp-keys', r.keys);
        keyEls.push({ el: k, si, ri });
        row.append(k, el('span', 'hp-text', r.text));
        list.append(row);
      });
      sec.append(list);
      body.append(sec);
    });

    const set = el('section', 'hp-sec hp-set');
    set.append(el('h3', 'hp-sec-title', '설정'));
    const sound = button('hp-toggle', '', () => onToggle('sound'));
    const motion = button('hp-toggle', '', () => onToggle('motion'));
    sound.dataset.setting = 'sound';
    motion.dataset.setting = 'motion';
    set.append(sound, motion);
    body.append(set);
    // 컨트롤러 설정: 같은 설정 칸의 단추 모양을 그대로 쓴다
    const pad = el('section', 'hp-sec hp-set hp-ctl');
    pad.append(el('h3', 'hp-sec-title', '컨트롤러'));
    const hint = button('hp-toggle', '', () => onToggle('hint'));
    const padOn = button('hp-toggle', '', () => onToggle('pad'));
    const zone = button('hp-toggle', '', () => onToggle('deadzone'));
    const rumble = button('hp-toggle', '', () => onToggle('rumble'));
    hint.dataset.setting = 'hint';
    padOn.dataset.setting = 'pad';
    zone.dataset.setting = 'deadzone';
    rumble.dataset.setting = 'rumble';
    pad.append(hint, padOn, zone, rumble);
    body.append(pad);
    if (save) body.append(createSavePanel(save).el);

    const foot = el('div', 'hp-foot');
    const hints = el('div', 'hp-hints');
    const hintEls = [];
    helpKeyHints().forEach((h) => {
      const s = el('span', 'hp-hint');
      const b = el('b', '', h.keys);
      hintEls.push(b);
      s.append(b, document.createTextNode(` ${h.text}`));
      hints.append(s);
    });
    foot.append(hints, button('hp-close', '닫기', close));

    panel.append(head, body, foot);
    root.append(panel);
    document.body.append(root);
    nodes = { sound, motion, hint, pad: padOn, deadzone: zone, rumble, sub, keyEls, hintEls };
  }

  function refresh() {
    if (!root) return;
    const v = getView();
    const mode = getHintMode();
    // 패드 모드에서는 설정 단추 번호가 버튼 이름(1 X, 2 Y, 3 LT, 4 Back, 5 RT, 6 R3)으로 바뀐다
    const k = (n) => keyLabel(`Digit${n}`, 'menu', mode);
    nodes.sound.textContent = `${k(1)}  소리: ${v.sound}`;
    nodes.motion.textContent = `${k(2)}  움직임 줄이기: ${v.motion}`;
    nodes.hint.textContent = `${k(3)}  안내 글자: ${v.hint ?? ''}`;
    nodes.pad.textContent = `${k(4)}  패드: ${v.pad ?? ''}`;
    nodes.deadzone.textContent = `${k(5)}  스틱 데드존: ${v.deadzone ?? ''}`;
    nodes.rumble.textContent = `${k(6)}  패드 진동: ${v.rumble ?? ''}`;
    nodes.sub.textContent = helpSub(mode);
    root.classList.toggle('hp-padmode', mode === 'pad');
    const secs = helpSections(mode);
    for (const { el: node, si, ri } of nodes.keyEls) node.textContent = secs[si].rows[ri].keys;
    const hs = helpKeyHints(mode);
    nodes.hintEls.forEach((node, i) => (node.textContent = hs[i].keys));
  }

  function onKey(e) {
    e.stopImmediatePropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return; // 브라우저 단축키는 그대로 둔다
    e.preventDefault();
    if (e.repeat) return;
    const intent = helpIntent(e.code);
    if (intent === 'close') close();
    else if (intent) {
      onToggle(intent);
      refresh();
    }
  }

  function open() {
    if (root) return;
    window.dispatchEvent(new Event('blur')); // 눌려 있던 게임 키를 놓는다
    build();
    window.addEventListener('keydown', onKey, true);
    unsub = onHintMode(refresh);
    refresh();
    root.querySelector('.hp-panel')?.scrollTo?.(0, 0);
  }

  function close() {
    if (!root) return;
    window.removeEventListener('keydown', onKey, true);
    unsub?.();
    unsub = null;
    root.remove();
    root = null;
    nodes = null;
    onClose?.();
  }

  return { open, close, refresh, isOpen: () => root !== null };
}
