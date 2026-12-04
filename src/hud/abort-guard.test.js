import { describe, expect, it } from 'vitest';
import { ABORT_CONFIRM_SEC, createAbortGuard } from './abort-guard.js';

describe('포기 확인', () => {
  it('한 번 누르면 확인을 기다리고 두 번째에 실행한다', () => {
    const g = createAbortGuard();
    expect(g.press('restart', 10)).toBe('arm');
    expect(g.pending(10.5)).toBe('restart');
    expect(g.press('restart', 11)).toBe('go');
    expect(g.pending(11)).toBeNull();
  });

  it('시간이 지나면 다시 한 번부터 센다', () => {
    const g = createAbortGuard();
    g.press('restart', 0);
    expect(g.pending(ABORT_CONFIRM_SEC + 0.1)).toBeNull();
    expect(g.press('restart', ABORT_CONFIRM_SEC + 0.2)).toBe('arm');
  });

  it('정해진 시간의 끝에서도 두 번째는 인정한다', () => {
    const g = createAbortGuard();
    g.press('restart', 5);
    expect(g.press('restart', 5 + ABORT_CONFIRM_SEC)).toBe('go');
  });

  it('다른 동작을 누르면 그 동작이 새로 확인을 기다린다', () => {
    const g = createAbortGuard();
    expect(g.press('restart', 0)).toBe('arm');
    expect(g.press('other', 0.5)).toBe('arm');
    expect(g.pending(0.6)).toBe('other');
    expect(g.press('restart', 0.7)).toBe('arm');
  });

  it('cancel 하면 기다리던 확인이 사라진다', () => {
    const g = createAbortGuard();
    g.press('restart', 0);
    g.cancel();
    expect(g.pending(0.1)).toBeNull();
    expect(g.press('restart', 0.2)).toBe('arm');
  });

  it('두 번 실행한 뒤에는 처음부터다(세 번째는 다시 한 번째)', () => {
    const g = createAbortGuard();
    g.press('restart', 0);
    g.press('restart', 0.5);
    expect(g.press('restart', 0.8)).toBe('arm');
  });
});
