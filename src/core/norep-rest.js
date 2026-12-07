// 노렙이 이어진 뒤 쉬는 시간(STEP 25-1). 순수 모듈이다(DOM, 시계, Math.random 을 모른다).
// 월볼 노렙은 지쳤을 때만 난다(core/wallball.js 의 힘 식). 손을 떼고 서 있으면(ready, 힘 90 W) 부위 피로가 풀려
// 던지는 힘이 돌아온다. HUD 는 이 시간을 세어 「쉬어요」 안내를 띄우고, 봇(sim/beat-bots.js 의 heedRest)은 같은 시간을 쉰다.
// 쉬는 시간은 봇 비교로 정했다: 피로 0.9 의 늦음 봇이 노렙 2번 뒤 20초 쉬면 mix2 의 월볼을 끝낸다(docs/baselines.md v1.11).

export const NO_REP_REST = Object.freeze({
  ex: 'wallball', // 쉬면 풀리는 노렙이 나는 운동
  streak: 2, // TUNE: 렙 없이 노렙이 이만큼 이어지면 쉬라고 한다
  sec: 20, // TUNE: 쉬는 시간(초, 게임 시간)
});

// 지금 남은 쉬는 시간(초, 게임 시간). 쉴 때가 아니면 0.
// w 는 wod 상태(noRepStreak, noRepAt, clock.t). 시계가 처음으로 돌아간 연습(시각이 거꾸로)이면 끝난 것으로 본다.
export function restLeftOf(w) {
  if (!w || w.ex !== NO_REP_REST.ex) return 0;
  if ((w.noRepStreak ?? 0) < NO_REP_REST.streak || !(w.noRepAt >= 0)) return 0;
  const since = w.clock.t - w.noRepAt;
  if (since < 0 || since >= NO_REP_REST.sec) return 0;
  return NO_REP_REST.sec - since;
}
