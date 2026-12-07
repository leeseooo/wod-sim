// 경험치, 레벨, 원(재화), 지갑, 옷 상점의 순수 로직. DOM, three.js, 시계를 모른다.
//
// 흐름: 운동이 끝나면 summarizeWod 로 결과 요약을 만들고 settleRun 이 지갑에 반영한다(원, 경험치, 레벨).
// 지갑은 { v, yen, xp, level, runs, owned, equipped } 다. 바꾸는 함수는 모두 새 지갑을 돌려주고 원본은 건드리지 않는다.
// 수치(TUNE 값)는 ECON 한 곳에 모았다. 균형은 여기만 고치면 된다.

import { formScore, hasFormScore } from './beat.js';
import { rewardMulOf, sanitizeTimeScale } from './timescale.js';
import { TIME_SCALES } from '../data/timescale.js';
import { FIRST_WOD_ID, rewardLenMulOf, rewardPointMulOf, scaleForWod } from '../data/wods.js';
import { SHOP_ITEMS, SLOTS, STARTER_IDS, itemById } from '../data/shop-items.js';

// ---------- 튜닝 값 ----------

export const ECON = Object.freeze({
  // 원. 12분 AMRAP 에서 봇이 한 점수가 약 55점(서툼), 140점대(잘함)였다. 한 라운드가 40점이다.
  // 대략 서툰 판 5천 원, 보통 판 8천 원, 잘한 판 1만 원 넘게. 보통 5~8번이면 티셔츠(4만 원대) 한 벌.
  yenBase: 2000, // TUNE: 끝까지 하면 기본으로 받는다
  yenPerPoint: 45, // TUNE: 점수 1점당
  yenPerRound: 500, // TUNE: 끝낸 라운드마다 보너스
  yenFormMax: 1500, // TUNE: 조작 S 기술 점수 100점이면 받는 보너스(점수에 비례)
  yenPerNoRep: 150, // TUNE: 노렙 한 번당 깎는다
  yenMin: 1000, // TUNE: 깎인 뒤에도 이만큼은 받는다
  // 경험치
  xpBase: 60, // TUNE
  xpPerPoint: 2, // TUNE
  xpPerRound: 40, // TUNE
  xpFormMax: 100, // TUNE: 기술 점수 100점이면 받는 보너스
  xpPerNoRep: 5, // TUNE: 노렙 한 번당 깎는다
  xpMin: 30, // TUNE
  // 처음 해 보는 WOD 는 한 번 보너스를 받는다(STEP 21-3). 첫날 첫 WOD 만으로 레벨 2 가 되는 선(기술 점수가 없는 가장 서툰 판도 322 xp)이다.
  yenFirstRun: 3000, // TUNE
  xpFirstRun: 200, // TUNE
});

// 레벨 L 에 닿는 데 필요한 누적 경험치. 인덱스 0 이 레벨 1(0 xp), 인덱스 29 가 레벨 30.
// 한 단계 필요량은 200 + 40 * L 이다(2레벨 280, 30레벨 1400). 보통 판 하나가 350~500 xp 라 30레벨까지 약 50판.
export const LEVEL_XP = Object.freeze([
  0, 280, 600, 960, 1360, 1800, 2280, 2800, 3360, 3960, 4600, 5280, 6000, 6760, 7560, 8400, 9280,
  10200, 11160, 12160, 13200, 14280, 15400, 16560, 17760, 19000, 20280, 21600, 22960, 24360,
]);
export const MAX_LEVEL = LEVEL_XP.length;

// ---------- 레벨 ----------

// 경험치로 레벨(1..MAX_LEVEL)
export function levelForXp(xp) {
  const x = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  let level = 1;
  for (let i = 1; i < LEVEL_XP.length; i++) {
    if (x >= LEVEL_XP[i]) level = i + 1;
    else break;
  }
  return level;
}

// 지금 레벨 안에서의 진행: { level, into, need, ratio, max }. 만렙이면 ratio 1, need 0.
export function levelProgress(xp) {
  const level = levelForXp(xp);
  if (level >= MAX_LEVEL) return { level, into: 0, need: 0, ratio: 1, max: true };
  const base = LEVEL_XP[level - 1];
  const need = LEVEL_XP[level] - base;
  const into = Math.max(0, Math.floor(xp) - base);
  return { level, into, need, ratio: Math.min(1, into / need), max: false };
}

// 경험치가 xpBefore 에서 xpAfter 로 늘 때 오른 레벨: { from, to, gained }
export function levelUps(xpBefore, xpAfter) {
  const from = levelForXp(xpBefore);
  const to = levelForXp(xpAfter);
  return { from, to, gained: to - from };
}

// ---------- 운동 결과 -> 원과 경험치 ----------

// 운동이 끝난 wod 에서 보상에 쓸 값만 뽑는다. 연습이나 끝나지 않은 판이면 null.
export function summarizeWod(w) {
  if (!w || w.phase !== 'done' || w.practice || w.free) return null;
  const stats = { ...w.cmdBank };
  for (const k of Object.keys(stats)) stats[k] += w.cmd?.stats?.[k] ?? 0;
  // 판이 실제로 돈 배속(이 판의 한도 maxScale 를 넘게 골랐으면 한도 안의 배속, STEP 26)
  const scale = w.def ? scaleForWod(w.def, sanitizeTimeScale(w.timeScale), TIME_SCALES) : sanitizeTimeScale(w.timeScale);
  // 짧은 판(STEP 26)의 고정 몫, 점수 몫 배율. 그 칸이 있는 판만 적어서 다른 판의 요약 모양은 그대로다
  const lenMul = Number.isFinite(w.def?.rewardSec) ? rewardLenMulOf(w.def) : null;
  const pointMul = Number.isFinite(w.def?.pointsPerMin) ? rewardPointMulOf(w.def) : null;
  return {
    points: w.points,
    rounds: w.round,
    noReps: w.noRepCount,
    deadlift: w.reps?.deadlift ?? 0,
    burpee: w.reps?.burpee ?? 0,
    rowM: Math.floor(w.rowMeters ?? 0),
    ...newExerciseFields(w.skiMeters, w.reps), // STEP 25 새 운동(0 이면 안 적는다)
    mode: w.mode,
    form: hasFormScore(w.mode) ? formScore(stats) : null, // 지금 판의 기술 점수(0..100, 판정이 없으면 null)
    ...(scale !== 1 ? { timeScale: scale } : {}), // 시간 압축 판만 적는다(1 배속 요약의 모양은 그대로)
    ...(lenMul !== null ? { lenMul } : {}),
    ...(pointMul !== null ? { pointMul } : {}),
    // 첫날 첫 WOD(first1)는 첫 판만 짧은 판 배율 없이 예전 공식으로 받는다(STEP 26-1, 온보딩 보상 보존). 다른 판의 요약 모양은 그대로다
    ...(w.def?.id === FIRST_WOD_ID ? { onboarding: true } : {}),
  };
}

const nonNeg = (n) => (Number.isFinite(n) ? Math.max(0, n) : 0);

// STEP 25 새 운동의 기록 칸. 0 보다 클 때만 적어서, 새 운동이 없는 WOD 의 항목 모양과 옛 저장은 그대로다.
// skiM: 스키에르그 거리(m), reps: { wallball, thruster } 를 가진 객체(wod.reps 나 저장된 항목)
export function newExerciseFields(skiM, reps) {
  const out = {};
  const ski = Math.floor(nonNeg(skiM));
  const wallball = Math.floor(nonNeg(reps?.wallball));
  const thruster = Math.floor(nonNeg(reps?.thruster));
  if (ski > 0) out.skiM = ski;
  if (wallball > 0) out.wallball = wallball;
  if (thruster > 0) out.thruster = thruster;
  return out;
}

// 결과 요약 -> { yen, xp, parts }. 점수 0(아무것도 못 함)이어도 최소값은 받는다.
// 짧은 판(STEP 26)을 되풀이해 버는 길을 막는 배율 둘. 그 WOD 를 처음 하는 판(firstRun)에도 쓴다(STEP 26-1).
// 다만 첫날 첫 WOD(onboarding, first1)의 첫 판만은 쓰지 않는다(첫날 온보딩 보상 그대로).
//   lenMul   기본, 라운드, 기술 점수, 최소의 고정 몫에 곱한다
//   pointMul 점수 몫에 곱한다(12분 AMRAP 보다 빨리 점수가 쌓이는 판만 1 보다 작다)
// 노렙과 첫 판 보너스(3000원, 200 XP)는 배율을 안 받는다. 둘 다 없으면 1 이라 그 칸이 없는 판의 보상은 한 푼도 안 바뀐다.
export function computeReward(result, tune = ECON) {
  const points = nonNeg(result?.points);
  const rounds = Math.floor(nonNeg(result?.rounds));
  const noReps = Math.floor(nonNeg(result?.noReps));
  const form = Number.isFinite(result?.form) ? Math.min(100, Math.max(0, result.form)) : 0;
  const onboardingFirst = result?.firstRun === true && result?.onboarding === true;
  const mulOf = (x) => (!onboardingFirst && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 1);
  const len = mulOf(result?.lenMul);
  const pmul = mulOf(result?.pointMul);
  const yenParts = {
    base: Math.round(tune.yenBase * len),
    points: Math.round(points * tune.yenPerPoint * pmul),
    rounds: Math.round(rounds * tune.yenPerRound * len),
    form: Math.round(((tune.yenFormMax * form) / 100) * len),
    noReps: -noReps * tune.yenPerNoRep,
  };
  const xpParts = {
    base: Math.round(tune.xpBase * len),
    points: Math.round(points * tune.xpPerPoint * pmul),
    rounds: Math.round(rounds * tune.xpPerRound * len),
    form: Math.round(((tune.xpFormMax * form) / 100) * len),
    noReps: -noReps * tune.xpPerNoRep,
  };
  // 처음 해 보는 WOD 의 보너스(해당할 때만 칸이 생긴다. 안 하면 예전 parts 모양 그대로다)
  if (result?.firstRun === true) {
    yenParts.firstRun = tune.yenFirstRun;
    xpParts.firstRun = tune.xpFirstRun;
  }
  const sum = (p) => Object.values(p).reduce((a, b) => a + b, 0);
  // 시간 압축 판은 같은 실제 시간에 더 많이 벌기 때문에 배속마다 배율을 곱한다(1 배속은 1, 항목 합이 정수라 값이 그대로다)
  const mul = rewardMulOf(result?.timeScale);
  return {
    // 최소 보상에도 배율을 곱한다. 안 그러면 24초짜리 판이 바닥(1000원)을 받아 짧은 판을 연달아 도는 쪽이 이득이다
    yen: Math.max(Math.round(tune.yenMin * mul * len), Math.round(sum(yenParts) * mul)),
    xp: Math.max(Math.round(tune.xpMin * mul * len), Math.round(sum(xpParts) * mul)),
    mul,
    parts: { yen: yenParts, xp: xpParts },
  };
}

// ---------- 지갑 ----------

export const WALLET_VERSION = 1;
export const WALLET_KEY = 'wod-sim.wallet';

export function createWallet() {
  return {
    v: WALLET_VERSION,
    yen: 0,
    xp: 0,
    level: 1,
    runs: 0, // 끝낸 판 수
    owned: Object.values(STARTER_IDS),
    equipped: { ...STARTER_IDS },
  };
}

const clone = (w) => ({ ...w, owned: [...w.owned], equipped: { ...w.equipped } });

export const owns = (wallet, id) => wallet.owned.includes(id);

// 운동 결과를 지갑에 반영한다. 돌려주는 값: { wallet, reward: { yen, xp, parts, levelFrom, levelTo, levelsGained, unlocked } }
// unlocked 는 이번에 새로 살 수 있게 된 옷(레벨이 올라 문턱을 넘은 것 중 아직 안 가진 것)이다.
export function settleRun(wallet, result, tune = ECON) {
  const r = computeReward(result, tune);
  const next = clone(wallet);
  next.yen += r.yen;
  next.xp += r.xp;
  next.runs += 1;
  const up = levelUps(wallet.xp, next.xp);
  next.level = up.to;
  const unlocked = SHOP_ITEMS.filter(
    (it) => it.level > up.from && it.level <= up.to && !owns(next, it.id),
  );
  return {
    wallet: next,
    reward: {
      yen: r.yen,
      xp: r.xp,
      parts: r.parts,
      ...(r.mul !== 1 ? { mul: r.mul } : {}), // 시간 압축 배율(실시간이면 안 붙는다). 결과 줄이 보너스를 배율대로 보여 줄 때 쓴다
      levelFrom: up.from,
      levelTo: up.to,
      levelsGained: up.gained,
      unlocked,
    },
  };
}

// 원을 더한다(개발 훅, 이벤트 보상 자리). 음수면 깎되 0 아래로는 안 내려간다.
export function addYen(wallet, amount) {
  const next = clone(wallet);
  next.yen = Math.max(0, next.yen + (Number.isFinite(amount) ? Math.trunc(amount) : 0));
  return next;
}

// 사기. 돌려주는 값: { ok, wallet, reason }. reason: 'unknown' | 'owned' | 'level' | 'yen'
// 막힐 때 wallet 은 그대로 돌려준다. need 는 모자란 만큼(level 이면 필요한 레벨, yen 이면 모자란 원).
export function purchase(wallet, id) {
  const it = itemById(id);
  if (!it) return { ok: false, wallet, reason: 'unknown' };
  if (owns(wallet, id)) return { ok: false, wallet, reason: 'owned' };
  if (wallet.level < it.level) return { ok: false, wallet, reason: 'level', need: it.level };
  if (wallet.yen < it.price)
    return { ok: false, wallet, reason: 'yen', need: it.price - wallet.yen };
  const next = clone(wallet);
  next.yen -= it.price;
  next.owned.push(id);
  return { ok: true, wallet: next, item: it };
}

// 입기. 슬롯마다 한 개라 같은 슬롯에 입고 있던 것은 벗겨진다. reason: 'unknown' | 'not-owned'
export function equip(wallet, id) {
  const it = itemById(id);
  if (!it) return { ok: false, wallet, reason: 'unknown' };
  if (!owns(wallet, id)) return { ok: false, wallet, reason: 'not-owned' };
  const next = clone(wallet);
  next.equipped[it.slot] = id;
  return { ok: true, wallet: next, item: it };
}

// 벗기. 슬롯을 비운다(비우면 선수 모델 기본 모습). reason: 'unknown-slot'
export function unequip(wallet, slot) {
  if (!SLOTS.includes(slot)) return { ok: false, wallet, reason: 'unknown-slot' };
  const next = clone(wallet);
  next.equipped[slot] = null;
  return { ok: true, wallet: next };
}

// 지금 입고 있는 옷 항목들(슬롯 순서, 빈 슬롯은 null)
export const equippedItems = (wallet) => SLOTS.map((s) => itemById(wallet.equipped[s]) ?? null);

// ---------- 저장 ----------

const toCount = (n) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

// 저장 데이터(문자열이나 객체)를 지갑으로. 깨졌거나 모르는 버전이면 { wallet: 새 지갑, invalid: true }.
// 없어진 옷 id 는 버리고, 시작 옷은 늘 갖고 있게 하며, 입은 옷이 안 가졌거나 슬롯이 다르면 시작 옷으로 돌린다.
export function parseWallet(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data) || data.v !== WALLET_VERSION)
    return { wallet: createWallet(), invalid: true };
  const wallet = createWallet();
  wallet.yen = toCount(data.yen);
  wallet.xp = toCount(data.xp);
  wallet.level = levelForXp(wallet.xp); // 레벨은 경험치에서 다시 구한다(저장값을 믿지 않는다)
  wallet.runs = toCount(data.runs);
  const list = Array.isArray(data.owned) ? data.owned : [];
  for (const id of list) {
    if (typeof id === 'string' && itemById(id) && !wallet.owned.includes(id)) wallet.owned.push(id);
  }
  const eq = data.equipped && typeof data.equipped === 'object' ? data.equipped : {};
  for (const slot of SLOTS) {
    const id = eq[slot];
    if (id === null) wallet.equipped[slot] = null;
    else if (typeof id === 'string' && owns(wallet, id) && itemById(id).slot === slot)
      wallet.equipped[slot] = id;
  }
  return { wallet, invalid: false };
}

export function serializeWallet(wallet) {
  return JSON.stringify({
    v: WALLET_VERSION,
    yen: wallet.yen,
    xp: wallet.xp,
    runs: wallet.runs,
    owned: wallet.owned,
    equipped: wallet.equipped,
  });
}

// 저장소(localStorage 꼴 { getItem, setItem })에서 읽는다. 없거나 깨졌거나 접근이 막혀도 새 지갑으로 돈다.
export function loadWallet(storage) {
  let raw;
  try {
    raw = storage?.getItem(WALLET_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw === null) return createWallet();
  return parseWallet(raw).wallet;
}

// 저장에 성공하면 true. 저장소가 없거나 막혀 있으면 false(게임은 그대로 돈다).
export function saveWallet(storage, wallet) {
  try {
    if (!storage) return false;
    storage.setItem(WALLET_KEY, serializeWallet(wallet));
    return true;
  } catch {
    return false;
  }
}

// ---------- 화면용 문구(UI 가 없어도 결과 한 줄에 쓴다) ----------

export const yenText = (n) => `${Math.round(n).toLocaleString('en-US')}원`;

// 결과 화면 한 줄: "+8,250원, +420 xp, 레벨 3 -> 4". 처음 해 보는 WOD 면 "(첫 도전 보너스 +200 xp)" 가 붙는다
export function rewardLine(reward) {
  const parts = [`+${yenText(reward.yen)}`, `+${reward.xp} xp`];
  const bonusXp = reward.parts?.xp?.firstRun;
  if (bonusXp > 0) parts.push(`첫 도전 보너스 +${Math.round(bonusXp * (reward.mul ?? 1))} xp`);
  if (reward.levelsGained > 0) parts.push(`레벨 ${reward.levelFrom} -> ${reward.levelTo} 올랐다`);
  return parts.join(', ');
}
