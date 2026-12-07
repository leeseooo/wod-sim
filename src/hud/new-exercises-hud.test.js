// STEP 25 새 운동(스키에르그, 월볼, 스러스터)의 HUD 글. 기존 세 운동의 글은 model.test.js 가 그대로 지킨다.
import { describe, expect, it } from 'vitest';
import { createWod, startPractice, startWod, stepWod } from '../core/wod.js';
import { getWod } from '../data/wods.js';
import { limitsAt } from '../core/stamina.js';
import { exerciseTip } from './box-hint-model.js';
import { boardLinesOf, callText, EX_LABEL, hudModel, wodDesc } from './model.js';
import { narrowOf, noRepReasonOf } from './workout-ux-model.js';

const NEW = ['skierg', 'wallball', 'thruster'];

describe('새 운동 HUD: 이름과 화이트보드', () => {
  it('검증 WOD 의 설명과 화이트보드에 한국어 이름과 거리 단위가 나온다', () => {
    const def = getWod('mix2');
    expect(wodDesc(def)).toContain('월볼 6, 스러스터 5, 스키에르그 100m');
    expect(boardLinesOf(def)).toEqual([
      'TODAY WOD',
      '2 ROUNDS FOR TIME',
      '6  WALL BALL',
      '5  THRUSTER',
      '100 m  SKI',
    ]);
  });

  it('진행 이름표가 새 운동에도 있다', () => {
    expect(EX_LABEL).toMatchObject({ skierg: 'SKI', wallball: 'WALL BALL', thruster: 'THRUSTER' });
    expect(EX_LABEL).toMatchObject({ deadlift: 'DEADLIFT', burpee: 'BURPEE', rowing: 'ROW' });
  });

  it('스키에르그 외침은 거리로, 월볼은 숫자로 한다', () => {
    expect(callText({ kind: 'meter', ex: 'skierg', n: 50, target: 100 }).text).toBe('50m');
    expect(callText({ kind: 'rep', ex: 'wallball', n: 3, target: 6 }).text).toBe('3');
    expect(callText({ kind: 'noRep', ex: 'wallball', n: 3, target: 6 }).text).toBe('NO REP!');
  });
});

describe('새 운동 HUD: 안내와 까닭', () => {
  it('새 운동은 판이 돌거나 연습하는 동안 그 운동의 안내가 도움말 자리에 나온다', () => {
    for (const ex of NEW) {
      const w = createWod();
      startPractice(w, ex);
      const m = hudModel(w);
      expect(m.helpTip).toBe(true);
      expect(m.help).toBe(exerciseTip(ex, 'S'));
      expect(m.help.length).toBeGreaterThan(10);
    }
    const w = createWod({ wodId: 'mix2' });
    startWod(w);
    stepWod(w, false, 0.016);
    expect(hudModel(w).help).toBe(exerciseTip(w.ex, 'S'));
  });

  // STEP 25-1: 기존 세 운동도 같은 자리에 같은 모양의 안내가 나온다(의도된 변경. 전에는 새 운동만)
  it('기존 운동도 같은 모양의 안내가 나온다', () => {
    for (const ex of ['deadlift', 'burpee', 'rowing']) {
      const w = createWod();
      startPractice(w, ex);
      const m = hudModel(w);
      expect(m.helpTip).toBe(true);
      expect(m.help).toBe(exerciseTip(ex, 'S'));
    }
  });

  it('패드 표기에서는 키 이름이 버튼으로 바뀐다', () => {
    expect(exerciseTip('wallball', 'S', 'pad')).toContain('A 를');
    expect(exerciseTip('wallball', 'S', 'keyboard')).toContain('스페이스를');
  });

  it('노렙 까닭은 월볼과 스러스터에만 있다', () => {
    expect(noRepReasonOf('wallball')).toContain('표적');
    expect(noRepReasonOf('thruster')).toContain('머리 위');
    for (const ex of ['deadlift', 'burpee', 'rowing', 'skierg']) expect(noRepReasonOf(ex)).toBe('');
  });

  it('지치면 새 운동도 구간이 좁아진 까닭을 말한다', () => {
    const tired = limitsAt(1, 0.5);
    for (const ex of NEW) {
      const n = narrowOf(ex, tired, 0.5);
      expect(n).not.toBeNull();
      expect(n.text).toMatch(/좁음/);
    }
  });
});

describe('새 운동 HUD: 결과 카드', () => {
  it('새 운동 줄은 그 WOD 에 있거나 센 것이 있을 때만 보인다', () => {
    const plain = hudModel(createWod()).result.extra;
    for (const ex of NEW) expect(plain[ex].show).toBe(false);
    const mix = hudModel(createWod({ wodId: 'mix2' })).result.extra;
    for (const ex of NEW) expect(mix[ex].show).toBe(true);
    expect(mix.skierg.text).toBe('0 m (0 점)');
    expect(mix.wallball.text).toBe('0 회');
  });

  it('기존 결과 값은 그대로 있다', () => {
    const r = hudModel(createWod()).result;
    expect(r).toHaveProperty('deadlift');
    expect(r).toHaveProperty('burpee');
    expect(r).toHaveProperty('rowM');
    expect(r).toHaveProperty('rowPoints');
  });
});
