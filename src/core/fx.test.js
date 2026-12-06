import { describe, expect, it, vi } from 'vitest';
import { createFxBus, FX, FX_NAMES, fxEventsOf } from './fx.js';

const names = (list) => list.map((e) => e.name);

describe('FX 이름', () => {
  it('이름이 겹치지 않는다(STEP 44 소리가 이름으로 찾는다)', () => {
    expect(new Set(FX_NAMES).size).toBe(FX_NAMES.length);
  });

  it('판정 다섯, 렙 둘, 바 닿음, 판 끝이 있다', () => {
    expect(FX_NAMES).toEqual([
      'beat.perfect',
      'beat.good',
      'beat.late',
      'beat.early',
      'beat.miss',
      'rep.lockout',
      'rep.count',
      'bar.touch',
      'wod.end',
    ]);
  });
});

describe('fxEventsOf', () => {
  it('tap 과 tapNote 는 방금 판정을 따른다', () => {
    for (const kind of ['perfect', 'good', 'late', 'early', 'miss']) {
      expect(names(fxEventsOf(['tap'], { last: { kind } }))).toEqual([`beat.${kind}`]);
      expect(names(fxEventsOf(['tapNote'], { last: { kind } }))).toEqual([`beat.${kind}`]);
    }
  });

  it('판정이 없거나 모르는 판정이면 건너뛴다', () => {
    expect(fxEventsOf(['tap'], {})).toEqual([]);
    expect(fxEventsOf(['tap'], { last: { kind: 'weird' } })).toEqual([]);
  });

  it('tapEarly 는 이름, tapMiss 는 놓침이다', () => {
    expect(names(fxEventsOf(['tapEarly', 'tapMiss']))).toEqual([FX.EARLY, FX.MISS]);
  });

  it('데드리프트 렙은 락아웃, 버피 렙과 로잉 스트로크는 렙 세기다', () => {
    expect(names(fxEventsOf(['rep'], { ex: 'deadlift' }))).toEqual([FX.LOCKOUT]);
    expect(names(fxEventsOf(['rep'], { ex: 'burpee' }))).toEqual([FX.REP]);
    expect(names(fxEventsOf(['stroke'], { ex: 'rowing' }))).toEqual([FX.REP]);
  });

  it('새 운동(STEP 25): 스러스터 렙은 락아웃, 월볼 렙과 스키에르그 스트로크는 렙 세기다', () => {
    expect(names(fxEventsOf(['rep'], { ex: 'thruster' }))).toEqual([FX.LOCKOUT]);
    expect(names(fxEventsOf(['rep'], { ex: 'wallball' }))).toEqual([FX.REP]);
    expect(names(fxEventsOf(['stroke'], { ex: 'skierg' }))).toEqual([FX.REP]);
    // 월볼의 공 사건(throw, hit, catch)과 노렙은 손맛 사건을 만들지 않는다(외침과 까닭 글이 맡는다)
    expect(fxEventsOf(['throw', 'hit', 'catch', 'noRep'], { ex: 'wallball' })).toEqual([]);
  });

  it('바 닿음과 판 끝을 옮기고, 나머지 사건은 버린다', () => {
    expect(
      names(fxEventsOf(['touch', 'noRep', 'lift', 'phaseEnter', 'switch', 'done', 'end'])),
    ).toEqual([FX.BAR_TOUCH, FX.WOD_END]);
  });

  it('사건마다 운동과 콤보를 같이 싣는다', () => {
    expect(fxEventsOf(['rep'], { ex: 'deadlift', combo: 7 })).toEqual([
      { name: FX.LOCKOUT, ex: 'deadlift', combo: 7 },
    ]);
  });

  it('한 걸음에 사건이 여럿이면 순서를 지킨다', () => {
    expect(names(fxEventsOf(['tap', 'rep'], { ex: 'deadlift', last: { kind: 'perfect' } }))).toEqual(
      [FX.PERFECT, FX.LOCKOUT],
    );
  });

  it('사건 목록이 없어도 던지지 않는다', () => {
    expect(fxEventsOf(undefined)).toEqual([]);
    expect(fxEventsOf(null)).toEqual([]);
  });
});

describe('createFxBus', () => {
  it('이름이 맞는 쪽과 * 쪽에만 나눠 준다', () => {
    const bus = createFxBus();
    const seen = [];
    bus.on(FX.MISS, (e) => seen.push(`miss:${e.name}`));
    bus.on('*', (e) => seen.push(`all:${e.name}`));
    bus.emit({ name: FX.PERFECT });
    bus.emit({ name: FX.MISS });
    expect(seen).toEqual(['all:beat.perfect', 'miss:beat.miss', 'all:beat.miss']);
  });

  it('off 를 부르면 더는 듣지 않는다', () => {
    const bus = createFxBus();
    const fn = vi.fn();
    const off = bus.on('*', fn);
    bus.emit({ name: FX.REP });
    off();
    off();
    bus.emit({ name: FX.REP });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('듣는 쪽 하나가 던져도 다른 쪽은 받고, 던진 것은 onError 로 간다', () => {
    const onError = vi.fn();
    const bus = createFxBus({ onError });
    const ok = vi.fn();
    bus.on('*', () => {
      throw new Error('boom');
    });
    bus.on('*', ok);
    expect(() => bus.emit({ name: FX.LOCKOUT })).not.toThrow();
    expect(ok).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][1]).toEqual({ name: FX.LOCKOUT });
  });

  it('듣는 중에 off 해도 이번 사건은 끝까지 돈다', () => {
    const bus = createFxBus();
    const seen = [];
    let offB = null;
    bus.on('*', () => {
      seen.push('a');
      offB();
    });
    offB = bus.on('*', () => seen.push('b'));
    bus.emit({ name: FX.REP });
    bus.emit({ name: FX.REP });
    expect(seen).toEqual(['a', 'b', 'a']);
  });
});
