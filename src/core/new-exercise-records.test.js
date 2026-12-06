// STEP 25 새 운동(스키에르그, 월볼, 스러스터)의 기록, 보상, 성장 호환.
// 새 칸은 0 보다 클 때만 적는다. 새 운동이 없는 WOD 와 옛 저장의 모양과 값은 그대로여야 한다.
import { describe, expect, it } from 'vitest';
import { createBeatBot, DT } from '../sim/beat-bots.js';
import { createAthlete, stimuliOf } from './athlete.js';
import { computeReward, newExerciseFields, summarizeWod } from './economy.js';
import { entryFromWod, parseLog } from './training-log.js';
import { createWod, startWod, stepWod } from './wod.js';

function playOut(wodId) {
  const w = createWod({ wodId });
  startWod(w);
  const bot = createBeatBot('exact', { seed: 1 });
  for (let i = 0; i < 60 * 60 * 15 && w.phase === 'run'; i += 1) stepWod(w, bot.think(w), DT);
  return w;
}

const META = { runId: 'r1', at: 1, totalLb: 135, reward: { yen: 10, xp: 5 }, level: 1 };

describe('새 운동 기록 칸', () => {
  it('0 보다 클 때만 적는다', () => {
    expect(newExerciseFields(0, {})).toEqual({});
    expect(newExerciseFields(undefined, undefined)).toEqual({});
    expect(newExerciseFields(-3, { wallball: -1, thruster: Number.NaN })).toEqual({});
    expect(newExerciseFields(200.7, { wallball: 12, thruster: 10 })).toEqual({
      skiM: 200,
      wallball: 12,
      thruster: 10,
    });
  });

  it('검증 WOD 를 끝내면 요약과 일지에 새 운동이 남고, 저장했다 읽어도 그대로다', () => {
    const w = playOut('mix2');
    expect(w.phase).toBe('done');
    const sum = summarizeWod(w);
    expect(sum).toMatchObject({ skiM: 200, wallball: 12, thruster: 10 });
    const entry = entryFromWod(w, META);
    expect(entry).toMatchObject({ skiM: 200, wallball: 12, thruster: 10, wodId: 'mix2' });
    const { log, invalid } = parseLog(JSON.stringify({ v: 1, entries: [entry] }));
    expect(invalid).toBeFalsy();
    expect(log.entries[0]).toMatchObject({ skiM: 200, wallball: 12, thruster: 10 });
  });

  it('새 운동이 없는 WOD 의 요약과 일지에는 새 칸이 없다(모양이 전과 같다)', () => {
    const w = playOut(undefined);
    const sum = summarizeWod(w);
    const entry = entryFromWod(w, META);
    for (const k of ['skiM', 'wallball', 'thruster']) {
      expect(sum).not.toHaveProperty(k);
      expect(entry).not.toHaveProperty(k);
    }
  });

  it('옛 일지 항목(새 칸 없음)은 읽은 뒤에도 새 칸이 생기지 않는다', () => {
    const old = {
      runId: 'old',
      at: 5,
      wodId: 'amrap12',
      type: 'amrap',
      mode: 'S',
      totalLb: 135,
      points: 120,
      rounds: 3,
      noReps: 1,
      completed: true,
      durationSec: 720,
      rowM: 600,
      deadlift: 30,
      burpee: 30,
    };
    const { log } = parseLog(JSON.stringify({ v: 1, entries: [old] }));
    expect(log.entries).toHaveLength(1);
    for (const k of ['skiM', 'wallball', 'thruster']) expect(log.entries[0]).not.toHaveProperty(k);
  });

  it('보상은 점수와 라운드로만 정해져서 새 칸이 있어도 같다', () => {
    const base = { points: 42, rounds: 2, noReps: 0, form: 90, mode: 'S' };
    expect(computeReward({ ...base, skiM: 200, wallball: 12, thruster: 10 })).toEqual(
      computeReward(base),
    );
  });
});

describe('새 운동 성장 자극', () => {
  const old = {
    totalLb: 135,
    durationSec: 720,
    points: 120,
    rowM: 600,
    deadlift: 30,
    burpee: 30,
    noReps: 1,
    form: 80,
  };

  it('새 칸이 없는 항목은 전과 같은 자극이다(0 칸을 적어도 같다)', () => {
    const a = createAthlete();
    expect(stimuliOf({ ...old, skiM: 0, wallball: 0, thruster: 0 }, a)).toEqual(stimuliOf(old, a));
  });

  it('검증 WOD 항목도 근력, 지구력, 숙련 자극을 받는다', () => {
    const mix = {
      totalLb: 135,
      durationSec: 122,
      points: 42,
      skiM: 200,
      wallball: 12,
      thruster: 10,
      noReps: 0,
      form: 100,
    };
    const s = stimuliOf(mix, createAthlete());
    expect(s.strength).toBeGreaterThan(0);
    expect(s.endurance).toBeGreaterThan(0);
    expect(s.skill).toBeGreaterThan(0);
    // 스러스터를 빼면 근력 자극이 없다(같은 바벨을 든 렙만 근력에 든다)
    expect(stimuliOf({ ...mix, thruster: 0 }, createAthlete()).strength).toBe(0);
  });
});
