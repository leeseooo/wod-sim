import { describe, expect, it } from 'vitest';
import { createWod, setWodMode, startPractice, startWod } from '../core/wod.js';
import { TUNE as STAMINA } from '../core/stamina.js';
import { COACH, COACH_TEXT, VIGNETTE_MAX, a1View, coachOf, vignetteOf } from './a1.js';

function a1Wod(ratio = 1, { depleted = false, level = 1 } = {}) {
  const w = createWod({ mode: 'A1' });
  startWod(w);
  w.st.W = STAMINA.wMax * ratio;
  w.st.depleted = depleted;
  w.a1.level = level;
  return w;
}

describe('A-1 비네트', () => {
  it('체력이 절반 이상이면 없고, 낮아질수록 짙어지며, 바닥이면 최대다', () => {
    expect(vignetteOf(1, false)).toBe(0);
    expect(vignetteOf(0.5, false)).toBe(0);
    const mid = vignetteOf(0.25, false);
    expect(mid).toBeGreaterThan(0);
    expect(vignetteOf(0.1, false)).toBeGreaterThan(mid);
    expect(vignetteOf(0, false)).toBeCloseTo(VIGNETTE_MAX, 5);
    expect(vignetteOf(0.8, true)).toBe(VIGNETTE_MAX);
  });

  it('약하다(불투명도 최대 0.6 이하)', () => {
    expect(VIGNETTE_MAX).toBeLessThanOrEqual(0.6);
  });
});

describe('A-1 코치 문구', () => {
  it('바닥나면 천천히, 체력이 낮고 강도가 높으면 숨 고르자, 여유가 있으면 페이스 올려', () => {
    expect(coachOf({ ratio: 0, level: 0, depleted: true })).toBe('depleted');
    expect(coachOf({ ratio: 0.2, level: 2, depleted: false })).toBe('breathe');
    expect(coachOf({ ratio: 0.9, level: 1, depleted: false })).toBe('raise');
    expect(coachOf({ ratio: 0.5, level: 1, depleted: false })).toBeNull();
  });

  it('이미 편하게면 숨 고르자를 말하지 않고, 이미 전력이면 올리라고 하지 않는다', () => {
    expect(coachOf({ ratio: 0.2, level: 0, depleted: false })).toBeNull();
    expect(coachOf({ ratio: 0.95, level: 2, depleted: false })).toBeNull();
  });

  it('문턱 근처에서는 깜빡이지 않는다(켜는 문턱과 끄는 문턱이 다르다)', () => {
    const mid = (COACH.lowOn + COACH.lowOff) / 2;
    expect(coachOf({ ratio: mid, level: 2, depleted: false }, null)).toBeNull();
    expect(coachOf({ ratio: mid, level: 2, depleted: false }, 'breathe')).toBe('breathe');
    const hi = (COACH.highOn + COACH.highOff) / 2;
    expect(coachOf({ ratio: hi, level: 1, depleted: false }, null)).toBeNull();
    expect(coachOf({ ratio: hi, level: 1, depleted: false }, 'raise')).toBe('raise');
  });

  it('문구는 한국어이고 가운뎃점과 줄표가 없다', () => {
    for (const t of Object.values(COACH_TEXT)) {
      expect(t).toMatch(/[가-힣]/);
      expect(t).not.toMatch(/[·—]/);
    }
  });
});

describe('A-1 화면 값', () => {
  it('A1 모드의 플레이 중에만 보인다', () => {
    expect(a1View(a1Wod()).visible).toBe(true);
    const a = createWod();
    startWod(a);
    expect(a1View(a).visible).toBe(false);
    const ready = createWod({ mode: 'A1' });
    expect(ready.phase).not.toBe('run');
    expect(a1View(ready).visible).toBe(false);
  });

  it('연습에서는 다이얼만 보이고 코치와 비네트는 없다', () => {
    const w = createWod({ mode: 'A1' });
    startPractice(w, 'deadlift');
    const v = a1View(w);
    expect(v.visible).toBe(true);
    expect(v.coach).toBeNull();
    expect(v.vignette).toBe(0);
  });

  it('현재 단계와 세 칸 이름을 준다', () => {
    const v = a1View(a1Wod(1, { level: 2 }));
    expect(v.level).toBe(2);
    expect(v.labels).toEqual(['편하게', '밀어붙이기', '전력']);
  });

  it('체력이 낮으면 코치와 비네트가 나온다', () => {
    const v = a1View(a1Wod(0.2, { level: 2 }));
    expect(v.coach).toBe('breathe');
    expect(v.coachText).toBe(COACH_TEXT.breathe);
    expect(v.vignette).toBeGreaterThan(0);
  });

  it('바닥나면 비네트가 최대이고 천천히 문구가 나온다', () => {
    const v = a1View(a1Wod(0, { depleted: true, level: 0 }));
    expect(v.depleted).toBe(true);
    expect(v.vignette).toBe(VIGNETTE_MAX);
    expect(v.coachText).toBe(COACH_TEXT.depleted);
  });

  it('조작을 바꾸면 사라진다', () => {
    const w = a1Wod();
    setWodMode(w, 'A');
    expect(a1View(w).visible).toBe(false);
  });
});
