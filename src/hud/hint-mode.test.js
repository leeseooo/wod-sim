import { afterEach, describe, expect, it } from 'vitest';
import { getHintDevice, getHintMode, onHintMode, setHintDevice, setHintPref } from './hint-mode.js';

afterEach(() => {
  setHintPref('auto');
  setHintDevice('keyboard');
});

describe('안내 표기 저장소', () => {
  it('처음은 키보드 표기', () => {
    expect(getHintMode()).toBe('keyboard');
    expect(getHintDevice()).toBe('keyboard');
  });
  it('자동이면 입력 장치를 따라 바뀐다', () => {
    setHintDevice('pad');
    expect(getHintMode()).toBe('pad');
    setHintDevice('keyboard');
    expect(getHintMode()).toBe('keyboard');
  });
  it('항상 키보드와 항상 패드는 장치와 상관없다', () => {
    setHintPref('pad');
    setHintDevice('keyboard');
    expect(getHintMode()).toBe('pad');
    setHintPref('keyboard');
    setHintDevice('pad');
    expect(getHintMode()).toBe('keyboard');
  });
  it('표기가 실제로 바뀔 때만 구독자를 부르고, 해제하면 안 부른다', () => {
    const seen = [];
    const off = onHintMode((m) => seen.push(m));
    setHintDevice('keyboard'); // 그대로
    setHintDevice('pad');
    setHintDevice('pad'); // 그대로
    setHintPref('keyboard');
    expect(seen).toEqual(['pad', 'keyboard']);
    off();
    setHintPref('pad');
    expect(seen).toEqual(['pad', 'keyboard']);
  });
  it('구독자가 던져도 다른 구독자는 불린다', () => {
    const seen = [];
    const a = onHintMode(() => {
      throw new Error('x');
    });
    const b = onHintMode((m) => seen.push(m));
    setHintDevice('pad');
    expect(seen).toEqual(['pad']);
    a();
    b();
  });
});
