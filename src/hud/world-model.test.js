import { describe, expect, it } from 'vitest';
import { PLACE_CHIP, WALK_HINT, splitPrompt, worldHudModel } from './world-model.js';
import { PLACES } from '../world/map.js';
import { createWorld } from '../world/world.js';

describe('월드 HUD 모델', () => {
  it('문구를 키 글자와 설명으로 나눈다', () => {
    expect(splitPrompt('E 크로스핏 박스 들어가기')).toEqual({
      key: 'E',
      text: '크로스핏 박스 들어가기',
    });
    expect(splitPrompt('그냥 글')).toEqual({ key: '', text: '그냥 글' });
  });

  it('집 안에서 시작하면 장소 칩은 집이고 문 문구는 없다', () => {
    const m = worldHudModel(createWorld(), 'world');
    expect(m.visible).toBe(true);
    expect(m.place).toBe('집');
    expect(m.hint).toBe(WALK_HINT);
    expect(m.door).toBeNull();
    expect(m.hintDim).toBe(false);
  });

  it('동네의 박스 문 앞에서는 문 문구가 나오고 걷기 안내는 물러난다', () => {
    const w = createWorld({ place: 'town', spawn: 'gym-door' });
    const door = PLACES.town.doors.find((d) => d.to.gym);
    w.x = door.x;
    w.z = door.z;
    w.near = door;
    const m = worldHudModel(w, 'world');
    expect(m.place).toBe('동네');
    expect(m.door.key).toBe('E');
    expect(m.door.text).toContain('박스');
    expect(m.hintDim).toBe(true);
  });

  it('박스 장면에서는 월드 HUD 를 가린다', () => {
    const m = worldHudModel(createWorld(), 'gym');
    expect(m.visible).toBe(false);
    expect(m.door).toBeNull();
  });

  it('장소 칩 이름과 모든 문 문구에 가운뎃점과 줄표가 없다', () => {
    const texts = [...Object.values(PLACE_CHIP), WALK_HINT];
    for (const p of Object.values(PLACES)) for (const d of p.doors) texts.push(d.prompt);
    for (const t of texts) expect(t).not.toMatch(/[·—]/);
  });
});
