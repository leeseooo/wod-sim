import * as THREE from 'three';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { frameDt, splitDt } from './core/clock.js';
import { FIRST_WOD_ID, getWod, isWodId, nextWodId } from './data/wods.js';
import { boardLinesOf } from './hud/model.js';
import { stepListId, wodListModel } from './hud/wod-list-model.js';
import { setMuted } from './hud/voice.js';
import { playSfx } from './hud/sfx.js';
import {
  cmdTotals,
  createWod,
  currentCore,
  effLoadOf,
  setWodAthlete,
  setWodCondition,
  isRealtimeRun,
  resetWod,
  selectExercise,
  setWodDef,
  setWodLoad,
  setWodTimeScale,
  startPractice,
  startWod,
  stepWod,
  clockText,
  wodScore,
  wodTimeScale,
} from './core/wod.js';
import { createRig, applyDeadlift } from './render/pose.js';
import {
  applyLook,
  createPlayer,
  disposePlayer,
  loadPlayerBase,
  playerNeedsRebuild,
} from './render/player/index.js';
import { lookFrom } from './core/player-look.js';
import { createWardrobe } from './hud/wardrobe.js';
import { createHelp } from './hud/help.js';
import { downloadText } from './hud/save-panel.js';
import { showNoticeBanner } from './hud/notice-banner.js';
import { worldDayTextOf } from './hud/day-text-model.js';
import { showReloadBanner } from './hud/reload-banner.js';
import { canOpenHelp, shouldAutoOpenIntro } from './hud/help-model.js';
import { FADE_MS, createWorldHud } from './hud/world.js';
import { worldHudModel } from './hud/world-model.js';
import {
  SCENE_GYM,
  SCENE_WORLD,
  WORLD_BLOCKED_KEYS,
  sceneAfterEvents,
  sceneAfterLeave,
} from './world/flow.js';
import {
  RUN_CODES,
  WALK_CODES,
  createWorldInput,
  dirInput,
  pressKey,
  releaseAll,
  releaseKey,
  takeInteract,
  worldInputOf,
} from './world/input.js';
import { createWorld, guideOf, stepWorld, teleportWorld } from './world/world.js';
import {
  arriveInBox,
  createBoxSession,
  finishWorkout,
  inBox,
  routeBoxEvents,
  stepBox,
  takeBoxTalk,
} from './world/box-flow.js';
import { getPlace } from './world/map.js';
import { createGamepadBridge } from './gamepad-bridge.js';
import { SKIP_CODE, applySkip, createWalkSkip, noteTravel, skipPlan } from './world/walk-skip.js';
import { loadTownData } from './world/real/load.js';
import { installTownData } from './world/real/town-place.js';
import { applyBurpee } from './render/pose-burpee.js';
import { applyRowing } from './render/pose-rowing.js';
import { applySki, SKI_Z } from './render/pose-ski.js';
import { applyThruster } from './render/pose-thruster.js';
import { bodyAt as skiBodyAt } from './core/ski.js';
import { applyWallball, TARGET_H, WALLBALL_Z } from './render/pose-wallball.js';
import {
  createFollower,
  createTrail,
  followTo,
  pushTrail,
  resetTrail,
  snapFollower,
  trailAt,
} from './render/pose-smooth.js';
import { carryAt, createCarry, noteDrawn, resetCarry, startCarry } from './render/pose-carry.js';
import { recoveryLift } from './data/poses/rowing.js';
import { isMeterEx } from './data/exercises.js';
import { createFeel, pushFeel, resetFeel, rumbleOf, sampleFeel } from './render/feel-model.js';
import { createFxBus, fxEventsOf } from './core/fx.js';
import { attachBox } from './render/box.js';
import { createScene, frameCamera, frameFor, loadModel, loadTexture } from './render/scene.js';
import { loadTownKit } from './render/real/kit.js';
import { createWorldView } from './render/world-view.js';
import { createBoxNpcs, loadBoxNpcAssets } from './render/box-npcs.js';
import { createTalkHud } from './hud/talk.js';
import { createCharacterCreator } from './hud/creator.js';
import { createHud } from './hud/hud.js';
import { barRestHeightM, loadRelOfTotal } from './core/plates-link.js';
import { createBarbellPlates } from './render/barbell-plates.js';
import { createBarbell, totalLb } from './core/plates.js';
import { loadBarbell, saveBarbell } from './hud/plates-model.js';
import { createPlatesPanel } from './hud/plates-panel.js';
import { createMusic } from './music/music.js';
import { loadProfile, saveProfile, updateProfile } from './core/profile.js';
import {
  deadzoneLabel,
  deadzoneOf,
  hintPrefLabel,
  hintPrefOf,
  loadSettings,
  motionLabel,
  motionReduced,
  nextDeadzone,
  nextHintPref,
  nextReduceMotion,
  nextTimeScaleSetting,
  padEnabledLabel,
  padEnabledOf,
  patchSettings,
  rumbleEnabledOf,
  rumbleLabel,
  saveSettings,
  soundLabel,
  timeScaleOf,
} from './core/settings.js';
import { rewardMulOf } from './core/timescale.js';
import { stickTuneOf } from './core/gamepad.js';
import { getHintDevice, getHintMode, setHintDevice, setHintPref } from './hud/hint-mode.js';
import { ABORT_CONFIRM_SEC, createAbortGuard } from './hud/abort-guard.js';
import { abortText, exWeightText } from './hud/workout-ux-model.js';
import { createEmitGuard, createMouseGate } from './core/hints.js';
import {
  appendLift,
  goalOptions,
  liftEntryOf,
  loadLiftHistory,
  saveLiftHistory,
} from './core/wod-weights.js';
import {
  addYen,
  equip,
  levelProgress,
  loadWallet,
  purchase,
  rewardLine,
  saveWallet,
  summarizeWod,
  unequip,
} from './core/economy.js';
import {
  athleteLine,
  growFromEntry,
  growthLine,
  loadAthlete,
  sanitizeAthlete,
  saveAthlete,
} from './core/athlete.js';
import {
  afterRun,
  dayLine,
  growthMulOf,
  loadDay,
  planLine,
  saveDay,
  sleep,
  sanitizeDay,
  todayPlan,
} from './core/day.js';
import { applyMorningEvent, eventLine } from './core/day-events.js';
import { goalLine, goalProgress, npcContextLines, rivalRecord, myRivalBest } from './core/goals.js';
import {
  bestMedal,
  compLine,
  compOf,
  currentStageId,
  eligibility,
  loadCareer,
  resolveRun,
  resultLine,
  rowsLine,
  saveCareer,
  stageOf,
} from './core/competition.js';
import { FIRST_COMP_ID } from './data/competitions.js';
import {
  bestLine,
  bestOf,
  bestsOf,
  entryFromWod,
  isFirstRun,
  loadLog,
  recentEntries,
  recordLine,
  scoreText,
  settleOnce,
} from './core/training-log.js';
import {
  commitPair,
  needsRetry,
  pairFailNote,
  reconcileWallet,
  walletIsInvalid,
} from './core/save-pair.js';
import { createGuardedStorage, recoveryNotice } from './core/save-guard.js';
import {
  applyImport,
  buildSaveFile,
  confirmText,
  isSaveKeyChange,
  parseSaveFile,
  planImport,
  rejectMessage,
  saveFileName,
} from './core/save-file.js';

// 개발 설정(시드, test, debug)은 쿼리가 아니라 import.meta.env.DEV 와 훅으로만 연다.
const DEV = import.meta.env.DEV;
const PLATFORM_H = 0.05; // 리프팅 플랫폼 두께(public/models/platform.glb 윗면 높이)

const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

// localStorage 는 막혀 있을 수 있다(접근만 해도 던지는 브라우저가 있다). 못 쓰면 null.
function realStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
// 저장 파일을 가져온 뒤, 또는 다른 창이 저장을 바꾼 뒤에는 새로고침이 올 때까지 이 탭이 옛 상태로 저장을
// 덮어쓰지 못하게 저장소를 닫는다.
let storageFrozen = false;
// 읽을 때 깨진 값을 보관하고 직전 정상 값으로 되돌리는 껍데기(core/save-guard.js, STEP 17).
// safeStorage() 와 guardedStorage() 로 저장소를 받는 모듈의 읽기와 쓰기가 이 껍데기를 지나간다.
// 저장 파일 내보내기와 가져오기(realStorage 를 직접 쓴다)는 지나가지 않는다.
// 값은 바이트 단위로 그대로 쓰이고, 쓸 때마다 직전 정상 값이 lastGood 으로 한 칸 백업된다.
let guard = null;
let guardBase = null;
function guardedStorage() {
  const base = realStorage();
  if (!base) return null;
  if (!guard || guardBase !== base) {
    guard = createGuardedStorage(base);
    guardBase = base;
  }
  return guard;
}
function safeStorage() {
  return storageFrozen ? null : guardedStorage();
}

const canvas = document.getElementById('stage');
const view = createScene(canvas);
const hud = createHud();
const worldHud = createWorldHud();
const talkHud = createTalkHud();
// 실제 동네 데이터(local/town-data.json, 개발 서버에서만)가 있으면 월드 뷰를 만들기 전에 동네로 건다. 없으면 로우폴리 동네.
let townKit = null;
{
  const data = await loadTownData();
  if (data) {
    installTownData(data);
    townKit = await loadTownKit(THREE, new GLTFLoader(), {
      trees: new URL('../public/models/town-trees.glb', import.meta.url).href,
      props: new URL('../public/models/town-props.glb', import.meta.url).href,
    });
  }
}
const worldView = createWorldView(view, { kit: townKit });
const boxNpcs = createBoxNpcs(view.scene);
const tagV = new Vector3();
const tagPx = { x: 0, y: 0 };

const wod = createWod(); // 조작은 S(스페이스 박자 맞추기) 하나다
const game = {
  dlView: createFollower(), // 데드리프트 그림이 코어 progress 를 부드럽게 따라가는 값(속도가 계단으로 바뀌는 곳이 튀지 않게)
  // 손맛 연출(STEP 24). 연출 시계는 코어 시계와 따로 간다(판이 끝나 코어 시계가 서도 걸린 효과는 잦아들어야 한다).
  feel: createFeel(),
  feelT: 0, // 연출 시계(초)
  feelClock: wod.clock, // 연출이 속한 판의 코어 시계. 바뀌면 새 판이라 연출을 비운다(syncFeelSession)
  drawBase: 0, // 그림 시간(drawGym 의 t) = drawBase + 시계 real. 연습 시계가 시간 제한에서 처음으로 돌아도 그림 시간은 뒤로 가지 않는다(STEP 27)
  feelDrawn: null, // 지난번 그린 연출 값(개발 훅용)
  feelApplied: 0, // 지난번 그림에서 카메라를 옮긴 거리(m, 개발 훅용)
  dlTrail: createTrail(), // 코어 progress 의 지난 자취. 히트스톱 동안 데드리프트 그림은 「delay 초 전」 자세를 그린다
  thSquatView: createFollower(), // 스러스터 앉은 깊이와 팔 민 정도를 부드럽게 따라가는 값(STEP 25)
  thPressView: createFollower(),
  thSquatTrail: createTrail(), // 스러스터 그림도 히트스톱 동안 「delay 초 전」 자세를 그린다(데드리프트와 같은 틀)
  thPressTrail: createTrail(),
  skiView: createFollower(), // 스키에르그 그림이 코어 pos 를 부드럽게 따라가는 값(후속 박마다 당기는 빠르기가 바뀌는 곳이 튀지 않게, STEP 25)
  // 로잉과 스키에르그 연습이 목표 거리를 채우고 새 코어로 다시 시작할 때 그림만 이어 주는 값(render/pose-carry.js, STEP 27)
  rowCarry: createCarry(),
  skiCarry: createCarry(),
  wheelBase: 0, // 다시 시작해도 플라이휠이 한 프레임에 돌아가지 않게 지난 코어들의 거리를 더해 그린다(m)
  pull: false, // 스페이스를 누르고 있는가
  swallow: false, // 시작하려고 누른 스페이스는 놓을 때까지 입력으로 치지 않는다
  ready: false, // 모델 불러오기가 끝나야 시작할 수 있다(실패해도 끝나면 열린다)
  wodList: false, // 시작 화면 WOD 목록을 폈는가(STEP 27). 고를 수 없는 때가 되면 그릴 때 접는다
  manual: false, // true 면 rAF 로 시간이 가지 않고 advance 로만 간다(시험, 스크린샷)
  bot: null, // 개발 훅 botAdvance 가 쓰는 봇
  model: {
    player: null,
    barbell: null,
    rowing: null,
    platform: null,
    box: null,
    skierg: null,
    wallball: null,
  },
  barbell: loadBarbell(safeStorage()), // 바벨 원판 구성 { barId, plates }(보여주기용, 저장한다)
  wallet: loadWallet(safeStorage()), // 원, 경험치, 레벨, 가진 옷과 입은 옷(core/economy.js, 저장한다)
  settled: false, // 끝난 판의 보상을 이미 지갑에 넣었는가(판이 끝날 때 한 번만)
  pairDirty: false, // 지갑과 일지를 같이 저장하는 데 실패해 다시 써야 하는가(core/save-pair.js)
  log: loadLog(safeStorage()), // 훈련일지(core/training-log.js, 저장한다). 같은 runId 는 보상을 두 번 주지 않는다
  runId: null, // 지금 판의 id(기록이 걸린 판이 시작되면 생기고, 다시 준비 상태가 되면 비운다)
  runSeq: 0, // 같은 밀리초에 판이 둘 생겨도 id 가 다르게
  lastReward: null, // 가장 최근 판에서 받은 보상(원, 경험치, 레벨 오름)
  lastRecord: null, // 가장 최근 판의 기록 상태({ kind: 'first' | 'pb' | null, prev })
  athlete: loadAthlete(safeStorage()), // 선수 능력치 { strength, endurance, skill }(core/athlete.js, 저장한다)
  lastGrowth: null, // 가장 최근 판에서 늘어난 능력치 { strength, endurance, skill }
  career: loadCareer(safeStorage()), // 대회 기록(core/competition.js, 저장한다). 같은 runId 는 순위와 보너스를 두 번 반영하지 않는다
  comp: null, // 접수판으로 들어온 지금 대회 판 { compId, stageId }(그 판의 결과를 반영하면 비운다. 박스에서 나가도 비운다)
  lastComp: null, // 가장 최근 대회 결과(resolveRun 의 result)
  day: loadDay(safeStorage()), // 게임 안 날짜와 컨디션 { day, condition, runs }(core/day.js, 저장한다). 잠을 잘 때만 날짜가 넘어간다
  profile: loadProfile(safeStorage()), // 플레이어 프로필 { name, sex }(저장한다)
  settings: loadSettings(safeStorage()), // 설정 { reduceMotion, muted, introSeen, hintMode, padEnabled, deadzone }(core/settings.js, 저장한다. 기본값인 새 칸은 저장에 안 붙는다)
  lifts: loadLiftHistory(safeStorage()), // 바벨 운동의 지난 기록 [{ ex, lb, done }](추천 무게가 읽는다)
  barbellPlates: null, // createBarbellPlates 가 돌려준 3D 원판(모델이 읽힌 뒤에 생긴다)
  boxFx: null, // attachBox 가 돌려준 타이머 갱신기
  rig: null,
  scene: SCENE_WORLD, // 'world'(집, 동네를 걷는다) | 'gym'(박스 안 운동 장면)
  world: createWorld({ place: 'home' }), // 집 침대 옆에서 시작
  winput: createWorldInput(), // 월드 입력(걷는 방향키 집합과 E). 박스의 방향키 큐와 따로 둔다
  worldTime: 0, // 월드에서 지난 실제 시간(숨쉬기, 문 표시 움직임)
  box: createBoxSession(), // 박스 안 NPC 머릿속과 말 걸기 상태
  skip: createWalkSkip(), // 걷기 건너뛰기: 동네로 어느 문에서 나왔는지 기억한다
  busy: false, // 장면 전환 검은 막이 덮여 있는 동안은 월드를 멈춘다
};
// 정산 도중 저장이 끊겨 일지만 한 판 앞서 있으면 지갑에 그 판의 보상을 마저 넣는다(core/save-pair.js)
{
  const fixed = reconcileWallet(game.wallet, game.log, {
    walletInvalid: walletIsInvalid(safeStorage()),
  });
  if (fixed.repaired) {
    game.wallet = fixed.wallet;
    saveWallet(safeStorage(), game.wallet);
  }
}
// 시작하면서 깨진 저장을 만났다면(되돌렸거나 새로 시작했거나 새 버전 저장이라 건드리지 않았거나) 띠로 알린다
{
  const notice = recoveryNotice(guard?.events() ?? []);
  if (notice) showNoticeBanner(notice);
}
setWodAthlete(wod, game.athlete); // 저장돼 있던 능력치를 첫 판에 입힌다
setWodCondition(wod, game.day.condition); // 저장돼 있던 컨디션을 첫 판에 입힌다
syncWodLoad(); // 저장돼 있던 원판 구성으로 첫 판의 중량을 정한다
// NPC 가 일지와 날짜를 보고 상황 대사를 한다(코치 목표와 피드백, 라이벌 기록). 말을 걸 때마다 지금 상태로 계산한다.
game.box.talk.provider = (id, phase) =>
  npcContextLines(id, phase, { log: game.log, day: game.day });

// 바벨 원판 구성을 바꾼다(패널과 개발 훅이 같은 길로). 저장하고 3D 에 바로 반영한다.
function setBarbell(next) {
  game.barbell = next;
  saveBarbell(safeStorage(), next);
  syncWodLoad();
  draw();
}

// 바벨 총 무게를 WOD 난이도(loadRel)로 옮긴다. 판이 도는 중에는 코어가 거절해서 시작한 판의 중량이 그대로 남는다.
function syncWodLoad() {
  setWodLoad(wod, loadRelOfTotal(totalLb(game.barbell)));
}

// 프로필을 고친다(개발 훅과 나중의 화면이 같은 길로). 저장하고 새 프로필을 돌려준다.
function setProfile(patch) {
  game.profile = updateProfile(game.profile, patch);
  saveProfile(safeStorage(), game.profile);
  applyPlayerLook(); // 성별, 머리, 피부가 바뀌면 게임 안 선수에 바로 입힌다
  return game.profile;
}

// 캐릭터 만들기 화면(이름, 성별, 머리, 피부). 끝내면 setProfile 로 저장한다. 게임 안 선수에 입히는 일은 따로 이어 붙인다.
const wasNewPlayer = !game.profile.created; // 이 방문이 진짜 처음인가(첫 도움말 자동 열기)
const characterCreator = createCharacterCreator({
  get: () => game.profile,
  set: setProfile,
  onDone: () => {
    // 처음 캐릭터를 만든 직후, 안 본 사람에게만 도움말을 한 번 띄운다
    if (shouldAutoOpenIntro({ wasNewPlayer, introSeen: game.settings.introSeen })) help.open();
  },
  outfit: () => {
    const { top, bottom, shoes } = lookFrom(game.profile, game.wallet); // 미리보기에도 입은 옷을 입힌다
    return { top, bottom, shoes };
  },
});
export function openCharacterCreator() {
  characterCreator.open();
}

// 끝난 와드에서 바벨 운동 기록을 남긴다(연습과 자유 연습은 제외). 추천 무게가 다음에 읽는다.
function recordLifts() {
  const entry = liftEntryOf('deadlift', totalLb(game.barbell), wod.round);
  if (!entry) return;
  game.lifts = appendLift(game.lifts, entry);
  saveLiftHistory(safeStorage(), game.lifts);
}

// 패널이 가린 만큼 3D 장면을 밀어 빈자리 가운데에 오게 한다(카메라 구도는 그대로, 화면 안에서만 민다).
// 월드 장면에서는 쓰지 않으므로 박스를 나갈 때 0 으로 되돌린다.
let shiftKey = '';
function applySceneShift({ x, y }) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const key = `${x}|${y}|${w}|${h}`;
  if (key === shiftKey) return;
  shiftKey = key;
  if (x === 0 && y === 0) view.camera.clearViewOffset();
  else view.camera.setViewOffset(w, h, -x, -y, w, h);
  view.camera.updateProjectionMatrix();
}

// 원판 패널은 박스 장면의 와드 시작 대기에서만 보이고 바뀐다(와드 중과 결과 화면, 연습에서는 잠긴다)
const platesUi = createPlatesPanel({
  get: () => game.barbell,
  set: setBarbell,
  goals: () => goalOptions({ sex: game.profile.sex, st: wod.st, history: game.lifts }),
  exWeight: () => exWeightText(wod.ex, game.profile.sex),
  active: () => game.scene === SCENE_GYM && wod.phase === 'ready' && !wod.practice && !wod.free,
});

// 이동 중 음악(월드 장면에서만 보이고, 운동 장면에 들어가면 멈춘다). 못 만들어도 게임은 그대로 돈다.
const music = await createMusic({ storage: safeStorage() }).catch(() => null);

function rawInput() {
  return game.pull && !game.swallow;
}

// 조작 S 의 박 하나: 화면 글과 효과음(콤보가 쌓일수록 음이 오른다)
function sNote(kind) {
  hud.note(kind, wod.cmd.last); // 판정 글과 함께 이유 한 줄(STEP 23)
  playSfx(kind, wod.cmd.combo);
}

// 효과 사건 통로(STEP 24). 박과 렙 사건을 이름(core/fx.js)으로 바꿔 듣는 쪽에 나눠 준다.
// 지금 듣는 쪽은 화면 연출(feel-model)과 패드 진동이고, STEP 44 의 소리도 여기서 듣는다.
const fx = createFxBus({ onError: (err, e) => console.warn('[fx]', e?.name, err) });
const fxRecent = []; // 개발 훅용: 최근 효과 사건 이름
fx.on('*', (e) => {
  syncFeelSession();
  pushFeel(game.feel, e.name, game.feelT, { ex: e.ex });
  fxRecent.push(e.name);
  if (fxRecent.length > 50) fxRecent.shift();
});

// 박 사건을 화면 글과 효과음으로. ex 는 이 사건이 난 운동(마지막 렙에서 운동이 바뀌어도 그 렙의 운동).
function emit(events, ex = wod.ex) {
  for (const e of events) {
    if (e === 'tap' || e === 'tapNote') sNote(wod.cmd.last?.kind);
    else if (e === 'tapEarly') sNote('early');
    else if (e === 'tapMiss') sNote('miss');
  }
  for (const e of fxEventsOf(events, { ex, last: wod.cmd.last, combo: wod.cmd.combo })) fx.emit(e);
}

// 새 판(다시 하기, 연습 시작과 운동 바꾸기, WOD 바꾸기, 박스에서 나가기)은 코어가 시계를 새로 만든다(core/wod.js).
// 그 시계가 바뀐 것을 보고 지난 판의 연출과 데드리프트 그림의 자취, 따라가기를 버린다(STEP 24-1).
// 길마다 부르지 않고 한곳에서 보는 것은 새 판을 여는 길이 여럿이라(대회, 첫날 안내, 개발 훅) 하나를 빠뜨리기 쉬워서다.
// 판이 끝나도(done) 시계는 그대로라 마지막 렙과 판 끝 효과는 끝까지 잦아든다.
function syncFeelSession() {
  if (game.feelClock === wod.clock) return;
  game.feelClock = wod.clock;
  game.drawBase = 0;
  resetFeel(game.feel);
  resetTrail(game.dlTrail);
  snapFollower(game.dlView, wod.dl.progress);
  snapFollower(game.skiView, wod.ski?.pos ?? 0);
  resetCarry(game.rowCarry);
  resetCarry(game.skiCarry);
  game.wheelBase = 0;
  resetTrail(game.thSquatTrail);
  resetTrail(game.thPressTrail);
  snapFollower(game.thSquatView, wod.th?.squat ?? 0);
  snapFollower(game.thPressView, wod.th?.press ?? 0);
}

// stepWod 한 번.
function stepOnce(raw, dt) {
  syncFeelSession();
  const before = wod.phase;
  const ex = wod.ex;
  if (before === 'run' && !wod.practice && !wod.free) game.runId ??= newRunId();
  game.feelT += dt;
  const clock0 = wod.clock;
  const core0 = currentCore(wod);
  const events = stepWod(wod, raw, dt);
  // 연습과 자유 모드는 시간 제한에 닿으면 시계만 처음으로 돌린다(core/wod.js 의 stepFree). 새 판이 아니라서
  // 연출과 그림의 자취, 따라가기를 버리지 않고 그림 시간도 이어 간다. 버리면 데드리프트 손이 0.06 m,
  // 스러스터와 스키에르그 손이 0.3 m 넘게 한 프레임에 튀었다(STEP 27). stepWod 안에서 시계를 바꾸는 길은 이것뿐이다.
  // 사건(emit)보다 먼저 한다. 효과 사건을 듣는 쪽도 syncFeelSession 을 불러서, 늦으면 새 판으로 잘못 보고 버린다
  if (wod.clock !== clock0 && clock0.done && (wod.practice || wod.free)) {
    game.drawBase += clock0.real;
    game.feelClock = wod.clock;
  }
  // 로잉과 스키에르그 연습은 목표 거리를 채운 걸음에 코어를 새로 만든다(캐치 자세부터). 그림은 젓던 자세에서 이어 준다
  if (wod.practice && wod.ex === ex && isMeterEx(ex) && core0?.done && currentCore(wod) !== core0) carryMeterRestart(ex, core0);
  emit(events, ex);
  if (before === 'run' && wod.phase === 'done' && !wod.practice && !wod.free) recordLifts();
  settleRunIfDone();
}

// 로잉 그림에 넣는 자세 값(코어 값과 회복 때 드는 높이)
const rowPoseOf = (r) => ({ legs: r.legs, body: r.body, arms: r.arms, lift: recoveryLift(r.phase, r.pos) });

// 연습 거리 목표를 채우고 새 코어로 바뀐 걸음. old 는 옛 코어가 이 걸음까지 간 값이다
function carryMeterRestart(ex, old) {
  const t = game.drawBase + wod.clock.real; // drawGym 의 그림 시간과 같은 눈금
  game.wheelBase += old.distance ?? 0;
  if (ex === 'rowing') startCarry(game.rowCarry, t, rowPoseOf(old), rowPoseOf(wod.row));
  else if (ex === 'skierg') startCarry(game.skiCarry, t, { pos: old.pos }, { pos: wod.ski.pos });
}

// 지갑을 바꾸고 저장한다(보상, 개발 훅, 나중의 상점 화면이 같은 길로)
// 지난 정산의 일지 저장이 밀려 있으면(pairDirty) 일지와 지갑을 같이 다시 쓴다. 평소에는 지갑만 쓴다.
// 일지와 지갑을 같이 쓴 경우만 그 결과(commitPair)를 돌려준다. 지갑만 쓴 경우는 null.
function setWallet(next) {
  game.wallet = next;
  let commit = null;
  if (game.pairDirty) {
    commit = commitPair(safeStorage(), game.wallet, game.log);
    game.pairDirty = needsRetry(commit);
  } else saveWallet(safeStorage(), next);
  applyPlayerLook(); // 입은 옷이 바뀌면 게임 안 선수에 바로 입힌다
  return commit;
}

// 선수를 세운다: 장면에 올리고, 리그를 뜨고, 월드 화면에 알린다. 이미 선수가 있으면(성별이 바뀌어 모델이 다를 때)
// 새 선수를 먼저 다 만든 뒤에 자리를 넘겨받고 옛 선수를 버린다. 새 선수를 못 만들면 옛 선수를 그대로 둔다.
function mountPlayer(look, old = null) {
  let player = null;
  try {
    player = createPlayer(look);
    const rig = createRig(player.scene);
    if (old) {
      player.scene.position.copy(old.scene.position);
      player.scene.rotation.copy(old.scene.rotation);
      player.scene.visible = old.scene.visible;
      disposePlayer(old);
    }
    view.scene.add(player.scene);
    game.model.player = player;
    game.rig = rig;
    worldView.setAthlete(player.scene, rig);
    return player;
  } catch (err) {
    console.warn('[wod-sim] 선수 모델을 새로 세우지 못함', err);
    if (player && player !== game.model.player) disposePlayer(player);
    return old;
  }
}

// 프로필(성별, 외모)과 지갑(입은 옷)으로 게임 안 선수의 look 을 다시 입힌다.
// 같은 모델 안의 바뀜(색, 머리, 옷)은 뼈대를 건드리지 않는다. 성별이 바뀌면 모델이 달라 선수와 리그를 새로 만든다.
function applyPlayerLook() {
  const player = game.model.player;
  if (!player) return;
  const look = lookFrom(game.profile, game.wallet);
  if (playerNeedsRebuild(player, look)) {
    const next = mountPlayer(look, player);
    if (next !== player) return;
  }
  applyLook(game.model.player, look);
}

// 옷장(집의 옷장 앞에서 E). 입기와 사기는 지갑을 바꾸고 저장한다.
const wardrobe = createWardrobe({
  getWallet: () => game.wallet,
  setWallet,
  getProfile: () => game.profile,
  onRecreate: () => openCharacterCreator(),
});

// 설정(소리, 움직임 줄이기, 첫 안내). 바꾸면 저장하고 바로 반영한다. 못 저장해도 이번 방문에는 그대로 적용된다.
const motionQuery =
  typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
const osPrefersReduced = () => motionQuery?.matches === true;
const reducedNow = () => motionReduced(game.settings, osPrefersReduced());
function applySettings() {
  setMuted(game.settings.muted);
  document.documentElement.classList.toggle('reduce-motion', reducedNow());
  setHintPref(hintPrefOf(game.settings)); // 안내 글자 표기(자동, 항상 키보드, 항상 패드)
}
function setSettings(patch) {
  game.settings = patchSettings(game.settings, patch);
  saveSettings(safeStorage(), game.settings);
  applySettings();
  help.refresh();
  return game.settings;
}
// 시간 압축 배속을 다음 값으로 돌린다. 판이 돌고 있거나 연습 중일 때는 안 바뀐다. 바뀌면 true
function cycleTimeScale() {
  if (wod.phase === 'run' || wod.practice) return false;
  const next = nextTimeScaleSetting(game.settings);
  if (!setWodTimeScale(wod, next)) return false;
  setSettings({ timeScale: next });
  draw();
  return true;
}
motionQuery?.addEventListener?.('change', applySettings); // OS 설정이 바뀌면 따라간다(직접 정하지 않았을 때)
applySettings();
setWodTimeScale(wod, timeScaleOf(game.settings)); // 저장된 시간 압축 배속(실시간이 기본이라 저장에는 안 붙는다)

// 도움말(H). 조작 키, 하루 흐름, 소리와 움직임 줄이기. 첫 방문에는 캐릭터를 만든 직후 한 번 자동으로 뜬다.
const help = createHelp({
  getView: () => ({
    sound: soundLabel(game.settings),
    motion: motionLabel(game.settings, osPrefersReduced()),
    hint: hintPrefLabel(game.settings),
    pad: padEnabledLabel(game.settings),
    deadzone: deadzoneLabel(game.settings),
    rumble: rumbleLabel(game.settings),
  }),
  onToggle: (what) => {
    if (what === 'sound') setSettings({ muted: !game.settings.muted });
    else if (what === 'hint') setSettings({ hintMode: nextHintPref(game.settings) });
    else if (what === 'pad') setSettings({ padEnabled: !padEnabledOf(game.settings) });
    else if (what === 'deadzone') setSettings({ deadzone: nextDeadzone(game.settings) });
    else if (what === 'rumble') setSettings({ rumble: !rumbleEnabledOf(game.settings) });
    else setSettings({ reduceMotion: nextReduceMotion(game.settings, osPrefersReduced()) });
  },
  onClose: () => {
    if (!game.settings.introSeen) setSettings({ introSeen: true });
  },
  save: {
    exportSave: exportSaveFile,
    prepareImport: (text) => {
      const r = prepareImport(text);
      return r.ok ? { ok: true, message: r.message, commit: () => commitImport(r.parsed) } : r;
    },
    quarantine: {
      list: () => guardedStorage()?.quarantined() ?? [],
      download: downloadQuarantine,
      remove: removeQuarantine,
    },
  },
});
// ---- 저장 파일(STEP 16): 내보내기와 가져오기. 검증과 적용은 core/save-file.js, 여기는 연결만 한다. ----
const failure = (reason, extra = {}) => ({
  ok: false,
  reason,
  message: rejectMessage(reason, extra.key),
  ...extra,
});

// 다른 창(같은 브라우저의 다른 탭)이 이 게임의 저장을 바꾸면, 이 탭의 메모리는 낡은 것이 된다. 그대로 두면 다음 저장이
// 다른 창의 저장을 덮어쓰니 저장소를 닫고 새로고침을 안내한다. 이 탭 자신의 쓰기는 이 이벤트를 일으키지 않는다.
window.addEventListener('storage', (e) => {
  if (storageFrozen) return;
  const real = realStorage();
  if (!real || (e.storageArea && e.storageArea !== real)) return;
  if (!isSaveKeyChange(e.key)) return;
  storageFrozen = true;
  showReloadBanner('다른 창에서 저장이 바뀌었어요. 새로고침해 주세요');
});

// 지금 저장소의 허용 키를 파일 글로 만든다. 내보내기는 읽기만 해야 하니 저장소가 닫힌 탭에서는 밀려 있던
// 지갑과 일지 쌍을 다시 쓰지 않는다(낡은 메모리로 새 저장을 덮을 수 있다).
function buildSaveText() {
  if (game.pairDirty && !storageFrozen)
    game.pairDirty = needsRetry(commitPair(guardedStorage(), game.wallet, game.log));
  const now = new Date();
  const r = buildSaveFile(realStorage(), { exportedAt: now.toISOString() });
  if (!r.ok) return failure(r.reason, { key: r.key });
  return { ok: true, text: r.text, fileName: saveFileName(now), count: r.count };
}

function exportSaveFile() {
  const r = buildSaveText();
  if (!r.ok) return r;
  try {
    downloadText(r.fileName, r.text);
  } catch {
    return failure('download');
  }
  // 브라우저가 실제로 파일을 저장했는지는 알 수 없다(막히거나 취소될 수 있다). 시작했다는 것까지만 말한다.
  return { ok: true, message: `내려받기를 시작했어요: ${r.fileName}` };
}

// 깨져서 따로 보관한 저장 하나를 원문 그대로 내려받게 한다(STEP 17). 파일 이름: wod-sim-broken-지갑 키 이름-날짜.txt
function downloadQuarantine(key) {
  const text = guardedStorage()?.quarantineText(key) ?? null;
  if (text === null) return { ok: false, message: '보관된 저장을 읽지 못했어요' };
  const name = saveFileName(new Date()).replace(
    /^wod-sim-save-(\d+)\.json$/,
    `wod-sim-broken-${key.replace(/^wod-sim\./, '')}-$1.txt`,
  );
  try {
    downloadText(name, text, 'text/plain');
  } catch {
    return { ok: false, message: rejectMessage('download') };
  }
  return { ok: true, message: `내려받기를 시작했어요: ${name}` };
}

// 보관된 깨진 저장 하나를 지운다(STEP 17). 본 저장과 lastGood 은 건드리지 않는다.
function removeQuarantine(key) {
  const ok = guardedStorage()?.removeQuarantine(key) ?? false;
  return { ok, message: ok ? '보관본을 지웠어요' : '보관본을 지우지 못했어요' };
}

// 파일 글을 검증하고 무엇이 바뀌는지 만든다. 저장은 건드리지 않는다.
function prepareImport(text) {
  if (wod.phase === 'run' || game.busy) return failure('busy');
  if (!realStorage()) return failure('no-storage');
  const parsed = parseSaveFile(text);
  if (!parsed.ok) return failure(parsed.reason, { key: parsed.key });
  const plan = planImport(parsed, realStorage());
  return { ok: true, parsed, plan, message: confirmText(plan) };
}

// 가져온 저장을 쓰고 페이지를 새로고침한다. 새로고침이 가장 안전한 이유: 지갑, 일지, 능력치, 하루, 대회, 프로필, 원판 구성이
// 메모리에 따로따로 올라가 있고 모델과 화면에도 입혀져 있어서, 하나씩 다시 읽어 맞추면 빠뜨리기 쉽다. 새로고침하면
// 평소 시작과 똑같은 길로 저장을 읽으니 지갑과 일지 보정(reconcileWallet)도 그대로 돈다. 저장을 쓴 직후 저장소를 닫아
// 옛 메모리 상태가 새 저장을 덮어쓰지 못하게 한다. 새로고침이 몇 초 안에 안 되면(브라우저가 막는 등) 조용히 멈춰 있지
// 않도록 「새로고침해 주세요」 띠를 띄운다. reloadMs 가 null 이면 새로고침도 띠도 없다(시험용).
function commitImport(
  parsed,
  { reloadMs = 700, reload = () => window.location.reload(), bannerMs = 3000 } = {},
) {
  if (wod.phase === 'run' || game.busy) return failure('busy');
  const r = applyImport(realStorage(), parsed);
  if (!r.ok) return failure(r.reason, { key: r.key });
  storageFrozen = true;
  if (reloadMs !== null) {
    setTimeout(reload, reloadMs);
    setTimeout(() => showReloadBanner('저장을 가져왔어요. 새로고침해 주세요'), reloadMs + bannerMs);
  }
  return { ok: true, wrote: r.wrote, message: '가져왔어요. 잠시 뒤 다시 시작해요' };
}

function tryOpenHelp() {
  const ok = canOpenHelp({
    phase: game.scene === SCENE_GYM ? wod.phase : 'ready',
    busy: game.busy,
    otherOpen: wardrobe.isOpen() || characterCreator.isOpen() || game.box.talk.open,
    helpOpen: help.isOpen(),
  });
  if (ok) help.open();
  return ok;
}

// 시작 화면의 훈련일지 글: 지금 조건(WOD, 조작, 바벨 무게)의 내 최고와 최근 세 판. 바뀔 때만 DOM 을 만진다.
let startLogKey = '';
function refreshStartLog() {
  const el = document.getElementById('start-log');
  if (!el || wod.phase !== 'ready' || wod.practice) return;
  const lb = totalLb(game.barbell);
  const stats = athleteLine(game.athlete);
  const today = dayLine(game.day);
  const plan = planLine(todayPlan(game.day, game.log), (id) => getWod(id).short);
  const ev = eventLine(game.day);
  const goal = goalLine({ log: game.log, day: game.day });
  const comp = game.comp
    ? compLine(game.comp.compId, game.career, { log: game.log, day: game.day })
    : '';
  const key = `${wod.def.id}|${wod.mode}|${lb}|${game.log.entries.length}|${game.log.entries.at(-1)?.runId}|${stats}|${today}|${plan}|${ev}|${goal}|${comp}`;
  if (key === startLogKey) return;
  startLogKey = key;
  const best = bestOf(game.log, {
    wodId: wod.def.id,
    wodVersion: wod.def.version,
    mode: wod.mode,
    totalLb: lb,
  });
  const recent = recentEntries(game.log, 3).map(
    (e) => `${getWod(e.wodId).short} ${scoreText(e)} (${e.mode}, ${e.totalLb} lb)`,
  );
  const lines = [
    today,
    plan,
    ev,
    goal,
    comp,
    `능력치 ${stats}`,
    bestLine(best),
    ...(recent.length ? ['최근 기록', ...recent] : []),
  ].filter(Boolean);
  el.textContent = lines.join('\n');
  el.hidden = lines.length === 0;
}

// 판 id: 기록이 걸린 판마다 하나. 시각과 순번으로 만든다(코어는 시계를 모르니 여기서 만든다).
function newRunId() {
  game.runSeq += 1;
  return `r${Date.now().toString(36)}-${game.runSeq.toString(36)}`;
}

// 판이 끝난 순간 한 번만 결과를 지갑과 훈련일지에 반영하고 결과 화면에 보여 준다. 판이 다시 준비 상태가 되면 표시를 비운다.
// settled 는 실행 중에만 있는 표시라, 같은 runId 가 일지에 있으면 한 번 더 불려도 보상을 주지 않는다.
function settleRunIfDone() {
  const line = document.getElementById('res-reward');
  const bestEl = document.getElementById('res-best');
  const growEl = document.getElementById('res-growth');
  const compEl = document.getElementById('res-comp');
  if (wod.phase !== 'done') {
    game.settled = false;
    if (wod.phase === 'ready') game.runId = null;
    if (line && line.textContent) line.textContent = '';
    if (bestEl && bestEl.textContent) bestEl.textContent = '';
    if (bestEl) bestEl.hidden = true;
    if (growEl) {
      growEl.textContent = '';
      growEl.hidden = true;
    }
    if (compEl) {
      compEl.textContent = '';
      compEl.hidden = true;
    }
    return;
  }
  if (game.settled) return;
  game.settled = true;
  const base = summarizeWod(wod);
  if (!base) return;
  // 처음 해 보는 WOD 는 한 번 보너스를 받는다(정산 전에 일지로 가른다)
  const summary = isFirstRun(game.log, wod.def.id) ? { ...base, firstRun: true } : base;
  game.runId ??= newRunId();
  const runId = game.runId;
  const r = settleOnce(game.wallet, game.log, runId, summary, ({ wallet, reward }) =>
    entryFromWod(wod, {
      runId,
      at: Date.now(),
      totalLb: totalLb(game.barbell),
      day: game.day.day,
      reward,
      level: wallet.level,
      form: summary.form,
    }),
  );
  if (!r.ok) return;
  // 일지와 지갑은 키가 둘이라 한꺼번에 쓰고, 한쪽이 실패하면 둘 다 안 쓴 것으로 되돌린다. 실패하면 다음 저장 때 다시 쓴다.
  game.log = r.log;
  game.pairDirty = true;
  const commit = setWallet(r.wallet);
  game.lastReward = r.reward;
  game.lastRecord = r.record;
  // 능력치는 같은 판에서 한 번만 큰다(일지가 중복 정산을 막으므로 여기는 ok 일 때만 온다)
  // 피곤한 채로 한 훈련은 덜 큰다(그 판을 시작할 때의 컨디션으로 정한다)
  const grown = growFromEntry(game.athlete, r.entry, {
    pb: r.record.kind === 'pb',
    mul: growthMulOf(r.entry.condition) * rewardMulOf(r.entry.timeScale), // 시간 압축 판은 보상과 같은 배율로 덜 큰다
  });
  game.athlete = grown.athlete;
  game.lastGrowth = grown.gain;
  saveAthlete(safeStorage(), game.athlete);
  setWodAthlete(wod, game.athlete);
  // 기록 판을 하나 끝냈으니 오늘 컨디션이 닳는다(다음 판의 시작 체력에 반영된다)
  game.day = afterRun(game.day, r.entry);
  saveDay(safeStorage(), game.day);
  setWodCondition(wod, game.day.condition);
  if (growEl) {
    const text = growthLine(grown.gain);
    growEl.textContent = text;
    growEl.hidden = !text;
  }
  if (line) line.textContent = rewardLine(r.reward) + pairFailNote(commit);
  if (bestEl) {
    const text = recordLine(r.record, bestOf(game.log, r.entry));
    bestEl.textContent = text;
    bestEl.hidden = !text;
  }
  const compText = applyCompetition(r.entry);
  if (compEl) {
    compEl.textContent = compText;
    compEl.hidden = !compText;
  }
}

// 접수판으로 들어온 판이면 순위와 메달, 보너스를 반영한다(일지 정산이 처음일 때만 불린다). 결과 글을 돌려준다(없으면 빈 글).
// 접수판으로 들어오지 않았거나, 들어온 뒤 다른 WOD 로 바꿨으면 그냥 훈련 판이다.
function applyCompetition(entry) {
  const comp = game.comp;
  game.comp = null;
  if (!comp) return '';
  const stage = stageOf(comp.compId, comp.stageId);
  if (!stage || entry.wodId !== stage.wodId) return '';
  const cr = resolveRun(game.career, game.wallet, comp.compId, comp.stageId, entry);
  if (!cr.ok) {
    return cr.reason === 'scaled'
      ? `${compOf(comp.compId).minLb} lb 이상으로 해야 대회 순위에 든다. 이번 판은 훈련 기록만 남았다.`
      : '';
  }
  game.career = cr.career;
  saveCareer(safeStorage(), game.career);
  setWallet(cr.wallet);
  game.lastComp = cr.result;
  return `${resultLine(cr.result)}\n${rowsLine(cr.result)}`;
}

// 한 걸음(실제 경과 시간은 잘게 나눠 넣는다)
function advance(sec, rawOverride = null) {
  let used = 0;
  for (const dt of splitDt(sec)) {
    stepOnce(rawOverride ?? rawInput(), dt);
    used += dt;
    if (wod.phase === 'done') break; // 끝난 판에 남은 시간을 더 넣지 않는다
  }
  if (sec > used) game.feelT += sec - used; // 연출 시계는 판이 끝나도 간다(걸린 효과가 잦아들게)
}

// 박스 장면 그리기(기존 그대로)
function drawGym() {
  syncFeelSession(); // 새 시계면 drawBase 와 자취를 먼저 비운다(아래 t 가 지난 판의 drawBase 로 한 프레임 어긋나지 않게)
  const t = game.drawBase + wod.clock.real; // 애니메이션은 정상 속도다(시간 압축은 게임 시계만 빠르다). 연습 시계가 돌아도 이어진다
  hud.update(wod, cmdTotals(wod));
  if (game.wodList && !canPickWod()) game.wodList = false; // 판이 시작되거나 연습, 박스를 나가면 접는다
  hud.paintWodList(game.wodList ? wodListModel(wod.def.id, wod.timeScale) : null);
  platesUi.update();
  applySceneShift(platesUi.shift());
  game.barbellPlates?.setState(game.barbell);
  // 운동 장비는 쓰는 운동에서만 보인다
  // 스러스터는 데드리프트와 같은 바벨, 같은 플랫폼을 쓴다(STEP 25)
  const barbellEx = wod.ex === 'deadlift' || wod.ex === 'thruster';
  const bar = game.model.barbell?.scene;
  if (bar) bar.visible = barbellEx;
  // 데드리프트는 나무 플랫폼 위에서 한다: 윗면(0.05 m)이 y=0 에 오도록 환경을 내린다
  const onPlatform = barbellEx && !!game.model.platform;
  const plat = game.model.platform?.scene;
  if (plat) plat.visible = onPlatform;
  view.env.position.y = onPlatform ? -PLATFORM_H : 0;
  const rower = game.model.rowing?.scene;
  if (rower) rower.visible = wod.ex === 'rowing'; // 로잉 포즈가 선수 발밑으로 옮겨 놓는다
  const ski = game.model.skierg?.scene;
  if (ski) ski.visible = wod.ex === 'skierg';
  const ball = game.model.wallball?.scene;
  if (ball) ball.visible = wod.ex === 'wallball';
  // 운동이 바뀌면(WOD 안 전환, 연습 고르기) 그 운동의 구도로 카메라를 다시 잡는다
  const frame = frameFor(wod.ex);
  if (view.frame !== frame) {
    view.frame = frame;
    view.resize();
  }
  // 손맛 연출(STEP 24): 지금 걸린 카메라, 느려짐, 바 출렁임, 가장자리 색. 느려짐과 바는 지금 운동의 효과만 받는다.
  const feel = sampleFeel(game.feel, game.feelT, { reduced: reducedNow(), ex: wod.ex });
  game.feelDrawn = feel; // 개발 훅(fx)이 마지막으로 그린 값을 본다
  hud.tint(feel.tint);
  // 히트스톱은 그림만 늦춘다(코어는 실시간 그대로). 데드리프트 그림은 코어의 「delay 초 전」 자세를 따라간다.
  // delay 는 스르륵 늘었다가 스르륵 0 으로 돌아와서, 멈췄다 풀릴 때 밀린 그림을 한꺼번에 따라잡지 않는다.
  // 데드리프트와 스러스터(같은 바벨)만 늦춘다. 버피, 로잉, 스키에르그, 월볼은 카메라, 색, 진동만 받는다.
  pushTrail(game.dlTrail, t, wod.dl.progress);
  if (wod.th) {
    pushTrail(game.thSquatTrail, t, wod.th.squat);
    pushTrail(game.thPressTrail, t, wod.th.press);
  }
  const tp = t - feel.delay;
  if (game.rig) {
    if (wod.ex === 'burpee')
      applyBurpee(game.rig, wod.burpee, { time: t, fatigue: wod.lim?.level ?? 0 });
    else if (wod.ex === 'rowing') {
      const pose = carryAt(game.rowCarry, t, rowPoseOf(wod.row));
      noteDrawn(game.rowCarry, t, pose);
      const state = { ...wod.row, ...pose, distance: wod.row.distance + game.wheelBase };
      applyRowing(game.rig, game.model.rowing?.scene ?? null, state, {
        time: t,
        fatigue: wod.lim?.level ?? 0,
      });
    } else if (wod.ex === 'skierg') {
      // 몸과 손잡이는 pos 하나에서 나온다(core/ski.js 의 bodyAt). 그림은 따라가는 pos 로 다시 구한다.
      const carried = carryAt(game.skiCarry, t, { pos: wod.ski.pos });
      noteDrawn(game.skiCarry, t, carried);
      const pos = followTo(game.skiView, carried.pos, t);
      applySki(
        game.rig,
        ski ?? null,
        { ...wod.ski, ...skiBodyAt(pos), distance: wod.ski.distance + game.wheelBase },
        { time: t, fatigue: wod.lim?.level ?? 0 },
      );
    } else if (wod.ex === 'thruster') {
      // 코어가 일찍 놓으면 앉은 깊이가 한 프레임에 꺾여서 앉기 쪽은 조금 더 느슨하게(0.13 초) 따라간다
      const th = wod.th;
      const squat = followTo(game.thSquatView, trailAt(game.thSquatTrail, tp, th.squat), t, {
        smoothTime: 0.13,
        snapAbove: 9,
      });
      const press = followTo(game.thPressView, trailAt(game.thPressTrail, tp, th.press), t);
      applyThruster(
        game.rig,
        bar ?? null,
        { squat, press, loadRel: th.loadRel },
        { time: tp, fatigue: wod.lim?.level ?? 0, barLift: feel.bar },
      );
    } else if (wod.ex === 'wallball')
      applyWallball(game.rig, ball ?? null, wod.wb, {
        time: t,
        fatigue: wod.lim?.level ?? 0,
        targetH: TARGET_H[game.profile.sex] ?? TARGET_H.male, // 여자는 2.74 m, 남자는 3.05 m 표적
      });
    else
      applyDeadlift(
        game.rig,
        bar ?? null,
        {
          ...wod.dl,
          progress: followTo(game.dlView, trailAt(game.dlTrail, tp, wod.dl.progress), t),
        },
        {
          time: tp,
          restY: barRestHeightM(game.barbell), // 작은 원판이면 바가 더 낮게 놓인다
          barLift: feel.bar, // 락아웃 출렁임, 바닥에 닿을 때의 튕김(움직임 줄이기면 0)
        },
      );
  }
  refreshStartLog();
  game.boxFx?.setTimer(clockText(wod));
  game.boxFx?.setBoard(boardLinesOf(wod.def));
  renderShaken(feel.cam);
}

// 카메라를 연출 양만큼 옮겨 그리고 바로 되돌린다. 카메라 자리는 크기 바뀜과 장면 전환에서만 정하므로 쌓이지 않는다.
const shakeV = new Vector3();
const shakeAxis = new Vector3();
function renderShaken(cam) {
  const c = view.camera;
  const moved = cam[0] !== 0 || cam[1] !== 0 || cam[2] !== 0;
  if (moved) {
    shakeV.set(0, 0, 0);
    shakeV.addScaledVector(shakeAxis.set(1, 0, 0).applyQuaternion(c.quaternion), cam[0]);
    shakeV.addScaledVector(shakeAxis.set(0, 1, 0).applyQuaternion(c.quaternion), cam[1]);
    shakeV.addScaledVector(shakeAxis.set(0, 0, -1).applyQuaternion(c.quaternion), cam[2]);
    c.position.add(shakeV);
  }
  game.feelApplied = moved ? shakeV.length() : 0; // 이번 그림에서 카메라를 실제로 옮긴 거리(개발 훅용)
  try {
    view.renderer.render(view.scene, c);
  } finally {
    // 그리다 예외가 나도 카메라는 제자리로 돌린다(다음 프레임에 흔들림이 쌓이지 않게)
    if (moved) {
      c.position.sub(shakeV);
      c.updateMatrixWorld();
    }
  }
}

// NPC 머리 위 월드 좌표를 화면 픽셀로(이름표가 따라다닌다). 화면 뒤쪽이면 null.
function projectTag(id) {
  boxNpcs.tagPoint(game.box.brains, id, tagV).project(view.camera);
  if (tagV.z > 1) return null;
  tagPx.x = (tagV.x * 0.5 + 0.5) * window.innerWidth;
  tagPx.y = (-tagV.y * 0.5 + 0.5) * window.innerHeight;
  return tagPx;
}

// 월드 화면에 띄울 날짜 글: 집에서는 오늘의 훈련과 지금 몸 줄이 더 붙는다(hud/day-text-model.js)
function worldDayText() {
  return worldDayTextOf({
    place: game.world.place,
    day: game.day,
    log: game.log,
    level: game.wallet.level,
    athlete: game.athlete,
    wodName: (id) => getWod(id).short,
  });
}

// 월드 장면 그리기: dt 는 카메라가 따라가는 데 쓰는 실제 경과 시간(초)
function drawWorld(dt = 0) {
  if (game.busy) return; // 검은 막이 덮인 동안은 마지막 화면 그대로 둔다
  worldView.update(game.world, dt, game.worldTime, view.camera.aspect);
  worldHud.update(
    worldHudModel(
      game.world,
      game.scene,
      skipPlan(game.skip, game.world),
      worldDayText(),
      game.world.station?.kind === 'competition' ? { competition: compPrompt() } : {},
      getHintMode(),
    ),
    game.world,
    getPlace(game.world.place),
  );
  const here = inBox(game.world);
  boxNpcs.update(dt, game.box.brains, here);
  talkHud.update(game.box.talk, here, projectTag);
  view.renderer.render(view.scene, view.camera);
}

function draw(dt = 0) {
  if (game.scene === SCENE_WORLD) {
    hud.tint(null); // 박스에서 걸린 가장자리 색이 월드에 남지 않게
    drawWorld(dt);
  } else drawGym();
}

// ---- 장면 전환(월드와 박스) ----
// 바벨과 로잉 머신은 env 밖에 있어 월드에서는 따로 숨긴다(박스에 들어가면 drawGym 이 다시 켠다)
function hideGymProps() {
  for (const k of ['barbell', 'rowing', 'skierg', 'wallball']) {
    const m = game.model[k]?.scene;
    if (m) m.visible = false;
  }
}

// 장면 하나를 화면에 올린다. 월드 그룹은 한 번 만들어 두고 visible 만 바꾼다.
function applyScene(next) {
  if (next !== game.scene) {
    resetFeel(game.feel); // 장면을 떠나면 걸려 있던 연출을 버린다(돌아왔을 때 지난 번쩍임이 다시 보이지 않게)
    game.wodList = false; // 편 WOD 목록도 접는다(박스에 다시 들어왔을 때 저절로 펴져 있지 않게, STEP 27)
  }
  game.scene = next;
  document.body.dataset.scene = next;
  music?.setScene(next);
  if (next === SCENE_WORLD) {
    applySceneShift({ x: 0, y: 0 });
    view.mode = 'world';
    view.env.visible = false; // 바닥, 박스 모델, 플랫폼, 박스 타이머와 램프(자식 조명 포함)
    for (const l of view.gymLights) l.visible = false;
    hideGymProps();
    worldView.show(game.world.place);
    view.resize();
  } else {
    worldView.hide();
    view.mode = 'gym';
    view.env.visible = true;
    for (const l of view.gymLights) l.visible = true;
    view.frame = frameFor(wod.ex); // 운동마다 정한 구도(월볼은 표적까지 보이게 멀리)
    frameCamera(view.camera, view.frame);
    view.camera.updateProjectionMatrix();
    view.resize();
  }
}

// 바꾸는 일(apply)을 검은 막 사이에 한다. instant 이면 바로 바꾸고 막이 걷히는 모양만 남긴다(개발 훅).
function changeView(apply, instant = false) {
  if (instant || game.busy || reducedNow()) {
    apply();
    worldHud.flash();
    return;
  }
  game.busy = true;
  worldHud.fade(true);
  setTimeout(() => {
    apply();
    game.busy = false;
    worldHud.fade(false);
    draw();
  }, FADE_MS);
}

function enterGymScene(instant) {
  releaseAll(game.winput);
  game.pull = false;
  game.swallow = false;
  changeView(() => applyScene(SCENE_GYM), instant);
}

// 처음 박스에 들어서는 사람(일지가 비었다)은 시작 화면에 첫 WOD 가 올라와 있다(STEP 21-3).
// 문으로 들어올 때만 고른다. 개발 훅(goto, 예전 훅)은 기본 WOD 그대로 둔다. 대회 접수나 자유 훈련, 연습 중에는 건드리지 않는다.
function pickIntroWod() {
  if (game.log.entries.length > 0 || game.comp) return false;
  if (wod.phase !== 'ready' || wod.practice || wod.free) return false;
  return setWodDef(wod, FIRST_WOD_ID);
}

// 침대에서 잔다: 검은 막 사이에 다음 날이 된다. 컨디션이 돌아오고 오늘의 훈련이 정해진다.
// 판이 도는 중이거나 연습, 자유 훈련 중이면 WOD 는 그대로 둔다(날짜와 컨디션만 넘어간다).
function sleepNow(instant = false) {
  if (game.busy || wod.phase === 'run') return false;
  releaseAll(game.winput);
  changeView(() => {
    game.day = applyMorningEvent(sleep(game.day));
    saveDay(safeStorage(), game.day);
    setWodCondition(wod, game.day.condition);
    const plan = todayPlan(game.day, game.log);
    if (plan.wodId && wod.phase === 'ready' && !wod.practice && !wod.free) {
      setWodDef(wod, plan.wodId);
    }
  }, instant);
  return true;
}

// 대회 접수판 안내 문구: 지금 조건에 따라 다르다. 조건이 모자라면 이유가 나오고 E 는 먹지 않는다.
function compPrompt() {
  const ctx = { log: game.log, day: game.day };
  if (!eligibility(FIRST_COMP_ID, ctx).ok) return compLine(FIRST_COMP_ID, game.career, ctx);
  const stage = stageOf(FIRST_COMP_ID, currentStageId(game.career, FIRST_COMP_ID));
  return `E ${compOf(FIRST_COMP_ID).name} ${stage.name} 나가기`;
}

// 대회 접수: 조건이 되면 지금 차례(예선이나 본선)의 WOD 로 맞추고 135 lb 이상으로 바벨을 채운 뒤 운동 장면으로 들어간다.
function enterCompetition(instant = false) {
  if (game.busy || wod.phase === 'run') return false;
  if (!eligibility(FIRST_COMP_ID, { log: game.log, day: game.day }).ok) return false;
  const stageId = currentStageId(game.career, FIRST_COMP_ID);
  const stage = stageOf(FIRST_COMP_ID, stageId);
  wod.free = false;
  if (!setWodDef(wod, stage.wodId)) return false;
  if (totalLb(game.barbell) < compOf(FIRST_COMP_ID).minLb)
    setBarbell(createBarbell({ barId: 'bar45', plates: ['p45'] }));
  game.comp = { compId: FIRST_COMP_ID, stageId };
  enterGymScene(instant);
  return true;
}

// 월드 사건(문 열기)을 화면에 옮긴다
function handleWorldEvents(events, instant = false) {
  noteTravel(game.skip, events);
  if (events.some((e) => e.type === 'station' && e.kind === 'competition')) {
    if (enterCompetition(instant)) return;
  }
  if (events.some((e) => e.type === 'station' && e.kind === 'wardrobe')) {
    releaseAll(game.winput);
    wardrobe.open();
  }
  if (events.some((e) => e.type === 'station' && e.kind === 'bed')) sleepNow(instant);
  const next = sceneAfterEvents(game.scene, events);
  if (next.changed) {
    pickIntroWod();
    enterGymScene(instant);
    return;
  }
  if (events.some((e) => e.type === 'travel')) {
    changeView(() => worldView.show(game.world.place), instant);
  }
}

// 박스에서 나가기(단추, Esc): 시작 대기나 끝난 판에서만. 나가면서 판을 처음 상태로 돌리고 동네 박스 문 앞에 선다.
function leaveGym(instant = false) {
  if (game.busy) return false;
  const r = sceneAfterLeave(game.scene, wod.phase);
  if (!r.changed) return false;
  resetWod(wod);
  game.bot = null;
  game.comp = null; // 박스에서 나가면 접수한 대회 판은 취소된다(다시 접수판에서 E)
  game.pull = false;
  game.swallow = false;
  arriveInBox(game.world); // 운동 장면에서 나오면 박스 안 운동 자리 앞에 선다
  finishWorkout(game.box); // 박스로 돌아왔다: 박스를 떠날 때까지 NPC 대사는 운동 후 묶음이다
  releaseAll(game.winput);
  changeView(() => applyScene(SCENE_WORLD), instant);
  return true;
}

// 걷기 건너뛰기(동네에서만): 집에서 왔으면 박스 앞, 박스에서 왔으면 집 앞으로 바로 선다. 건너뛰었으면 true.
function skipWalk(instant = false) {
  if (game.busy || game.scene !== SCENE_WORLD || !skipPlan(game.skip, game.world)) return false;
  releaseAll(game.winput);
  changeView(() => {
    applySkip(game.skip, game.world);
    worldView.show(game.world.place);
    stepBox(game.box, game.world, 1 / 60);
    draw(0);
  }, instant);
  return true;
}

worldHud.onSkip(() => skipWalk());

// 월드 한 프레임(걷기와 문 열기). dt 는 실제 경과 시간
function stepWorldFrame(dt) {
  game.worldTime += dt;
  const pressed = takeInteract(game.winput);
  if (game.busy) return;
  const interact = takeBoxTalk(game.box, game.world, pressed); // 문과 운동이 먼저, 그 밖이면 NPC 에게 말을 건다
  const events = [];
  splitDt(dt).forEach((c, i) => {
    events.push(...stepWorld(game.world, worldInputOf(game.winput, i === 0 && interact), c));
    stepBox(game.box, game.world, c);
  });
  if (events.length) handleWorldEvents(routeBoxEvents(game.world, events));
}

let last = performance.now();
// 프레임 시간 집계(개발 훅 perf 가 읽는다). 탭이 가려져 1초 넘게 벌어진 프레임은 세지 않는다.
const perfStat = { frames: 0, sumMs: 0, maxMs: 0 };
function frame(now) {
  gamepad.poll(); // 패드 눌림은 키 이벤트로 바뀌어 이번 프레임 계산에 들어간다
  tickAbortNote();
  const ms = now - last;
  if (last > 0 && ms > 0 && ms < 1000) {
    perfStat.frames += 1;
    perfStat.sumMs += ms;
    perfStat.maxMs = Math.max(perfStat.maxMs, ms);
  }
  if (!game.manual) {
    const elapsed = (now - last) / 1000;
    if (game.scene === SCENE_WORLD) {
      const dt = frameDt(elapsed);
      stepWorldFrame(dt);
      draw(dt);
    } else {
      // 기록이 걸린 판은 탭이 가려졌거나 프레임이 밀려도 실제 경과 시간만큼 간다(시계가 느려지지 않게). 그 밖은 한 프레임에 조금만.
      const realtime = isRealtimeRun(wod);
      // 시간 압축 판은 게임 시계가 배속만큼 빨리 가므로, 남은 실제 초는 배속으로 나눈다
      advance(
        frameDt(elapsed, {
          realtime,
          remainingSec: (wod.clock.timeCapSec - wod.clock.t) / wodTimeScale(wod),
        }),
      );
      draw(frameDt(elapsed));
    }
  }
  last = now;
  requestAnimationFrame(frame);
}

// 시작 화면에서 WOD 를 고를 수 있는 때(STEP 27 목록). 원판 패널과 같은 때다: 박스 장면의 시작 대기, 연습이나 자유 훈련이 아님
const canPickWod = () =>
  game.scene === SCENE_GYM && game.ready && wod.phase === 'ready' && !wod.practice && !wod.free;

// 위아래(패드는 십자키나 왼쪽 스틱): 처음 누르면 목록만 펴고, 편 뒤로는 목록 순서로 한 칸씩 고른다(STEP 27).
// 고르는 즉시 WOD 가 바뀌어 화이트보드도 따라 바뀐다. 시작은 원래대로 스페이스(패드 A)다
function stepWodList(dir) {
  if (!canPickWod()) return false;
  if (!game.wodList) game.wodList = true;
  else setWodDef(wod, stepListId(wod.def.id, dir));
  draw();
  return true;
}

// W 키: 시작 대기에서 다음 WOD 로(도는 중이나 연습 중에는 안 바뀐다)
function chooseNextWod() {
  if (wod.phase === 'run' || wod.practice) return;
  setWodDef(wod, nextWodId(wod.def.id));
  draw();
}

function restart() {
  resetWod(wod);
  game.runId = null; // 포기하거나 다시 하면 그 판의 id 는 버린다
  game.swallow = game.pull; // 누르고 있던 스페이스로 바로 시작하지 않는다
  game.bot = null;
  draw();
}

// 기록이 걸린 판이 도는 중에는 시계가 멈추지 않아 일시정지가 없다(core/clock.js). 대신 실수로 판을 날리지 않게
// 포기(R, 옆 패널의 WOD 시작 화면)는 두 번 눌러야 하고, 박스에서 나가기(Esc)는 막혀 있다는 이유를 알려 준다(STEP 23).
// 연습, 자유 모드, 시작 대기, 끝난 뒤에는 지금처럼 바로 된다.
const abortGuard = createAbortGuard();
let abortNote = null; // { until } 안내 글이 떠 있는 동안
const nowSec = () => performance.now() / 1000;
const inRecordRun = () => wod.phase === 'run' && !wod.practice && !wod.free;
function showAbortNote(action) {
  abortNote = { until: nowSec() + ABORT_CONFIRM_SEC };
  hud.abortHint(abortText(action, getHintMode()));
}
function clearAbortNote() {
  abortNote = null;
  abortGuard.cancel();
  hud.abortHint(null);
}
// 안내 글의 시간이 다했거나 판이 끝났으면 걷는다(프레임마다 부른다)
function tickAbortNote() {
  if (abortNote && (!inRecordRun() || nowSec() > abortNote.until)) clearAbortNote();
}
function requestRestart() {
  if (!inRecordRun()) {
    restart();
    return;
  }
  if (abortGuard.press('restart', nowSec()) === 'go') {
    clearAbortNote();
    restart();
  } else {
    showAbortNote('restart');
  }
}
function requestLeave() {
  if (inRecordRun()) {
    // 「R 두 번」이라고 말하니 앞서 누른 R 한 번은 무른다(글과 실제 동작을 맞춘다)
    abortGuard.cancel();
    showAbortNote('leave');
    return false;
  }
  return leaveGym();
}

// 연습: 옆 패널(또는 1, 2, 3 키)로 운동 하나를 점수 없이 해 본다. WOD 도중에는 안 된다.
// 4 5 6 7 은 시작 화면의 원판 목표 키라서 STEP 25 새 운동은 8 9 0 이다.
// 패드는 버튼이 모자라 같은 버튼을 한 번 더 누르면 짝 운동이다(core/gamepad.js 의 PRACTICE_PAIRS)
const PRACTICE_KEY = {
  Digit1: 'deadlift',
  Digit2: 'burpee',
  Digit3: 'rowing',
  Digit8: 'skierg',
  Digit9: 'wallball',
  Digit0: 'thruster',
};
const practiceCodeOf = (ex) => Object.keys(PRACTICE_KEY).find((k) => PRACTICE_KEY[k] === ex) ?? null;
function practice(ex) {
  if (!startPractice(wod, ex)) return;
  game.swallow = game.pull; // 누르고 있던 스페이스는 새 운동의 첫 입력이 아니다
  draw();
}
document.getElementById('side').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  b.blur(); // 포커스가 남으면 스페이스와 방향키가 버튼에 먹힌다
  if (b.id === 'side-leave') requestLeave();
  else if (b.dataset.ex) practice(b.dataset.ex);
  else requestRestart();
});

// 글을 치는 칸(음악 검색 등)에서는 H 가 글자다
function isTypingTarget(t) {
  return (
    t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
  );
}

// 월드에서의 키: 방향키는 누르고 있는 동안 걷고, E 는 한 번 눌림이다.
// 운동 키(스페이스, Tab, 1 2 3 8 9 0, R, M)는 박스 입력으로 새지 않게 여기서 끝낸다.
function onWorldKey(e) {
  if (WALK_CODES[e.code]) {
    e.preventDefault(); // 페이지 스크롤과 포커스 이동을 막는다
    pressKey(game.winput, e.code, e.repeat);
  } else if (RUN_CODES[e.code] || e.code === 'KeyE') {
    pressKey(game.winput, e.code, e.repeat);
  } else if (e.code === 'KeyN') {
    if (!e.repeat) worldHud.toggleMap();
  } else if (e.code === SKIP_CODE) {
    if (!e.repeat) skipWalk();
  } else if (WORLD_BLOCKED_KEYS.has(e.code)) {
    if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
  }
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyH' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e.target)) {
    if (!e.repeat && tryOpenHelp()) e.preventDefault();
    return; // H 는 다른 곳에서 쓰지 않는다
  }
  if (game.scene === SCENE_WORLD) {
    onWorldKey(e);
    return;
  }
  if (e.code === 'Escape') {
    if (!e.repeat) requestLeave();
    return;
  }
  if (platesUi.handleKey(e)) return; // 원판 패널 키(방향키 좌우, Enter, Backspace, Delete, B, 4 5 6 7)
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
    e.preventDefault();
    stepWodList(e.code === 'ArrowUp' ? -1 : 1); // 시작 화면 WOD 목록(STEP 27). 꾹 누르면 키 반복으로 이어 고른다
    return;
  }
  if (ARROWS.has(e.code)) {
    e.preventDefault(); // 박스 안에서 방향키는 쓰지 않는다. 페이지 스크롤과 포커스 이동만 막는다
    return;
  }
  if (PRACTICE_KEY[e.code]) {
    if (!e.repeat) practice(PRACTICE_KEY[e.code]);
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (e.repeat) return;
    if (!game.ready) return; // 불러오는 동안은 시작할 수 없다
    if (wod.phase === 'ready' && !wod.free && !wod.practice) {
      game.runId = null; // 새 판은 새 id 를 받는다(옛 판 id 를 물려받지 않게)
      startWod(wod);
      game.swallow = true;
    }
    game.pull = true;
  } else if (e.code === 'Tab') {
    e.preventDefault(); // 포커스가 브라우저 바깥으로 새지 않게 막는다(조작 바꾸기는 없어졌다)
  } else if (e.code === 'KeyW') {
    if (e.repeat) return;
    chooseNextWod();
  } else if (e.code === 'KeyR') {
    if (e.repeat) return;
    requestRestart();
  } else if (e.code === 'KeyM') {
    if (e.repeat) return;
    setSettings({ muted: !game.settings.muted }); // 렙 외침 소리 켜고 끄기(저장한다)
  } else if (e.code === 'KeyT') {
    if (e.repeat) return;
    cycleTimeScale(); // 시간 압축 배속 바꾸기(실시간, 5배, 10배, 30배). 시작 전에만
  }
});
window.addEventListener('keyup', (e) => {
  releaseKey(game.winput, e.code);
  if (e.code === 'Space') {
    game.pull = false;
    game.swallow = false;
  }
});
// 창을 벗어나면 누른 키가 안 떼어진 채 남지 않게
function releaseEverything() {
  releaseAll(game.winput);
  game.pull = false;
  game.swallow = false;
}
window.addEventListener('blur', releaseEverything);
document.addEventListener('visibilitychange', releaseEverything);

// 컨트롤러: 패드 입력을 같은 keydown, keyup 으로 만들어 위의 키 처리로 합류시킨다(처리는 한 군데뿐).
// 글 치는 칸이나 슬라이더에 포커스가 있으면(키보드의 H 와 같은 isTypingTarget) 패드는 막힌다.
function padContext() {
  if (document.visibilityState === 'hidden' || !document.hasFocus()) return null;
  if (isTypingTarget(document.activeElement)) return null;
  if (help.isOpen() || wardrobe.isOpen() || characterCreator.isOpen()) return 'menu';
  return game.scene === SCENE_WORLD ? 'world' : 'gym';
}
// 안내 글자 표기(STEP 18): 마지막으로 쓴 입력 장치를 따른다. 패드가 만든 가짜 keydown 은 emitGuard 로 가려내
// 키보드로 치지 않는다(body 로 보내는 동안만 켜지고 끝나면 이전 값으로 돌아간다. 동기라 다른 키 이벤트와 섞이지 않는다).
const emitGuard = createEmitGuard();
const mouseGate = createMouseGate();
window.addEventListener(
  'keydown',
  () => {
    if (!emitGuard.isEmitting()) setHintDevice('keyboard');
  },
  true,
);
window.addEventListener('pointerdown', () => setHintDevice('keyboard'), true);
// 마우스는 짧은 시간에 몇 픽셀 이상 움직였을 때만(가만히 놓인 마우스, 움직임 0 합성 이벤트, 책상 진동은 치지 않는다)
window.addEventListener(
  'mousemove',
  (e) => {
    if (mouseGate.feed(e.movementX, e.movementY, e.timeStamp)) setHintDevice('keyboard');
  },
  true,
);
const gamepad = createGamepadBridge({
  getPads: () => navigator.getGamepads?.() ?? [],
  context: padContext,
  // 설정의 패드 끄기와 스틱 데드존(둘 다 바꾸면 바로 먹는다)
  isEnabled: () => padEnabledOf(game.settings),
  getTune: () => stickTuneOf(deadzoneOf(game.settings)),
  // 패드 버튼이 새로 눌리면(매핑이 없는 버튼도) 안내 글자를 패드 표기로
  onActivity: () => setHintDevice('pad'),
  // 연습 중인 운동의 키 코드. 같은 패드 버튼을 또 누르면 짝 운동으로 바뀐다(STEP 25-1)
  getPractice: () => (wod.practice ? practiceCodeOf(wod.ex) : null),
  // 진짜 키처럼 body 에서 올려 보낸다(window 에 바로 쏘면 캡처 단계 메뉴가 먼저 못 가로챈다)
  emit: ({ type, code, repeat }) =>
    emitGuard.run(() =>
      document.body.dispatchEvent(
        new KeyboardEvent(type === 'down' ? 'keydown' : 'keyup', {
          code,
          repeat: !!repeat,
          bubbles: true,
          cancelable: true,
        }),
      ),
    ),
  // 칸에 포커스가 있는 동안 패드가 막히므로, B 로 칸에서 빠져나온다(키보드 Esc 가 칸을 blur 하는 것과 같다)
  onBackWhileBlocked: () => {
    if (isTypingTarget(document.activeElement)) document.activeElement.blur();
  },
});
// 패드 진동(STEP 24): 마지막으로 쓴 입력이 패드일 때만 떤다(키보드로 치는 동안 책상 위 패드가 혼자 울지 않게).
// 패드 끄기는 브리지가 막고, 진동 끄기는 도움말의 6 으로 정한다. 움직임 줄이기와는 따로다.
fx.on('*', (e) => {
  if (getHintDevice() !== 'pad' || !rumbleEnabledOf(game.settings)) return;
  const r = rumbleOf(e.name);
  if (r) gamepad.rumble(r);
});
const padRelease = () => gamepad.releaseAll();
window.addEventListener('blur', padRelease);
document.addEventListener('visibilitychange', padRelease);
// 페이지를 떠날 때 리스너를 걷고 눌린 것을 뗀다(뒤로가기 캐시로 남는 경우는 떼기만 한다)
window.addEventListener('pagehide', (e) => {
  if (e.persisted) {
    gamepad.releaseAll();
    return;
  }
  window.removeEventListener('blur', padRelease);
  document.removeEventListener('visibilitychange', padRelease);
  gamepad.dispose();
});

async function boot() {
  try {
    await load();
  } finally {
    game.ready = true;
    const cta = document.getElementById('start-cta');
    if (cta) hud.setStartReady();
  }
  if (game.scene === SCENE_WORLD) hideGymProps(); // 모델이 늦게 읽혀도 월드에 장비가 비치지 않게
  // 박스 안에서는 바벨, 로잉 머신, 플랫폼을 제자리에 놓는다(바벨은 플랫폼 윗면 위)
  worldView.setGym(
    {
      barbell: game.model.barbell?.scene ?? null,
      rowing: game.model.rowing?.scene ?? null,
      platform: game.model.platform?.scene ?? null,
    },
    () => barRestHeightM(game.barbell) + PLATFORM_H,
  );
  draw();
}

async function load() {
  const url = (name) => new URL(`../public/models/${name}.glb`, import.meta.url).href;
  // 선수는 athlete.glb 를 틀로 읽어 두고 옷과 머리카락을 얹는다(render/player). 미리보기도 같은 틀을 쓴다.
  const texUrl = (name) => new URL(`../public/textures/${name}.webp`, import.meta.url).href;
  const [
    base,
    baseF,
    npcAssets,
    barbell,
    rowing,
    platform,
    box,
    gear,
    home,
    homeFloor,
    homeWall,
    skierg,
    wallball,
  ] = await Promise.all([
    loadPlayerBase(url('athlete'), url('hair')),
    loadPlayerBase(url('athlete-female'), url('hair-female'), 'female'),
    loadBoxNpcAssets(url), // 박스 NPC 몸(사람 넷, 강아지). 못 읽으면 NPC 없이 돈다
    loadModel(url('barbell')),
    loadModel(url('rowing')),
    loadModel(url('platform')),
    loadModel(url('box')),
    loadModel(url('box-gear')),
    loadModel(url('home')),
    loadTexture(texUrl('home-floor')),
    loadTexture(texUrl('home-wall')),
    loadModel(url('skierg')), // STEP 25 새 운동 장비. 못 읽으면 장비 없이 포즈만 돈다
    loadModel(url('wallball')),
  ]);
  worldView.setHome(home, { floor: homeFloor, wall: homeWall });
  game.model.barbell = barbell;
  game.model.rowing = rowing;
  game.model.skierg = skierg;
  game.model.wallball = wallball;
  game.model.platform = platform;
  game.model.box = box;
  // 여자 모델을 못 읽어도 남자 몸으로 돈다(createPlayer 가 읽힌 틀로 고른다). 둘 다 못 읽으면 선수 없이 돈다.
  if (base || baseF) mountPlayer(lookFrom(game.profile, game.wallet));
  if (npcAssets) boxNpcs.load(npcAssets.dog);
  if (barbell) {
    view.scene.add(barbell.scene);
    // GLB 에 구워진 원판 대신 패널에서 정한 원판을 실제 모양으로 끼운다
    game.barbellPlates = createBarbellPlates(THREE, barbell.scene);
    game.barbellPlates.setState(game.barbell);
  }
  // 임시 배치: 장비를 옆에 세워 로드와 재질을 확인한다. 실제 배치는 박스 장면에서 정한다.
  if (rowing) {
    rowing.scene.position.set(-2.4, 0, -1);
    view.scene.add(rowing.scene);
  }
  // STEP 25: 스키에르그는 선수 앞, 월볼 표적은 선수 앞 벽 자리에 둔다. 그 운동을 할 때만 보인다(drawGym).
  if (skierg) {
    skierg.scene.position.set(0, 0, SKI_Z);
    skierg.scene.visible = false;
    view.scene.add(skierg.scene);
  }
  if (wallball) {
    wallball.scene.position.set(0, 0, WALLBALL_Z);
    wallball.scene.visible = false;
    view.scene.add(wallball.scene);
  }
  if (platform) {
    platform.scene.position.set(0, 0, 0); // 선수가 서는 자리(원점). 데드리프트에서만 보인다
    view.env.add(platform.scene);
  }
  if (box) {
    // 박스 바닥이 있으니 임시 바닥은 숨겨 겹침(z-fighting)을 막는다
    view.floor.visible = false;
    game.boxFx = attachBox(box, view.env);
    // 스쿼트 랙, 플라이오 박스 같은 소품은 박스 장면과 함께 보이고 숨는다(없으면 건너뛴다)
    if (gear) box.scene.add(gear.scene);
  }
}

if (DEV) {
  // 훅: 에이전트와 시험이 같은 길로 조종한다.
  const oldHooks = {
    // 지금 운동의 코어 상태(예전 훅과 같은 모양)
    state: () => {
      const c = currentCore(wod);
      return {
        t: wod.clock.t,
        real: wod.clock.real,
        ex: wod.ex,
        phase: c.phase,
        progress: c.progress ?? c.pos ?? 0,
        reps: c.reps ?? c.strokes ?? 0,
        noReps: c.noReps ?? 0,
        distance: c.distance ?? 0,
      };
    },
    // WOD 전체 상태(점수, 시계, 체력, 리듬)
    wodState: () => {
      const sc = wodScore(wod);
      return {
        phase: wod.phase,
        mode: wod.mode,
        loadRel: wod.loadRel,
        ex: wod.ex,
        t: wod.clock.t,
        real: wod.clock.real,
        timeScale: wod.timeScale, // 고른 배속(1, 5, 10, 30)
        scale: wodTimeScale(wod), // 지금 실제로 도는 배속(연습과 자유 모드는 1)
        timeLeft: clockText(wod),
        wodId: wod.def.id,
        wodList: game.wodList, // 시작 화면 WOD 목록을 폈는가(STEP 27)
        result: wod.result ? { ...wod.result } : null,
        points: sc.points,
        text: sc.text,
        round: wod.round,
        reps: { ...wod.reps },
        rowM: Math.floor(
          wod.rowMeters +
            (wod.phase === 'run' && wod.ex === 'rowing' && !wod.trans ? wod.row.distance : 0),
        ),
        // STEP 25: 스키에르그 거리(rowM 과 같은 식). 월볼과 스러스터 렙은 reps 에 있다
        skiM: Math.floor(
          wod.skiMeters +
            (wod.phase === 'run' && wod.ex === 'skierg' && !wod.trans ? wod.ski.distance : 0),
        ),
        noRep: wod.noRepCount,
        noRepStreak: wod.noRepStreak ?? 0, // STEP 25-1: 렙 없이 이어진 노렙 수(쉬라는 안내의 기준)
        W: wod.st.W,
        depleted: wod.st.depleted,
        cmd: { ...wod.cmd, stats: { ...wod.cmd.stats }, totals: cmdTotals(wod) },
        trans: !!wod.trans,
      };
    },
    // 12분 전체가 빨리 가도록 큰 값도 받는다(잘게 나눠 돈다)
    advance: (sec) => {
      advance(sec);
      draw();
    },
    setManual: (v) => {
      game.manual = !!v;
      wod.free = game.manual && wod.phase === 'ready';
    },
    press: (down) => {
      game.pull = !!down;
      if (!down) game.swallow = false;
    },
    start: () => {
      if (wod.phase === 'ready') {
        game.runId = null;
        startWod(wod);
      }
      wod.free = false;
      draw();
    },
    // 조작은 S 하나다(STEP 21-4). 예전 E2E 와 호환하려고 남겼고, 'S' 가 아니면 false.
    setMode: (mode) => {
      if (mode !== 'S') return false;
      draw();
      return true;
    },
    // 시간 압축 배속을 정한다(1, 5, 10, 30). 시작 전에만 되고, 성공하면 true. 설정에도 저장한다
    setTimeScale: (ts) => {
      const ok = setWodTimeScale(wod, ts);
      if (ok) {
        setSettings({ timeScale: wod.timeScale });
        draw();
      }
      return ok;
    },
    // WOD 정의를 바꾼다(시작 대기나 끝난 뒤만). 성공하면 true
    setWod: (id) => {
      if (!isWodId(id)) throw new Error(`알 수 없는 WOD: ${id}`);
      const ok = setWodDef(wod, id);
      if (ok) draw();
      return ok;
    },
    restart,
    practice,
    // 봇이 sec 초 동안 대신 눌러 준다(kind: pace | spam | rush | early). 스크린샷용
    // 조작 S 봇으로 옮긴다(pace, rush 는 exact, early 는 human, spam 은 mash). 막대를 보고 스페이스를 톡 누른다.
    // STEP 25-1: 조작 S 봇 이름(exact, human, late, random, mash)을 그대로 넘겨도 된다. 옛 이름의 뜻은 그대로다.
    botAdvance: async (kind, sec) => {
      const beat = await import('./sim/beat-bots.js');
      const beatKind = beat.BEAT_BOT_KINDS.includes(kind)
        ? kind
        : ({ pace: 'exact', rush: 'exact', early: 'human', spam: 'mash' }[kind] ?? 'exact');
      if (!game.bot || game.bot.kind !== beatKind)
        game.bot = beat.createBeatBot(beatKind, { seed: 1 });
      for (const dt of splitDt(sec)) stepOnce(game.bot.think(wod), dt);
      draw();
    },
    // 포즈 확인용: 코어를 거치지 않고 progress 를 바로 지정한다
    setProgress: (p) => {
      wod.dl.progress = p;
      snapFollower(game.dlView, p); // 스크린샷과 접촉 점검은 지정한 자세를 바로 봐야 한다
      resetTrail(game.dlTrail);
      draw();
    },
    // 접촉 점검용: 손, 발, 손잡이의 월드 좌표(m)
    probe: () => {
      const out = {};
      const rig = game.rig;
      const bar = game.model.barbell?.scene;
      if (!rig) return out;
      const w = (o) =>
        o
          .getWorldPosition(new Vector3())
          .toArray()
          .map((v) => +v.toFixed(3));
      for (const n of [
        'hand_l',
        'hand_r',
        'upperarm_l',
        'lowerarm_l',
        'thigh_l',
        'calf_l',
        'foot_l',
        'foot_r',
        'pelvis',
        'spine_03',
        'Head',
      ])
        out[n] = w(rig.bones[n]);
      // 로잉 머신 노드(있을 때만)
      const rower = game.model.rowing?.scene;
      for (const n of ['Seat', 'Handle', 'Chain', 'Footplate_L', 'Footplate_R']) {
        const g = rower?.getObjectByName(n);
        if (g) out[n] = w(g);
      }
      for (const n of ['Grip_L', 'Grip_R']) {
        const g = bar?.getObjectByName(n);
        if (g) out[n] = w(g);
      }
      // STEP 25 새 운동 장비(보일 때만): 스키에르그 손잡이, 월볼 공
      const ski = game.model.skierg?.scene;
      for (const n of ['Handle_L', 'Handle_R']) {
        const g = ski?.visible ? ski.getObjectByName(n) : null;
        if (g) out[n] = w(g);
      }
      const ball = game.model.wallball?.scene;
      const g = ball?.visible ? ball.getObjectByName('Ball') : null;
      if (g) out.Ball = w(g);
      return out;
    },
    // 재질 시험용: 캐릭터 노멀맵 세기를 바꾼다(0 이면 끈다)
    setNormalScale: (v) => {
      game.model.player?.scene.traverse((o) => {
        if (o.isMesh && o.material?.normalMap) o.material.normalScale.set(v, v);
      });
      draw();
    },
    setCamera: (x, y, z, tx, ty, tz) => {
      view.camera.position.set(x, y, z);
      view.camera.lookAt(tx, ty, tz);
      draw();
    },
    // 운동 전환과 상태 직접 지정(포즈 확인용). 코어 규칙은 거치지 않는다.
    setExercise: (name) => {
      selectExercise(wod, name);
      draw();
    },
    patchState: (patch) => {
      Object.assign(currentCore(wod), patch);
      if (typeof patch.progress === 'number') {
        snapFollower(game.dlView, patch.progress);
        resetTrail(game.dlTrail);
      }
      draw();
    },
    // 피로 자세 확인용(개발): 연습에서도 피로 수준(0..1)을 정한다. 코어 규칙은 거치지 않고 그리는 쪽만 바뀐다.
    setFatigue: (level) => {
      wod.lim = { ...(wod.lim ?? {}), level };
      draw();
    },
    // 부위 피로 확인용(개발, STEP 25-1): 모든 부위 피로를 level(0..1)로 둔다. 봇 비교의 fatigue 옵션과 같은 상태라
    // 지친 월볼의 노렙과 쉬라는 안내를 실제 화면에서 찍을 수 있다. 저장에는 남지 않는다.
    // WOD 판(run)에서만 효과가 있다. 연습은 늘 새 체력으로 돈다(core/wod.js 의 stepFree).
    setPartFatigue: (level) => {
      const v = Math.min(1, Math.max(0, Number(level) || 0));
      for (const p of Object.keys(wod.st.fatigue)) wod.st.fatigue[p] = v;
      draw();
    },
    // 바벨 원판(보여주기용): 지금 구성을 읽고 바꾼다
    barbell: () => ({ barId: game.barbell.barId, plates: [...game.barbell.plates] }),
    setBarbell: (barId, plates) => setBarbell(createBarbell({ barId, plates })),
    // 프로필(개발용): 읽고(profile) 고친다(setProfile({ name, sex })). 무게 목표의 남녀 기준이 따라 바뀐다.
    profile: () => ({ ...game.profile }),
    // 캐릭터 만들기 화면(개발용): 열고 닫고, 열려 있는지 본다
    openCreator: () => openCharacterCreator(),
    closeCreator: () => characterCreator.close(),
    creatorOpen: () => characterCreator.isOpen(),
    setProfile: (patch) => {
      setProfile(patch);
      draw();
      return { ...game.profile };
    },
    // 무게 목표 선택지와 지난 기록(개발용)
    goals: () => goalOptions({ sex: game.profile.sex, st: wod.st, history: game.lifts }),
    lifts: () => game.lifts.map((h) => ({ ...h })),
    setLoad: (loadRel) => {
      wod.loadRel = loadRel;
      wod.dl.loadRel = effLoadOf(wod);
    },
    // 모델이 읽혔는지(null 이면 로드 실패)
    loaded: () => Object.fromEntries(Object.entries(game.model).map(([k, v]) => [k, !!v])),
    shot: () => canvas.toDataURL('image/png'),
  };

  // 예전 훅은 박스 장면을 조종한다: 월드에 있어도 부르면 박스로 바꾼 뒤 예전처럼 돈다(loaded 와 shot 은 그대로).
  const keepScene = new Set(['loaded', 'shot']);
  const hooks = {};
  for (const [name, fn] of Object.entries(oldHooks)) {
    hooks[name] = keepScene.has(name)
      ? fn
      : (...args) => {
          if (game.scene === SCENE_WORLD) enterGymScene(true);
          return fn(...args);
        };
  }

  const worldSummary = () => {
    const w = game.world;
    return {
      scene: game.scene,
      place: w.place,
      x: +w.x.toFixed(3),
      z: +w.z.toFixed(3),
      yaw: +w.yaw.toFixed(3),
      moving: w.moving,
      running: !!w.running,
      speed: +w.speed.toFixed(3),
      steps: +w.steps.toFixed(3),
      walkPhase: +w.walkPhase.toFixed(3),
      near: w.near ? w.near.id : null,
      prompt: w.near ? w.near.prompt : null,
      held: [...game.winput.held],
      busy: game.busy,
      talk: { near: game.box.talk.near, open: game.box.talk.open, text: game.box.talk.text },
    };
  };

  // 새 훅(월드): 에이전트와 시험이 같은 길로 조종한다.
  Object.assign(hooks, {
    world: worldSummary,
    scene: () => game.scene,
    // 방향({ up, down, left, right, run })을 sec 초 동안 누른 것처럼 걷는다. 월드에서만 돈다.
    walk: (dir, sec = 0.5) => {
      if (game.scene !== SCENE_WORLD) return worldSummary();
      game.worldTime += sec;
      const events = [];
      for (const dt of splitDt(sec)) {
        events.push(...stepWorld(game.world, dirInput(dir), dt));
        stepBox(game.box, game.world, dt);
      }
      if (events.length) handleWorldEvents(routeBoxEvents(game.world, events), true);
      draw(sec);
      return worldSummary();
    },
    // 실제 동네에서 (x, z) 로 바로 간다(개발 전용). 건물 안이면 가장 가까운 바깥으로 밀어낸다.
    teleport: (x, z) => {
      if (!DEV || game.scene !== SCENE_WORLD) return worldSummary();
      teleportWorld(game.world, x, z);
      stepBox(game.box, game.world, 0);
      draw(0);
      return worldSummary();
    },
    // 지금 이정표 값(실제 동네가 아니면 null)
    guide: () => {
      const g = guideOf(game.world);
      return g ? JSON.parse(JSON.stringify(g)) : null;
    },
    // E 한 번(문 앞이면 문이 열린다)
    interact: () => {
      if (game.scene !== SCENE_WORLD) return worldSummary();
      const interact = takeBoxTalk(game.box, game.world, true);
      const events = stepWorld(game.world, { ...dirInput({}), interact }, 1 / 60);
      stepBox(game.box, game.world, 1 / 60);
      if (events.length) handleWorldEvents(routeBoxEvents(game.world, events), true);
      draw(0);
      return worldSummary();
    },
    // 장소로 바로 간다. place 는 'home' | 'town' | 'gym'
    goto: (place, spawn) => {
      if (place === 'gym') {
        if (game.scene !== SCENE_GYM) enterGymScene(true);
        return worldSummary();
      }
      Object.assign(game.world, createWorld({ place, spawn }));
      releaseAll(game.winput);
      if (game.scene === SCENE_WORLD) worldView.show(place);
      else applyScene(SCENE_WORLD);
      worldHud.flash();
      draw(0);
      return worldSummary();
    },
    // 박스에서 나가기(단추, Esc 와 같은 규칙): 나갔으면 true
    leaveGym: () => leaveGym(true),
    // 걷기 건너뛰기(T 키와 같은 규칙): 건너뛰었으면 true
    skipWalk: () => skipWalk(true),
    skipOrigin: () => game.skip.origin,
    // 박스 안 NPC 자리와 동작(개발 전용). sec 초 흘려 보내고 싶으면 npcAdvance 를 먼저 부른다.
    npcs: () =>
      game.box.brains.list.map((n) => ({
        id: n.id,
        x: +n.x.toFixed(3),
        z: +n.z.toFixed(3),
        yaw: +n.yaw.toFixed(3),
        anim: n.anim,
        u: +n.u.toFixed(3),
      })),
    // 걷는 사람은 가만히 두고 NPC 시간만 sec 초 보낸다(박스 안에서만)
    npcAdvance: (sec) => {
      if (!inBox(game.world)) return worldSummary();
      for (const dt of splitDt(sec)) stepBox(game.box, game.world, dt);
      draw(0);
      return worldSummary();
    },
  });
  // 새 훅(지갑): 원, 경험치, 옷 상태를 보고 바꾼다. 바꾸면 저장한다.
  const walletSnapshot = () => ({
    ...game.wallet,
    owned: [...game.wallet.owned],
    equipped: { ...game.wallet.equipped },
    progress: levelProgress(game.wallet.xp),
  });
  const walletResult = (r) => {
    if (r.ok) setWallet(r.wallet);
    return { ok: r.ok, reason: r.reason ?? null, need: r.need ?? null, wallet: walletSnapshot() };
  };
  Object.assign(hooks, {
    wallet: walletSnapshot,
    lastReward: () => game.lastReward,
    // 훈련일지(개발용): 항목, 조건별 최고 기록, 가장 최근 기록 상태. retrySettle 은 settled 표시를 지우고 정산을 다시 부른다(중복 보상 시험).
    trainingLog: () => ({
      entries: game.log.entries.map((e) => ({ ...e })),
      bests: bestsOf(game.log).map((e) => ({ ...e })),
      lastRecord: game.lastRecord ? { kind: game.lastRecord.kind } : null,
      runId: game.runId,
    }),
    // 하루(개발용): 지금 날짜, 컨디션, 오늘 한 판 수와 오늘의 훈련. setDay 는 직접 정한다(시험용, 도는 중에는 못 바꾼다). sleep 은 침대에서 자는 것과 같다.
    day: () => ({ ...game.day, plan: todayPlan(game.day, game.log), line: dayLine(game.day) }),
    setDay: (d) => {
      if (wod.phase === 'run') return null;
      game.day = sanitizeDay({ ...game.day, ...d });
      saveDay(safeStorage(), game.day);
      setWodCondition(wod, game.day.condition);
      return { ...game.day };
    },
    sleep: () => sleepNow(true),
    // 오늘 아침 이벤트(개발용): 없으면 null
    dayEvent: () => {
      const line = eventLine(game.day);
      return line ? { line } : null;
    },
    // 첫 주 목표와 라이벌 기록(개발용)
    goals: () => {
      const ctx = { log: game.log, day: game.day };
      return {
        ...goalProgress(ctx),
        line: goalLine(ctx),
        rival: { record: rivalRecord(game.day.day), mine: myRivalBest(game.log) },
      };
    },
    // 대회(개발용): 기록, 지금 단계, 참가 조건, 가장 좋은 메달, 가장 최근 결과. enterCompetition 은 접수판에서 E 를 누른 것과 같다.
    career: () => {
      const ctx = { log: game.log, day: game.day };
      const e = eligibility(FIRST_COMP_ID, ctx);
      return {
        results: game.career.results.map((r) => ({ ...r })),
        stage: currentStageId(game.career, FIRST_COMP_ID),
        medal: bestMedal(game.career, FIRST_COMP_ID),
        eligible: e.ok,
        reasons: e.reasons,
        line: compLine(FIRST_COMP_ID, game.career, ctx),
        prompt: compPrompt(),
        active: game.comp ? { ...game.comp } : null,
        last: game.lastComp
          ? { ...game.lastComp, rows: game.lastComp.rows.map((r) => ({ ...r })) }
          : null,
      };
    },
    enterCompetition: () => enterCompetition(true),
    // 지금 NPC 가 할 상황 대사(개발용)
    npcLines: (id, phase = 'before') =>
      npcContextLines(id, phase, { log: game.log, day: game.day }),
    athlete: () => ({ ...game.athlete, last: game.lastGrowth ? { ...game.lastGrowth } : null }),
    // 능력치를 직접 정한다(시험용). 판이 도는 중에는 못 바꾼다.
    setAthlete: (a) => {
      if (wod.phase === 'run') return null;
      game.athlete = sanitizeAthlete(a);
      saveAthlete(safeStorage(), game.athlete);
      setWodAthlete(wod, game.athlete);
      return { ...game.athlete };
    },
    retrySettle: () => {
      game.settled = false;
      settleRunIfDone();
      return { wallet: walletSnapshot(), entries: game.log.entries.length };
    },
    walletAddYen: (amount) => {
      setWallet(addYen(game.wallet, amount));
      return walletSnapshot();
    },
    walletBuy: (id) => walletResult(purchase(game.wallet, id)),
    walletEquip: (id) => walletResult(equip(game.wallet, id)),
    walletUnequip: (slot) => walletResult(unequip(game.wallet, slot)),
    // 도움말과 설정(개발용). setSettings 는 저장하고 바로 반영한다.
    // 컨트롤러(개발용): 스냅샷 { buttons, axes } 을 패드 입력으로 넣고 바로 읽는다. null 은 패드가 뽑힘.
    // 끝낼 때는 gamepadClear 로 진짜 패드 읽기로 돌아간다. gamepadHeld 는 지금 눌려 있는 키 코드들.
    gamepadInject: (snapshot) => gamepad.inject(snapshot),
    gamepadClear: () => gamepad.clearInject(),
    gamepadHeld: () => gamepad.heldCodes(),
    gamepadContext: () => padContext(),
    openHelp: () => tryOpenHelp(),
    closeHelp: () => help.close(),
    helpOpen: () => help.isOpen(),
    // 저장 파일(개발용): exportSave 는 내려받기 없이 파일 글만 돌려준다. importSave 는 글을 검증해 적용하고(기본은 새로고침까지),
    // dryRun 이면 바뀔 내용만 돌려주고 저장은 건드리지 않는다. reload: false 면 적용만 하고 새로고침하지 않는다.
    exportSave: () => buildSaveText(),
    // 저장 복구(개발용, STEP 17): 이 방문의 복구 이벤트(restored, reset, future, migrated)와 보관된 깨진 저장 목록.
    recovery: () => ({ events: guard?.events() ?? [], quarantined: guard?.quarantined() ?? [] }),
    // stuck: true 면 새로고침이 일어나지 않는 척한다(새로고침 안내 띠 시험용). bannerMs 로 띠가 뜨는 때를 줄인다.
    importSave: (text, { dryRun = false, reload = true, stuck = false, bannerMs } = {}) => {
      const r = prepareImport(text);
      if (!r.ok) return r;
      if (dryRun) return { ok: true, message: r.message, plan: r.plan };
      const c = commitImport(r.parsed, {
        reloadMs: reload ? 300 : null,
        ...(stuck ? { reload: () => {} } : {}),
        ...(bannerMs !== undefined ? { bannerMs } : {}),
      });
      return c.ok ? { ...c, plan: r.plan } : c;
    },
    settings: () => ({ ...game.settings, reduced: reducedNow() }),
    setSettings: (patch) => ({ ...setSettings(patch), reduced: reducedNow() }),
    // 손맛 연출(개발용, STEP 24): 지금(또는 연출 시각 at 에) 걸린 연출 값과 최근 효과 사건 이름.
    // clear 면 읽은 뒤 최근 목록을 비운다. fxFire 는 효과 사건 하나를 통로에 바로 넣는다(스크린샷용, 진동도 같이 간다).
    fx: ({ clear = false, at } = {}) => {
      const out = {
        ...sampleFeel(game.feel, at ?? game.feelT, { reduced: reducedNow(), ex: wod.ex }),
        recent: [...fxRecent],
        feelT: game.feelT,
        live: game.feel.live.map((e) => ({ ...e })),
        drawn: game.feelDrawn, // 마지막 그림에 쓴 값
        applied: game.feelApplied, // 마지막 그림에서 카메라를 옮긴 거리(m)
      };
      if (clear) fxRecent.length = 0;
      return out;
    },
    fxFire: (name) => {
      fx.emit({ name, ex: wod.ex, combo: wod.cmd.combo });
      draw();
    },
    // 연출 시계만 dt 초 돌리고 그린다(코어는 멈춘 채). 한 순간을 프레임마다 보거나 정한 순간을 찍을 때 쓴다.
    fxStep: (dt = 1 / 60) => {
      game.feelT += dt;
      draw();
    },
    // 그리기 부담(개발용): 마지막 그리기의 호출 수와 삼각형, 메모리에 올라간 것, 프레임 시간. reset 이면 집계를 비운다.
    perf: (reset = false) => {
      const info = view.renderer.info;
      const out = {
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        frames: perfStat.frames,
        avgMs: perfStat.frames ? perfStat.sumMs / perfStat.frames : 0,
        maxMs: perfStat.maxMs,
      };
      if (reset) Object.assign(perfStat, { frames: 0, sumMs: 0, maxMs: 0 });
      return out;
    },
    // 옷장(개발용): 열고 닫고, 열려 있는지 본다. playerLook 은 지금 선수에 입힌 look.
    openWardrobe: () => wardrobe.open(),
    closeWardrobe: () => wardrobe.close(),
    wardrobeOpen: () => wardrobe.isOpen(),
    playerLook: () => ({ ...game.model.player?.look }),
  });
  window.__wodSim = hooks;
}

applyScene(SCENE_WORLD); // 시작은 월드(집, 침대 옆)
if (!game.profile.created) openCharacterCreator(); // 처음이면 시작 전에 캐릭터부터 만든다
boot();
requestAnimationFrame(frame);
