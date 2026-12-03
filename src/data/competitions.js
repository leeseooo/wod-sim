// 대회 정의 데이터. 순수 데이터다(로직은 core/competition.js).
// 경쟁 상대의 기록은 정해진 값이다(난수가 없다). 그래서 같은 기록이면 늘 같은 순위가 나온다.
//
// stage.field: 나를 뺀 선수들. AMRAP 은 score(점수, 높을수록 앞), 포 타임은 timeSec(초, 낮을수록 앞).
// 동률이면 선수가 앞선다(내가 넘어야 순위가 오른다).

export const COMPETITIONS = Object.freeze({
  open1: Object.freeze({
    id: 'open1',
    name: '박스 오픈',
    minDay: 7, // 게임 안 7일차부터(첫 주를 보낸 뒤)
    minGoals: 4, // 첫 주 목표 6개 중 이만큼은 해야 한다
    minLb: 135, // 이 무게 이상으로 해야 순위에 든다(Rx). 가벼우면 기록만 남고 순위가 없다
    stages: Object.freeze([
      Object.freeze({
        id: 'qualifier',
        name: '예선',
        wodId: 'amrap12',
        advanceRank: 3, // 이 순위 안이면 본선
        reward: Object.freeze({ yen: 500, xp: 50 }), // 예선을 처음 넘길 때 한 번
        field: Object.freeze([
          Object.freeze({ name: '승우', score: 128 }),
          Object.freeze({ name: '하준', score: 121 }),
          Object.freeze({ name: '정아', score: 112 }),
          Object.freeze({ name: '서윤', score: 104 }),
        ]),
      }),
      Object.freeze({
        id: 'final',
        name: '본선',
        wodId: 'fortime3',
        advanceRank: 0,
        reward: Object.freeze({ yen: 0, xp: 0 }),
        field: Object.freeze([
          Object.freeze({ name: '승우', timeSec: 250 }),
          Object.freeze({ name: '하준', timeSec: 270 }),
          Object.freeze({ name: '정아', timeSec: 290 }),
          Object.freeze({ name: '서윤', timeSec: 330 }),
        ]),
      }),
    ]),
    // 본선 순위별 메달과 보상. 더 좋은 메달을 딸 때만 차액을 받는다(같은 메달로 반복해서 못 번다).
    medals: Object.freeze({
      gold: Object.freeze({ rank: 1, text: '금메달', yen: 3000, xp: 300 }),
      silver: Object.freeze({ rank: 2, text: '은메달', yen: 2000, xp: 200 }),
      bronze: Object.freeze({ rank: 3, text: '동메달', yen: 1000, xp: 100 }),
    }),
  }),
});

export const COMP_IDS = Object.freeze(Object.keys(COMPETITIONS));
export const FIRST_COMP_ID = 'open1';
