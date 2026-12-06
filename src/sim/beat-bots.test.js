import { describe, expect, it } from 'vitest';
import { BEAT_BOT_KINDS, compareBeat, createBeatBot, practiceBeat, simulateBeat } from './beat-bots.js';

const SEEDS = [1, 2, 3];

describe('beat-bots: 시드 고정', () => {
  it('같은 봇과 시드는 같은 점수를 낸다', () => {
    expect(simulateBeat({ bot: 'human', seed: 2 }).points).toBe(simulateBeat({ bot: 'human', seed: 2 }).points);
  });

  it('연타 봇은 4 걸음마다 한 번 톡 누른다', () => {
    const bot = createBeatBot('mash', { seed: 1 });
    const w = { mode: 'S', ex: 'deadlift', phase: 'run', trans: null, clock: { t: 0 }, cmd: { state: 'idle' } };
    let taps = 0;
    let prev = false;
    for (let i = 0; i < 24; i += 1) {
      const raw = bot.think(w);
      if (raw && !prev) taps += 1;
      prev = raw;
    }
    expect(taps).toBe(6);
  });

  it('봇 종류가 다섯이다', () => {
    expect(BEAT_BOT_KINDS).toEqual(['exact', 'human', 'late', 'random', 'mash']);
  });
});

describe('beat-bots: 12분 WOD 기준선 v1.3', () => {
  const r = compareBeat({ seeds: SEEDS });

  it('정확한 봇은 세 운동을 다 돌고 판정은 모두 PERFECT 다. 노렙은 없다', () => {
    expect(r.exact.reps.deadlift).toBeGreaterThan(0);
    expect(r.exact.reps.burpee).toBeGreaterThan(0);
    expect(r.exact.reps.rowM).toBeGreaterThan(0);
    expect(r.exact.form).toBe(100);
    expect(r.exact.noReps).toBe(0);
  });

  it('어떤 봇도 노렙이 없다(지쳐서 느리게 올라가는 동작도 시간 제한으로 놓지 않는다)', () => {
    for (const kind of BEAT_BOT_KINDS) expect(r[kind].noReps).toBe(0);
  });

  it('정확 > 사람 > 늦음 순서로 점수가 난다(타이밍이 실력이다)', () => {
    expect(r.exact.points).toBeGreaterThan(r.human.points);
    expect(r.human.points).toBeGreaterThan(r.late.points);
  });

  // v1.3: 한 렙이 여러 박이 되어 숙련 차이가 점수에 드러난다. 사람 수준이 정확의 93% 이상이던 v1.1 기준은
  // 박이 하나일 때의 값이라 80~92% 로 옮긴다(docs/baselines.md v1.3). 늦게만 눌러도 60% 이상 완주하는 바닥은 그대로다.
  it('사람 수준은 정확의 80~92% 로 숙련 여지가 있고, 늦게만 눌러도 60% 이상으로 완주한다(85% 미만)', () => {
    expect(r.human.points).toBeGreaterThanOrEqual(r.exact.points * 0.8);
    expect(r.human.points).toBeLessThan(r.exact.points * 0.93);
    expect(r.late.points).toBeGreaterThanOrEqual(r.exact.points * 0.6);
    expect(r.late.points).toBeLessThan(r.exact.points * 0.85);
  });

  it('기술 점수는 사람이 무작위보다 20점 이상 높다(점수 격차가 좁아도 숙련은 기술 점수로 갈린다)', () => {
    expect(r.human.form - r.random.form).toBeGreaterThanOrEqual(20);
  });

  it('연타 봇은 한 점도 못 낸다', () => {
    expect(r.mash.points).toBe(0);
  });

  it('무작위 봇은 정확한 봇의 90% 이하다(12분은 체력이 한계라 격차가 좁다)', () => {
    expect(r.random.points).toBeLessThanOrEqual(r.exact.points * 0.9);
    expect(r.random.points).toBeGreaterThan(0);
  });
});

describe('beat-bots: 연습', () => {
  it('세 운동 모두 정확한 봇이 렙을 낸다', () => {
    for (const ex of ['deadlift', 'burpee', 'rowing']) {
      const p = practiceBeat({ bot: 'exact', seed: 1, ex, sec: 60 });
      expect(p.reps).toBeGreaterThan(0);
      expect(p.form).toBe(100);
    }
  });
});

describe('beat-bots: 새 운동(STEP 25)', () => {
  const NEW = ['skierg', 'wallball', 'thruster'];

  it('연습에서 정확한 봇은 렙을 내고 연타 봇은 0 이다', () => {
    for (const ex of NEW) {
      const exact = practiceBeat({ bot: 'exact', seed: 1, ex, sec: 60 });
      const mash = practiceBeat({ bot: 'mash', seed: 1, ex, sec: 60 });
      expect(exact.reps).toBeGreaterThan(0);
      expect(exact.form).toBe(100);
      expect(exact.noReps).toBe(0);
      expect(mash.reps).toBe(0);
    }
  });

  it('연습에서 늦은 봇과 무작위 봇은 정확한 봇보다 적다', () => {
    for (const ex of NEW) {
      const exact = practiceBeat({ bot: 'exact', seed: 1, ex, sec: 60 }).reps;
      expect(practiceBeat({ bot: 'late', seed: 1, ex, sec: 60 }).reps).toBeLessThan(exact);
      expect(practiceBeat({ bot: 'random', seed: 1, ex, sec: 60 }).reps).toBeLessThan(exact);
    }
  });

  it('검증 WOD mix2 를 정확한 봇이 끝내고 연타 봇은 0 점이다', () => {
    const exact = simulateBeat({ bot: 'exact', seed: 1, wodId: 'mix2' });
    const mash = simulateBeat({ bot: 'mash', seed: 1, wodId: 'mix2' });
    expect(exact.reps.wallball).toBe(12);
    expect(exact.reps.thruster).toBe(10);
    expect(exact.skiM).toBe(200);
    expect(exact.noReps).toBe(0);
    expect(exact.t).toBeLessThan(480);
    expect(mash.points).toBe(0);
  });

  it('지친 채로 늦게 던지면 월볼 노렙이 나고, 정확하게 던지면 나지 않는다', () => {
    const exact = simulateBeat({ bot: 'exact', seed: 1, wodId: 'mix2', fatigue: 0.9 });
    const late = simulateBeat({ bot: 'late', seed: 1, wodId: 'mix2', fatigue: 0.9 });
    expect(exact.noRepsBy.wallball).toBe(0);
    expect(late.noRepsBy.wallball).toBeGreaterThan(0);
  });
});
