import { describe, expect, it } from 'vitest';
import {
  canOpenHelp,
  HELP_KEY_HINTS,
  HELP_SECTIONS,
  helpIntent,
  helpSections,
  shouldAutoOpenIntro,
} from './help-model.js';

describe('도움말 내용', () => {
  it('걷기, 박스 안, 운동 6가지, 낱말 뜻, 하루와 일주일 묶음이 있다', () => {
    // STEP 25-1: 운동 6가지와 낱말 뜻 묶음을 더했다(의도된 변경)
    expect(HELP_SECTIONS.map((s) => s.id)).toEqual(['walk', 'gym', 'moves', 'words', 'week']);
  });
  it('모든 줄에 키와 설명이 있다', () => {
    for (const s of HELP_SECTIONS) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.rows.length).toBeGreaterThan(0);
      for (const r of s.rows) {
        expect(r.keys.length).toBeGreaterThan(0);
        expect(r.text.length).toBeGreaterThan(0);
      }
    }
  });
  it('실제 조작 키를 빠짐없이 적는다', () => {
    const all = HELP_SECTIONS.flatMap((s) => s.rows.map((r) => r.keys)).join(' ');
    for (const k of ['Shift', 'E', 'N', 'T', 'Space', 'W', 'R', 'Esc', 'M', '1 2 3']) {
      expect(all).toContain(k);
    }
  });
  it('운동 6가지는 여섯 운동을 한 줄씩, 언제 1회가 되는지까지 말한다(STEP 25-1)', () => {
    const moves = HELP_SECTIONS.find((s) => s.id === 'moves');
    expect(moves.rows.map((r) => r.keys)).toEqual(['데드리프트', '버피', '로잉', '스키에르그', '월볼', '스러스터']);
    for (const r of moves.rows) expect(r.text).toMatch(/1회\.$|끝\.$/);
  });
  it('낱말 뜻은 AMRAP, 포 타임, Rx, Scaled, NO REP 를 쉬운 말로 푼다(STEP 25-1)', () => {
    const words = HELP_SECTIONS.find((s) => s.id === 'words');
    const keys = words.rows.map((r) => r.keys);
    for (const k of ['AMRAP', '포 타임', "Rx'd", 'Scaled', 'NO REP']) expect(keys).toContain(k);
    expect(words.rows.find((r) => r.keys === 'NO REP').text).toContain('쉬면');
  });
  it('운동 이름과 낱말은 패드 표기에서도 그대로다', () => {
    const pick = (mode) => helpSections(mode).filter((s) => s.id === 'moves' || s.id === 'words');
    expect(pick('pad')).toEqual(pick('keyboard'));
  });
  it('사람이 읽는 글에 가운뎃점과 줄표를 쓰지 않는다', () => {
    const text = JSON.stringify([HELP_SECTIONS, HELP_KEY_HINTS]);
    expect(text).not.toMatch(/[·—]/);
  });
});

describe('키 규칙', () => {
  it('H, Esc, Enter 는 닫는다', () => {
    for (const c of ['KeyH', 'Escape', 'Enter']) expect(helpIntent(c)).toBe('close');
  });
  it('1 은 소리, 2 는 움직임 줄이기', () => {
    expect(helpIntent('Digit1')).toBe('sound');
    expect(helpIntent('Digit2')).toBe('motion');
  });
  it('3 은 안내 글자, 4 는 패드, 5 는 스틱 데드존', () => {
    expect(helpIntent('Digit3')).toBe('hint');
    expect(helpIntent('Digit4')).toBe('pad');
    expect(helpIntent('Digit5')).toBe('deadzone');
    expect(helpIntent('Numpad5')).toBe('deadzone');
  });
  it('6 은 패드 진동(STEP 24)', () => {
    expect(helpIntent('Digit6')).toBe('rumble');
    expect(helpIntent('Numpad6')).toBe('rumble');
  });
  it('다른 키는 아무 뜻이 없다', () => {
    for (const c of ['Space', 'KeyW', 'Digit7', 'ArrowUp']) expect(helpIntent(c)).toBeNull();
  });
});

describe('열 수 있는 때', () => {
  const base = { phase: 'ready', busy: false, otherOpen: false, helpOpen: false };
  it('평소에는 연다', () => {
    expect(canOpenHelp(base)).toBe(true);
    expect(canOpenHelp({ ...base, phase: 'done' })).toBe(true);
  });
  it('판이 도는 중, 장면 전환 중, 다른 창, 이미 열림이면 안 된다', () => {
    expect(canOpenHelp({ ...base, phase: 'run' })).toBe(false);
    expect(canOpenHelp({ ...base, busy: true })).toBe(false);
    expect(canOpenHelp({ ...base, otherOpen: true })).toBe(false);
    expect(canOpenHelp({ ...base, helpOpen: true })).toBe(false);
  });
});

describe('첫 방문 안내', () => {
  it('처음 온 사람이 아직 안 봤을 때만', () => {
    expect(shouldAutoOpenIntro({ wasNewPlayer: true, introSeen: false })).toBe(true);
    expect(shouldAutoOpenIntro({ wasNewPlayer: true, introSeen: true })).toBe(false);
    expect(shouldAutoOpenIntro({ wasNewPlayer: false, introSeen: false })).toBe(false);
  });
});

describe('시간 압축 줄(STEP 21-2)', () => {
  const gymRow = (mode) =>
    helpSections(mode)
      .find((s) => s.id === 'gym')
      .rows.find((r) => r.text.includes('시간 압축'));

  it('박스 안 운동에 배속 바꾸기 줄이 있고 키보드는 T 다', () => {
    expect(gymRow('keyboard').keys).toBe('T');
    expect(gymRow('keyboard').text).toContain('실시간');
  });

  it('패드 표기에서는 Y 버튼으로 적는다(STEP 23 에 패드 버튼이 생겼다)', () => {
    expect(gymRow('pad').keys).toBe('Y');
  });
});
