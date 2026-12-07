# STEP 22-0 before: 현재 화면 모음

찍은 장수: 63장. 뷰포트 크기 그대로이고(PC 1280x720, 폰 390x844) 줄이지 않았다.

- 저장소 크기를 줄이려고 PNG 를 WebP(`cwebp -q 86 -m 6`)로 바꿔 올렸다(30MB에서 3.5MB). 스크립트는 PNG 로 찍으니 다시 찍은 뒤 같은 명령으로 바꾼다.
- 만든 스크립트: `scripts/design-audit-shots.mjs`. 개발 훅(`window.__wodSim`)과 localStorage 씨앗만 쓰고 게임 소스는 건드리지 않는다.
- 프로필 이름은 「테스트」다. 동네는 로우폴리 기본 동네다(실제 동네 데이터 없음, 시작할 때 서버와 `guide()` 로 확인).
- 12~14번(미니맵, 길 안내, 큰 지도, 문 안내)은 시험용 가짜 동네(`src/world/real/fixture.js`)를 끼워 찍었다. 실제 지리가 아니라 합성 데이터다.
- 50번대 이상(3D 점검)은 HUD 를 스타일 태그로 가리고 모델만 찍었다. 근접 샷(70번대)만 카메라를 가까이 옮겼다.
- 지갑은 기본(레벨 1)이고, 30~34번만 레벨 16, 45000원 지갑이다.

| 파일 | 화면 | 어떻게 찍었나 (훅 호출 순서) |
| --- | --- | --- |
| 01-town-low-hud.webp | 동네 걷기(로우폴리 기본 동네). 장소 칩, 조작 안내, 위쪽 안내 줄 | goto('town','home-door') -> walk({right:true},1.2) |
| 02-town-low-door-prompt.webp | 박스 문 앞 E 안내(로우폴리 기본 동네) | goto('town','gym-door') -> walk({down:true},0.15) 를 안내가 뜰 때까지 반복 |
| 03-creator-male.webp | 캐릭터 만들기(첫 실행, 남성 기본값) | 저장소가 빈 채로 열면 자동으로 열린다(훅 호출 없음) |
| 04-creator-female.webp | 캐릭터 만들기(여성으로 바꾼 모습) | 키보드 ArrowDown -> ArrowRight |
| 05-first-help.webp | 첫 도움말(캐릭터를 만든 직후 자동으로 열림) | 캐릭터 만들기에서 Enter 로 끝내기 |
| 06-home-hud.webp | 집 안(시작 장면). 장소 칩, 날짜 칩, 위쪽 안내 줄, 조작 안내 | 시작 장면(seed 프로필)에서 goto('home') |
| 07-home-wardrobe-prompt.webp | 집 옷장 앞 E 안내(E 옷장 열기) | teleport(-0.31,-1.4) -> walk({},0.3) |
| 08-home-bed-prompt.webp | 집 침대 앞 E 안내(E 자고 다음 날로) | teleport(-1.5,0.15) -> walk({},0.3) |
| 09-wardrobe-wear.webp | 옷장: 입기 탭(레벨 1, 기본 옷만 가짐) | openWardrobe() |
| 10-wardrobe-shop-locked.webp | 옷장: 상점 탭(레벨 1이라 전부 잠김) | openWardrobe() -> Tab |
| 11-home-next-morning.webp | 잔 뒤 다음 날 아침(날짜 칩과 아침 줄) | 침대에서 E 와 같은 sleep() |
| 12-town-fixture-hud.webp | 동네 걷기(시험용 가짜 동네). 미니맵, 길 안내 화살표, 위쪽 길 안내 줄, 건너뛰기 단추 | 라우트로 fixture.js 를 끼운 뒤 goto('town') |
| 13-town-fixture-bigmap.webp | 큰 지도(N 키, 시험용 가짜 동네) | goto('town') -> N 키 |
| 14-town-fixture-door-prompt.webp | 박스 건물 문 앞 E 안내(E 지하 계단으로 내려가기, 시험용 가짜 동네) | teleport(-110,-31) -> walk({},0.3) |
| 15-box-hud.webp | 박스 안 걷기. 장소 칩, 날짜 칩, 위쪽 줄, 조작 안내, 음악 패널 | setManual(true) -> goto('box','entry') -> npcAdvance(0.5) |
| 16-box-platform-prompt.webp | 운동 자리 문 앞 E 안내(E 운동하기) | teleport(0,2.2) -> walk({},0.3) |
| 17-box-competition-prompt.webp | 대회 접수판 앞 E 안내(박스 오픈은 7일차부터(지금 1일차), 첫 주 목표 4개 이상(지금 0개) 필요해요.) | teleport(2.0,3.0) -> walk({},0.3) |
| 18-box-talk-prompt.webp | NPC 말 걸기 안내(E 말 걸기) | teleport(1.35,-2.0) -> walk({},1.5) -> npcAdvance(0.05) |
| 19-box-dialog-before.webp | NPC 대화창(운동 전 대사) | 말 걸기 안내 앞에서 interact() |
| 20-box-dialog-after.webp | NPC 대화창(운동 후 대사) | goto('gym') -> start -> botAdvance('pace',720) -> botAdvance('pace',1) -> leaveGym -> teleport(1.35,-2.0) -> interact |
| 21-gym-start.webp | WOD 시작 안내(#start): 오늘의 훈련 줄, 시간 압축 줄, 조작 안내. 왼쪽 원판 패널(#plates), 오른쪽 옆 메뉴(연습, WOD 시작 화면, 박스에서 나가기) | goto('gym') (수동 모드 아님) |
| 22-gym-start-10x.webp | WOD 시작 안내: 시간 압축 10배속을 고른 모습 | goto('gym') -> setTimeScale(10) |
| 23-gym-plates-changed.webp | 원판 패널(#plates): 원판을 바꾼 뒤(총 무게 바뀜) | setBarbell('bar45',['p45','p35','p25']) |
| 24-gym-practice-deadlift.webp | 연습 중(데드리프트): 옆 메뉴에서 연습 버튼이 눌린 상태, 시계 대신 연습 표시 | practice('deadlift') |
| 25-wod-deadlift.webp | WOD 플레이 HUD(데드리프트): 시계, 라운드, 운동 이름, 횟수, 점수, 스태미나, 리듬 막대, 콤보, 판정 글 | start() -> botAdvance('pace',6) |
| 26-wod-burpee.webp | WOD 플레이 HUD(버피) | (데드리프트 횟수를 채울 때까지) botAdvance('pace',2) -> botAdvance('pace',3) |
| 27-wod-rowing.webp | WOD 플레이 HUD(로잉) | (버피 횟수를 채울 때까지) botAdvance('pace',2) -> botAdvance('pace',3) |
| 28-wod-result.webp | 결과 화면(#result): 점수, 라운드, 보상, 기록 갱신, 성장 | (WOD 도중) botAdvance('pace',720) -> botAdvance('pace',1) |
| 29-gym-start-log.webp | WOD 시작 안내에 훈련 기록이 붙은 모습(한 판 끝낸 뒤) | (결과 화면) setManual(false) -> restart() |
| 30-wardrobe-shop-focus.webp | 옷장 상점: 살 수 있는 옷을 가리킨 모습(사기 전 입어 보기) | (레벨 16, 45000원 지갑) openWardrobe() -> Tab -> ArrowDown 을 살 수 있는 줄까지 |
| 31-wardrobe-bought.webp | 옷장 상점: 산 직후(메시지와 원 줄어듦) | 상점에서 Enter |
| 32-wardrobe-shop-bottom.webp | 옷장 상점: 하의 칸 | ArrowRight |
| 33-wardrobe-shop-shoes.webp | 옷장 상점: 신발 칸 | ArrowRight |
| 34-wardrobe-wear-owned.webp | 옷장 입기 탭: 산 옷이 늘어난 상의 칸 | Tab -> ArrowLeft x2 |
| 35-help-top.webp | 도움말 패널 맨 위(조작 안내) | openHelp() |
| 36-help-middle.webp | 도움말 패널 가운데 | openHelp() -> .hp-body 를 절반까지 스크롤 |
| 37-help-bottom.webp | 도움말 패널 맨 아래(설정, 조이패드, 저장 관리) | openHelp() -> .hp-body 맨 아래로 스크롤 |
| 38-music-panel.webp | 음악 패널을 펼친 모습(월드 화면 오른쪽 아래) | goto('town','home-door') -> #music .mu-fold 클릭 |
| 39-notice-banner.webp | 알림 배너(저장이 깨져 격리했다는 안내) | localStorage 의 trainingLog 를 깨뜨린 뒤 새로고침 |
| 40-save-quarantine.webp | 도움말 맨 아래 저장 관리: 격리된 저장 목록이 보이는 모습 | (깨진 저장 새로고침 뒤) openHelp() -> 맨 아래로 스크롤 |
| 41-phone-world-hud.webp | 폰 화면: 월드 HUD(집 안) | 390x844 터치 맥락, goto('home') |
| 42-phone-wardrobe.webp | 폰 화면: 옷장 | openWardrobe() |
| 43-phone-wod-start.webp | 폰 화면: WOD 시작 안내 | goto('gym') |
| 44-phone-wod-play.webp | 폰 화면: WOD 플레이 HUD(데드리프트) | setManual(true) -> start() -> botAdvance('pace',6) |
| 50-3d-home-overview.webp | 3D: 집 전체 모습(게임 카메라) | HUD 숨김 -> goto('home') |
| 51-3d-town-home-door.webp | 3D: 동네 거리, 집 앞(로우폴리 기본 동네) | goto('town','home-door') -> walk({right:true},0.3) |
| 52-3d-town-box-door.webp | 3D: 동네 거리, 박스 앞(로우폴리 기본 동네) | goto('town','gym-door') |
| 53-3d-box-entry.webp | 3D: 박스 입구에서 본 안쪽 전체 | setManual(true) -> goto('box','entry') -> npcAdvance(0.5) |
| 54-3d-box-platform.webp | 3D: 박스 안, 데드리프트 플랫폼 앞 | goto('box','platform') -> npcAdvance(0.3) |
| 55-3d-box-rower.webp | 3D: 박스 안, 로잉 머신 자리(왼쪽 벽) | teleport(-2.2,-0.6) -> walk({},0.3) |
| 56-3d-box-burpee-floor.webp | 3D: 박스 안, 버피를 하는 빈 바닥(앞쪽 플라이오 박스 옆) | teleport(-0.8,3.0) -> walk({},0.3) |
| 57-3d-gym-deadlift.webp | 3D: 운동 장면, 데드리프트 자리(게임 카메라) | goto('gym') -> practice('deadlift') -> setProgress(0) |
| 58-3d-gym-burpee.webp | 3D: 운동 장면, 버피 자리(게임 카메라) | practice('burpee') |
| 59-3d-gym-rowing.webp | 3D: 운동 장면, 로잉 자리(게임 카메라) | practice('rowing') |
| 70-3d-male-deadlift-floor.webp | 선수 근접(남): 데드리프트 바닥 자세 | goto('gym') -> setManual(true) -> practice('deadlift') -> setProgress(0) -> probe -> setCamera |
| 71-3d-male-deadlift-lockout.webp | 선수 근접(남): 데드리프트 락아웃 | setProgress(1) -> setCamera |
| 72-3d-male-burpee.webp | 선수 근접(남): 버피 가슴 닿는 자세 | practice('burpee') -> botAdvance('pace',0.05) 를 chest 단계까지 -> probe -> setCamera |
| 73-3d-male-rowing.webp | 선수 근접(남): 로잉 피니시 자세 | practice('rowing') -> botAdvance('pace',0.05) 를 피니시까지 -> probe -> setCamera |
| 74-3d-female-deadlift-floor.webp | 선수 근접(여): 데드리프트 바닥 자세 | goto('gym') -> setManual(true) -> practice('deadlift') -> setProgress(0) -> probe -> setCamera |
| 75-3d-female-deadlift-lockout.webp | 선수 근접(여): 데드리프트 락아웃 | setProgress(1) -> setCamera |
| 76-3d-female-burpee.webp | 선수 근접(여): 버피 가슴 닿는 자세 | practice('burpee') -> botAdvance('pace',0.05) 를 chest 단계까지 -> probe -> setCamera |
| 77-3d-female-rowing.webp | 선수 근접(여): 로잉 피니시 자세 | practice('rowing') -> botAdvance('pace',0.05) 를 피니시까지 -> probe -> setCamera |
| 78-3d-npc-closeup.webp | 3D: 박스 NPC 근접(sanghyun, 동작 idle) | goto('box','entry') -> npcAdvance(0.5) -> npcs() -> setCamera(NPC 앞) |

## 못 찍은 화면

- 대회 시작 화면과 대회 결과 화면: 7일째와 첫 주 목표 4개를 채워야 열려서 훅으로는 만들 수 없었다(열기 직전의 안내 문구만 08번대 프롬프트에 있다).
- 새로고침 안내 배너(저장 가져오기 후): importSave 흐름이 파일 선택 창을 거쳐서 자동화하지 못했다.
- 박스 안 훈련 기록 전용 화면: 시작 화면 안의 기록 줄(29번)만 있고 따로 여는 화면은 없다.

## 콘솔 오류

- 없음(pageerror, console.error 모두)

## 눈에 띈 점(디자인 점검 후보)

- 가까운 동네 지도(합성 동네)에서 미니맵이 날짜 칩을 가린다(12~14번).
- 대회 안내 문구가 음악 패널과 겹친다.
- 알림 배너의 「확인」 글자가 줄바꿈되고, 배너가 도움말 패널을 덮는다.
- 동네 박스 입구에서 지붕이 정면과 문을 가린다.
- 연습 중 박자 막대와 판정 글자가 바벨과 겹친다.
- 버피에서 타이머가 올린 손과 겹친다.
- 폰 화면(41~44번): WOD 시작 안내가 잘리고, 위쪽 타이머와 카운터가 화이트보드와 겹치고, 사이드 패널 글자가 줄바꿈되어 장면을 덮는다.
- 옷장 목록의 마지막 줄이 메시지 바 아래에 잘린다.
- 대화 상자가 아래쪽 힌트 알약과 너무 가깝다.
- 캐릭터 만들기 미리보기가 옆모습이나 뒷모습으로 나온다.
- 시작 화면 글이 빽빽하고 아래 힌트의 대비가 낮다.
- 53, 54번은 15, 16번과 거의 같은 장면이다(비교할 때 하나만 써도 된다).
- 월드 대화 상태(talk.open)가 박스로 이동한 뒤에도 남는 경우가 있다(화면 문제가 아니라 상태 문제).
