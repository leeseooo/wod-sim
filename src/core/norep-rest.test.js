import { describe, expect, it } from 'vitest';
import { NO_REP_REST, restLeftOf } from './norep-rest.js';
import { PARTS } from './stamina.js';
import { createWod, startPractice, startWod, stepWod } from './wod.js';
import { createBeatBot, DT, simulateBeat } from '../sim/beat-bots.js';

const at = (over) => ({ ex: 'wallball', noRepStreak: 2, noRepAt: 10, clock: { t: 10 }, ...over });

describe('노렙 뒤 쉬는 시간(STEP 25-1)', () => {
  it('월볼에서 노렙이 정한 수만큼 이어진 뒤에만 센다', () => {
    expect(restLeftOf(at())).toBe(NO_REP_REST.sec);
    expect(restLeftOf(at({ clock: { t: 15 } }))).toBe(NO_REP_REST.sec - 5);
    expect(restLeftOf(at({ noRepStreak: 1 }))).toBe(0);
    expect(restLeftOf(at({ ex: 'thruster' }))).toBe(0);
    expect(restLeftOf(at({ noRepAt: -1 }))).toBe(0);
    expect(restLeftOf(null)).toBe(0);
  });

  it('쉬는 시간이 지나거나 시계가 처음으로 돌아가면 끝난다', () => {
    expect(restLeftOf(at({ clock: { t: 10 + NO_REP_REST.sec } }))).toBe(0);
    expect(restLeftOf(at({ clock: { t: 3 } }))).toBe(0);
  });
});

describe('wod: 이어진 노렙 수(noRepStreak)', () => {
  // 지친 늦음 봇은 mix2 첫 운동(월볼)에서 노렙을 낸다(exercise-compare 의 지친 표)
  function tiredMix2() {
    const w = createWod({ wodId: 'mix2' });
    for (const p of PARTS) w.st.fatigue[p] = 0.9;
    startWod(w);
    return w;
  }

  it('노렙마다 하나씩 늘고 그 시각을 적는다', () => {
    const w = tiredMix2();
    const bot = createBeatBot('late', { seed: 1 });
    let seen = 0;
    for (let i = 0; i < 60 * 120 && w.noRepStreak < 3; i += 1) {
      stepWod(w, bot.think(w), DT);
      if (w.noRepCount > seen) {
        seen = w.noRepCount;
        expect(w.noRepAt).toBe(w.clock.t);
      }
    }
    expect(w.ex).toBe('wallball');
    expect(w.noRepStreak).toBe(3);
    expect(w.noRepCount).toBe(3);
  });

  it('렙이 나면 0 으로 돌아간다', () => {
    const w = tiredMix2();
    const bot = createBeatBot('late', { seed: 1 });
    let streakBeforeRep = -1;
    let reps = 0;
    for (let i = 0; i < 60 * 480 && reps === 0; i += 1) {
      const before = w.noRepStreak;
      // 노렙이 두 번 이어지면 안내대로 쉰다(그래야 렙이 난다)
      stepWod(w, restLeftOf(w) > 0 ? false : bot.think(w), DT);
      if (w.reps.wallball > reps) {
        reps = w.reps.wallball;
        streakBeforeRep = before;
      }
    }
    expect(reps).toBeGreaterThan(0);
    expect(streakBeforeRep).toBeGreaterThan(0);
    expect(w.noRepStreak).toBe(0);
  });

  it('연습 시계가 처음으로 돌면 지난 노렙을 잊어 쉬라는 안내가 다시 뜨지 않는다', () => {
    const w = createWod();
    startPractice(w, 'wallball');
    w.noRepStreak = NO_REP_REST.streak;
    w.noRepAt = 5;
    const cap = w.clock.cap ?? w.def.timeCapSec;
    for (let t = 0; t < cap + 2 && w.noRepStreak > 0; t += 1) stepWod(w, false, 1);
    expect(w.noRepStreak).toBe(0);
    expect(w.noRepAt).toBe(-1);
    // 시계가 다시 5초를 지나도 안내가 없다
    for (let t = 0; t < 8; t += 1) stepWod(w, false, 1);
    expect(restLeftOf(w)).toBe(0);
  });

  it('새 판은 0 에서 시작한다', () => {
    const w = createWod({ wodId: 'mix2' });
    expect(w.noRepStreak).toBe(0);
    expect(w.noRepAt).toBe(-1);
  });
});

describe('쉬라는 안내를 따르면 지친 월볼이 다시 된다', () => {
  it('지친 늦음 봇: 안내 없이는 월볼을 못 끝내고, 안내대로 쉬면 끝낸다', () => {
    const tired = simulateBeat({ bot: 'late', seed: 1, wodId: 'mix2', fatigue: 0.9 });
    const rested = simulateBeat({ bot: 'late', seed: 1, wodId: 'mix2', fatigue: 0.9, heedRest: true });
    expect(tired.reps.wallball).toBeLessThan(12);
    expect(rested.reps.wallball).toBe(12);
    expect(rested.points).toBeGreaterThan(tired.points);
    expect(rested.noRepsBy.wallball).toBeLessThan(tired.noRepsBy.wallball);
  });

  it('쉬는 안내는 판정을 바꾸지 않는다: 안 지친 판은 안내가 있어도 똑같다', () => {
    const a = simulateBeat({ bot: 'human', seed: 2, wodId: 'mix2' });
    const b = simulateBeat({ bot: 'human', seed: 2, wodId: 'mix2', heedRest: true });
    expect(b.points).toBe(a.points);
    expect(b.t).toBe(a.t);
  });
});
