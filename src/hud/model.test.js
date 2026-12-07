import { describe, expect, it } from 'vitest';
import { createWod, startPractice, startWod, stepWod } from '../core/wod.js';
import { FIRST_WOD_ID } from '../data/wods.js';
import { exerciseTip } from './box-hint-model.js';
import {
  MODE_LABEL,
  callText,
  formText,
  hudModel,
  comboText,
  noteReason,
  noteText,
  staminaTone,
} from './model.js';

describe('hud model', () => {
  it('시작 상태: 12:00, ROUND 1, 체력 가득, 박자 막대가 있다(조작은 S 하나)', () => {
    const m = hudModel(createWod());
    expect(m.time).toBe('12:00');
    expect(m.round).toBe(1);
    expect(m.exLabel).toBe('DEADLIFT');
    expect(m.count).toBe('0 / 10');
    expect(m.stamina).toBe(1);
    expect(m.tone).toBe('ok');
    expect(m.showRhythm).toBe(true);
    expect(m.rhythm.scheme).toBe('S');
    expect(m.modeLabel).toBe(MODE_LABEL.S);
    expect(m.cmd).toBeUndefined(); // 옛 조작 C 의 커맨드 칩 값은 없어졌다
  });

  it('체력 막대 색은 비율과 바닥 여부로 정한다', () => {
    expect(staminaTone(0.9, false)).toBe('ok');
    expect(staminaTone(0.3, false)).toBe('low');
    expect(staminaTone(0.1, false)).toBe('empty');
    expect(staminaTone(0.9, true)).toBe('empty');
  });

  it('결과 값은 라운드 + 점수와 운동별 횟수를 낸다', () => {
    const w = createWod();
    w.round = 2;
    w.roundPoints = 5;
    w.points = 85;
    w.reps.deadlift = 25;
    w.reps.burpee = 22;
    w.rowMeters = 430;
    const r = hudModel(w).result;
    expect(r).toMatchObject({
      points: 85,
      text: '2 + 5',
      deadlift: 25,
      burpee: 22,
      rowM: 430,
      rowPoints: 43,
    });
  });

  it('판정 글', () => {
    expect(noteText('perfect')).toBe('PERFECT');
    expect(noteText('nope')).toBe('');
  });
});

describe('callText', () => {
  it('렙은 숫자, 마지막 렙은 느낌표, 노렙은 NO REP!, 로잉은 거리로 외친다', () => {
    expect(callText({ kind: 'rep', ex: 'deadlift', n: 3 })).toMatchObject({
      text: '3',
      tone: 'rep',
    });
    expect(callText({ kind: 'last', ex: 'burpee', n: 10 })).toMatchObject({
      text: '10!',
      tone: 'last',
    });
    expect(callText({ kind: 'noRep', ex: 'deadlift', n: 4 })).toMatchObject({
      text: 'NO REP!',
      tone: 'bad',
    });
    expect(callText({ kind: 'meter', ex: 'rowing', n: 50 })).toMatchObject({ text: '50m' });
    expect(callText(null)).toBeNull();
  });
});


describe('hud model: 조작 S', () => {
  const dt = 1 / 60;
  function practiceS(ex = 'deadlift') {
    const w = createWod();
    startPractice(w, ex);
    return w;
  }
  function run(w, sec, raw = false) {
    for (let t = 0; t < sec - 1e-9; t += dt) stepWod(w, raw, dt);
  }

  it('조작 이름과 도움말이 있다', () => {
    const m = hudModel(createWod());
    expect(m.modeLabel).toBe(MODE_LABEL.S);
    expect(m.modeLabel).toContain('박자에 맞춰');
    expect(m.help).toContain('한 번');
  });

  it('세 운동 모두 같은 박자 막대를 쓴다', () => {
    for (const ex of ['deadlift', 'burpee', 'rowing']) {
      const w = practiceS(ex);
      run(w, 0.2);
      const m = hudModel(w);
      expect(m.showRhythm).toBe(true);
      expect(m.rhythm.scheme).toBe('S');
    }
  });

  it('막대가 차는 동안 좋음 구간 안에 완벽 구간이 들어 있다', () => {
    const w = practiceS();
    run(w, 0.3);
    const r = hudModel(w).rhythm;
    expect(r.state).toBe('bar');
    expect(r.fill).toBeGreaterThan(0);
    expect(r.winStart).toBeLessThan(r.perfectStart);
    expect(r.perfectEnd).toBeLessThan(r.winEnd);
  });

  it('일찍 누르면 막대가 멈추고 남은 시간 비율이 나온다', () => {
    const w = practiceS();
    run(w, 0.15);
    stepWod(w, true, dt); // 너무 일찍
    stepWod(w, false, dt);
    const r = hudModel(w).rhythm;
    expect(r.state).toBe('wait');
    expect(r.lockRatio).toBeGreaterThan(0);
    expect(r.lockRatio).toBeLessThanOrEqual(1);
    expect(r.fill).toBe(0);
  });

  // 막대가 0.72 에 닿는 순간 한 번 눌러 동작을 시작시킨다(STEP 21-3: 그 뒤로 후속 박이 놓인다)
  function startAction(w) {
    for (let i = 0; i < 400 && !(w.cmd.state === 'bar' && w.cmd.fill >= 0.72); i += 1) stepWod(w, false, dt);
    stepWod(w, true, dt);
    stepWod(w, false, dt);
    expect(w.cmd.state).toBe('act');
  }

  it('동작이 도는 동안 막대는 진행률을 채우고 다음 후속 박의 창을 보여 준다', () => {
    const w = practiceS();
    startAction(w);
    run(w, 0.1);
    const r = hudModel(w).rhythm;
    expect(r.state).toBe('act');
    expect(r.fill).toBeGreaterThan(0);
    expect(r.fill).toBeLessThan(1);
    expect(r.fill).toBeCloseTo(w.cmd.pos, 5);
    expect(r.showWin).toBe(true);
    expect(r.winStart).toBeLessThan(r.perfectStart);
    expect(r.perfectEnd).toBeLessThan(r.winEnd);
    expect(r.notes.length).toBeGreaterThanOrEqual(1);
    expect(r.notes.every((n) => n.at > 0 && n.at < 1)).toBe(true);
    expect(r.notes.some((n) => n.kind === null)).toBe(true); // 아직 안 친 박
  });

  it('후속 박을 치면 그 박이 판정 색으로 바뀌고 콤보가 올라간다', () => {
    const w = practiceS();
    startAction(w);
    const first = w.cmd.notes[0];
    for (let i = 0; i < 400 && w.cmd.pos < first.at; i += 1) stepWod(w, false, dt);
    stepWod(w, true, dt);
    stepWod(w, false, dt);
    const r = hudModel(w).rhythm;
    expect(r.notes[0].kind).toMatch(/perfect|good/);
    expect(r.combo).toBeGreaterThanOrEqual(2); // 첫 박과 이 박
  });


  it('막대를 기다리는 동안(bar)에는 박 표시가 없다', () => {
    const w = practiceS();
    run(w, 0.2);
    expect(hudModel(w).rhythm.notes).toEqual([]);
    expect(hudModel(w).rhythm.showWin).toBe(true); // 좋음 구간이 보인다
  });


  it('콤보 글자는 3 이상부터 나온다', () => {
    expect(comboText(0)).toBe('');
    expect(comboText(2)).toBe('');
    expect(comboText(3)).toBe('3 COMBO');
    expect(comboText(12)).toBe('12 COMBO');
  });

  it('판정 글: PERFECT, GOOD, 늦음, 너무 빠름, 놓침', () => {
    expect(noteText('perfect', 'S')).toBe('PERFECT');
    expect(noteText('good', 'S')).toBe('GOOD');
    expect(noteText('late', 'S')).toBe('늦음');
    expect(noteText('early', 'S')).toBe('너무 빠름');
    expect(noteText('miss', 'S')).toBe('놓침');
  });

  it('결과 줄: 기술 점수와 판정 개수를 한 줄로 낸다', () => {
    const w = createWod();
    w.cmd.stats = { perfect: 2, good: 1, bad: 1, miss: 0, wrong: 0, early: 5 };
    expect(hudModel(w).result.form).toBe('기술 73점  PERFECT 2  GOOD 1  BAD 1  MISS 0');
  });

  it('판정이 하나도 없으면 기술 점수는 -', () => {
    expect(formText({ perfect: 0, good: 0, bad: 0, miss: 0, wrong: 0, early: 0 })).toBe(
      '기술 -  PERFECT 0  GOOD 0  BAD 0  MISS 0',
    );
  });
});


describe('hud model: 시간 압축 배속', () => {
  it('실시간 판은 배속 표시가 없고 결과에도 안내가 없다', () => {
    const m = hudModel(createWod());
    expect(m.scale).toBe(1);
    expect(m.scaleChip).toBeNull();
    expect(m.scaleLine).toBe('시간: 실시간 (T 로 압축 배속 바꾸기)');
    expect(m.result.scaleText).toBeNull();
  });

  it('압축 판은 배속 칩과 시작 줄, 결과 안내를 만든다', () => {
    const m = hudModel(createWod({ timeScale: 10 }));
    expect(m.scale).toBe(10);
    expect(m.scaleChip).toBe('10배속');
    expect(m.scaleLine).toContain('10배속 압축');
    expect(m.result.scaleText).toContain('10배속 압축 판');
  });

  it('연습은 압축하지 않으니 배속 칩을 숨긴다', () => {
    const w = createWod({ timeScale: 10 });
    startPractice(w, 'deadlift');
    const m = hudModel(w);
    expect(m.scale).toBe(1);
    expect(m.scaleChip).toBeNull();
  });

  it('패드 표기는 Y 버튼으로 안내한다(STEP 23)', () => {
    expect(hudModel(createWod(), null, 'pad').scaleLine).toContain('Y 로');
  });

  it('시간은 게임 시간(압축 판도 12:00 에서 시작해 게임 시간으로 줄어든다)', () => {
    const w = createWod({ timeScale: 5 });
    expect(hudModel(w).time).toBe('12:00');
    w.phase = 'run';
    for (let i = 0; i < 630; i += 1) stepWod(w, false, 1 / 60); // 실제 10.5 초
    expect(hudModel(w).time).toBe('11:07'); // 게임 52.5 초가 지났다(경계값을 피해 7.5 초 남기고 센다)
  });
});

describe('hud model: 운동 한 줄 안내(STEP 21-3, 25-1)', () => {
  const runFirst = (wodId = FIRST_WOD_ID) => {
    const w = createWod({ wodId });
    w.phase = 'run';
    return w;
  };

  it('첫 WOD 가 도는 동안은 지금 운동의 안내가 도움말 자리에 나온다', () => {
    const m = hudModel(runFirst());
    expect(m.help).toBe(exerciseTip('deadlift', 'S'));
    expect(m.helpTip).toBe(true);
    const w = runFirst();
    w.ex = 'burpee';
    expect(hudModel(w).help).toBe(exerciseTip('burpee', 'S'));
  });

  it('시작 화면(ready)에서는 평소 도움말이다(안내 표시도 없다)', () => {
    const m = hudModel(createWod({ wodId: FIRST_WOD_ID }));
    expect(m.help).toBe(hudModel(createWod()).help);
    expect(m.helpTip).toBe(false);
  });

  // STEP 25-1: 첫 WOD 가 아니어도, 연습 중에도 여섯 운동 모두 안내가 나온다(의도된 변경. 전에는 첫 WOD 와 새 운동만)
  it('다른 WOD 가 도는 동안에도 지금 운동의 안내가 나온다', () => {
    const w = runFirst('amrap12');
    for (const ex of ['deadlift', 'burpee', 'rowing']) {
      w.ex = ex;
      const m = hudModel(w);
      expect(m.helpTip).toBe(true);
      expect(m.help).toBe(exerciseTip(ex, 'S'));
    }
  });

  it('연습 중에도 그 운동의 안내가 나온다', () => {
    for (const ex of ['deadlift', 'burpee', 'rowing']) {
      const w = createWod({ wodId: FIRST_WOD_ID });
      startPractice(w, ex);
      const m = hudModel(w);
      expect(m.helpTip).toBe(true);
      expect(m.help).toBe(exerciseTip(ex, 'S'));
    }
  });

  it('패드 표기를 따른다', () => {
    const m = hudModel(runFirst(), null, 'pad');
    expect(m.help).toBe(exerciseTip('deadlift', 'S', 'pad'));
  });
});

describe('hud model: 운동 UX 안내(STEP 23)', () => {
  const dt = 1 / 60;
  const practice = (opts = {}, ex = 'deadlift') => {
    const w = createWod(opts);
    startPractice(w, ex);
    return w;
  };

  it('시작 대기(연습 아님)에서는 안내를 하지 않는다', () => {
    const m = hudModel(createWod());
    expect(m.rhythm.cue).toEqual({ text: '', tone: 'none' });
    expect(m.rhythm.narrow).toBeNull();
  });

  it('연습 중에도 막대에 맞춰 기다리기, 지금 누르기, 늦어 가기 순으로 안내한다', () => {
    const w = practice();
    const tones = [];
    for (let i = 0; i < 400; i += 1) {
      stepWod(w, false, dt);
      const m = hudModel(w);
      if (m.rhythm.state !== 'bar') break;
      const t = m.rhythm.cue.tone;
      if (tones[tones.length - 1] !== t) tones.push(t);
      if (t === 'late') break; // 안 누르면 막대가 다 차서 놓침이 나고 처음부터 다시 돈다. 첫 한 바퀴만 본다
    }
    expect(tones).toEqual(['wait', 'go', 'late']);
  });

  it('패드 표기에서는 지금 누를 버튼 이름으로 안내한다', () => {
    const w = practice();
    let m = null;
    for (let i = 0; i < 400; i += 1) {
      stepWod(w, false, dt);
      m = hudModel(w, null, 'pad');
      if (m.rhythm.cue.tone === 'go') break;
    }
    expect(m.rhythm.cue.text).toBe('지금 A!');
  });

  it('판이 도는 중에도 안내가 나온다', () => {
    const w = createWod();
    startWod(w);
    stepWod(w, false, dt);
    expect(hudModel(w).rhythm.cue.tone).not.toBe('none');
  });

  it('가벼우면 구간이 좁아진 까닭을 말하지 않고, 무거우면 무게 탓이라고 말한다', () => {
    expect(hudModel(practice({ loadRel: 0 })).rhythm.narrow).toBeNull();
    const heavy = hudModel(practice({ loadRel: 1 })).rhythm.narrow;
    expect(heavy.cause).toBe('weight');
    expect(heavy.text).toContain('무게');
  });

  it('스태미나 글은 비율과 말을 같이 낸다', () => {
    expect(hudModel(createWod()).staminaText).toBe('100% 여유');
    const w = createWod();
    w.st.W = 0;
    w.st.depleted = true;
    expect(hudModel(w).staminaText).toBe('바닥');
  });

  it('판정 이유는 방금 판정과 종류가 같을 때만 붙인다', () => {
    const last = { kind: 'early', side: -1, where: 'bar' };
    expect(noteReason('early', last)).toContain('밝은 구간');
    expect(noteReason('miss', last)).toBe('');
    expect(noteReason('early', null)).toBe('');
  });
});
