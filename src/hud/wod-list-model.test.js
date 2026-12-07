import { describe, expect, it } from 'vitest';
import { WODS, WOD_IDS, nextWodId } from '../data/wods.js';
import {
  LIST_TIERS,
  listOrder,
  listTimeText,
  movesText,
  stepListId,
  wodListModel,
} from './wod-list-model.js';
import { listHeadText, listKeyText, startKeyLines } from './box-hint-model.js';
import { helpSections } from './help-model.js';

describe('WOD 목록: 순서와 묶음(STEP 27)', () => {
  it('16개를 하나도 빼거나 겹치지 않고 입문, 일반, 도전, 정식 순서로 늘어놓는다', () => {
    const order = listOrder();
    expect(order.length).toBe(WOD_IDS.length);
    expect(new Set(order)).toEqual(new Set(WOD_IDS));
    const tiers = order.map((id) => WODS[id].tier);
    const rank = tiers.map((t) => LIST_TIERS.indexOf(t));
    expect(rank.every((r) => r >= 0)).toBe(true);
    expect([...rank].sort((a, b) => a - b)).toEqual(rank); // 묶음이 섞이지 않는다
    expect(order[0]).toBe('first1'); // 처음 하는 사람이 맨 위에서 첫 WOD 를 본다
  });
  it('묶음 안에서는 정의 순서를 지킨다', () => {
    for (const t of LIST_TIERS) {
      const inList = listOrder().filter((id) => WODS[id].tier === t);
      const inDefs = WOD_IDS.filter((id) => WODS[id].tier === t);
      expect(inList).toEqual(inDefs);
    }
  });
  it('모르는 난이도도 빠지지 않고 맨 뒤 기타 묶음에 붙는다', () => {
    const wods = { a: { ...WODS.amrap12, id: 'a', tier: 'odd' }, b: { ...WODS.first1, id: 'b' } };
    expect(listOrder(wods)).toEqual(['b', 'a']);
    const m = wodListModel('a', 1, wods);
    expect(m.groups.map((g) => g.label)).toEqual(['입문', '기타']);
    expect(m.pos).toBe(2);
  });
});

describe('WOD 목록: 위아래로 고르기', () => {
  it('아래로 끝까지 가면 맨 위로, 위로 끝까지 가면 맨 아래로 넘어간다', () => {
    const order = listOrder();
    const n = order.length;
    expect(stepListId(order[n - 1], 1)).toBe(order[0]);
    expect(stepListId(order[0], -1)).toBe(order[n - 1]);
  });
  it('아래로 16번 누르면 모든 WOD 를 한 번씩 지나 제자리로 온다', () => {
    let id = 'first1';
    const seen = [];
    for (let i = 0; i < WOD_IDS.length; i += 1) {
      id = stepListId(id, 1);
      seen.push(id);
    }
    expect(id).toBe('first1');
    expect(new Set(seen).size).toBe(WOD_IDS.length);
  });
  it('위로 한 칸은 아래로 한 칸을 되돌린다', () => {
    for (const id of WOD_IDS) expect(stepListId(stepListId(id, 1), -1)).toBe(id);
  });
  it('목록에 없는 id 면 아래는 맨 위, 위는 맨 아래부터', () => {
    const order = listOrder();
    expect(stepListId('nope', 1)).toBe(order[0]);
    expect(stepListId('nope', -1)).toBe(order.at(-1));
  });
  it('W 돌리기(정의 순서)는 그대로다', () => {
    expect(nextWodId('amrap12')).toBe(WOD_IDS[1]);
    expect(nextWodId(WOD_IDS.at(-1))).toBe(WOD_IDS[0]);
  });
});

describe('WOD 목록: 줄마다 이름, 예상 시간, 운동 구성, 목적', () => {
  it('모든 줄이 네 칸을 다 채운다', () => {
    const m = wodListModel('emom3');
    const rows = m.groups.flatMap((g) => g.rows);
    expect(rows.length).toBe(WOD_IDS.length);
    for (const r of rows) {
      for (const k of ['name', 'time', 'moves', 'purpose']) expect(r[k], `${r.id} ${k}`).toBeTruthy();
    }
    expect(m.groups.map((g) => g.label)).toEqual(['입문', '일반', '도전', '정식']);
  });
  it('지금 고른 줄 하나만 on 이고 몇 번째인지 안다', () => {
    const m = wodListModel('emom3');
    const on = m.groups.flatMap((g) => g.rows).filter((r) => r.on);
    expect(on.map((r) => r.id)).toEqual(['emom3']);
    expect(m.pos).toBe(listOrder().indexOf('emom3') + 1);
    expect(m.total).toBe(WOD_IDS.length);
  });
  it('고른 WOD 의 쉬운 목표를 아래에 쓰고, 목표가 없는 옛 판은 한 줄 설명을 쓴다', () => {
    expect(wodListModel('emom3').detail).toBe(WODS.emom3.goal);
    const noGoal = { x: { ...WODS.amrap12, id: 'x', goal: undefined } };
    expect(wodListModel('x', 1, noGoal).detail).toContain('AMRAP');
  });
  it('운동 구성은 나온 순서의 이름이고, 여섯 운동 판은 줄여 쓴다', () => {
    expect(movesText(WODS.amrap12)).toBe('데드리프트, 버피, 로잉');
    expect(movesText(WODS.switch2)).toBe('버피, 스키에르그');
    expect(movesText(WODS.all6)).toBe('여섯 운동 모두(6가지)');
  });
  it('예상 시간: AMRAP 과 EMOM 은 시간 제한, 실측이 없는 포 타임은 최대, 실측 범위는 둥글게', () => {
    expect(listTimeText(WODS.amrap12)).toBe('12분');
    expect(listTimeText(WODS.emom3)).toBe('3분');
    expect(listTimeText(WODS.combo45)).toBe('45초');
    expect(listTimeText(WODS.fortime5)).toBe('최대 15분');
    expect(listTimeText(WODS.tap12)).toBe('약 40~45초'); // 39~45초
    expect(listTimeText(WODS.switch2)).toBe('약 50초~1분'); // 50~60초
    expect(listTimeText(WODS.heavy3)).toBe('약 1분~1분 반'); // 74~92초
    expect(listTimeText(WODS.fast975)).toBe('약 4~5분'); // 234~308초
    expect(listTimeText(WODS.all6)).toBe('약 4분~4분 반'); // 241~282초
  });
  it('배속을 고르면 줄마다 그 WOD 의 배속 한도까지만 줄여 쓴다', () => {
    const rowOf = (m, id) => m.groups.flatMap((g) => g.rows).find((r) => r.id === id);
    const m = wodListModel('amrap12', 30);
    expect(rowOf(m, 'amrap12').time).toBe('24초'); // 12분 / 30
    expect(rowOf(m, 'emom3').time).toBe('3분'); // EMOM 은 배속 한도 1
    expect(rowOf(m, 'tap12').time).toBe('약 10초'); // 한도 5: 39~45초 / 5
    expect(wodListModel('amrap12', 7).key).toBe('amrap12|1'); // 없는 배속은 실시간
  });
  it('사람이 읽는 글에 가운뎃점과 줄표가 없다', () => {
    const all = JSON.stringify([
      WOD_IDS.map((id) => wodListModel(id)),
      wodListModel('all6', 30),
      listHeadText('keyboard'),
      listHeadText('pad'),
    ]);
    expect(all).not.toMatch(/[·—]/);
  });
});

describe('WOD 목록: 키 안내', () => {
  it('키보드는 방향키, 패드는 십자키 위아래로 고르고 시작 키로 시작한다고 쓴다', () => {
    expect(listKeyText()).toBe('↑ ↓');
    expect(listKeyText('pad')).toBe('십자키 ↑ ↓');
    expect(listHeadText()).toBe('WOD 목록: ↑ ↓ 로 고르고 스페이스로 시작');
    expect(listHeadText('pad')).toBe('WOD 목록: 십자키 ↑ ↓ 로 고르고 A 로 시작');
  });
  it('시작 화면 키 안내와 도움말에 목록 줄이 있다', () => {
    expect(startKeyLines()[0]).toBe('↑ ↓: WOD 목록에서 고르기');
    expect(startKeyLines('pad')[0]).toBe('십자키 ↑ ↓: WOD 목록에서 고르기');
    for (const mode of ['keyboard', 'pad']) {
      const gym = helpSections(mode).find((s) => s.id === 'gym');
      expect(gym.rows.some((r) => r.keys === listKeyText(mode) && r.text.includes('WOD 목록'))).toBe(true);
    }
  });
});
