import { describe, expect, it } from 'vitest';
import { TALK } from '../data/box-npcs.js';
import { LINES_PER_NPC, NPC_LINES, lineAt } from '../data/npc-lines.js';
import { ALL_NPCS } from '../data/people.js';
import { createBrains } from './npc-brain.js';
import { closeTalk, createTalk, nearestTalkable, pressTalk, updateTalk } from './npc-talk.js';

const setup = () => ({ b: createBrains(), t: createTalk() });
// NPC 에서 dx 만큼 떨어진 자리
const beside = (b, id, dx, dz = 0) => ({ px: b.byId[id].x + dx, pz: b.byId[id].z + dz });

describe('npc-lines: 대사 데이터', () => {
  it('모든 NPC 가 4~6줄을 가진다', () => {
    for (const n of ALL_NPCS) {
      const lines = NPC_LINES[n.id];
      expect(lines, n.id).toBeDefined();
      expect(lines.length).toBeGreaterThanOrEqual(LINES_PER_NPC.min);
      expect(lines.length).toBeLessThanOrEqual(LINES_PER_NPC.max);
    }
    expect(Object.keys(NPC_LINES).sort()).toEqual(ALL_NPCS.map((n) => n.id).sort());
  });

  it('줄은 짧고 비어 있지 않고 가운뎃점과 줄표를 쓰지 않는다', () => {
    for (const [id, lines] of Object.entries(NPC_LINES)) {
      expect(new Set(lines).size, `${id} 중복`).toBe(lines.length);
      for (const s of lines) {
        expect(s.trim().length).toBeGreaterThan(1);
        expect(s.length, s).toBeLessThanOrEqual(70);
        expect(s).not.toMatch(/[·—]/);
      }
    }
  });

  it('lineAt 은 돌아서 범위 안에 들어온다', () => {
    const n = NPC_LINES.chaewon.length;
    expect(lineAt('chaewon', 0)).toBe(NPC_LINES.chaewon[0]);
    expect(lineAt('chaewon', n)).toBe(NPC_LINES.chaewon[0]);
    expect(lineAt('chaewon', -1)).toBe(NPC_LINES.chaewon[n - 1]);
    expect(lineAt('nobody', 3)).toBe('');
  });

  it('성격이 줄에 드러난다', () => {
    expect(NPC_LINES.chaewon.join(' ')).toMatch(/회원/);
    expect(NPC_LINES.jeonga.join(' ')).toMatch(/남편/);
    expect(NPC_LINES.cashew.some((s) => /멍|왈/.test(s))).toBe(true);
  });
});

describe('npc-talk: 가까이 가기', () => {
  it('거리 안이면 가장 가까운 NPC 가 말 걸 대상이다', () => {
    const { b, t } = setup();
    const p = beside(b, 'taemin', 1.0);
    updateTalk(t, b, p.px, p.pz);
    expect(t.near).toBe('taemin');
    expect(t.open).toBeNull();
  });

  it('멀면 아무도 없다', () => {
    const { b, t } = setup();
    updateTalk(t, b, 0, 0.5);
    expect(t.near).toBeNull();
    expect(pressTalk(t)).toBe(false);
  });

  it('여럿이 가까우면 더 가까운 쪽이다(캐슈와 채원)', () => {
    const { b } = setup();
    const dog = b.byId.cashew;
    expect(nearestTalkable(b, dog.x + 0.3, dog.z + 0.3)).toBe('cashew');
    const owner = b.byId.chaewon;
    expect(nearestTalkable(b, owner.x - 0.9, owner.z + 0.2)).toBe('chaewon');
  });

  it('문 근처에서는 말 걸기가 뜨지 않는다(문이 먼저다)', () => {
    const { b, t } = setup();
    const p = beside(b, 'taemin', 1.0);
    updateTalk(t, b, p.px, p.pz, true);
    expect(t.near).toBeNull();
    expect(pressTalk(t)).toBe(false);
  });
});

describe('npc-talk: E 로 줄 넘기기', () => {
  it('처음 E 는 대화를 열고 첫 줄을 보인다', () => {
    const { b, t } = setup();
    const p = beside(b, 'sanghyun', 1.0);
    updateTalk(t, b, p.px, p.pz);
    expect(pressTalk(t)).toBe(true);
    expect(t.open).toBe('sanghyun');
    expect(t.name).toBe('상현');
    expect(t.text).toBe(NPC_LINES.sanghyun[0]);
    expect(t.near).toBeNull();
  });

  it('E 를 누를 때마다 다음 줄이 나오고 끝나면 처음으로 돈다', () => {
    const { b, t } = setup();
    const p = beside(b, 'sanghyun', 1.0);
    updateTalk(t, b, p.px, p.pz);
    const seen = [];
    const total = NPC_LINES.sanghyun.length;
    for (let i = 0; i < total + 2; i += 1) {
      expect(pressTalk(t)).toBe(true);
      updateTalk(t, b, p.px, p.pz);
      seen.push(t.text);
    }
    expect(seen.slice(0, total)).toEqual(NPC_LINES.sanghyun);
    expect(seen[total]).toBe(NPC_LINES.sanghyun[0]);
    expect(seen[total + 1]).toBe(NPC_LINES.sanghyun[1]);
  });

  it('줄이 바뀔 때마다 seq 가 늘어난다', () => {
    const { b, t } = setup();
    const p = beside(b, 'taemin', 1.0);
    updateTalk(t, b, p.px, p.pz);
    const s0 = t.seq;
    pressTalk(t);
    pressTalk(t);
    expect(t.seq).toBe(s0 + 2);
  });

  it('닫았다 다시 열면 이어서 다음 줄이 나온다', () => {
    const { b, t } = setup();
    const p = beside(b, 'jeonga', 1.0);
    updateTalk(t, b, p.px, p.pz);
    pressTalk(t);
    pressTalk(t);
    closeTalk(t);
    updateTalk(t, b, p.px, p.pz);
    pressTalk(t);
    expect(t.text).toBe(NPC_LINES.jeonga[2]);
  });
});

describe('npc-talk: 멀어지면 닫힌다', () => {
  it('말 걸 수 있는 거리를 조금 벗어나도 안 닫히고 더 멀어지면 닫힌다(여유 거리)', () => {
    const { b, t } = setup();
    const r = TALK.radius.taemin;
    const p = beside(b, 'taemin', -(r - 0.2));
    updateTalk(t, b, p.px, p.pz);
    pressTalk(t);
    const p2 = beside(b, 'taemin', -(r + TALK.hysteresis * 0.5));
    updateTalk(t, b, p2.px, p2.pz);
    expect(t.open).toBe('taemin');
    const p3 = beside(b, 'taemin', -(r + TALK.hysteresis + 0.1));
    updateTalk(t, b, p3.px, p3.pz);
    expect(t.open).toBeNull();
    expect(t.text).toBe('');
    // 닫힌 뒤에는 다시 가까워져야 말 걸기가 뜬다
    expect(t.near).toBeNull();
    updateTalk(t, b, p.px, p.pz);
    expect(t.near).toBe('taemin');
  });

  it('대화 중 문 근처로 가면 닫힌다', () => {
    const { b, t } = setup();
    const p = beside(b, 'taemin', 1.0);
    updateTalk(t, b, p.px, p.pz);
    pressTalk(t);
    updateTalk(t, b, p.px, p.pz, true);
    expect(t.open).toBeNull();
  });

  it('대화 중에는 말 걸기 안내가 따로 뜨지 않는다', () => {
    const { b, t } = setup();
    const p = beside(b, 'taemin', 1.0);
    updateTalk(t, b, p.px, p.pz);
    pressTalk(t);
    updateTalk(t, b, p.px, p.pz);
    expect(t.near).toBeNull();
    expect(t.open).toBe('taemin');
  });
});
