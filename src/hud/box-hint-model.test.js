import { describe, expect, it } from 'vitest';
import {
  exerciseTip,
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
  it('조작 이름과 설명(S 하나만 남았다)', () => {
    expect(modeLabelOf('S')).toBe(MODE_LABEL.S);
    expect(modeLabelOf('S')).toBe('조작  스페이스를 박자에 맞춰 누르기');
    expect(modeHelpOf('S')).toBe(MODE_HELP.S);
  });
  it('없어진 조작 A, B, C, C2 는 이름도 설명도 없다', () => {
    for (const k of ['A', 'B', 'C', 'C2']) {
      expect(modeLabelOf(k), k).toBeUndefined();
      expect(modeHelpOf(k), k).toBeUndefined();
    }
  });
  it('시작과 결과 화면 줄(조작 바꾸기 줄이 없다)', () => {
    // STEP 27: 맨 위에 WOD 목록 줄을 더했다(의도된 변경)
    expect(startKeyLines()).toEqual([
      '↑ ↓: WOD 목록에서 고르기',
      'W: WOD 바꾸기',
      'R: 처음부터 다시',
      'Esc: 박스에서 나가기',
    ]);
    expect(startCtaText()).toBe('스페이스를 눌러 시작');
    expect(resultCtaText()).toBe('R 로 다시 하기');
    expect(resultKeyLines()).toEqual(['Esc: 박스에서 나가기']);
    expect(practiceKeys()).toEqual(['1', '2', '3', '8', '9', '0']);
    expect(sideNoteText()).toBe('WOD 도중에는 못 바꿔요. R 로 처음부터. M 으로 외침 소리 끄기.');
  });
});

describe('박스 안 안내: 패드 표기', () => {
  it('버튼 이름으로 바뀐다', () => {
    expect(modeLabelOf('S')).toBe('조작  스페이스를 박자에 맞춰 누르기');
    expect(modeLabelOf('S', 'pad')).toBe('조작  A 를 박자에 맞춰 누르기');
    expect(modeHelpOf('S')).toContain('스페이스를 한 번');
    expect(modeHelpOf('S', 'pad')).toContain('A 를 한 번');
    expect(startKeyLines('pad')).toEqual([
      '십자키 ↑ ↓: WOD 목록에서 고르기',
      'Back: WOD 바꾸기',
      'X: 처음부터 다시',
      'B: 박스에서 나가기',
    ]);
    expect(startCtaText('pad')).toBe('A 를 눌러 시작');
    expect(resultCtaText('pad')).toBe('X 로 다시 하기');
    // 새 운동(8 9 0)은 짝 운동 버튼을 두 번 누른다(STEP 25-1). 전에는 키보드 글자 그대로라 패드로 못 골랐다
    expect(practiceKeys('pad')).toEqual(['LB', 'RB', 'LT', 'LT 두 번', 'RB 두 번', 'LB 두 번']);
    expect(sideNoteText('pad')).toBe(
      'WOD 도중에는 못 바꿔요. X 로 처음부터. R3 로 외침 소리 끄기.',
    );
  });
  it('사람이 읽는 글에 가운뎃점과 줄표가 없다', () => {
    const all = JSON.stringify([
      modeLabelOf('S', 'pad'),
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
    expect(scaleLineOf(1, 'pad')).toBe('시간: 실시간 (Y 로 압축 배속 바꾸기)');
  });

  it('압축 판이면 배속과 보상 배율을 보여 준다', () => {
    expect(scaleLineOf(5)).toBe('시간: 5배속 압축, 보상 ×0.25 (T 로 바꾸기)');
    expect(scaleLineOf(30)).toBe('시간: 30배속 압축, 보상 ×0.07 (T 로 바꾸기)');
    expect(scaleLineOf(10, 'pad')).toBe('시간: 10배속 압축, 보상 ×0.12 (Y 로 바꾸기)');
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

// 운동마다 한 줄 안내(STEP 21-3 첫 WOD, 25 새 운동, 25-1 여섯 운동 모두): 지금 하는 운동의 조작을 그 자리에서 알려 준다
const SIX = ['deadlift', 'burpee', 'rowing', 'skierg', 'wallball', 'thruster'];
const NAME = { deadlift: '데드리프트', burpee: '버피', rowing: '로잉', skierg: '스키에르그', wallball: '월볼', thruster: '스러스터' };
describe('운동 한 줄 안내', () => {
  it('여섯 운동 모두 이름, 동작, 누르는 때, 1회(끝)의 뜻을 말한다', () => {
    for (const ex of SIX) {
      const t = exerciseTip(ex, 'S');
      expect(t.startsWith(`${NAME[ex]}: `), ex).toBe(true);
      expect(t, ex).toContain('톡');
      expect(t, ex).toMatch(/1회\.$|끝\.$/);
    }
    expect(exerciseTip('burpee', 'S')).toContain('세 번');
    expect(exerciseTip('wallball', 'S')).toContain('표적');
    expect(exerciseTip('thruster', 'S')).toContain('머리 위');
    expect(exerciseTip('rowing', 'S')).toContain('거리(m)');
    expect(exerciseTip('skierg', 'S')).toContain('거리(m)');
  });

  it('패드는 시작 키 이름을 따라간다(스페이스 글자가 없다)', () => {
    for (const ex of SIX) {
      const t = exerciseTip(ex, 'S', 'pad');
      expect(t, ex).toContain('A 를');
      expect(t).not.toContain('스페이스');
      expect(exerciseTip(ex, 'S', 'keyboard'), ex).toContain('스페이스를');
    }
  });

  it('안내가 없는 조작이나 운동이면 undefined 다(평소 도움말이 그대로 나온다)', () => {
    for (const modeKey of ['A', 'B', 'C', 'C2']) expect(exerciseTip('deadlift', modeKey)).toBeUndefined();
    expect(exerciseTip('squat', 'S')).toBeUndefined();
  });

  it('한 줄이고 가운뎃점과 줄표가 없고 짧다', () => {
    for (const ex of SIX) {
      for (const mode of ['keyboard', 'pad']) {
        const t = exerciseTip(ex, 'S', mode);
        expect(t).not.toMatch(/[·—\n]/);
        expect(t.length, `${ex} ${mode}`).toBeLessThanOrEqual(80);
      }
    }
  });

  it('S 의 평소 도움말도 여러 박을 말한다', () => {
    expect(modeHelpOf('S')).toContain('이어');
    expect(modeHelpOf('S', 'pad')).toContain('A 를 한 번');
  });
});
