// STEP 25-1 HUD 글: 노렙이 이어질 때 쉬라는 안내, 바벨이 아닌 운동의 무게 자리 글.
import { describe, expect, it } from 'vitest';
import { NO_REP_REST } from '../core/norep-rest.js';
import { createWod, startPractice } from '../core/wod.js';
import { hudModel, noteReason } from './model.js';
import { exWeightText, noRepReasonOf, restAdviceOf } from './workout-ux-model.js';

const BAD = /[·—]/;

describe('노렙 까닭은 이어진 수에 따라 세진다', () => {
  it('한 번은 까닭과 고치는 법, 이어지면 쉬라고 말한다', () => {
    const once = noRepReasonOf('wallball', 1);
    expect(once).toContain('표적');
    expect(once).toContain('쉬어요');
    const again = noRepReasonOf('wallball', NO_REP_REST.streak);
    expect(again).toContain(`${NO_REP_REST.streak}번 연속`);
    expect(again).toContain(`${NO_REP_REST.sec}초 쉬면`);
    expect(noRepReasonOf('wallball', NO_REP_REST.streak + 3)).toContain(`${NO_REP_REST.streak + 3}번 연속`);
  });

  it('스러스터는 이어져도 자세 까닭을 그대로 말한다(쉬는 안내는 월볼만)', () => {
    expect(noRepReasonOf('thruster', 5)).toBe(noRepReasonOf('thruster', 1));
    expect(noRepReasonOf('thruster', 5)).toContain('머리 위');
  });

  it('노렙 글에는 가운뎃점과 줄표가 없다', () => {
    for (const ex of ['wallball', 'thruster']) {
      for (const n of [1, 2, 4]) expect(noRepReasonOf(ex, n)).not.toMatch(BAD);
    }
  });
});

describe('쉬는 안내(restAdviceOf)', () => {
  const tired = (over = {}) => ({ ex: 'wallball', noRepStreak: 2, noRepAt: 30, clock: { t: 30 }, ...over });

  it('노렙이 이어진 직후부터 남은 초를 올림해 센다', () => {
    expect(restAdviceOf(tired())).toEqual({
      left: NO_REP_REST.sec,
      text: `손을 떼고 쉬어요. 힘이 돌아오는 중 ${NO_REP_REST.sec}초`,
      tone: 'rest',
    });
    expect(restAdviceOf(tired({ clock: { t: 30.2 } })).left).toBe(NO_REP_REST.sec);
    expect(restAdviceOf(tired({ clock: { t: 31 } })).left).toBe(NO_REP_REST.sec - 1);
    expect(restAdviceOf(tired({ clock: { t: 30 + NO_REP_REST.sec - 0.5 } })).left).toBe(1);
  });

  it('쉬는 시간이 끝나거나 노렙이 하나뿐이면 없다', () => {
    expect(restAdviceOf(tired({ clock: { t: 30 + NO_REP_REST.sec } }))).toBeNull();
    expect(restAdviceOf(tired({ noRepStreak: 1 }))).toBeNull();
    expect(restAdviceOf(tired({ ex: 'thruster' }))).toBeNull();
  });
});

describe('hud model: 쉬는 안내가 조작 안내 자리에 나온다', () => {
  const wallballPractice = () => {
    const w = createWod();
    startPractice(w, 'wallball');
    return w;
  };

  it('노렙이 이어진 뒤 쉬는 동안은 조작 안내 대신 쉬라는 글이 나온다', () => {
    const w = wallballPractice();
    const before = hudModel(w).rhythm;
    expect(before.rest).toBeNull();
    w.noRepStreak = NO_REP_REST.streak;
    w.noRepAt = w.clock.t;
    const m = hudModel(w).rhythm;
    expect(m.rest).not.toBeNull();
    expect(m.state).not.toBe('act');
    expect(m.cue).toEqual({ text: m.rest.text, tone: 'rest' });
  });

  it('노렙이 하나뿐이면 평소 조작 안내 그대로다', () => {
    const w = wallballPractice();
    const plain = hudModel(w).rhythm.cue;
    w.noRepStreak = 1;
    w.noRepAt = w.clock.t;
    expect(hudModel(w).rhythm.rest).toBeNull();
    expect(hudModel(w).rhythm.cue).toEqual(plain);
  });

  it('쉬는 동안 막대가 다 차도 "밝은 구간에서 눌러요" 를 말하지 않는다', () => {
    const last = { kind: 'miss', side: 0, where: 'bar' };
    expect(noteReason('miss', last)).toContain('밝은 구간');
    expect(noteReason('miss', last, true)).toBe('');
    // 다른 판정 이유는 쉬는 중에도 그대로다
    expect(noteReason('early', { kind: 'early', side: -1, where: 'bar' }, true)).toContain('밝은 구간');
    expect(noteReason('miss', { kind: 'miss', side: 0, where: 'follow' }, true)).toBe('표시를 놓쳤어요');
  });
});

describe('바벨이 아닌 운동의 무게 자리 글(exWeightText)', () => {
  it('바벨 운동은 null 이라 바벨 무게를 그대로 보인다', () => {
    for (const sex of ['male', 'female']) {
      expect(exWeightText('deadlift', sex)).toBeNull();
      expect(exWeightText('thruster', sex)).toBeNull();
    }
  });

  it('월볼은 성별 공 무게, 나머지는 운동 종류를 말한다', () => {
    expect(exWeightText('wallball', 'male')).toBe('월볼 공 20 lb');
    expect(exWeightText('wallball', 'female')).toBe('월볼 공 14 lb');
    expect(exWeightText('wallball')).toBe('월볼 공 20 lb');
    for (const sex of ['male', 'female']) {
      expect(exWeightText('burpee', sex)).toBe('맨몸 운동');
      expect(exWeightText('rowing', sex)).toBe('로잉 기구');
      expect(exWeightText('skierg', sex)).toBe('스키에르그 기구');
    }
  });

  it('글에는 바벨이라는 말과 가운뎃점, 줄표가 없다', () => {
    for (const ex of ['burpee', 'rowing', 'skierg', 'wallball']) {
      expect(exWeightText(ex)).not.toMatch(/바벨|[·—]/);
    }
  });
});
