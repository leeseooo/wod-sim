import { describe, expect, it } from 'vitest';
import { createDeadlift } from './deadlift.js';
import { createBurpee } from './burpee.js';
import { createRowing } from './rowing.js';
import { actionOver, readyUnit, shapeLimits, TUNE } from './rhythm.js';
import { createStamina, limits } from './stamina.js';

// 이 모듈은 조작 S(core/beat.js)가 쓰는 동작 판단 도우미만 남았다(STEP 21-4).
// 막대와 판정을 돌리던 createRhythm, stepRhythm, judgePress 는 조작 B 와 함께 없어졌다.

const FRESH = limits(createStamina());

describe('rhythm: 도우미', () => {
  it('shapeLimits 는 속도를 q 배, 최소 시간을 1/q 배로 한다', () => {
    const out = shapeLimits(FRESH, 'lift', 0.8);
    expect(out.speedMul).toBeCloseTo(FRESH.speedMul * 0.8, 6);
    expect(out.minTimeMul).toBeCloseTo(FRESH.minTimeMul / 0.8, 6);
    expect(shapeLimits(FRESH, 'stroke', 0.5).force.lower).toBeCloseTo(FRESH.force.lower * 0.5, 6);
    expect(shapeLimits(FRESH, 'lift', 0.5).force).toBe(FRESH.force);
  });

  it('readyUnit 은 코어가 받을 수 있는 상태에서만 단위를 낸다', () => {
    expect(readyUnit('deadlift', createDeadlift({ loadRel: 0.5 }))).toBe('lift');
    expect(readyUnit('burpee', createBurpee())).toBe('down');
    expect(readyUnit('rowing', createRowing({ targetM: 200 }))).toBe('stroke');
    expect(readyUnit('burpee', { ...createBurpee(), phase: 'chest' })).toBeNull();
  });

  it('로잉은 회복이 readyPos 까지 돌아와야 다음 스트로크를 받는다', () => {
    const c = { ...createRowing({ targetM: 200 }), phase: 'recovery' };
    expect(readyUnit('rowing', { ...c, pos: TUNE.readyPos + 0.1 })).toBeNull();
    expect(readyUnit('rowing', { ...c, pos: TUNE.readyPos })).toBe('stroke');
  });

  it('모르는 운동이면 단위가 없다', () => {
    expect(readyUnit('squat', {})).toBeNull();
  });
});

describe('rhythm: actionOver(동작을 끝낼 때)', () => {
  it('데드리프트는 내려오기 시작하면 끝이다', () => {
    const r = { unit: 'lift', weak: false, seen: false };
    expect(actionOver(r, 'deadlift', { phase: 'lift' })).toBe(false);
    expect(actionOver(r, 'deadlift', { phase: 'lower' })).toBe(true);
  });

  it('약한 데드리프트는 락아웃에 닿자마자 놓아 noRep 이 나게 한다', () => {
    const strong = { unit: 'lift', weak: false, seen: false };
    const weak = { unit: 'lift', weak: true, seen: false };
    expect(actionOver(strong, 'deadlift', { phase: 'lockout' })).toBe(false);
    expect(actionOver(weak, 'deadlift', { phase: 'lockout' })).toBe(true);
  });

  it('버피 내리기는 가슴이 닿는 데까지 가야 끝이고, 약하면 weakAt 에서 놓는다', () => {
    const strong = { unit: 'down', weak: false, seen: false };
    const weak = { unit: 'down', weak: true, seen: false };
    const halfway = { phase: 'chest', progress: TUNE.weakAt };
    expect(actionOver(strong, 'burpee', halfway)).toBe(false);
    expect(actionOver(weak, 'burpee', halfway)).toBe(true);
    expect(actionOver(strong, 'burpee', { phase: 'chest', progress: 1 })).toBe(true);
  });

  it('로잉은 당기는 중에는 쥐고, 약하면 weakAt 에서 놓는다', () => {
    const strong = { unit: 'stroke', weak: false, seen: false };
    const weak = { unit: 'stroke', weak: true, seen: false };
    const drive = { phase: 'drive', pos: TUNE.weakAt };
    expect(actionOver(strong, 'rowing', drive)).toBe(false);
    expect(actionOver(weak, 'rowing', drive)).toBe(true);
    expect(actionOver(strong, 'rowing', { phase: 'recovery', pos: 0.9 })).toBe(true);
  });
});
