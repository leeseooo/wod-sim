// 월드 화면 칩 아래에 뜨는 날짜 글(여러 줄). 순수 모듈이다(DOM, 시계를 모른다).
//   집     날짜, 오늘의 훈련, 첫 주 목표, (한 판이라도 했으면) 몸 줄, 아침 이벤트
//   박스   날짜, 목표. 처음 온 날이나 오늘 훈련을 끝낸 뒤에는 오늘의 훈련 줄이 목표 앞에 붙는다(STEP 21-3)
//   그 밖  날짜
import { athleteLine } from '../core/athlete.js';
import { dayLine, planLine, todayPlan } from '../core/day.js';
import { eventLine } from '../core/day-events.js';
import { goalLine } from '../core/goals.js';

// ctx: { place, day, log, level, athlete, wodName }
export function worldDayTextOf({ place, day, log, level, athlete, wodName }) {
  const line = dayLine(day);
  const goal = goalLine({ log, day });
  if (place === 'home') {
    const plan = planLine(todayPlan(day, log), wodName);
    // 한 판이라도 했으면 지금 몸(레벨과 능력치)을 보여 준다. 잠자기 전에 오늘 성장을 확인하는 자리다.
    const body = log.entries.length > 0 ? `레벨 ${level}, ${athleteLine(athlete, 1)}` : '';
    const ev = eventLine(day);
    return [line, plan, goal, body, ev].filter(Boolean).join('\n');
  }
  if (place === 'box') {
    const p = todayPlan(day, log);
    return p.intro || p.done ? [line, planLine(p, wodName), goal].join('\n') : `${line}\n${goal}`;
  }
  return line;
}
