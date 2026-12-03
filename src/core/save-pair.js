// 지갑과 훈련일지는 저장 키가 둘이라, 한 판을 정산할 때 한쪽만 저장되면 어긋난다
// (보상은 받았는데 기록이 없거나, 기록은 있는데 보상이 없다). 순수 로직이다(저장소는 부르는 쪽이 넘긴다).
// 저장 키(wod-sim.wallet, wod-sim.trainingLog)와 값 형식은 그대로 두고, 쓰는 순서와 실패 처리만 정한다.
//
// 설계: 일지를 먼저, 지갑을 나중에 쓴다. 지갑이 실패하면 일지를 직전 값으로 되돌린다(롤백).
//  - 둘 다 되거나 둘 다 안 된다. 실패하면 저장소는 직전의 맞는 쌍 그대로다.
//  - 메모리는 정산 결과를 그대로 두고, 부르는 쪽이 다음 저장 때(다음 정산, 지갑 변경) 같은 함수로 다시 쓴다.
//    그 전에 껐다 켜면 보상과 기록이 같이 사라진다(어긋나지는 않는다).
//  - 일지를 먼저 쓰는 이유: 쓰는 중간에 탭이 죽는 드문 경우에도 「일지가 지갑보다 한 판 앞선」 꼴만 생기고,
//    이는 지갑의 끝낸 판 수(runs)와 일지 항목 수를 견주어 알아챌 수 있다(reconcileWallet).
//    반대 순서(지갑 먼저)는 지갑만 앞서는데, 옛 지갑은 일지보다 판 수가 원래 많을 수 있어 알아챌 수 없다.

import { levelForXp, parseWallet, saveWallet, WALLET_KEY } from './economy.js';
import { LOG_KEY, saveLog } from './training-log.js';

// 일지와 지갑을 이 순서로 저장한다. 돌려주는 값:
//  { ok: true }
//  { ok: false, reason: 'no-storage' | 'locked' | 'log' | 'wallet', ... }
//   'no-storage': 저장소가 없다(막혀 있다). 다시 써 봐야 소용없다(needsRetry 가 false).
//   'locked': 둘 중 한 키가 더 새로운 버전의 파일이라 이번 접속 동안 잠겨 있다(core/save-guard.js). 공간 문제가 아니고
//     다시 써도 같으니 needsRetry 가 false 다. key 는 잠긴 키, walletSaved 는 지갑을 따로 저장했는지다.
//     정책: 지갑이 잠겼으면 아무것도 쓰지 않는다(저장된 쌍을 그대로 둔다). 일지만 잠겼으면 지갑은 따로 저장한다
//     (일지는 그대로 두고 지갑만 앞선 꼴이다. reconcileWallet 은 일지가 정확히 한 판 앞설 때만 채우고,
//     새 버전 일지는 옛 코드에 빈 일지로 읽혀 차이가 음수라 아무것도 더하지 않는다. 가져오기 검사도 지갑이 앞선 쌍은 받아 준다).
//   'log': 일지 쓰기가 실패해 아무것도 안 바뀌었다.
//   'wallet': 지갑 쓰기가 실패해 일지를 되돌렸다. 되돌리기까지 실패하면 일지만 새 값으로 남는다(다음 저장이 덮어쓰고,
//     그 전에 불러오면 reconcileWallet 이 알아챈다).
export function commitPair(storage, wallet, log) {
  if (!storage) return { ok: false, reason: 'no-storage' };
  let prevLog; // undefined: 읽지 못함(되돌릴 수 없다), null: 원래 없었다
  try {
    prevLog = storage.getItem(LOG_KEY);
  } catch {
    prevLog = undefined;
  }
  if (storage.isLocked?.(WALLET_KEY))
    return { ok: false, reason: 'locked', key: WALLET_KEY, walletSaved: false };
  if (storage.isLocked?.(LOG_KEY)) {
    const saved = saveWallet(storage, wallet);
    return { ok: false, reason: saved ? 'locked' : 'wallet', key: LOG_KEY, walletSaved: saved };
  }
  if (!saveLog(storage, log)) return { ok: false, reason: 'log' };
  if (saveWallet(storage, wallet)) return { ok: true };
  try {
    if (prevLog === null) storage.removeItem(LOG_KEY);
    else if (typeof prevLog === 'string') storage.setItem(LOG_KEY, prevLog);
  } catch {
    // 되돌리지 못했다. 위 설명대로 다음 저장이나 불러올 때 맞춘다.
  }
  return { ok: false, reason: 'wallet' };
}

// 저장에 실패했고 나중에 다시 써 볼 만한가(저장소가 없거나 잠긴 키는 다시 써도 같으니 조용히 둔다)
export const needsRetry = (result) =>
  !result.ok && result.reason !== 'no-storage' && result.reason !== 'locked';

// 묶음 저장이 실패했을 때 결과 줄 끝에 붙일 글(저장에 문제가 없거나 알릴 필요가 없으면 '').
// 잠긴 키(더 새 버전의 저장)와 공간 부족은 원인이 달라 글을 나눈다.
export function pairFailNote(result) {
  if (!result || result.ok || result.reason === 'no-storage') return '';
  if (result.reason === 'locked') {
    return result.key === LOG_KEY
      ? ' (훈련 기록이 더 새 버전의 저장이라 이번 판은 기록하지 못했다. 지갑은 저장했다)'
      : ' (지갑이 더 새 버전의 저장이라 저장하지 못했다. 훈련 기록도 저장하지 않았다)';
  }
  return ' (저장 공간이 부족해 저장하지 못했다. 다음에 다시 시도한다)';
}

// 저장된 지갑이 깨졌거나 모르는 버전이라 loadWallet 이 새 지갑으로 대신한 것인가(없으면 false)
export function walletIsInvalid(storage) {
  let raw;
  try {
    raw = storage?.getItem(WALLET_KEY) ?? null;
  } catch {
    return false;
  }
  return raw !== null && parseWallet(raw).invalid;
}

// 불러온 지갑과 일지가 어긋났는지 보고 고친다. 일지가 지갑보다 정확히 한 판 앞서 있으면
// (정산 중간에 저장이 끊긴 꼴) 그 판의 보상(항목에 적힌 원과 경험치)을 지갑에 마저 넣는다.
// 그 밖의 차이는 이 함수의 일이 아니라 건드리지 않는다. 특히 지갑이 깨졌거나 버전이 달라 새로 만들어진 경우
// (opts.walletInvalid)는 일지가 한 판이라도 건너뛴다. 먼저 core/save-guard.js 가 lastGood 으로 되돌려 보고(되돌렸으면 지갑이 정상이라
// walletInvalid 가 아니다), 그래도 안 되는 경우만 여기까지 온다. 안내 띠는 main.js 가 띄운다(STEP 17).
// 한계: 일지가 판 전체를 담고 있을 때만 알아챈다. 일지가 생기기 전의 판이 지갑 runs 에 섞여 있는 옛 저장이나
// 300개를 넘어 앞이 잘린 일지는 판 수로 견줄 수 없어 건드리지 않는다(그때는 commitPair 의 롤백이 주된 방어다).
// 돌려주는 값: { wallet, repaired }
export function reconcileWallet(wallet, log, { walletInvalid = false } = {}) {
  const last = log.entries[log.entries.length - 1];
  if (walletInvalid || !last || log.entries.length - wallet.runs !== 1)
    return { wallet, repaired: false };
  const xp = wallet.xp + last.xp;
  const next = {
    ...wallet,
    owned: [...wallet.owned],
    equipped: { ...wallet.equipped },
    yen: wallet.yen + last.yen,
    xp,
    level: levelForXp(xp),
    runs: wallet.runs + 1,
  };
  return { wallet: next, repaired: true };
}
