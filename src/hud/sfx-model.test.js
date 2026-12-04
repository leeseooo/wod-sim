import { describe, expect, it } from 'vitest';
import { SFX_SCALE, sfxFor } from './sfx-model.js';

describe('sfx 모델: 판정과 콤보를 소리 값으로', () => {
  it('완벽과 좋음은 콤보가 쌓일수록 음이 올라간다', () => {
    const f = (c) => sfxFor('perfect', c).freq;
    expect(f(1)).toBeLessThan(f(2));
    expect(f(2)).toBeLessThan(f(5));
    expect(f(5)).toBeLessThan(f(SFX_SCALE.length));
  });

  it('콤보가 아무리 커도 음계 끝에서 멈춘다(귀가 아프지 않다)', () => {
    expect(sfxFor('perfect', 999).freq).toBe(sfxFor('perfect', SFX_SCALE.length).freq);
    expect(sfxFor('perfect', 999).freq).toBeLessThan(2400);
  });

  it('콤보 0 이나 음수도 첫 음으로 낸다', () => {
    expect(sfxFor('perfect', 0).freq).toBe(sfxFor('perfect', 1).freq);
    expect(sfxFor('good', -3).freq).toBe(sfxFor('good', 1).freq);
  });

  it('좋음은 완벽보다 작게 울린다', () => {
    expect(sfxFor('good', 3).gain).toBeLessThan(sfxFor('perfect', 3).gain);
  });

  it('늦음, 너무 빠름, 놓침은 낮고 작고 짧은 소리다(벌주는 소리가 아니다)', () => {
    const hit = sfxFor('perfect', 1);
    for (const kind of ['late', 'early', 'miss']) {
      const s = sfxFor(kind, 5);
      expect(s.freq).toBeLessThan(hit.freq);
      expect(s.gain).toBeLessThanOrEqual(0.1);
      expect(s.dur).toBeLessThanOrEqual(0.16);
    }
  });

  it('놓침은 음이 내려가는 소리고 나머지는 평평하다', () => {
    expect(sfxFor('miss', 0).slide).toBeLessThan(1);
    expect(sfxFor('perfect', 1).slide).toBe(1);
  });

  it('모르는 종류는 소리가 없다', () => {
    expect(sfxFor('locked', 1)).toBeNull();
    expect(sfxFor(undefined, 1)).toBeNull();
  });
});
