import { describe, expect, it } from 'vitest';
import { createWod, setWodMode, startPractice, stepWod } from '../core/wod.js';
import { cueWindow } from '../core/command.js';
import { holdWindow } from '../core/hold.js';
import { FIRST_WOD_ID } from '../data/wods.js';
import { firstWodTip } from './box-hint-model.js';
import {
  MODE_LABEL,
  callText,
  cmdModel,
  formText,
  hudModel,
  comboText,
  noteText,
  staminaTone,
} from './model.js';

describe('hud model', () => {
  it('시작 상태: 12:00, ROUND 1, 체력 가득, 후보 A 에서는 리듬 막대가 없다', () => {
    const m = hudModel(createWod());
    expect(m.time).toBe('12:00');
    expect(m.round).toBe(1);
    expect(m.exLabel).toBe('DEADLIFT');
    expect(m.count).toBe('0 / 10');
    expect(m.stamina).toBe(1);
    expect(m.tone).toBe('ok');
    expect(m.showRhythm).toBe(false);
    expect(m.rhythm).toBeNull();
    expect(m.modeLabel).toBe(MODE_LABEL.A);
  });

  it('후보 B 에서만 리듬 막대 값이 있다', () => {
    const w = createWod();
    setWodMode(w, 'B');
    const m = hudModel(w);
    expect(m.showRhythm).toBe(true);
    expect(m.rhythm.state).toBe('idle');
    expect(m.modeLabel).toBe(MODE_LABEL.B);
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

  it('판정 글: 조작 C 는 GOOD, BAD, EARLY, WRONG KEY, MISS 를 글자로 낸다', () => {
    expect(noteText('good', 'C')).toBe('GOOD');
    expect(noteText('bad', 'C')).toBe('BAD');
    expect(noteText('early', 'C')).toBe('EARLY');
    expect(noteText('wrong', 'C')).toBe('WRONG KEY');
    expect(noteText('locked', 'C')).toBe('잠김');
    expect(noteText('miss', 'C')).toBe('MISS');
    expect(noteText('early')).toBe('빠름'); // B 의 글은 그대로
  });
});

describe('hud model: 조작 C', () => {
  const dt = 1 / 60;
  function practiceC(ex = 'deadlift') {
    const w = createWod({ mode: 'C' });
    startPractice(w, ex);
    return w;
  }
  function run(w, sec, keys = []) {
    let first = true;
    for (let t = 0; t < sec - 1e-9; t += dt) {
      stepWod(w, false, dt, first ? keys : []);
      first = false;
    }
  }

  it('C 가 아니면 cmd 는 null 이다', () => {
    expect(hudModel(createWod()).cmd).toBeNull();
    const b = createWod({ mode: 'B' });
    expect(hudModel(b).cmd).toBeNull();
  });

  it('C 의 데드리프트: 막대 대신 cmd 가 있고 단계 칩은 지금과 다음으로 나뉜다', () => {
    const m = hudModel(practiceC());
    expect(m.showRhythm).toBe(false);
    expect(m.rhythm).toBeNull();
    expect(m.modeLabel).toBe(MODE_LABEL.C);
    expect(m.cmd.chips.map((c) => [c.label, c.state, c.text])).toEqual([
      ['↑', 'now', '지금'],
      ['→', 'next', '다음'],
      ['↑', 'next', '다음'],
    ]);
    expect(m.cmd.markerVisible).toBe(true);
    expect(m.cmd.locked).toBe(false);
  });

  it('C 인데 버피와 로잉이면 B 막대가 그대로 보이고 cmd 는 없다', () => {
    for (const ex of ['burpee', 'rowing']) {
      const m = hudModel(practiceC(ex));
      expect(m.cmd).toBeNull();
      expect(m.showRhythm).toBe(true);
      expect(m.rhythm).not.toBeNull();
    }
  });

  it('창 비율은 0..시간 초과를 0..1 로 편 값이고 perfect 는 good 안에 든다', () => {
    const w = practiceC();
    const win = cueWindow(w.cmd, w.ex, w.lim);
    const { win: x } = cmdModel(w);
    expect(x.open).toBeCloseTo(win.open / win.timeout, 6);
    expect(x.center).toBeCloseTo(win.center / win.timeout, 6);
    expect(x.goodStart).toBeCloseTo((win.center - win.good) / win.timeout, 6);
    expect(x.goodEnd).toBeCloseTo((win.center + win.good) / win.timeout, 6);
    expect(x.open).toBeLessThan(x.goodStart);
    expect(x.goodStart).toBeLessThanOrEqual(x.perfectStart);
    expect(x.perfectEnd).toBeLessThanOrEqual(x.goodEnd);
    expect(x.goodEnd).toBeLessThan(1);
  });

  it('마커는 cueT 를 따라 움직이고, 키 표시가 뜬 뒤에야 ready 가 된다', () => {
    const w = practiceC();
    const win = cueWindow(w.cmd, w.ex, w.lim);
    run(w, win.open * 0.5);
    let c = cmdModel(w);
    expect(c.marker).toBeCloseTo(w.cmd.cueT / win.timeout, 6);
    expect(c.ready).toBe(false);
    run(w, win.center - win.open * 0.5 + 0.02);
    c = cmdModel(w);
    expect(c.ready).toBe(true);
    expect(c.marker).toBeGreaterThan(c.win.open);
    expect(c.marker).toBeLessThan(1);
  });

  it('맞는 키를 누르면 이동 중이라 마커가 숨고, 도착하면 둘째 단계가 지금이 된다', () => {
    const w = practiceC();
    const win = cueWindow(w.cmd, w.ex, w.lim);
    run(w, win.center - dt / 2);
    run(w, dt, ['ArrowUp']);
    let c = cmdModel(w);
    expect(c.status).toBe('move');
    expect(c.markerVisible).toBe(false);
    expect(c.chips[0].state).toBe('now');
    run(w, 1); // 체크포인트에 닿을 만큼(둘째 단계 시간 초과 전)
    c = cmdModel(w);
    expect(c.status).toBe('arm');
    expect(c.chips.map((x) => x.state)).toEqual(['done', 'now', 'next']);
    expect(c.chips.map((x) => x.text)).toEqual(['완료', '지금', '다음']);
    expect(c.label).toBe('→');
  });

  it('표시 전에 누르면 잠김: locked 와 잠김 비율이 선다', () => {
    const w = practiceC();
    run(w, dt, ['ArrowUp']);
    const c = cmdModel(w);
    expect(c.locked).toBe(true);
    expect(c.lockRatio).toBeGreaterThan(0);
    expect(c.lockRatio).toBeLessThanOrEqual(1);
    expect(w.cmd.last.kind).toBe('early');
  });

  it('결과 줄: C 일 때만 기술 점수와 판정 개수를 한 줄로 낸다', () => {
    expect(hudModel(createWod()).result.form).toBeNull();
    const w = createWod({ mode: 'C' });
    expect(hudModel(w).result.form).toBe('기술 -  PERFECT 0  GOOD 0  BAD 0  MISS 0');
    w.cmd.stats = { perfect: 2, good: 1, bad: 1, miss: 0, wrong: 3, early: 1 };
    expect(hudModel(w).result.form).toBe('기술 73점  PERFECT 2  GOOD 1  BAD 1  MISS 0');
    // 바깥이 센 합계를 넘기면 그것을 쓴다
    const totals = { perfect: 4, good: 0, bad: 0, miss: 0, wrong: 0, early: 0 };
    expect(hudModel(w, totals).result.form).toBe('기술 100점  PERFECT 4  GOOD 0  BAD 0  MISS 0');
    expect(formText(totals)).toContain('기술 100점');
  });
});

describe('hud model: 조작 C2', () => {
  const dt = 1 / 60;
  function practiceC2(ex = 'deadlift') {
    const w = createWod({ mode: 'C2' });
    startPractice(w, ex);
    return w;
  }
  // 쥔 키를 계속 쥐고 sec 초 돌린다
  function hold(w, sec, held) {
    for (let t = 0; t < sec - 1e-9; t += dt) stepWod(w, false, dt, [], held);
  }

  it('조작 이름과 도움말이 있다', () => {
    const m = hudModel(createWod({ mode: 'C2' }));
    expect(m.modeLabel).toBe(MODE_LABEL.C2);
    expect(m.modeLabel).toContain('C2');
    expect(m.help).toContain('쥐');
  });

  it('세 운동 모두 B 막대 없이 cmd 를 낸다', () => {
    for (const ex of ['deadlift', 'burpee', 'rowing']) {
      const m = hudModel(practiceC2(ex));
      expect(m.showRhythm).toBe(false);
      expect(m.rhythm).toBeNull();
      expect(m.cmd).not.toBeNull();
    }
  });

  it('데드리프트: 쥐기 전에는 첫 단계가 지금이고 타이밍 표식은 없다', () => {
    const c = hudModel(practiceC2()).cmd;
    expect(c.chips.map((x) => [x.label, x.state])).toEqual([
      ['↑', 'now'],
      ['→', 'next'],
      ['↑', 'next'],
    ]);
    expect(c.cue).toBe('쥐고 올리기');
    expect(c.markerVisible).toBe(false);
    expect(c.ready).toBe(false);
  });

  it('데드리프트: 무릎까지 쥐고 올라가면 체크포인트에서 갈아 누를 차례가 되고 표식이 선다', () => {
    const w = practiceC2();
    hold(w, 3, ['ArrowUp']);
    expect(w.cmd.status).toBe('arm');
    const c = cmdModel(w);
    expect(c.chips.map((x) => x.state)).toEqual(['done', 'now', 'next']);
    expect(c.label).toBe('→');
    expect(c.markerVisible).toBe(true);
    expect(c.moving).toBe(false);
    const win = holdWindow(w.cmd, w.ex, w.lim);
    expect(c.win.center).toBeCloseTo(win.center / win.timeout, 6);
    expect(c.win.goodEnd).toBeCloseTo((win.center + win.good) / win.timeout, 6);
    expect(c.win.perfectStart).toBeGreaterThanOrEqual(c.win.goodStart);
  });

  it('버피: 칩 둘(내려가기, 점프)이고 신호가 뜨기 전에는 표식이 없다', () => {
    const w = practiceC2('burpee');
    const c = cmdModel(w);
    expect(c.chips.map((x) => [x.label, x.state])).toEqual([
      ['↓', 'now'],
      ['↑', 'next'],
    ]);
    // 일어나 발을 당긴 자리(신호 대기)
    w.cmd.status = 'arm';
    w.cmd.step = 1;
    w.cmd.ready = false;
    expect(cmdModel(w).markerVisible).toBe(false);
    expect(cmdModel(w).chips.map((x) => x.state)).toEqual(['done', 'now']);
    w.cmd.ready = true;
    w.cmd.cueT = 0.1;
    const armed = cmdModel(w);
    expect(armed.markerVisible).toBe(true);
    expect(armed.label).toBe('↑');
    expect(armed.marker).toBeGreaterThan(0);
  });

  it('로잉: 칩 하나이고 캐치에서 신호가 뜨면 표식이 선다', () => {
    const w = practiceC2('rowing');
    expect(cmdModel(w).chips).toHaveLength(1);
    w.cmd.status = 'arm';
    w.cmd.ready = true;
    w.cmd.cueT = 0.2;
    const c = cmdModel(w);
    expect(c.markerVisible).toBe(true);
    expect(c.label).toBe('↓');
  });

  it('내려가는 중이면 칩이 모두 대기다', () => {
    const w = practiceC2();
    w.cmd.status = 'lower';
    expect(cmdModel(w).chips.every((x) => x.state === 'wait')).toBe(true);
  });

  it('결과 줄: C2 도 기술 점수 줄을 낸다', () => {
    const w = createWod({ mode: 'C2' });
    w.cmd.stats = { perfect: 2, good: 1, bad: 1, miss: 0, wrong: 3, early: 1 };
    expect(hudModel(w).result.form).toBe('기술 73점  PERFECT 2  GOOD 1  BAD 1  MISS 0');
  });

  it('결과 줄: S 도 기술 점수 줄을 낸다', () => {
    const w = createWod({ mode: 'S' });
    w.cmd.stats = { perfect: 2, good: 1, bad: 1, miss: 0, wrong: 0, early: 5 };
    expect(hudModel(w).result.form).toBe('기술 73점  PERFECT 2  GOOD 1  BAD 1  MISS 0');
  });

  it('판정 글에 얼마나 일찍, 늦게 눌렀는지가 붙는다(GOOD 과 BAD 만)', () => {
    expect(noteText('good', 'C', -120)).toBe('GOOD 일찍 120ms');
    expect(noteText('bad', 'C', 250)).toBe('BAD 늦게 250ms');
    expect(noteText('perfect', 'C', 30)).toBe('PERFECT');
    expect(noteText('good', 'C')).toBe('GOOD');
    expect(noteText('miss', 'C', 300)).toBe('MISS');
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
    const w = createWod({ mode: 'S' });
    startPractice(w, ex);
    return w;
  }
  function run(w, sec, raw = false) {
    for (let t = 0; t < sec - 1e-9; t += dt) stepWod(w, raw, dt);
  }

  it('조작 이름과 도움말이 있다', () => {
    const m = hudModel(createWod({ mode: 'S' }));
    expect(m.modeLabel).toBe(MODE_LABEL.S);
    expect(m.modeLabel).toContain('후보 S');
    expect(m.help).toContain('한 번');
  });

  it('세 운동 모두 B 와 같은 막대를 쓰고 cmd 칩은 없다', () => {
    for (const ex of ['deadlift', 'burpee', 'rowing']) {
      const w = practiceS(ex);
      run(w, 0.2);
      const m = hudModel(w);
      expect(m.showRhythm).toBe(true);
      expect(m.cmd).toBeNull();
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

  it('B 막대는 완벽 구간 값이 없다(옛 모양 그대로)', () => {
    const w = createWod({ mode: 'B' });
    startPractice(w, 'deadlift');
    run(w, 0.3);
    const r = hudModel(w).rhythm;
    expect(r.scheme).toBe('B');
    expect(r.perfectStart).toBeNull();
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

  it('막대를 기다리는 동안(bar)과 B 막대에는 박 표시가 없다', () => {
    const w = practiceS();
    run(w, 0.2);
    expect(hudModel(w).rhythm.notes).toEqual([]);
    expect(hudModel(w).rhythm.showWin).toBe(true); // 좋음 구간은 예전처럼 보인다
    const b = createWod({ mode: 'B' });
    startPractice(b, 'deadlift');
    run(b, 0.3);
    expect(hudModel(b).rhythm.notes).toEqual([]);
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

  it('패드 표기는 도움말로 안내한다', () => {
    expect(hudModel(createWod(), null, 'pad').scaleLine).toContain('Start');
  });

  it('시간은 게임 시간(압축 판도 12:00 에서 시작해 게임 시간으로 줄어든다)', () => {
    const w = createWod({ timeScale: 5 });
    expect(hudModel(w).time).toBe('12:00');
    w.phase = 'run';
    for (let i = 0; i < 630; i += 1) stepWod(w, false, 1 / 60); // 실제 10.5 초
    expect(hudModel(w).time).toBe('11:07'); // 게임 52.5 초가 지났다(경계값을 피해 7.5 초 남기고 센다)
  });
});

describe('hud model: 첫 WOD 조작 안내(STEP 21-3)', () => {
  const runFirst = (mode, wodId = FIRST_WOD_ID) => {
    const w = createWod({ mode, wodId });
    w.phase = 'run';
    return w;
  };

  it('첫 WOD 가 도는 동안은 지금 운동의 안내가 도움말 자리에 나온다', () => {
    for (const mode of ['A', 'S']) {
      const m = hudModel(runFirst(mode));
      expect(m.help).toBe(firstWodTip('deadlift', mode));
      expect(m.helpTip).toBe(true);
    }
    const w = runFirst('S');
    w.ex = 'burpee';
    expect(hudModel(w).help).toBe(firstWodTip('burpee', 'S'));
  });

  it('시작 화면(ready)에서는 평소 도움말이다(안내 표시도 없다)', () => {
    const m = hudModel(createWod({ mode: 'S', wodId: FIRST_WOD_ID }));
    expect(m.help).toBe(hudModel(createWod({ mode: 'S' })).help);
    expect(m.helpTip).toBe(false);
  });

  it('다른 WOD 는 달라진 게 없다', () => {
    const m = hudModel(runFirst('A', 'amrap12'));
    expect(m.helpTip).toBe(false);
    expect(m.help).toBe(hudModel(createWod({ mode: 'A' })).help);
  });

  it('안내가 없는 조작(B, C2)은 평소 도움말 그대로다', () => {
    const m = hudModel(runFirst('C2'));
    expect(m.helpTip).toBe(false);
    expect(m.help).toBe(hudModel(createWod({ mode: 'C2' })).help);
  });

  it('연습 중에는 안내를 바꾸지 않는다', () => {
    const w = createWod({ mode: 'A', wodId: FIRST_WOD_ID });
    startPractice(w, 'deadlift');
    expect(hudModel(w).helpTip).toBe(false);
  });

  it('패드 표기를 따른다', () => {
    const m = hudModel(runFirst('A'), null, 'pad');
    expect(m.help).toBe(firstWodTip('deadlift', 'A', 'pad'));
  });
});
