// 효과 사건 통로(STEP 24). 순수 모듈이다(DOM, three.js, 시계, Math.random 을 모른다).
// 운동 한 걸음(stepWod)이 낸 사건을 「손맛」 사건 이름으로 바꾸고, 듣는 쪽(카메라와 화면 연출, 패드 진동,
// STEP 44 의 소리)에 나눠 준다. 판정과 점수는 코어가 정한다. 여기서는 읽기만 한다.
//
// 사건 이름은 STEP 44 에서 소리를 붙일 때 그대로 쓴다. 이름을 바꾸면 듣는 쪽을 다 같이 바꿔야 한다.

export const FX = Object.freeze({
  PERFECT: 'beat.perfect', // 박을 완벽하게 쳤다(첫 박과 후속 박 모두)
  GOOD: 'beat.good', // 박을 좋음으로 쳤다
  LATE: 'beat.late', // 박을 늦게 쳤다
  EARLY: 'beat.early', // 박을 너무 일찍 쳤다
  MISS: 'beat.miss', // 박을 놓쳤다(막대가 다 찼거나 후속 박이 지나갔다)
  LOCKOUT: 'rep.lockout', // 바벨 한 렙이 락아웃에서 세어졌다(데드리프트, 스러스터)
  REP: 'rep.count', // 버피 한 렙, 로잉과 스키에르그 한 스트로크, 월볼 한 렙(공이 표적에 닿음)이 세어졌다
  BAR_TOUCH: 'bar.touch', // 데드리프트 바가 바닥에 다시 닿았다
  WOD_END: 'wod.end', // 판이 끝났다(시간이 다 됐거나 포 타임 완주)
});

export const FX_NAMES = Object.freeze(Object.values(FX));

const BEAT_FX = Object.freeze({
  perfect: FX.PERFECT,
  good: FX.GOOD,
  late: FX.LATE,
  early: FX.EARLY,
  miss: FX.MISS,
});

// 렙이 락아웃(바벨이 서는 순간)으로 끝나는 운동. 바 출렁임과 히트스톱이 이 운동의 그림에만 걸린다
const LOCKOUT_EX = new Set(['deadlift', 'thruster']);

// stepWod 의 사건 목록을 효과 사건 목록으로. ctx 는 { ex(지금 운동), last(코어의 b.last), combo }.
// 'tap', 'tapNote' 는 방금 판정(last.kind)을 따른다. 알 수 없는 판정이나 사건은 건너뛴다.
export function fxEventsOf(events, { ex = null, last = null, combo = 0 } = {}) {
  const out = [];
  const push = (name) => out.push({ name, ex, combo });
  for (const e of events ?? []) {
    if (e === 'tap' || e === 'tapNote') {
      const name = BEAT_FX[last?.kind];
      if (name) push(name);
    } else if (e === 'tapEarly') push(FX.EARLY);
    else if (e === 'tapMiss') push(FX.MISS);
    else if (e === 'rep') push(LOCKOUT_EX.has(ex) ? FX.LOCKOUT : FX.REP);
    else if (e === 'stroke') push(FX.REP);
    else if (e === 'touch') push(FX.BAR_TOUCH);
    else if (e === 'end') push(FX.WOD_END);
  }
  return out;
}

// 사건을 듣는 쪽에 나눠 주는 통로. on(name, fn) 의 name 이 '*' 이면 모든 사건을 듣는다.
// 듣는 쪽 하나가 던져도 다른 쪽과 게임은 그대로 돈다(던진 것은 onError 로만 알린다).
export function createFxBus({ onError = null } = {}) {
  const listeners = [];
  return {
    on(name, fn) {
      const entry = { name, fn };
      listeners.push(entry);
      return () => {
        const i = listeners.indexOf(entry);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
    emit(event) {
      for (const l of [...listeners]) {
        if (l.name !== '*' && l.name !== event.name) continue;
        try {
          l.fn(event);
        } catch (err) {
          onError?.(err, event);
        }
      }
    },
  };
}
