// A-1(페이스 다이얼) 전용 HUD. DOM 은 이 파일이 직접 만들어 #hud 안에 붙인다(index.html 은 건드리지 않는다).
// 3칸 다이얼(↓ 편하게 | 밀어붙이기 | 전력 ↑), 체력이 낮을 때의 코치 문구 한 줄, 가장자리를 어둡게 하는 비네트.
// 글자와 모양으로도 구분하고(칸 이름, 막대 개수, 현재 칸 표시), 색만으로 나누지 않는다.
import './a1.css';
import { TIERS } from '../core/a1.js';
import { TUNE as STAMINA } from '../core/stamina.js';

// 코치 문구가 켜지고 꺼지는 체력 비율(켜는 문턱과 끄는 문턱을 달리해 깜빡이지 않게 한다)
export const COACH = {
  lowOn: 0.3,
  lowOff: 0.4,
  highOn: 0.75,
  highOff: 0.65,
};
export const COACH_TEXT = {
  depleted: '바닥났어, 천천히',
  breathe: '숨 고르자',
  raise: '페이스 올려!',
};
export const VIGNETTE_MAX = 0.55; // 체력이 바닥일 때 비네트 불투명도(약하게)
const VIGNETTE_FROM = 0.5; // 체력 비율이 이 아래로 내려가면 비네트가 서서히 나타난다

// 비네트 세기 0..VIGNETTE_MAX. 체력이 낮을수록 짙다.
export function vignetteOf(ratio, depleted) {
  if (depleted) return VIGNETTE_MAX;
  const r = Math.max(0, Math.min(1, ratio));
  if (r >= VIGNETTE_FROM) return 0;
  return +(((VIGNETTE_FROM - r) / VIGNETTE_FROM) * VIGNETTE_MAX).toFixed(3);
}

// 코치 문구 키(null 이면 없음). prev 는 지난 걸음의 키(문턱 근처에서 깜빡이지 않게 쓴다).
//   바닥 -> depleted, 체력이 낮고 강도가 올라가 있으면 -> breathe, 체력이 넉넉하고 더 올릴 수 있으면 -> raise
export function coachOf({ ratio, level, depleted }, prev = null) {
  if (depleted) return 'depleted';
  const lowLimit = prev === 'breathe' ? COACH.lowOff : COACH.lowOn;
  if (ratio < lowLimit && level > 0) return 'breathe';
  const highLimit = prev === 'raise' ? COACH.highOff : COACH.highOn;
  if (ratio > highLimit && level < TIERS.length - 1) return 'raise';
  return null;
}

// w(wod 상태)에서 이 HUD 가 그릴 값을 뽑는다. DOM 을 모르는 순수 함수.
export function a1View(w, prevCoach = null) {
  const ratio = Math.max(0, Math.min(1, w.st.W / STAMINA.wMax));
  const active = w.mode === 'A1' && (w.phase === 'run' || (w.phase === 'ready' && w.practice));
  const level = w.a1?.level ?? 1;
  // 연습은 체력이 늘 가득이라 코치 문구와 비네트가 없다(속도 차이만 보는 곳)
  const live = active && !w.practice;
  const depleted = live && !!w.st.depleted;
  const coach = live ? coachOf({ ratio, level, depleted }, prevCoach) : null;
  return {
    visible: active,
    level,
    labels: TIERS.map((t) => t.label),
    ratio,
    depleted,
    vignette: live ? vignetteOf(ratio, depleted) : 0,
    coach,
    coachText: coach ? COACH_TEXT[coach] : '',
  };
}

const EVENT_FX = { a1Up: 'up', a1Down: 'down', a1Forced: 'forced', a1Denied: 'denied' };

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function mountA1(root) {
  const vig = el('div', 'a1-vig');
  vig.hidden = true;
  const box = el('div', 'a1');
  box.hidden = true;
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', '페이스 다이얼');
  const coachNode = el('div', 'a1-coach');
  coachNode.setAttribute('aria-live', 'polite');
  const row = el('div', 'a1-row');
  const keyDown = el('kbd', 'a1-key', '↓');
  const keyUp = el('kbd', 'a1-key', '↑');
  const cells = TIERS.map((t, i) => {
    const cell = el('div', 'a1-cell');
    cell.dataset.level = String(i);
    const bars = el('span', 'a1-bars');
    for (let b = 0; b <= i; b += 1) bars.append(el('i'));
    cell.append(bars, el('span', 'a1-name', t.label));
    return cell;
  });
  row.append(keyDown, ...cells, keyUp);
  box.append(coachNode, row);
  // 비네트는 다른 HUD 밑에 깔리도록 맨 앞에 붙인다. 다이얼은 맨 뒤.
  root.prepend(vig);
  root.append(box);

  let coachKey = null;
  let lastLevel = -1;
  let lastVig = -1;
  let fxTimer = 0;

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  return {
    // 매 프레임: w 는 wod 상태. 이 모드가 아닐 때는 숨긴다
    update(w) {
      const v = a1View(w, coachKey);
      box.hidden = !v.visible;
      vig.hidden = !v.visible || v.vignette <= 0;
      if (!v.visible) {
        coachKey = null;
        lastLevel = -1;
        return;
      }
      if (v.level !== lastLevel) {
        lastLevel = v.level;
        cells.forEach((c, i) => {
          if (i === v.level) c.setAttribute('aria-current', 'true');
          else c.removeAttribute('aria-current');
        });
      }
      if (v.vignette !== lastVig) {
        lastVig = v.vignette;
        vig.style.opacity = String(v.vignette);
      }
      coachKey = v.coach;
      coachNode.dataset.key = v.coach ?? '';
      setText(coachNode, v.coachText);
      box.dataset.depleted = String(v.depleted);
    },
    // 코어나 계층이 낸 사건 이름이 올 때마다. 다이얼에 짧은 반짝임을 준다(CSS 애니메이션을 다시 켜려고 클래스를 뗐다 붙인다).
    event(name) {
      const fx = EVENT_FX[name];
      if (!fx) return;
      box.dataset.fx = fx;
      box.classList.remove('pop');
      void box.offsetWidth;
      box.classList.add('pop');
      clearTimeout(fxTimer);
      fxTimer = setTimeout(() => box.classList.remove('pop'), 500);
    },
  };
}
