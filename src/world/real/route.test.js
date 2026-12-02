import { describe, expect, it } from 'vitest';
import {
  compass,
  findBigRoadCrossings,
  josaEulReul,
  josaRo,
  makeSteps,
  tidyPoints,
} from './route.js';

const road = (name, cls = 'residential') => ({ id: name, name, cls, width: 6, pts: [] });

describe('compass', () => {
  it('8방위(동 = +x, 남 = +z)', () => {
    expect(compass(1, 0)).toBe('동');
    expect(compass(1, 1)).toBe('남동');
    expect(compass(0, 1)).toBe('남');
    expect(compass(-1, 1)).toBe('남서');
    expect(compass(-1, 0)).toBe('서');
    expect(compass(-1, -1)).toBe('북서');
    expect(compass(0, -1)).toBe('북');
    expect(compass(1, -1)).toBe('북동');
  });
});

describe('조사', () => {
  it('을/를, 으로/로', () => {
    expect(josaEulReul('큰길')).toBe('을');
    expect(josaEulReul('가짜로')).toBe('를');
    expect(josaRo('가짜로')).toBe('로');
    expect(josaRo('가짜길')).toBe('로'); // ㄹ 받침
    expect(josaRo('가짜삼번길')).toBe('로');
    expect(josaRo('가짜산')).toBe('으로');
  });
});

describe('tidyPoints', () => {
  it('가까운 점은 하나로 합친다', () => {
    const out = tidyPoints([
      { p: [0, 0], road: null },
      { p: [0.1, 0], road: null },
      { p: [10, 0], road: null },
    ]);
    expect(out).toHaveLength(2);
  });
});

describe('makeSteps', () => {
  it('길 이름이 바뀌는 곳과 크게 꺾는 곳마다 한 줄, 끝은 지하 계단', () => {
    const a = road('가짜1길');
    const b = road('가짜대로', 'secondary');
    const pts = [
      { p: [0, 0], road: a },
      { p: [0, -40], road: b },
      { p: [-60, -40], road: b },
      { p: [-120, -40], road: null },
    ];
    const steps = makeSteps(pts);
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps[0].text).toContain('가짜1길');
    expect(steps.some((s) => s.text.includes('가짜대로'))).toBe(true);
    expect(steps.at(-1).text).toBe('지하 계단으로 내려가기');
    // 같은 문구가 이어 나오지 않는다
    for (let i = 1; i < steps.length; i++) expect(steps[i].text).not.toBe(steps[i - 1].text);
  });

  it('곧은 한 길은 첫 줄 하나와 끝 줄만', () => {
    const a = road('가짜대로', 'secondary');
    const steps = makeSteps([
      { p: [0, 0], road: a },
      { p: [50, 0], road: a },
      { p: [100, 0], road: null },
    ]);
    expect(steps).toHaveLength(2);
    expect(steps[0].text).toContain('동쪽');
  });
});

describe('findBigRoadCrossings', () => {
  it('경로가 큰 길 중심선을 가로지르는 곳을 찾는다', () => {
    const big = {
      id: 'x',
      pts: [
        [-50, -10],
        [50, -10],
      ],
    };
    const hits = findBigRoadCrossings(
      [
        [0, 0],
        [0, -30],
      ],
      [big],
    );
    expect(hits).toHaveLength(1);
    expect(hits[0].p[1]).toBeCloseTo(-10, 6);
  });
});
