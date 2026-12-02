import { describe, expect, it } from 'vitest';
import { ALL_NPCS, DOG, PEOPLE, getNpc } from './people.js';

const byId = (id) => PEOPLE.find((p) => p.id === id);

describe('NPC 설정 값', () => {
  it('사람 다섯과 강아지 한 마리다', () => {
    expect(PEOPLE).toHaveLength(5);
    expect(ALL_NPCS).toHaveLength(6);
    expect(DOG.kind).toBe('dog');
    expect(new Set(ALL_NPCS.map((n) => n.id)).size).toBe(6);
  });

  it('키가 설정과 맞는다', () => {
    expect(byId('seungwoo').height).toBeGreaterThanOrEqual(1.8);
    expect(byId('jeonga').height).toBeCloseTo(1.5, 1);
    expect(byId('sanghyun').height).toBeCloseTo(1.7, 1);
    expect(byId('chaewon').height).toBeGreaterThan(1.55);
    expect(byId('chaewon').height).toBeLessThan(1.75);
    expect(byId('taemin').height).toBeGreaterThan(1.7);
  });

  it('역할과 성별이 설정과 맞는다', () => {
    expect(byId('seungwoo').sex).toBe('m');
    expect(byId('jeonga').sex).toBe('f');
    expect(byId('sanghyun').role).toBe('coach');
    expect(byId('chaewon').role).toBe('owner');
    expect(byId('taemin').role).toBe('member');
    expect(DOG.owner).toBe('chaewon');
  });

  it('체형이 설정과 맞는다', () => {
    const taemin = byId('taemin');
    const seungwoo = byId('seungwoo');
    const jeonga = byId('jeonga');
    expect(taemin.body.belly).toBeGreaterThan(seungwoo.body.belly + 0.5);
    expect(seungwoo.body.shoulderW).toBeGreaterThan(jeonga.body.shoulderW);
    expect(seungwoo.body.legT).toBeGreaterThan(jeonga.body.legT);
  });

  it('다섯 명의 옷 색이 서로 다르다', () => {
    const colors = PEOPLE.map((p) => p.outfit.top.color);
    expect(new Set(colors).size).toBe(5);
  });

  it('머리 모양이 서로 구분된다', () => {
    const kinds = new Set(PEOPLE.map((p) => p.hair.kind));
    expect(kinds.size).toBeGreaterThanOrEqual(4);
    expect(byId('taemin').hair.kind).toBe('curly');
    expect(byId('taemin').face.browThick).toBeGreaterThan(1.3);
  });

  it('getNpc 가 id 로 찾는다', () => {
    expect(getNpc('cashew')).toBe(DOG);
    expect(getNpc('없는사람')).toBeNull();
  });
});
