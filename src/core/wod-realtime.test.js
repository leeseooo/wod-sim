import { describe, expect, it } from 'vitest';
import { frameDt, MAX_FRAME_SEC, MAX_STEP, splitDt } from './clock.js';
import {
  createWod,
  isRealtimeRun,
  startPractice,
  startWod,
  stepWod,
  TUNE,
  wodScore,
} from './wod.js';
import { createBot, DT } from '../sim/bots.js';

describe('frameDt', () => {
  it('연습과 자유 모드는 한 프레임에 MAX_FRAME_SEC 까지만 간다', () => {
    expect(frameDt(0.016)).toBeCloseTo(0.016, 10);
    expect(frameDt(30)).toBe(MAX_FRAME_SEC);
    expect(frameDt(30, { realtime: false })).toBe(MAX_FRAME_SEC);
  });

  it('경쟁 판은 실제 경과 시간을 그대로 따라가되 남은 시간 이상은 넘기지 않는다', () => {
    expect(frameDt(30, { realtime: true, remainingSec: 700 })).toBe(30);
    expect(frameDt(5000, { realtime: true, remainingSec: 10 })).toBeCloseTo(10 + MAX_STEP, 10);
    expect(frameDt(5000, { realtime: true, remainingSec: -3 })).toBeCloseTo(MAX_STEP, 10);
  });

  it('이상한 값은 0 이다', () => {
    for (const bad of [NaN, -1, 0, undefined, null])
      expect(frameDt(bad, { realtime: true })).toBe(0);
  });
});

describe('긴 프레임을 잘게 나눠 넣어도 기록은 같다', () => {
  const play = (chunker) => {
    const w = createWod({ mode: 'A' });
    startWod(w);
    const bot = createBot('pace', { seed: 3 });
    // 봇은 매 걸음 정해진 입력을 낸다. 같은 걸음 수를 한 번에 덩어리로 묶어 부르는 것과 하나씩 부르는 것을 견준다.
    let steps = 0;
    while (w.phase === 'run' && steps < 60 * 800) {
      chunker(w, bot);
      steps += 1;
    }
    return { points: wodScore(w).points, t: w.clock.t, reps: { ...w.reps } };
  };

  it('splitDt 조각의 합은 dt 와 같고 조각은 MAX_STEP 이하다', () => {
    for (const dt of [0.001, 1 / 60, 0.25, 3, 720.37]) {
      const parts = splitDt(dt);
      expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(dt, 6);
      for (const p of parts) expect(p).toBeLessThanOrEqual(MAX_STEP + 1e-12);
    }
  });

  it('같은 입력이면 한 걸음씩이나 splitDt 로 나눠 부르나 결과가 같다', () => {
    const single = play((w, bot) => stepWod(w, bot.think(w), DT));
    const split = play((w, bot) => {
      const raw = bot.think(w);
      for (const c of splitDt(DT)) stepWod(w, raw, c);
    });
    expect(split.points).toBe(single.points);
    expect(split.reps).toEqual(single.reps);
  });
});

describe('타임캡 뒤에는 아무것도 세지 않는다', () => {
  it('한 번에 큰 dt 를 넣어도 타임캡에서 끝나고 그 뒤 걸음은 점수를 바꾸지 않는다', () => {
    const w = createWod({ mode: 'A' });
    startWod(w);
    stepWod(w, true, TUNE.timeCapSec + 50);
    expect(w.phase).toBe('done');
    expect(w.clock.t).toBe(TUNE.timeCapSec);
    const before = JSON.stringify({ p: w.points, r: w.reps, n: w.noRepCount, rm: w.rowMeters });
    const bot = createBot('rush', { seed: 1 });
    for (let i = 0; i < 600; i += 1) stepWod(w, bot.think(w), DT);
    const after = JSON.stringify({ p: w.points, r: w.reps, n: w.noRepCount, rm: w.rowMeters });
    expect(after).toBe(before);
    expect(w.clock.t).toBe(TUNE.timeCapSec);
  });

  it('타임캡 직전 마지막 걸음에서 막 끝난 렙은 세지 않는다(캡 걸음은 입력을 처리하지 않는다)', () => {
    const w = createWod({ mode: 'A' });
    startWod(w);
    w.clock.t = TUNE.timeCapSec - DT / 2;
    const events = stepWod(w, true, DT);
    expect(events).toEqual(['end']);
    expect(w.points).toBe(0);
  });
});

describe('연습과 자유 모드', () => {
  it('연습은 경쟁 판이 아니고, 한 판 시간(720초)이 넘어도 멈추지 않는다', () => {
    const w = createWod({ mode: 'A' });
    expect(isRealtimeRun(w)).toBe(false);
    startPractice(w, 'deadlift');
    expect(isRealtimeRun(w)).toBe(false);
    const bot = createBot('rush', { seed: 1 });
    let reps = 0;
    for (let i = 0; i < 60 * 800; i += 1) {
      stepWod(w, bot.think(w), DT);
      reps = Math.max(reps, w.dl.reps);
    }
    expect(w.phase).toBe('ready');
    expect(w.clock.t).toBeLessThan(TUNE.timeCapSec);
    expect(w.points).toBe(0);
    expect(w.reps.deadlift).toBe(0);
  });

  it('경쟁 판이 돌 때만 realtime 이다', () => {
    const w = createWod({ mode: 'A' });
    expect(isRealtimeRun(w)).toBe(false);
    startWod(w);
    expect(isRealtimeRun(w)).toBe(true);
    stepWod(w, false, TUNE.timeCapSec + 1);
    expect(isRealtimeRun(w)).toBe(false);
  });
});
