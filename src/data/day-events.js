// 하루 이벤트 정의 데이터. 순수 데이터다(로직은 core/day-events.js).
// 이벤트는 아침에 컨디션을 조금 올리거나 내린다. 난수가 없고 날짜로만 정해진다.
// 전체 합이 0 에 가깝게 맞춰서 컨디션이 한쪽으로 쏠리지 않게 한다.
//
//   condition  아침 컨디션에 더하는 양(1 이 100%). 0.05 면 5%p
//   text       아침에 보여 줄 한 줄

export const DAY_EVENTS = Object.freeze({
  'fresh-air': Object.freeze({
    id: 'fresh-air',
    condition: 0.05,
    text: '상쾌한 아침이다. 몸이 가볍다.',
  }),
  'coach-stretch': Object.freeze({
    id: 'coach-stretch',
    condition: 0.03,
    text: '코치가 스트레칭 팁을 알려 줬다.',
  }),
  'late-snack': Object.freeze({
    id: 'late-snack',
    condition: -0.06,
    text: '어젯밤 야식을 먹었다. 속이 더부룩하다.',
  }),
  'bad-sleep': Object.freeze({
    id: 'bad-sleep',
    condition: -0.08,
    text: '뒤척이느라 잠을 설쳤다.',
  }),
  rain: Object.freeze({
    id: 'rain',
    condition: -0.04,
    text: '비가 온다. 몸이 무겁다.',
  }),
});

// 이틀 단위가 아니라 14일 주기로 돈다. null 은 이벤트 없는 날이다.
// 1일차(처음 시작)와 일요일(쉬는 날)에는 이벤트를 두지 않는다.
export const EVENT_CYCLE = Object.freeze([
  null, // 1 월
  'fresh-air', // 2 화
  null, // 3 수
  'coach-stretch', // 4 목
  'late-snack', // 5 금
  null, // 6 토
  null, // 7 일
  'rain', // 8 월
  null, // 9 화
  'fresh-air', // 10 수
  'bad-sleep', // 11 목
  null, // 12 금
  'coach-stretch', // 13 토
  null, // 14 일
]);
