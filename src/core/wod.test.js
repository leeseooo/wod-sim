import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  createWod,
  currentCore,
  progressOf,
  resetWod,
  ROUND_POINTS,
  startPractice,
  startWod,
  stepWod,
  timeLeftText,
  TUNE,
  wodScore,
} from './wod.js';
import { TUNE as STAMINA } from './stamina.js';
import { createBeatBot, DT, simulateBeat } from '../sim/beat-bots.js';

// 봇을 붙여 조건이 될 때까지 돌린다
function runUntil(w, bot, done, maxSec = 800) {
  for (let i = 0; i < Math.round(maxSec / DT); i += 1) {
    if (done(w)) return true;
    stepWod(w, bot.think(w), DT);
  }
  return done(w);
}

describe('wod: 순서와 전환', () => {
  it('데드리프트, 버피, 로잉 순서로 돌고 다음 라운드가 데드리프트로 이어진다', () => {
    const w = createWod();
    startWod(w);
    const bot = createBeatBot('exact', { seed: 1 });
    expect(runUntil(w, bot, (x) => x.round >= 1)).toBe(true);
    const switches = w.log.filter((e) => e.type === 'switch').map((e) => `${e.from}>${e.to}`);
    expect(switches.slice(0, 3)).toEqual(['deadlift>burpee', 'burpee>rowing', 'rowing>deadlift']);
    expect(w.reps.deadlift).toBe(TUNE.target.deadlift);
    expect(w.reps.burpee).toBe(TUNE.target.burpee);
    expect(w.rowMeters).toBeGreaterThanOrEqual(TUNE.target.rowing);
  });

  it('운동이 끝나면 transitionSec 동안 이동하고 그동안 입력은 막힌다', () => {
    const w = createWod();
    startWod(w);
    const bot = createBeatBot('exact', { seed: 1 });
    expect(runUntil(w, bot, (x) => !!x.trans)).toBe(true);
    expect(w.ex).toBe('deadlift');
    expect(w.trans.next).toBe('burpee');
    expect(w.trans.left).toBeCloseTo(TUNE.transitionSec, 6);
    const t0 = w.clock.t;
    let steps = 0;
    while (w.trans) {
      stepWod(w, true, DT); // 누르고 있어도 이동 중에는 새 동작이 시작되지 않는다
      steps += 1;
    }
    expect(w.ex).toBe('burpee');
    expect(w.clock.t - t0).toBeCloseTo(TUNE.transitionSec, 1);
    expect(steps).toBeGreaterThan(40);
    expect(w.burpee.reps).toBe(0);
  });

  it('프로그레스 표시는 지금 운동의 횟수와 목표를 낸다', () => {
    const w = createWod();
    expect(progressOf(w)).toEqual({ label: 'DEADLIFT', done: 0, target: 10, unit: '' });
    w.ex = 'rowing';
    expect(progressOf(w)).toMatchObject({ label: 'ROW', target: 200, unit: 'm' });
  });
});

describe('wod: 시계와 끝', () => {
  it('시작 전에는 시계가 가지 않는다', () => {
    const w = createWod();
    for (let i = 0; i < 120; i += 1) stepWod(w, true, DT);
    expect(w.clock.t).toBe(0);
    expect(w.phase).toBe('ready');
    expect(w.points).toBe(0);
  });

  it('12분이 지나면 끝나고 end 사건이 한 번 남으며 그 뒤는 아무 일도 없다', () => {
    const r = simulateBeat({ bot: 'exact', seed: 1 });
    expect(r.t).toBe(720);
    const w = createWod();
    startWod(w);
    const bot = createBeatBot('exact', { seed: 1 });
    runUntil(w, bot, (x) => x.phase === 'done', 800);
    expect(w.phase).toBe('done');
    expect(w.log.filter((e) => e.type === 'end')).toHaveLength(1);
    const pts = w.points;
    expect(stepWod(w, true, DT)).toEqual([]);
    expect(w.points).toBe(pts);
    expect(timeLeftText(w)).toBe('00:00');
  });

  it('남은 시간 글자는 mm:ss 다', () => {
    const w = createWod();
    expect(timeLeftText(w)).toBe('12:00');
    w.clock.t = 61.2;
    expect(timeLeftText(w)).toBe('10:58');
  });
});

describe('wod: 점수', () => {
  it('점수는 데드리프트 횟수 + 버피 횟수 + 로잉 점수의 합이고 noRep 은 들어가지 않는다', () => {
    for (const bot of ['exact', 'human']) {
      const r = simulateBeat({ bot, seed: 2 });
      const rowPts = Math.floor(r.rowM / TUNE.rowMetersPerPoint);
      expect(r.points).toBeGreaterThanOrEqual(r.reps.deadlift + r.reps.burpee + rowPts - 1);
      expect(r.points).toBeLessThanOrEqual(r.reps.deadlift + r.reps.burpee + rowPts + 1);
    }
  });

  it('S 는 노렙이 없다(어떤 봇이 쳐도 노렙은 0 이고 점수는 성공한 횟수의 합이다)', () => {
    for (const kind of ['exact', 'human', 'random', 'mash']) {
      const w = createWod();
      startWod(w);
      const bot = createBeatBot(kind, { seed: 1 });
      runUntil(w, bot, (x) => x.phase === 'done', 800);
      expect(w.noRepCount).toBe(0);
      // 끝난 판의 rowMeters 에는 끝난 로잉이 모두 들어 있다(rowPts 는 지금 로잉의 점수라 같이 더하면 겹친다)
      expect(w.points).toBe(
        w.reps.deadlift + w.reps.burpee + Math.floor(w.rowMeters / TUNE.rowMetersPerPoint),
      );
    }
  });

  it('noRep 은 세지만 점수는 오르지 않는다(코어가 락아웃을 채우지 못하고 놓은 경우)', () => {
    const w = createWod();
    startWod(w);
    const bot = createBeatBot('exact', { seed: 1 });
    runUntil(w, bot, (x) => x.reps.deadlift >= 3, 120);
    const before = w.points;
    // 박자 조작에서는 일어나지 않는 일을 코어에 직접 만든다: 락아웃에 닿은 코어가 입력을 놓는다
    w.dl.phase = 'lockout';
    w.dl.progress = 1;
    w.dl.lockT = 0;
    w.cmd.state = 'idle';
    w.cmd.unit = null;
    const events = stepWod(w, false, DT);
    expect(events).toContain('noRep');
    expect(w.noRepCount).toBe(1);
    expect(w.noReps.deadlift).toBe(1);
    expect(w.points).toBe(before);
    // 점수에는 성공한 횟수만 들어간다(실패 시도 noRep 은 세기만 한다)
    expect(w.points).toBe(
      w.reps.deadlift + w.reps.burpee + w.rowPts + Math.floor(w.rowMeters / TUNE.rowMetersPerPoint),
    );
  });

  it('라운드 + 모은 점수 표기를 쓴다', () => {
    const w = createWod();
    w.round = 3;
    w.roundPoints = 14;
    expect(wodScore(w).text).toBe('3 + 14');
    expect(ROUND_POINTS).toBe(40);
  });

  it('로잉은 rowMetersPerPoint(m)마다 1점이다', () => {
    expect(TUNE.target.rowing / TUNE.rowMetersPerPoint).toBe(20);
  });
});

describe('wod: 체력 연결', () => {
  it('운동하면 W 가 줄고 코어가 쓴 출력이 spend 로 간다', () => {
    const w = createWod();
    startWod(w);
    const bot = createBeatBot('exact', { seed: 1 });
    runUntil(w, bot, (x) => x.clock.t >= 10);
    expect(w.st.W).toBeLessThan(STAMINA.wMax);
    expect(w.lim).not.toBeNull();
    expect(Math.max(...Object.values(w.st.fatigue))).toBeGreaterThan(0);
  });

  it('W 가 바닥나면 코어의 출력이 바닥 상한으로 막힌다(limits.powerCap 이 코어까지 간다)', () => {
    const w = createWod();
    startWod(w);
    w.st.W = 0;
    w.st.depleted = true;
    const bot = createBeatBot('exact', { seed: 1 });
    let moved = false; // 박자를 맞춰 코어가 실제로 움직인 걸음이 있었는가(입력을 쥐고만 있으면 코어가 서 있어 이 검사가 비게 된다)
    for (let i = 0; i < 180; i += 1) {
      stepWod(w, bot.think(w), DT);
      if (w.dl.phase === 'lift') {
        moved = true;
        expect(w.dl.power).toBeLessThanOrEqual(STAMINA.cp * STAMINA.depletedFrac);
      }
    }
    const cap = STAMINA.cp * STAMINA.depletedFrac;
    expect(moved).toBe(true);
    expect(w.lim.powerCap).toBe(cap);
    expect(w.dl.power).toBeLessThanOrEqual(cap);
  });

  it('쉬는 걸음(출력이 restPower 이하)에는 W 가 찬다', () => {
    const w = createWod();
    startWod(w);
    w.st.W = STAMINA.wMax * 0.5;
    for (let i = 0; i < 60 * 5; i += 1) stepWod(w, false, DT);
    expect(w.st.W).toBeGreaterThan(STAMINA.wMax * 0.5);
  });
});

describe('wod: 조작 S 와 자유 모드', () => {
  it('조작은 S 하나다(판을 시작하거나 다시 시작해도 늘 S 이고 박자 상태를 쓴다)', () => {
    const w = createWod();
    expect(w.mode).toBe('S');
    expect('fill' in w.cmd && 'wait' in w.cmd).toBe(true);
    startWod(w);
    expect(w.mode).toBe('S');
    expect('rhythm' in w).toBe(false);
    expect('modeSwitches' in w).toBe(false);
  });

  it('resetWod 는 점수와 시계를 비우고 조작은 S 그대로다', () => {
    const w = createWod();
    startWod(w);
    const bot = createBeatBot('exact', { seed: 1 });
    runUntil(w, bot, (x) => x.clock.t >= 30);
    resetWod(w);
    expect(w.mode).toBe('S');
    expect(w.phase).toBe('ready');
    expect(w.clock.t).toBe(0);
    expect(w.points).toBe(0);
    expect(w.ex).toBe('deadlift');
  });

  it('자유 모드는 시작 전에도 코어가 돌고 점수와 체력은 쓰지 않는다', () => {
    const w = createWod();
    w.free = true;
    const bot = createBeatBot('exact', { seed: 1 });
    for (let i = 0; i < 90; i += 1) stepWod(w, bot.think(w), DT);
    expect(w.clock.t).toBeGreaterThan(1);
    expect(currentCore(w).progress).toBeGreaterThan(0);
    expect(w.points).toBe(0);
    expect(w.st.W).toBe(STAMINA.wMax);
  });

  it('연습은 운동을 바로 고르고 점수와 체력 없이 돈다', () => {
    const w = createWod();
    expect(startPractice(w, 'burpee')).toBe(true);
    expect(w.practice).toBe(true);
    expect(w.ex).toBe('burpee');
    expect(w.phase).toBe('ready');
    const bot = createBeatBot('exact', { seed: 1 });
    for (let i = 0; i < 90; i += 1) stepWod(w, bot.think(w), DT);
    expect(currentCore(w).phase).not.toBe('stand');
    expect(w.points).toBe(0);
    expect(w.st.W).toBe(STAMINA.wMax);
    expect(() => startPractice(w, 'swim')).toThrow();
  });

  it('연습으로 운동을 오가면 그 운동을 처음부터 시작한다', () => {
    const w = createWod();
    startPractice(w, 'deadlift');
    const bot = createBeatBot('exact', { seed: 1 });
    for (let i = 0; i < 120; i += 1) stepWod(w, bot.think(w), DT);
    expect(w.dl.progress).toBeGreaterThan(0);
    startPractice(w, 'rowing');
    startPractice(w, 'deadlift');
    expect(w.dl.progress).toBe(0);
    expect(w.clock.t).toBe(0);
  });

  it('WOD 도중에는 연습으로 못 바꾸고, 끝난 판에서는 처음 상태로 돌린 뒤 연습한다', () => {
    const w = createWod();
    startWod(w);
    expect(startPractice(w, 'burpee')).toBe(false);
    expect(w.ex).toBe('deadlift');
    expect(w.practice).toBe(false);
    w.phase = 'done';
    w.points = 12;
    expect(startPractice(w, 'rowing')).toBe(true);
    expect(w.phase).toBe('ready');
    expect(w.points).toBe(0);
    expect(w.mode).toBe('S');
    expect(w.ex).toBe('rowing');
  });

  it('연습 중 R(resetWod)은 연습을 끝내고 시작 대기로 돌아간다', () => {
    const w = createWod();
    startPractice(w, 'burpee');
    resetWod(w);
    expect(w.practice).toBe(false);
    expect(w.phase).toBe('ready');
    expect(stepWod(w, true, DT)).toEqual([]);
    expect(w.clock.t).toBe(0);
  });

  it('연습에서도 S 박자 막대가 돈다', () => {
    const w = createWod();
    startPractice(w, 'deadlift');
    for (let i = 0; i < 20; i += 1) stepWod(w, false, DT);
    expect(w.cmd.state).toBe('bar');
    expect(w.cmd.fill).toBeGreaterThan(0);
  });

  it('같은 시드와 같은 봇이면 결과가 같다(결정적)', () => {
    const a = simulateBeat({ bot: 'human', seed: 3 });
    const b = simulateBeat({ bot: 'human', seed: 3 });
    expect(a.points).toBe(b.points);
    expect(a.reps).toEqual(b.reps);
  });
});

describe('코어는 벽시계와 Math.random 을 쓰지 않는다', () => {
  it.each(['wod.js', 'beat.js', 'rhythm.js', 'deadlift.js', 'burpee.js', 'rowing.js', 'stamina.js'])(
    '%s',
    (name) => {
      // 설명 주석에는 이 이름들이 나올 수 있어 코드 줄만 본다
      const src = readFileSync(new URL(`./${name}`, import.meta.url), 'utf8').replace(
        /\/\/.*$/gm,
        '',
      );
      expect(src).not.toMatch(/Date\.now|performance\.now|Math\.random/);
    },
  );
});

describe('wod: 렙 외침', () => {
  it('렙을 셀 때마다 call 이 새로 생긴다', () => {
    const w = createWod();
    startPractice(w, 'deadlift');
    expect(w.call).toBeNull();
    const bot = createBeatBot('exact', { seed: 1 });
    let last = 0;
    const seen = [];
    for (let i = 0; i < 60 * 120 && seen.length < 3; i += 1) {
      stepWod(w, bot.think(w), DT);
      if (w.call && w.call.id !== last) {
        last = w.call.id;
        seen.push(w.call);
      }
    }
    expect(seen.map((c) => c.n)).toEqual([1, 2, 3]);
    expect(seen[0]).toMatchObject({ kind: 'rep', ex: 'deadlift', target: 10 });
  });
});

describe('연습 시계가 시간 제한에서 처음으로 도는 걸음(STEP 27)', () => {
  // 시계가 도는 걸음에 운동이 한 걸음 멈추면 그 프레임에 자세가 튄다(스러스터 팔 0.6 m 3차 차분).
  // 시계가 돌아도 운동 코어와 박 막대는 그 걸음만큼 그대로 간다
  const EXES = ['deadlift', 'burpee', 'rowing', 'skierg', 'wallball', 'thruster'];
  const run = (ex, nearCap) => {
    const w = createWod();
    startPractice(w, ex);
    const bot = createBeatBot('exact', { seed: 1 });
    for (let i = 0; i < 90; i += 1) stepWod(w, bot.think(w), DT);
    const clock0 = w.clock;
    if (nearCap) clock0.t = clock0.timeCapSec - DT / 2; // 다음 걸음에서 시간 제한에 닿는다
    for (let i = 0; i < 30; i += 1) stepWod(w, bot.think(w), DT);
    return { w, wrapped: w.clock !== clock0 };
  };
  it.each(EXES)('%s: 시계가 돌아도 운동은 안 돈 것과 똑같이 간다', (ex) => {
    const plain = run(ex, false);
    const wrap = run(ex, true);
    expect(plain.wrapped).toBe(false);
    expect(wrap.wrapped).toBe(true);
    expect(wrap.w.clock.t).toBeLessThan(1); // 새 시계는 처음부터 다시 센다
    expect(currentCore(wrap.w)).toEqual(currentCore(plain.w));
    expect(wrap.w.cmd).toEqual(plain.w.cmd);
  });
});

describe('연습 거리 목표를 채우고 다시 시작하는 걸음(STEP 27)', () => {
  // 목표를 채운 걸음에 코어를 새로 만들고 캐치 자세부터 다시 센다. 판정과 코어는 그대로 두고,
  // 젓던 몸이 튀지 않게 이어 주는 일은 그리는 쪽(render/pose-carry.js)이 한다
  it.each(['rowing', 'skierg'])('%s: 새 코어는 처음(캐치)부터, 옛 코어는 끝난 채로 남는다', (ex) => {
    const w = createWod();
    startPractice(w, ex);
    const bot = createBeatBot('exact', { seed: 1 });
    let old = null;
    for (let i = 0; i < 60 * 120 && !old; i += 1) {
      const core0 = currentCore(w);
      stepWod(w, bot.think(w), DT);
      if (currentCore(w) !== core0) old = core0;
    }
    expect(old?.done).toBe(true);
    expect(old.phase).not.toBe('catch'); // 이 봇은 젓는 도중에 목표를 채운다(그림이 이어 줘야 하는 경우)
    const c = currentCore(w);
    expect(c).toMatchObject({ distance: 0, done: false, strokes: 0, t: 0, phase: 'catch', pos: 0 });
    for (let i = 0; i < 60 * 5; i += 1) stepWod(w, bot.think(w), DT);
    expect(currentCore(w).distance).toBeGreaterThan(0);
  });
});
