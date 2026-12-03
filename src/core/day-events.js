// 하루 이벤트: 날짜로 정해지는 아침의 한 줄과 컨디션 변화. 순수 로직이다.
// 난수와 시계를 모른다. 같은 날이면 늘 같은 이벤트다. 저장 상태는 따로 없다(컨디션은 day 저장에 이미 들어 있다).

import { DAY_EVENTS, EVENT_CYCLE } from '../data/day-events.js';
import { sanitizeCondition, sanitizeDay } from './day.js';

// 그 날의 이벤트({ id, condition, text }) 나 null
export function eventOf(day) {
  const d = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const id = EVENT_CYCLE[(d - 1) % EVENT_CYCLE.length];
  return id ? (DAY_EVENTS[id] ?? null) : null;
}

// 아침 이벤트를 하루 상태에 반영한다(잠을 자서 날짜가 넘어간 직후에 한 번 부른다)
export function applyMorningEvent(day) {
  const d = sanitizeDay(day);
  const ev = eventOf(d.day);
  if (!ev) return d;
  return { ...d, condition: sanitizeCondition(Math.min(1, d.condition + ev.condition)) };
}

// "상쾌한 아침이다. 몸이 가볍다. (컨디션 +5%)" 나 이벤트 없으면 ''
export function eventLine(day) {
  const ev = eventOf(sanitizeDay(day).day);
  if (!ev) return '';
  const pct = Math.round(ev.condition * 100);
  return `${ev.text} (컨디션 ${pct > 0 ? '+' : ''}${pct}%)`;
}
