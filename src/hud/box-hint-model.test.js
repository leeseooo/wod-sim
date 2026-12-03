import { describe, expect, it } from 'vitest';
import {
  modeHelpOf,
  modeLabelOf,
  practiceKeys,
  resultCtaText,
  resultKeyLines,
  sideNoteText,
  startCtaText,
  startKeyLines,
} from './box-hint-model.js';
import { MODE_HELP, MODE_LABEL } from './model.js';

// 키보드 표기는 index.html 과 model.js 에 있던 옛 글자와 한 글자도 다르면 안 된다
describe('박스 안 안내: 키보드는 옛 글자 그대로', () => {
  it('조작 후보 이름과 설명', () => {
    for (const k of ['A', 'B', 'C', 'S']) expect(modeLabelOf(k)).toBe(MODE_LABEL[k]);
    expect(modeLabelOf('A')).toBe('후보 A  스페이스를 누르고 있기');
    expect(modeHelpOf('A')).toBe(MODE_HELP.A);
    expect(modeHelpOf('B')).toBe(MODE_HELP.B);
    expect(modeHelpOf('S')).toBe(MODE_HELP.S);
  });
  it('시작과 결과 화면 줄', () => {
    expect(startKeyLines()).toEqual([
      'Tab: 조작 후보 A, C2, S 바꾸기',
      'W: WOD 바꾸기',
      'R: 처음부터 다시',
      'Esc: 박스에서 나가기',
    ]);
    expect(startCtaText()).toBe('스페이스를 눌러 시작');
    expect(resultCtaText()).toBe('R 로 다시 하기');
    expect(resultKeyLines()).toEqual([
      'Tab 으로 조작 후보를 바꾼 뒤 다시 해 본다',
      'Esc: 박스에서 나가기',
    ]);
    expect(practiceKeys()).toEqual(['1', '2', '3']);
    expect(sideNoteText()).toBe('WOD 도중에는 못 바꿔요. R 로 처음부터. M 으로 외침 소리 끄기.');
  });
});

describe('박스 안 안내: 패드 표기', () => {
  it('버튼 이름으로 바뀐다', () => {
    expect(modeLabelOf('A', 'pad')).toBe('후보 A  A 를 누르고 있기');
    expect(modeLabelOf('C', 'pad')).toBe('후보 C  왼쪽 스틱 커맨드');
    expect(modeLabelOf('C2')).toBe('후보 C2  방향키 쥐고 갈아 누르기');
    expect(modeLabelOf('C2', 'pad')).toBe('후보 C2  왼쪽 스틱 쥐고 갈아 누르기');
    expect(modeHelpOf('C2', 'pad')).toContain('왼쪽 스틱');
    expect(modeHelpOf('C2')).toContain('쥐고');
    expect(modeHelpOf('B', 'pad')).toContain('A 를 한 번 누른다');
    expect(modeLabelOf('S')).toBe('후보 S  스페이스를 박자에 맞춰 누르기');
    expect(modeLabelOf('S', 'pad')).toBe('후보 S  A 를 박자에 맞춰 누르기');
    expect(modeHelpOf('S')).toContain('스페이스를 한 번');
    expect(modeHelpOf('S', 'pad')).toContain('A 를 한 번');
    expect(startKeyLines('pad')).toEqual([
      'Y: 조작 후보 A, C2, S 바꾸기',
      'Back: WOD 바꾸기',
      'X: 처음부터 다시',
      'B: 박스에서 나가기',
    ]);
    expect(startCtaText('pad')).toBe('A 를 눌러 시작');
    expect(resultCtaText('pad')).toBe('X 로 다시 하기');
    expect(practiceKeys('pad')).toEqual(['LB', 'RB', 'LT']);
    expect(sideNoteText('pad')).toBe(
      'WOD 도중에는 못 바꿔요. X 로 처음부터. R3 로 외침 소리 끄기.',
    );
  });
  it('사람이 읽는 글에 가운뎃점과 줄표가 없다', () => {
    const all = JSON.stringify([
      modeLabelOf('A', 'pad'),
      startKeyLines('pad'),
      resultKeyLines('pad'),
      sideNoteText('pad'),
    ]);
    expect(all).not.toMatch(/[·—]/);
  });
});
