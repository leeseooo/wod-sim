// STEP 22-0 시안용 아이콘. 24px 격자, 선 2px, 끝은 둥글게. 직접 그린 단순 모양이다(UI_DESIGN_SYSTEM.md 6장).
// <i data-i="bolt"></i> 를 인라인 SVG 로 바꾼다. 구현 때는 src/hud/icons.js 로 옮긴다.
const P = {
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  barbell: 'M2 12h20M6 7v10M9 9v6M18 7v10M15 9v6',
  home: 'M3 11 12 3l9 8M5 10v10h14V10M10 20v-6h4v6',
  box: 'M3 20V9l9-5 9 5v11M3 20h18M8 20v-7h8v7',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  yen: 'M6 3l6 9 6-9M12 12v9M7 14h10M7 18h10',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  shirt: 'M8 3 3 6l2 4 3-1v12h8V9l3 1 2-4-5-3a4 4 0 0 1-8 0z',
  door: 'M6 21V3h12v18M3 21h18M15 12v.01',
  pin: 'M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  flame: 'M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  check: 'M4 12l5 5L20 6',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  rower: 'M3 17h18M5 17l4-5h6l3 5M8 9h4',
  up: 'M12 4l7 8h-4v8H9v-8H5z',
  chat: 'M4 5h16v11H9l-5 4z',
  walk: 'M13 4a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM9 21l2-6-2-3 2-5 4 3 3 1M11 15l4 2v4',
  arrow: 'M5 12h14M13 6l6 6-6 6',
};
function icon(name) {
  const d = P[name] ?? '';
  return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
}
function inject() {
  document.querySelectorAll('i[data-i]').forEach((n) => {
    n.outerHTML = icon(n.dataset.i);
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject);
else inject();
