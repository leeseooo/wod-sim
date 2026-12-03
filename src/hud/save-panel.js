// 도움말 안의 「저장 옮기기」 칸: 저장 내보내기와 저장 가져오기 두 단추와 한 줄 안내.
// 파일 만들기, 검증, 적용은 부르는 쪽(main.js 와 core/save-file.js)이 하고, 여기는 DOM 만 만진다.
//
// const panel = createSavePanel({ exportSave, prepareImport })
//   exportSave(): { ok, message } 파일을 내려받게 하고 결과 글을 돌려준다.
//   prepareImport(text): { ok: false, message } 거절하면 글만 띄운다.
//                        { ok: true, message, commit } 통과하면 message(무엇이 덮어써지는지 한 줄)를 보이고,
//                        「바꾸기」를 누르면 commit() 을 불러 { ok, message } 를 받는다.
// panel.el 을 도움말 본문에 붙인다. 도움말이 닫히면 확인 대기 중이던 가져오기는 버려진다(취소와 같다).
import { MAX_SAVE_CHARS, REJECT_TEXT } from '../core/save-file.js';

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

// 눌린 뒤 blur 해서 스페이스, Enter 가 단추를 다시 누르지 않게 한다(도움말의 다른 단추와 같다)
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

export function createSavePanel({ exportSave, prepareImport }) {
  const root = el('section', 'hp-sec hp-save');
  const row = el('div', 'hp-save-row');
  const note = el('p', 'hp-save-note');
  note.setAttribute('role', 'status');
  // 가져오기는 여러 키를 하나씩 쓰므로 한 번에 끝나는 일이 아니다. 중간에 창이 닫히면 섞인 저장이 남을 수 있다.
  const hint = el(
    'p',
    'hp-save-hint',
    '가져오는 동안 창을 닫지 마세요. 중간에 닫으면 저장이 섞일 수 있어요.',
  );
  const confirmRow = el('div', 'hp-save-row');
  confirmRow.hidden = true;

  const file = document.createElement('input');
  file.type = 'file';
  file.accept = 'application/json,.json';
  file.hidden = true;

  let pending = null; // 확인을 기다리는 가져오기 { commit }
  let busy = false;

  const say = (text, tone = '') => {
    note.textContent = text;
    note.dataset.tone = tone;
  };
  const clearPending = () => {
    pending = null;
    confirmRow.hidden = true;
  };

  const exportBtn = button('hp-save-btn', '저장 내보내기', () => {
    clearPending();
    const r = exportSave();
    say(r.message, r.ok ? 'ok' : 'bad');
  });
  const importBtn = button('hp-save-btn', '저장 가져오기', () => {
    clearPending();
    say('');
    file.value = '';
    file.click();
  });
  exportBtn.dataset.save = 'export';
  importBtn.dataset.save = 'import';

  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = ''; // 같은 파일을 다시 골라도 change 가 오게
    if (!f || busy) return;
    busy = true;
    try {
      if (f.size > MAX_SAVE_CHARS * 4) {
        say(REJECT_TEXT['too-big'], 'bad');
        return;
      }
      const r = prepareImport(await f.text());
      if (!r.ok) {
        say(r.message, 'bad');
        return;
      }
      pending = r;
      say(r.message, 'warn');
      confirmRow.hidden = false;
      confirmRow.scrollIntoView?.({ block: 'nearest' }); // 작은 화면에서도 바꾸기 단추가 보이게
    } catch {
      say('파일을 읽지 못했어요', 'bad');
    } finally {
      busy = false;
    }
  });

  const yes = button('hp-save-btn', '바꾸기', () => {
    const p = pending;
    clearPending();
    if (!p) return;
    const r = p.commit();
    say(r.message, r.ok ? 'ok' : 'bad');
  });
  const no = button('hp-save-btn', '취소', () => {
    clearPending();
    say('가져오기를 취소했어요');
  });
  yes.dataset.save = 'confirm';
  no.dataset.save = 'cancel';

  row.append(el('h3', 'hp-save-title', '저장 옮기기'), exportBtn, importBtn);
  confirmRow.append(yes, no);
  root.append(row, hint, note, confirmRow, file);
  return { el: root };
}

// 글 하나를 파일로 내려받게 한다(Blob 과 임시 앵커). 브라우저가 막으면 던진다.
export function downloadText(fileName, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  // 큰 파일이나 느린 브라우저가 내려받기를 시작하기 전에 주소가 사라지지 않게 넉넉히 기다린다
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
