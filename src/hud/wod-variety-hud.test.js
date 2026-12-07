// STEP 26 화면 글: WOD 고르기 안내(난이도, 예상 시간, 목적, 쉬운 목표, 필요한 능력), 화이트보드,
// EMOM 라운드 표시와 쉬는 안내, 배속 한도 줄, 실제 시간 붙은 회복 안내, GOOD 과 NO REP 구분, Rx 와 Scaled 풀이.
import { describe, expect, it } from 'vitest';
import { createWod, startWod, stepWod } from '../core/wod.js';
import { WOD_IDS, WODS } from '../data/wods.js';
import { createBeatBot, DT } from '../sim/beat-bots.js';
import { boardLinesOf, callText, hudModel, objParticle, playTimeText, wodDesc, wodInfoOf } from './model.js';
import { emomRestOf, noRepReasonOf, realSecText } from './workout-ux-model.js';
import { scaleLineOf } from './box-hint-model.js';
import { helpSections } from './help-model.js';
import { GOAL_LEGEND } from './plates-model.js';

const NEW_WODS = ['tap12', 'combo45', 'switch2', 'emom3', 'heavy3', 'ladder3', 'fast975', 'all6'];

describe('예전 WOD 글은 그대로(STEP 26 회귀)', () => {
  it('시작 화면 설명과 화이트보드가 예전과 같다', () => {
    expect(wodDesc(WODS.amrap12)).toBe(
      '12분 AMRAP(시간 안에 최대한 많이): 데드리프트 10, 버피 10, 로잉 200m 를 한 라운드로 돈다',
    );
    expect(boardLinesOf(WODS.amrap12)).toEqual(['TODAY WOD', 'AMRAP 12:00', '10  DEADLIFT', '10  BURPEE', '200 m  ROW']);
    expect(wodDesc(WODS.fortime3)).toMatch(/^3라운드 포 타임\(빨리 끝내기, \d+분 제한\): /);
    expect(boardLinesOf(WODS.fortime3)[1]).toBe('3 ROUNDS FOR TIME');
  });

  it('난이도 이름이 있고 정식 판에는 원래 길이 줄이 없다', () => {
    const info = wodInfoOf(WODS.amrap12, 1);
    expect(info.head).toBe('정식 | 예상 12분 | 목적: 12분 도전');
    expect(info.tail).toBe('필요한 능력: 체력과 박자');
  });
});

describe('새 WOD 고르기 안내(STEP 26)', () => {
  it('8종 모두 난이도, 예상 시간, 목적, 쉬운 목표, 필요한 능력, 원래 길이를 보인다', () => {
    for (const id of NEW_WODS) {
      const info = wodInfoOf(WODS[id], 1);
      expect(['입문', '일반', '도전']).toContain(info.tier);
      expect(info.head).toContain(`예상 ${info.time}`);
      expect(info.head).toContain(`목적: ${WODS[id].purpose}`);
      expect(info.goal).toBe(WODS[id].goal);
      expect(info.tail).toContain(`필요한 능력: ${WODS[id].needs}`);
      expect(info.tail).toContain(`원래는 약 ${WODS[id].realMin}분짜리`);
      for (const t of [info.head, info.goal, info.tail, wodDesc(WODS[id])]) expect(t).not.toMatch(/[·—]/);
    }
  });

  it('예상 시간은 AMRAP 은 시간 제한, 그 밖에는 봇 실측 범위를 배속으로 나눈다', () => {
    expect(playTimeText(WODS.combo45, 1)).toBe('45초');
    expect(playTimeText(WODS.ladder3, 1)).toBe('3분');
    expect(playTimeText(WODS.tap12, 1)).toBe('약 39초~45초');
    expect(playTimeText(WODS.fast975, 1)).toBe('약 3분 54초~5분 8초');
    expect(playTimeText(WODS.tap12, 5)).toBe('약 8초~9초');
    expect(playTimeText(WODS.amrap12, 30)).toBe('24초');
  });

  it('EMOM 은 마지막 1분도 다 쉬고 끝나므로 예상 시간이 시간 제한 그대로다(STEP 26-1)', () => {
    expect(playTimeText(WODS.emom3, 1)).toBe('3분');
    expect(wodInfoOf(WODS.emom3, 1).head).toBe('일반 | 예상 3분 | 목적: 꾸준한 페이스 유지');
    expect(WODS.emom3.playSec).toEqual([180, 180]);
    expect(WODS.emom3.goal).toContain('3분');
  });

  it('설명은 라운드마다 다른 목표와 늘어나는 목표, EMOM 을 쉬운 말로 쓴다', () => {
    expect(wodDesc(WODS.heavy3)).toContain('데드리프트 5-4-3');
    expect(wodDesc(WODS.ladder3)).toBe(
      '3분 AMRAP(시간 안에 최대한 많이): 월볼 4, 버피 2 를 한 라운드로 돈다(라운드마다 월볼 2, 버피 2씩 늘어난다)',
    );
    expect(wodDesc(WODS.combo45)).toMatch(/^45초 AMRAP/);
    expect(wodDesc(WODS.tap12)).toContain('2분 제한');
    expect(wodDesc(WODS.switch2)).toContain('2분 30초 제한');
    expect(wodDesc(WODS.emom3)).toBe(
      '3분 EMOM(1분마다 정한 만큼 하고 남은 시간은 쉬기): 데드리프트 6, 버피 4 를 매분 시간 안에 끝낸다. 마지막 1분도 다 쉬고 3분에 끝난다',
    );
  });

  it('숫자 뒤 조사는 읽는 소리를 따른다(STEP 26-1, 「월볼 10 를」 고침)', () => {
    expect(wodDesc(WODS.combo45)).toBe('45초 AMRAP(시간 안에 최대한 많이): 월볼 10 을 한 라운드로 돈다');
    expect(wodDesc(WODS.tap12)).toContain('데드리프트 12 를');
    expect(wodDesc(WODS.all6)).toContain('스키에르그 150m 를');
    const cases = { '월볼 10': '을', '버피 4': '를', '데드리프트 12': '를', 데드리프트: '를', 로잉: '을', '200m': '를' };
    for (const [t, want] of Object.entries(cases)) expect(objParticle(t)).toBe(want);
    const digits = ['을', '을', '를', '을', '를', '를', '을', '을', '을', '를']; // 영 일 이 삼 사 오 육 칠 팔 구
    for (let d = 0; d < 10; d += 1) expect(objParticle(`버피 ${d}`)).toBe(digits[d]);
    for (const n of [20, 100, 1000]) expect(objParticle(String(n))).toBe('을'); // 이십, 백, 천
    // 16종 설명의 운동 목록 끝과 조사를 사람이 읽은 값으로 못 박는다(코드끼리 견주지 않는다)
    const want = {
      amrap12: '200m 를', intro5: '100m 를', fortime3: '100m 를', sprint8: '150m 를', fortime5: '100m 를',
      chipper: '400m 를', first1: '50m 를', mix2: '100m 를', tap12: '12 를', combo45: '10 을', switch2: '50m 를',
      emom3: '4 를', heavy3: '4-3-2 를', ladder3: '2 를', fast975: '9-7-5 를', all6: '150m 를',
    };
    expect(Object.keys(want).sort()).toEqual(Object.keys(WODS).sort());
    for (const id of Object.keys(WODS)) {
      const m = wodDesc(WODS[id]).match(/(\S+ (을|를)) /);
      expect(m, id).not.toBeNull();
      expect(m[1], id).toBe(want[id]);
    }
  });

  it('화이트보드는 EMOM 제목, 9-7-5 와 4+2 꼴, 여섯 운동은 두 개씩 한 줄', () => {
    expect(boardLinesOf(WODS.emom3).slice(0, 2)).toEqual(['TODAY WOD', 'EMOM 3 MIN']);
    expect(boardLinesOf(WODS.heavy3)[2]).toBe('5-4-3  DEADLIFT');
    expect(boardLinesOf(WODS.ladder3)[2]).toBe('4+2  WALL BALL');
    const all6 = boardLinesOf(WODS.all6);
    expect(all6).toHaveLength(5);
    expect(all6[2]).toBe('10  DEADLIFT   8  BURPEE');
    for (const id of WOD_IDS) expect(boardLinesOf(WODS[id]).length).toBeLessThanOrEqual(5);
  });
});

describe('배속 한도 줄(STEP 26)', () => {
  it('한도 안이면 예전 글 그대로', () => {
    expect(scaleLineOf(1)).toBe('시간: 실시간 (T 로 압축 배속 바꾸기)');
    expect(scaleLineOf(5, 'keyboard', 5)).toBe(scaleLineOf(5));
  });

  it('한도에 걸리면 실제로 도는 배속과 그 보상 배율을 말한다', () => {
    expect(scaleLineOf(30, 'keyboard', 5)).toBe('시간: 30배속을 골랐지만 이 WOD 는 5배속까지만 줄여요, 보상 ×0.25 (T 로 바꾸기)');
    expect(scaleLineOf(10, 'keyboard', 1)).toBe('시간: 10배속을 골랐지만 이 WOD 는 실시간으로 돌아요 (T 로 바꾸기)');
    const w = createWod({ wodId: 'tap12', timeScale: 30 });
    expect(hudModel(w).scaleLine).toContain('5배속까지만');
    expect(hudModel(createWod({ wodId: 'amrap12', timeScale: 30 })).scaleLine).toBe(scaleLineOf(30));
  });
});

describe('EMOM 화면(STEP 26)', () => {
  it('라운드 자리에 지금 몇 번째 1분인지 보인다', () => {
    const w = createWod({ wodId: 'emom3' });
    startWod(w);
    expect(hudModel(w).roundLabel).toBe('MIN 1 / 3');
    while (w.clock.t < 61) stepWod(w, false, DT);
    expect(hudModel(w).roundLabel).toBe('MIN 2 / 3');
  });

  it('구간을 끝내면 다음 1분까지 쉬라는 안내가 박자 안내 자리에 뜬다', () => {
    const w = createWod({ wodId: 'emom3' });
    startWod(w);
    const b = createBeatBot('exact', { seed: 1 });
    while (w.phase === 'run' && !w.emom.resting) stepWod(w, b.think(w), DT);
    while (w.trans) stepWod(w, false, DT);
    const r = hudModel(w).rhythm;
    expect(r.rest.tone).toBe('rest');
    expect(r.cue.text).toMatch(/^성공! 다음 1분이 올 때까지 쉬어요 \d+초$/);
  });

  it('마지막 1분을 끝내면 3분이 끝날 때까지 쉬라는 안내가 뜬다(STEP 26-1)', () => {
    const w = createWod({ wodId: 'emom3' });
    startWod(w);
    const b = createBeatBot('exact', { seed: 1 });
    while (w.phase === 'run' && !(w.emom.interval === 2 && w.emom.resting)) stepWod(w, b.think(w), DT);
    const m = hudModel(w);
    expect(m.roundLabel).toBe('MIN 3 / 3');
    expect(m.rhythm.rest.tone).toBe('rest');
    expect(m.rhythm.cue.text).toMatch(/^성공! 마지막 1분이 끝날 때까지 쉬어요 \d+초$/);
    expect(emomRestOf({ resting: true, left: 7.5, interval: 3, of: 3 }).text).toBe('성공! 마지막 1분이 끝날 때까지 쉬어요 8초');
    expect(emomRestOf({ resting: true, left: 7.5, interval: 2, of: 3 }).text).toBe('성공! 다음 1분이 올 때까지 쉬어요 8초');
  });

  it('쉬는 안내는 압축 판이면 실제로 기다리는 시간을 붙인다', () => {
    expect(emomRestOf({ resting: false, left: 10 })).toBeNull();
    expect(emomRestOf({ resting: true, left: 12.2 }).text).toBe('성공! 다음 1분이 올 때까지 쉬어요 13초');
    expect(emomRestOf({ resting: true, left: 20 }, 5).text).toBe('성공! 다음 1분이 올 때까지 쉬어요 20초(실제 약 4초)');
  });

  it('새 1분 외침은 성공이면 밝게, 미달이면 붉게', () => {
    expect(callText({ kind: 'emomOk', n: 2, target: 3 })).toEqual({ text: 'MIN 2', say: 'Minute 2. Go!', tone: 'last' });
    expect(callText({ kind: 'emomMiss', n: 3, target: 3 })).toMatchObject({ text: 'MIN 3', tone: 'bad' });
  });
});

describe('초보자 안내 후속(STEP 26)', () => {
  it('회복 안내는 실시간이면 예전 글 그대로, 압축 판이면 실제 시간을 붙인다', () => {
    expect(noRepReasonOf('wallball', 2)).toBe('노렙 2번 연속. 손을 떼고 20초 쉬면 힘이 돌아와요');
    expect(noRepReasonOf('wallball', 2, 5)).toBe('노렙 2번 연속. 손을 떼고 20초(실제 약 4초) 쉬면 힘이 돌아와요');
    expect(noRepReasonOf('wallball', 2, 30)).toBe('노렙 2번 연속. 손을 떼고 20초(실제 1초 안) 쉬면 힘이 돌아와요');
    expect(realSecText(20, 1)).toBe('');
    expect(realSecText(20, 10)).toBe('(실제 약 2초)');
  });

  it('NO REP 외침에는 「횟수 안 셈」 풀이가 붙어 박자 판정(GOOD)과 갈린다', () => {
    expect(callText({ kind: 'noRep', ex: 'wallball', n: 3 })).toMatchObject({ text: 'NO REP!', sub: '횟수 안 셈' });
    const rep = callText({ kind: 'rep', ex: 'deadlift', n: 3, target: 10 });
    expect(rep.sub).toBeUndefined();
  });

  it('도움말 낱말 뜻에 PERFECT, GOOD(박자)과 EMOM 이 있다', () => {
    const words = helpSections('keyboard').find((s) => s.id === 'words');
    const keys = words.rows.map((r) => r.keys);
    expect(keys).toContain('PERFECT, GOOD');
    expect(keys).toContain('EMOM');
    expect(words.rows.find((r) => r.keys === 'PERFECT, GOOD').text).toContain('박자');
  });

  it("Rx'd, Scaled, 추천 풀이가 칩 아래 글로 늘 보인다(패드에서도)", () => {
    expect(GOAL_LEGEND.split('\n')).toEqual([
      "Rx'd: 정식 무게(대회에서 정한 그대로)",
      'Scaled: 가볍게 줄인 무게',
      '추천: 지금 내 힘에 맞춘 무게',
    ]);
  });
});
