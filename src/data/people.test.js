import { describe, expect, it } from 'vitest';
import { HAIR_STYLES, normalizeLook } from '../render/player/look.js';
import { LEGS, SLEEVES } from '../render/player/garments.js';
import { ALL_NPCS, DOG, PEOPLE, getNpc } from './people.js';

const byId = (id) => PEOPLE.find((p) => p.id === id);

describe('NPC 설정 값', () => {
  it('사람 넷과 강아지 한 마리다', () => {
    expect(PEOPLE).toHaveLength(4);
    expect(ALL_NPCS).toHaveLength(5);
    expect(DOG.kind).toBe('dog');
    expect(new Set(ALL_NPCS.map((n) => n.id)).size).toBe(5);
  });

  it('키가 설정과 맞는다', () => {
    expect(byId('seungwoo').height).toBeGreaterThanOrEqual(1.8);
    expect(byId('jeonga').height).toBeCloseTo(1.5, 1);
    expect(byId('sanghyun').height).toBeCloseTo(1.7, 1);
    expect(byId('chaewon').height).toBeGreaterThan(1.55);
    expect(byId('chaewon').height).toBeLessThan(1.75);
  });

  it('역할과 성별이 설정과 맞는다', () => {
    expect(byId('seungwoo').sex).toBe('m');
    expect(byId('jeonga').sex).toBe('f');
    expect(byId('sanghyun').role).toBe('coach');
    expect(byId('chaewon').role).toBe('owner');
    expect(DOG.owner).toBe('chaewon');
  });

  it('네 명의 옷 색이 서로 다르다', () => {
    const colors = PEOPLE.map((p) => p.look.top.color);
    expect(new Set(colors).size).toBe(4);
  });

  it('머리 모양이 서로 구분되고 선수 머리 모양 이름만 쓴다', () => {
    const styles = PEOPLE.map((p) => p.look.hair.style);
    expect(new Set(styles).size).toBeGreaterThanOrEqual(3);
    for (const s of styles) expect(HAIR_STYLES).toContain(s);
    expect(byId('sanghyun').look.hair.style).toBe('buzz');
  });

  it('look 의 성별이 사람 성별과 맞고, 소매와 바지 길이는 허용 값이다', () => {
    for (const p of PEOPLE) {
      expect(p.look.sex).toBe(p.sex === 'm' ? 'male' : 'female');
      expect(SLEEVES).toContain(p.look.sleeve);
      expect(LEGS).toContain(p.look.legs);
    }
  });

  it('look 은 normalizeLook 을 거쳐도 값이 그대로다(빠진 값이 없다)', () => {
    for (const p of PEOPLE) expect(normalizeLook(p.look)).toEqual(p.look);
  });

  it('getNpc 가 id 로 찾는다', () => {
    expect(getNpc('cashew')).toBe(DOG);
    expect(getNpc('없는사람')).toBeNull();
  });
});
