import { describe, expect, it } from 'vitest';
import { createStamina, limits, limitsAt } from '../core/stamina.js';
import { abortText, cueOf, narrowOf, pressName, reasonOf, staminaText } from './workout-ux-model.js';

const rhythm = (over = {}) => ({
  state: 'bar',
  fill: 0,
  showWin: true,
  winStart: 0.46,
  winEnd: 0.98,
  notes: [],
  ...over,
});

describe('다음 동작 안내(cueOf)', () => {
  it('막대가 구간에 닿기 전에는 기다리라고 한다', () => {
    expect(cueOf(rhythm({ fill: 0.2 }))).toEqual({ text: '밝은 구간까지 기다려요', tone: 'wait' });
  });

  it('구간 안에서는 지금 누르라고 한다(키보드는 스페이스, 패드는 A)', () => {
    expect(cueOf(rhythm({ fill: 0.7 }))).toEqual({ text: '지금 스페이스!', tone: 'go' });
    expect(cueOf(rhythm({ fill: 0.7 }), 'pad')).toEqual({ text: '지금 A!', tone: 'go' });
  });

  it('구간을 지나갔으면 얼른 누르라고 한다', () => {
    expect(cueOf(rhythm({ fill: 0.99 })).tone).toBe('late');
    expect(cueOf(rhythm({ fill: 0.99 })).text).toBe('스페이스를 눌러요');
    expect(cueOf(rhythm({ fill: 0.99 }), 'pad').text).toBe('A 를 눌러요');
  });

  it('일찍 눌러 멈춘 동안은 쉬라고 한다', () => {
    expect(cueOf(rhythm({ state: 'wait' }))).toEqual({ text: '너무 일렀어요. 잠깐 쉬어요', tone: 'rest' });
  });

  it('동작 중에는 다음 박의 순서를 알려 주고 창에 들어오면 지금이라고 한다', () => {
    const notes = [{ at: 0.5, kind: null }, { at: 0.9, kind: null }];
    const a = rhythm({ state: 'act', fill: 0.2, notes, winStart: 0.4, winEnd: 0.6 });
    expect(cueOf(a)).toEqual({ text: '표시가 오면 스페이스 (2/3)', tone: 'wait' });
    expect(cueOf({ ...a, fill: 0.5 })).toEqual({ text: '지금 스페이스! (2/3)', tone: 'go' });
    const second = { ...a, notes: [{ at: 0.5, kind: 'perfect' }, { at: 0.9, kind: null }] };
    expect(cueOf(second).text).toBe('표시가 오면 스페이스 (3/3)');
  });

  it('후속 박이 없거나 다 쳤으면 동작 중이라고만 한다', () => {
    expect(cueOf(rhythm({ state: 'act', notes: [] })).text).toBe('동작 중');
    expect(cueOf(rhythm({ state: 'act', notes: [{ at: 0.5, kind: 'good' }] })).text).toBe('동작 중');
  });

  it('쉬는 상태나 창이 없을 때는 말하지 않는다', () => {
    expect(cueOf(rhythm({ state: 'idle' })).tone).toBe('none');
    expect(cueOf(rhythm({ showWin: false })).tone).toBe('none');
    expect(cueOf(null).text).toBe('');
  });

  it('pressName 은 표기를 따른다', () => {
    expect(pressName()).toBe('스페이스');
    expect(pressName('pad')).toBe('A');
  });
});

describe('판정 이유(reasonOf)', () => {
  it('완벽은 이유가 없다', () => {
    expect(reasonOf({ kind: 'perfect', side: 0, where: 'bar' })).toBe('');
  });

  it('좋음은 어느 쪽으로 어긋났는지 말한다', () => {
    expect(reasonOf({ kind: 'good', side: -1, where: 'bar' })).toBe('조금 일렀어요');
    expect(reasonOf({ kind: 'good', side: 1, where: 'follow' })).toBe('조금 늦었어요');
    expect(reasonOf({ kind: 'good', side: 0, where: 'bar' })).toBe('');
  });

  it('첫 박과 후속 박은 다른 말로 이유를 댄다', () => {
    expect(reasonOf({ kind: 'early', side: -1, where: 'bar' })).toContain('밝은 구간');
    expect(reasonOf({ kind: 'early', side: -1, where: 'follow' })).toBe('표시보다 일렀어요');
    expect(reasonOf({ kind: 'miss', side: 1, where: 'bar' })).toContain('막대가 다 찼어요');
    expect(reasonOf({ kind: 'miss', side: 1, where: 'follow' })).toBe('표시를 놓쳤어요');
    expect(reasonOf({ kind: 'late', side: 1, where: 'bar' })).toContain('구간이 지난 뒤');
    expect(reasonOf({ kind: 'late', side: 1, where: 'follow' })).toContain('표시가 지난 뒤');
  });

  it('판정이 없으면 빈 글이다', () => {
    expect(reasonOf(null)).toBe('');
    expect(reasonOf({ kind: 'nope' })).toBe('');
  });
});

describe('구간이 좁아진 까닭(narrowOf)', () => {
  const FRESH = limits(createStamina());

  it('온전하고 가벼우면 말하지 않는다', () => {
    expect(narrowOf('deadlift', FRESH, 0)).toBeNull();
    expect(narrowOf('burpee', FRESH, 1)).toBeNull(); // 버피는 무게가 없다
  });

  it('무거우면 무게 탓이라고 한다', () => {
    const n = narrowOf('deadlift', FRESH, 1);
    expect(n.cause).toBe('weight');
    expect(n.text).toContain('무게');
    expect(n.pct).toBeGreaterThan(30);
  });

  it('지치면 피로 탓이라고 한다(버피, 로잉도)', () => {
    const tired = limitsAt(1, 1);
    for (const ex of ['burpee', 'rowing']) {
      const n = narrowOf(ex, tired, 0.5);
      expect(n.cause, ex).toBe('fatigue');
      expect(n.text).toContain('피로');
    }
  });

  it('둘 다면 무게와 피로를 같이 말한다', () => {
    const n = narrowOf('deadlift', limitsAt(0.8, 0.8), 0.9);
    expect(n.cause).toBe('both');
    expect(n.text).toContain('무게와 피로');
  });

  it('모르는 운동은 null 이다', () => {
    expect(narrowOf('squat', FRESH, 1)).toBeNull();
  });
});

describe('스태미나 글과 포기 확인 글', () => {
  it('비율과 말(여유, 지침, 한계)을 같이 쓰고 바닥나면 바닥만 쓴다', () => {
    expect(staminaText(0.96, 'ok', false)).toBe('96% 여유');
    expect(staminaText(0.3, 'low', false)).toBe('30% 지침');
    expect(staminaText(0.1, 'empty', false)).toBe('10% 한계');
    expect(staminaText(0, 'empty', true)).toBe('바닥');
  });

  it('포기 확인 글은 키를 표기대로 쓴다', () => {
    expect(abortText('restart')).toBe('R 한 번 더 누르면 이 판을 포기하고 처음부터 해요');
    expect(abortText('restart', 'pad')).toContain('X');
    // Esc 는 도는 중에 막혀 있다. 왜 안 되는지와 대신 할 일(R 두 번)을 말한다.
    expect(abortText('leave')).toBe('도는 중에는 나갈 수 없어요. R 두 번 누르면 이 판을 포기해요');
    expect(abortText('leave', 'pad')).toContain('X');
    expect(abortText('?')).toBe('');
  });
});
