// 월드 HUD 의 DOM 쪽: worldHudModel 이 준 값을 요소에 옮긴다. 인라인 스크립트 없이 이 파일 하나로 돈다.
// 장면이 바뀔 때 검은 화면이 0.25초 동안 덮였다가 걷히는 효과도 여기서 켠다(CSS 전환과 애니메이션).

export const FADE_MS = 250;

export function createWorldHud() {
  const $ = (id) => document.getElementById(id);
  const el = {
    root: $('world-hud'),
    place: $('w-place'),
    hint: $('w-hint'),
    door: $('w-door'),
    doorKey: $('w-door-key'),
    doorText: $('w-door-text'),
    fade: $('fade'),
  };
  let doorText = '';

  const setText = (node, text) => {
    if (node.textContent !== text) node.textContent = text;
  };

  return {
    update(m) {
      el.root.hidden = !m.visible;
      if (!m.visible) return;
      setText(el.place, m.place);
      setText(el.hint, m.hint);
      el.hint.classList.toggle('dim', m.hintDim);
      el.door.hidden = !m.door;
      if (m.door) {
        setText(el.doorKey, m.door.key);
        el.doorKey.hidden = !m.door.key;
        setText(el.doorText, m.door.text);
        // 새 문 앞에 서면 한 번 톡 튄다
        if (m.door.text !== doorText) {
          el.door.classList.remove('pop');
          void el.door.offsetWidth;
          el.door.classList.add('pop');
        }
        doorText = m.door.text;
      } else doorText = '';
    },
    // 검게 덮는다(true) 또는 걷는다(false). 켜는 쪽과 끄는 쪽 모두 같은 길이의 전환이다.
    fade(on) {
      el.fade.classList.remove('flash');
      el.fade.classList.toggle('on', on);
    },
    // 이미 바뀐 화면 위에 검은 막이 걷히는 모양만 보인다(시험과 개발 훅이 쓴다)
    flash() {
      el.fade.classList.remove('on', 'flash');
      void el.fade.offsetWidth;
      el.fade.classList.add('flash');
    },
  };
}
