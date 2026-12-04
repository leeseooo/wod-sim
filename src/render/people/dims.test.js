import { describe, expect, it } from 'vitest';
import { PEOPLE } from '../../data/people.js';
import { BASE_POSTURE, clamp01, lerp, poseDims, smooth01 } from './dims.js';

const spec = (id) => PEOPLE.find((p) => p.id === id);

describe('치수 추정', () => {
  it('키를 그대로 받는다', () => {
    for (const p of PEOPLE) expect(poseDims(p).H).toBe(p.height);
  });

  it('키가 클수록 다리가 길다', () => {
    const tall = poseDims(spec('seungwoo'));
    const small = poseDims(spec('jeonga'));
    expect(tall.legLen).toBeGreaterThan(small.legLen);
    expect(tall.hipY).toBeGreaterThan(small.hipY);
  });

  it('다리 길이는 허벅지와 종아리의 합이고 모두 양수다', () => {
    for (const p of PEOPLE) {
      const d = poseDims(p);
      expect(d.thigh + d.shin).toBeCloseTo(d.legLen, 8);
      expect(d.hipY - d.ankleY).toBeCloseTo(d.legLen, 8);
      for (const v of [d.thigh, d.shin, d.ballLen, d.ballDrop]) expect(v).toBeGreaterThan(0);
    }
  });

  it('체형 값이 빠지면 기본값으로 채운다', () => {
    const d = poseDims({ height: 1.7 });
    expect(d.posture).toEqual(BASE_POSTURE);
    const e = poseDims({ height: 1.7, posture: { lean: 5 } });
    expect(e.posture.lean).toBe(5);
    expect(e.posture.armOut).toBe(BASE_POSTURE.armOut);
  });

  it('같은 값에서는 늘 같은 치수가 나온다', () => {
    expect(poseDims(spec('sanghyun'))).toEqual(poseDims(spec('sanghyun')));
  });
});

describe('보간 도우미', () => {
  it('clamp01 은 0과 1 사이로 자른다', () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(0.4)).toBe(0.4);
    expect(clamp01(3)).toBe(1);
  });

  it('lerp 는 양 끝과 가운데를 낸다', () => {
    expect(lerp(2, 6, 0)).toBe(2);
    expect(lerp(2, 6, 1)).toBe(6);
    expect(lerp(2, 6, 0.5)).toBe(4);
  });

  it('smooth01 은 양 끝이 0과 1이고 늘기만 한다', () => {
    expect(smooth01(0)).toBe(0);
    expect(smooth01(1)).toBe(1);
    let prev = 0;
    for (let i = 1; i <= 20; i++) {
      const v = smooth01(i / 20);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
});
