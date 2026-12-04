import { describe, expect, it } from 'vitest';
import {
  firstWodTip,
  modeHelpOf,
  modeLabelOf,
  practiceKeys,
  resultCtaText,
  resultKeyLines,
  resultScaleText,
  scaleLineOf,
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

describe('박스 안 안내: 시간 압축 배속', () => {
  it('실시간이면 압축 배속을 고르는 키를 알려 준다', () => {
    expect(scaleLineOf(1)).toBe('시간: 실시간 (T 로 압축 배속 바꾸기)');
    expect(scaleLineOf(1, 'pad')).toBe('시간: 실시간 (Start 도움말에서 압축 배속 바꾸기)');
  });

  it('압축 판이면 배속과 보상 배율을 보여 준다', () => {
    expect(scaleLineOf(5)).toBe('시간: 5배속 압축, 보상 ×0.25 (T 로 바꾸기)');
    expect(scaleLineOf(30)).toBe('시간: 30배속 압축, 보상 ×0.07 (T 로 바꾸기)');
    expect(scaleLineOf(10, 'pad')).toBe('시간: 10배속 압축, 보상 ×0.12 (Start 도움말에서 바꾸기)');
  });

  it('결과 화면은 압축 판일 때만 안내한다', () => {
    expect(resultScaleText(1)).toBeNull();
    expect(resultScaleText(10)).toBe('10배속 압축 판 기록입니다. 실시간 기록과 따로 쌓여요');
  });

  it('가운뎃점과 줄표가 없다', () => {
    const all = JSON.stringify([1, 5, 10, 30].flatMap((n) => [
      scaleLineOf(n), scaleLineOf(n, 'pad'), resultScaleText(n),
    ]));
    expect(all).not.toMatch(/[·—]/);
  });
});

// 첫 WOD(STEP 21-3): 운동마다 한 줄씩, 지금 하는 운동의 조작을 그 자리에서 알려 준다
describe('첫 WOD 조작 안내', () => {
  it('조작 A 는 운동마다 누르고 놓는 법을 말한다', () => {
    expect(firstWodTip('deadlift', 'A')).toMatch(/^데드리프트: 스페이스를 꾹/);
    expect(firstWodTip('burpee', 'A')).toContain('버피');
    expect(firstWodTip('burpee', 'A')).toContain('점프');
    expect(firstWodTip('rowing', 'A')).toContain('로잉');
  });

  it('조작 S 는 운동마다 몇 번 톡 누르는지 말한다', () => {
    expect(firstWodTip('deadlift', 'S')).toContain('톡');
    expect(firstWodTip('burpee', 'S')).toContain('세 번');
    expect(firstWodTip('rowing', 'S')).toContain('로잉');
  });

  it('패드는 시작 키 이름을 따라간다(스페이스 글자가 없다)', () => {
    for (const modeKey of ['A', 'S'])
      for (const ex of ['deadlift', 'burpee', 'rowing']) {
        const t = firstWodTip(ex, modeKey, 'pad');
        expect(t, `${modeKey} ${ex}`).toContain('A 를');
        expect(t).not.toContain('스페이스');
      }
  });

  it('안내가 없는 조작이나 운동이면 undefined 다(평소 도움말이 그대로 나온다)', () => {
    for (const modeKey of ['B', 'C', 'C2']) expect(firstWodTip('deadlift', modeKey)).toBeUndefined();
    expect(firstWodTip('squat', 'A')).toBeUndefined();
  });

  it('한 줄이고 가운뎃점과 줄표가 없다', () => {
    for (const modeKey of ['A', 'S'])
      for (const ex of ['deadlift', 'burpee', 'rowing']) {
        const t = firstWodTip(ex, modeKey);
        expect(t).not.toMatch(/[·—\n]/);
        expect(t.length).toBeLessThanOrEqual(70);
      }
  });

  it('S 의 평소 도움말도 여러 박을 말한다', () => {
    expect(modeHelpOf('S')).toContain('이어');
    expect(modeHelpOf('S', 'pad')).toContain('A 를 한 번');
  });
});
