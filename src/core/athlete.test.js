import { describe, expect, it } from 'vitest';
import {
  AXES,
  athleteLine,
  ATHLETE_KEY,
  createAthlete,
  effectsOf,
  growFromEntry,
  growthLine,
  loadAthlete,
  parseAthlete,
  sanitizeAthlete,
  saveAthlete,
  serializeAthlete,
  stimuliOf,
  TUNE,
} from './athlete.js';
import { createWod, setWodAthlete, startWod, stepWod } from './wod.js';
import { createBot, DT, simulate } from '../sim/bots.js';
import { createWallet, summarizeWod } from './economy.js';
import { createLog, entryFromWod, settleOnce } from './training-log.js';

const memStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    raw: m,
  };
};

const at = (n) => ({ strength: n, endurance: n, skill: n });

// 12분 AMRAP 한 판을 봇으로 끝까지 돌려 일지 항목을 만든다
function entryOf({ athlete = createAthlete(), totalLb = 135, bot = 'pace', wodId } = {}) {
  const w = createWod({ athlete, wodId, loadRel: (totalLb - 45) / 180 });
  startWod(w);
  const b = createBot(bot, { seed: 1 });
  for (let i = 0; i < 60 * 900 && w.phase === 'run'; i += 1) stepWod(w, b.think(w), DT);
  return entryFromWod(w, { runId: 'x', at: 1, totalLb, reward: { yen: 0, xp: 0 }, level: 1 });
}

describe('능력치 0 은 기존 판과 같다', () => {
  it('배율이 전부 1 이다', () => {
    expect(effectsOf(createAthlete())).toEqual({ loadMul: 1, powerMul: 1, fatigueMul: 1 });
    expect(effectsOf(null)).toEqual({ loadMul: 1, powerMul: 1, fatigueMul: 1 });
  });

  it('기준선 점수 149(A), 143(B) 가 그대로다', () => {
    expect(simulate({ bot: 'pace', mode: 'A', seed: 1 }).points).toBe(149);
    expect(simulate({ bot: 'pace', mode: 'B', seed: 1 }).points).toBe(143);
    expect(simulate({ bot: 'pace', mode: 'A', seed: 1, athlete: createAthlete() }).points).toBe(
      149,
    );
  });
});

describe('능력치가 판에 주는 효과', () => {
  it('능력치가 높을수록 점수가 같거나 높고, 올라도 한계가 있다(+25% 미만)', () => {
    for (const mode of ['A', 'B']) {
      const base = simulate({ bot: 'pace', mode, seed: 1 }).points;
      const mid = simulate({ bot: 'pace', mode, seed: 1, athlete: at(50) }).points;
      const max = simulate({ bot: 'pace', mode, seed: 1, athlete: at(100) }).points;
      expect(mid).toBeGreaterThanOrEqual(base);
      expect(max).toBeGreaterThanOrEqual(mid);
      expect(max).toBeGreaterThan(base);
      expect(max).toBeLessThan(base * 1.25);
    }
  });

  it('근력은 무거운 판에서 더 크게 먹는다', () => {
    const gain = (lb) => {
      const loadRel = (lb - 45) / 180;
      const base = simulate({ bot: 'pace', mode: 'A', seed: 1, loadRel }).points;
      const strong = simulate({
        bot: 'pace',
        mode: 'A',
        seed: 1,
        loadRel,
        athlete: { strength: 100, endurance: 0, skill: 0 },
      }).points;
      return strong - base;
    };
    expect(gain(225)).toBeGreaterThanOrEqual(gain(95));
  });

  it('근력은 코어가 느끼는 중량만 줄이고 바벨의 절대 중량은 그대로다', () => {
    const w = createWod({ loadRel: 0.8, athlete: { strength: 100, endurance: 0, skill: 0 } });
    expect(w.loadRel).toBe(0.8);
    expect(w.dl.loadRel).toBeCloseTo(0.8 * (1 - TUNE.strengthEase), 10);
  });

  it('능력치를 바꾸면 중량은 그대로 두고 코어 중량만 다시 맞춘다(도는 중에는 못 바꾼다)', () => {
    const w = createWod({ loadRel: 0.6 });
    expect(setWodAthlete(w, at(100))).toBe(true);
    expect(w.loadRel).toBe(0.6);
    expect(w.dl.loadRel).toBeCloseTo(0.6 * (1 - TUNE.strengthEase), 10);
    startWod(w);
    expect(setWodAthlete(w, at(0))).toBe(false);
    expect(w.athlete.strength).toBe(100);
  });

  it('다시 시작하거나 WOD 를 바꿔도 능력치가 이어진다', () => {
    const w = createWod({ athlete: at(40) });
    expect(w.athlete).toEqual(at(40));
    expect(createWod({ athlete: at(40) }).fx).toEqual(effectsOf(at(40)));
  });
});

describe('성장', () => {
  it('능력치 0 에서 좋은 판 한 번이면 오르고 한 판 상한을 넘지 않는다', () => {
    const e = entryOf();
    const { athlete, gain } = growFromEntry(createAthlete(), e);
    for (const k of AXES) {
      expect(athlete[k]).toBeGreaterThan(0);
      expect(gain[k]).toBeLessThanOrEqual(TUNE.maxGainPerRun);
    }
  });

  it('원본 능력치를 바꾸지 않는다', () => {
    const a = at(10);
    growFromEntry(a, entryOf());
    expect(a).toEqual(at(10));
  });

  it('값이 높을수록 덜 큰다(수확 체감)', () => {
    const e = entryOf();
    const g0 = growFromEntry(at(0), e).gain;
    const g50 = growFromEntry(at(50), e).gain;
    const g90 = growFromEntry(at(90), e).gain;
    for (const k of AXES) {
      expect(g50[k]).toBeLessThan(g0[k]);
      expect(g90[k]).toBeLessThan(g50[k]);
    }
  });

  it('같은 판을 끝없이 반복해도 100 을 넘지 않고 점점 느려진다', () => {
    const e = entryOf();
    let a = createAthlete();
    const gains = [];
    for (let i = 0; i < 500; i += 1) {
      const r = growFromEntry(a, e, { pb: i % 7 === 0 });
      a = r.athlete;
      gains.push(r.gain.skill);
      for (const k of AXES) expect(a[k]).toBeLessThanOrEqual(100);
    }
    expect(gains[400]).toBeLessThan(gains[5]);
  });

  it('가벼운 중량만 반복하면 근력이 거의 멈추고, 무거운 판을 해야 큰다(가벼운 판 파밍 방지)', () => {
    const run = (e, n) => {
      let a = createAthlete();
      for (let i = 0; i < n; i += 1) a = growFromEntry(a, e).athlete;
      return a.strength;
    };
    const light = entryOf({ totalLb: 65 });
    const heavy = entryOf({ totalLb: 225 });
    expect(run(light, 400)).toBeLessThan(35);
    expect(run(light, 400) - run(light, 300)).toBeLessThan(4); // 마지막 100판에 거의 안 는다
    expect(run(heavy, 400)).toBeGreaterThan(run(light, 400) * 3);
  });

  it('신기록이면 더 크지만 상한 안이다', () => {
    const e = entryOf();
    const plain = growFromEntry(createAthlete(), e).gain;
    const pb = growFromEntry(createAthlete(), e, { pb: true }).gain;
    expect(pb.strength).toBeGreaterThan(plain.strength);
    expect(pb.strength).toBeLessThanOrEqual(TUNE.maxGainPerRun);
  });

  it('아무것도 안 한 판(0점, 0초)은 자극이 0 이라 안 큰다', () => {
    const empty = { ...entryOf(), points: 0, deadlift: 0, burpee: 0, noReps: 0, rowM: 0 };
    const s = stimuliOf(empty);
    expect(s.strength).toBe(0);
    expect(s.endurance).toBe(0);
    expect(s.skill).toBe(0);
    expect(growFromEntry(createAthlete(), empty).athlete).toEqual(createAthlete());
  });

  it('노렙이 많으면 숙련이 덜 큰다', () => {
    const clean = entryOf();
    const sloppy = { ...clean, noReps: 40 };
    expect(stimuliOf(sloppy).skill).toBeLessThan(stimuliOf(clean).skill);
  });

  it('같은 runId 는 일지가 막아서 성장도 한 번만 일어난다', () => {
    const w = createWod();
    startWod(w);
    const b = createBot('pace', { seed: 1 });
    for (let i = 0; i < 60 * 900 && w.phase === 'run'; i += 1) stepWod(w, b.think(w), DT);
    const build = ({ wallet, reward }) =>
      entryFromWod(w, { runId: 'r1', at: 1, totalLb: 135, reward, level: wallet.level });
    const first = settleOnce(createWallet(), createLog(), 'r1', summarizeWod(w), build);
    expect(first.ok).toBe(true);
    const again = settleOnce(first.wallet, first.log, 'r1', summarizeWod(w), build);
    expect(again.ok).toBe(false);
    // 호출하는 쪽은 ok 일 때만 growFromEntry 를 부른다
    let a = createAthlete();
    for (const r of [first, again]) if (r.ok) a = growFromEntry(a, r.entry).athlete;
    expect(a).toEqual(growFromEntry(createAthlete(), first.entry).athlete);
  });
});

describe('일지 항목의 능력치 스냅샷', () => {
  it('판을 시작할 때의 능력치와 진행 시간이 들어간다', () => {
    const e = entryOf({ athlete: at(30) });
    expect(e.athlete).toEqual(at(30));
    expect(e.durationSec).toBeGreaterThan(0);
  });
});

describe('저장', () => {
  it('저장하고 읽으면 같다', () => {
    const st = memStorage();
    const a = { strength: 12.5, endurance: 3, skill: 40 };
    expect(saveAthlete(st, a)).toBe(true);
    expect(st.raw.has(ATHLETE_KEY)).toBe(true);
    expect(loadAthlete(st)).toEqual(a);
  });

  it('저장소가 없거나 막혀도 죽지 않는다', () => {
    expect(loadAthlete(null)).toEqual(createAthlete());
    expect(saveAthlete(null, at(1))).toBe(false);
    const broken = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    };
    expect(loadAthlete(broken)).toEqual(createAthlete());
    expect(saveAthlete(broken, at(1))).toBe(false);
  });

  it('깨졌거나 모르는 버전이면 0 으로 돌아간다', () => {
    for (const raw of ['{{', 'null', '[]', '{"v":99,"strength":50}', '{"strength":50}', '3']) {
      const r = parseAthlete(raw);
      expect(r.invalid).toBe(true);
      expect(r.athlete).toEqual(createAthlete());
    }
  });

  it('숫자가 아니거나 범위 밖인 값은 고쳐서 쓴다', () => {
    const r = parseAthlete('{"v":1,"strength":150,"endurance":-5,"skill":"x"}');
    expect(r.invalid).toBe(false);
    expect(r.athlete).toEqual({ strength: 100, endurance: 0, skill: 0 });
    expect(sanitizeAthlete({ strength: NaN, endurance: Infinity, skill: 7 })).toEqual({
      strength: 0,
      endurance: 0,
      skill: 7,
    });
    expect(parseAthlete(serializeAthlete(at(20))).athlete).toEqual(at(20));
  });

  it('다른 저장 키를 건드리지 않는다', () => {
    const st = memStorage();
    st.setItem('wod-sim.wallet', '{"v":1}');
    st.setItem('wod-sim.trainingLog', '{"v":1,"entries":[]}');
    st.setItem('wod-sim.profile', '{"created":true}');
    const before = [...st.raw.entries()];
    saveAthlete(st, at(5));
    for (const [k, v] of before) expect(st.getItem(k)).toBe(v);
  });
});

describe('화면 문구', () => {
  it('능력치 줄과 성장 줄', () => {
    expect(athleteLine({ strength: 12.9, endurance: 8, skill: 5.2 })).toBe(
      '근력 12, 지구력 8, 숙련 5',
    );
    expect(growthLine({ strength: 2.46, endurance: 0.02, skill: 1.1 })).toBe(
      '성장 근력 +2.5, 숙련 +1.1',
    );
    expect(growthLine(createAthlete())).toBe('');
    expect(growthLine(null)).toBe('');
    expect(athleteLine(null)).toBe('근력 0, 지구력 0, 숙련 0');
  });

  it('소수 자릿수를 주면 반올림해서 그만큼 보여 준다(성장 줄과 같은 반올림)', () => {
    expect(athleteLine({ strength: 0.25, endurance: 0.2025, skill: 0.3 }, 1)).toBe(
      '근력 0.3, 지구력 0.2, 숙련 0.3',
    );
    expect(athleteLine({ strength: 12.9, endurance: 8, skill: 5.24 }, 1)).toBe(
      '근력 12.9, 지구력 8.0, 숙련 5.2',
    );
    expect(athleteLine(null, 1)).toBe('근력 0.0, 지구력 0.0, 숙련 0.0');
  });
});
