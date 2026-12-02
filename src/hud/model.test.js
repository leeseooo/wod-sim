import { describe, expect, it } from 'vitest';
import { createWod, setWodMode } from '../core/wod.js';
import { MODE_LABEL, hudModel, noteText, staminaTone } from './model.js';

describe('hud model', () => {
  it('시작 상태: 12:00, ROUND 1, 체력 가득, 후보 A 에서는 리듬 막대가 없다', () => {
    const m = hudModel(createWod());
    expect(m.time).toBe('12:00');
    expect(m.round).toBe(1);
    expect(m.exLabel).toBe('DEADLIFT');
    expect(m.count).toBe('0 / 10');
    expect(m.stamina).toBe(1);
    expect(m.tone).toBe('ok');
    expect(m.showRhythm).toBe(false);
    expect(m.rhythm).toBeNull();
    expect(m.modeLabel).toBe(MODE_LABEL.A);
  });

  it('후보 B 에서만 리듬 막대 값이 있다', () => {
    const w = createWod();
    setWodMode(w, 'B');
    const m = hudModel(w);
    expect(m.showRhythm).toBe(true);
    expect(m.rhythm.state).toBe('idle');
    expect(m.modeLabel).toBe(MODE_LABEL.B);
  });

  it('체력 막대 색은 비율과 바닥 여부로 정한다', () => {
    expect(staminaTone(0.9, false)).toBe('ok');
    expect(staminaTone(0.3, false)).toBe('low');
    expect(staminaTone(0.1, false)).toBe('empty');
    expect(staminaTone(0.9, true)).toBe('empty');
  });

  it('결과 값은 라운드 + 점수와 운동별 횟수를 낸다', () => {
    const w = createWod();
    w.round = 2;
    w.roundPoints = 5;
    w.points = 85;
    w.reps.deadlift = 25;
    w.reps.burpee = 22;
    w.rowMeters = 430;
    const r = hudModel(w).result;
    expect(r).toMatchObject({
      points: 85,
      text: '2 + 5',
      deadlift: 25,
      burpee: 22,
      rowM: 430,
      rowPoints: 43,
    });
  });

  it('판정 글', () => {
    expect(noteText('perfect')).toBe('PERFECT');
    expect(noteText('nope')).toBe('');
  });
});
