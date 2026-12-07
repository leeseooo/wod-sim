# wod-sim

크로스핏 선수가 되어 일상을 보내고, 훈련하고, 기록을 갱신하고, 대회에 도전하는 3D 인생 시뮬레이션. 장기 목표는 Steam PC 싱글플레이 출시다.
개인 사이드프로젝트이고, 회사(스푼랩스) 일과 섞지 않는다. 2026-12-03 `hyrox-first-lap` 에서 이 레포로 떼어 왔다(wod-sim 이력 그대로).

## 작업 시작 전에 읽을 것

1. `docs/WOD_SIM_MASTER_PLAN.md` : 장기 목표, STEP 0~12 로드맵, 현재 진행 기록. 작업의 기준이다.
2. 관련 기존 문서(`docs/`), 최근 커밋, 실제 코드. 문서의 상태 표는 과거 계획일 수 있다. 사실은 최신 코드와 실행 결과가 먼저다.

## 작업 규칙

- **개발 방식(고정 규칙, 자세한 표는 마스터 플랜 5-0).** STEP 하나는 아래 5단계를 한 바퀴 돈다.
  1. Claude Code 가 STEP 별로 구현하고 `feature/` 브랜치로 GitHub 에 푸시한다.
  2. 마스터 플랜(`docs/WOD_SIM_MASTER_PLAN.md`)의 구현 현황과 「현재 진행 기록」을 갱신한다.
  3. 사용자가 ChatGPT 에게 GitHub 링크와 검수 브랜치를 전달한다.
  4. ChatGPT 가 코드 변경 사항, 구현 완성도, 버그, 개선점을 분석한다.
  5. ChatGPT 가 Claude Code 에 줄 다음 작업 지시서를 쓴다. 이 지시서가 다음 STEP 의 승인이다.
- **승인된 STEP 하나만 한다.** 1, 2단계를 끝내면 멈추고, 5단계 지시서를 받기 전에는 다음 STEP 에 착수하지 않는다.
- **검수 자료를 만든다.** 소스코드 분석과 실제 게임 실행 검수는 별개다. 그래픽, 애니메이션, 조작감을 ChatGPT 가 보게 하려면 STEP 을 푸시한 뒤 `node scripts/review-pack.mjs <개발 서버 주소> [male|female]` 로 영상과 스크린샷(`review-pack/`, git 에 올리지 않음)을 만들어 사용자에게 파일 위치를 알린다. 화면이 바뀐 STEP 은 `docs/assets/stepN/` 스크린샷도 남긴다. 봇이 누른 영상으로는 손맛을 알 수 없으니 그 한계를 같이 적는다.
- 기존 기능과 UI 디자인은 최대한 유지한다. 전체 재작성, UI 리디자인, 새 의존성, 엔진 변경은 따로 승인받는다.
- 코드는 테스트와 봇으로 검증할 수 있지만 재미는 사람이 판단한다. 봇 결과나 테스트 통과만으로 STEP 완료 처리하지 않는다.
- 테스트를 통과시키려고 기준을 약하게 만들지 않는다. 저장 호환성(localStorage 키 `wod-sim.profile`, `wod-sim.wallet`, `wod-sim.liftHistory`)을 지킨다.
- `window.__wodSim`(개발 훅), 봇, E2E 스크립트의 기존 용도를 지킨다.
- 새 에셋은 기존 Blender 파이프라인과 `docs/ART_DIRECTION.md` 기준을 따르고(옛 `docs/art-direction.md` 를 대체), 라이선스는 `docs/assets/LICENSES.md` 에 적는다. UI 기준은 `docs/UI_DESIGN_SYSTEM.md` 다. 둘 다 승인됐지만 적용은 STEP 22 이후라서 지금 화면과 3D 는 아직 옛 룩이다. 박스 NPC 와 강아지를 만든 법은 `docs/assets/npc.md`, `docs/assets/dog.md` 에 있다.
- 먼저 기존 구현을 찾아 재사용한다.

## 구조

```
src/core/     # 순수 게임 로직(DOM, three.js, 시계, Math.random 을 모른다)
src/world/    # 월드 로직(이동, 충돌, 지도, 길찾기)
src/hud/      # DOM/CSS 화면
src/render/   # three.js 그리기, 포즈, 캐릭터
src/data/     # 정의 데이터
src/sim/      # 봇
src/music/    # 월드 음악 패널
src/main.js   # 연결 계층. 필요한 부분만 순수 모듈로 분리한다
scripts/      # 봇 비교, 스크린샷, E2E, Blender 제작 스크립트
public/       # GLB 모델, 텍스처
docs/         # 기획, 기술 설계, 에셋 문서, 마스터 플랜
local/        # 개인 위치 데이터와 키. git 에 올리지 않는다(.gitignore)
```

## Commands

```bash
npm install
npx vite --port <포트> --host 127.0.0.1   # 개발 서버. 주소 http://127.0.0.1:<포트>/index.html (localhost 대신 127.0.0.1)
npx vitest run                              # 규칙 테스트
npx eslint .                                # 린트
node scripts/beat-compare.mjs               # 조작 S 봇 비교(정확, 사람, 늦음, 무작위, 연타)
node scripts/timescale-compare.mjs          # WOD 시간 압축(배속) 기준 비교
node scripts/world-walk.mjs                 # 집에서 박스까지 걷기 봇
node scripts/pose-continuity.mjs <주소> [초]  # 운동 포즈가 끊기는 프레임과 발 가라앉음 점검(개발 서버 필요, 한도 0.03 m)
node scripts/review-pack.mjs <주소> [male|female]  # ChatGPT 검수용 영상과 스크린샷(개발 서버 필요, review-pack/ 에 생성)
node scripts/hitfx-e2e.mjs <주소> [--shots]   # 판정 손맛(카메라, 히트스톱, 색, 패드 진동)이 걸리고 구별되고 꺼지는지(개발 서버 필요)
node scripts/exercise-compare.mjs           # 새 운동(스키에르그, 월볼, 스러스터) 봇 비교와 검증 WOD mix2
node scripts/exercise-shots.mjs <주소> [폴더]  # 새 운동 접촉 스크린샷과 손, 장비 거리(개발 서버 필요, 기본 docs/assets/step25)
node scripts/gamepad-practice-e2e.mjs <주소> [--shots 폴더]  # 패드만으로 연습 6개 고르기와 박 맞춰 플레이, 입력 장치 전환(개발 서버 필요)
node scripts/beginner-shots.mjs <주소> [폴더] [--sex male|female]  # 운동별 안내, 도움말 두 절, 지친 월볼의 쉬라는 안내와 쉬고 다시 하기 화면(개발 서버 필요, 기본 docs/assets/step25-1)
node scripts/wod-variety-compare.mjs        # 새 WOD 8종 봇 비교(배속 4가지 x 봇 다섯, 목표 실제 시간, 되풀이 보상)
node scripts/wod-variety-e2e.mjs <주소> [--shots 폴더]  # 새 WOD 8종 고르기(키보드, 패드), 시작부터 보상까지, EMOM, 한 번만 정산(개발 서버 필요)
node scripts/wod-list-e2e.mjs <주소> [--shots 폴더]  # 시작 화면 WOD 목록(↑ ↓, 패드 십자키), 16줄 내용, 화면 크기별로 잘림 없는지(개발 서버 필요)
node scripts/practice-seam.mjs <주소>        # 연습 시간 제한과 로잉, 스키에르그 거리 목표에서 다시 시작할 때 프레임 튐(개발 서버 필요, 한도 0.03 m)
```

- 화면 점검 스크립트(`scripts/shot.mjs` 등)는 개발 서버를 먼저 띄우고 시스템 Chrome 으로 Playwright 를 돌린다.
- E2E 가 도는 중에 소스를 고치면 개발 서버가 페이지를 새로고침해 시험이 엉뚱하게 실패할 수 있다. 회귀를 돌리는 동안에는 소스를 건드리지 않는다(`save-file-e2e` 는 `scripts/hold-dev-reloads.mjs` 로 막는다).
- 사용자 플레이 검수 동선과 비경험자 시험 양식은 `docs/playtest.md` 다.
- 기준선 수치의 정본은 `docs/baselines.md` 다. 지금(STEP 27, 2026-12-07): Vitest 127파일 2346개(`npx vitest run --dir src --exclude '.claude/**'`), beat-compare S 의 exact 162.0 / human 139.4 / late 123.0 / random 131.2 / mash 0(STEP 25-1 에서 데드리프트 들기를 8초 제한으로 놓지 않게 고쳐 human 만 136.8 에서 올랐다, 장부 v1.11. 새 운동 수치는 `exercise-compare` 와 장부 v1.10, 새 WOD 8종 수치는 `wod-variety-compare` 와 장부 v2, EMOM 끝나는 규칙과 첫 도전 보상은 장부 v2.1, STEP 27 은 수치를 바꾸지 않고 장부 「v2.1 추가」에 측정 값만 더했다). 조작은 S 하나이고 옛 A, B, C, C2 수치(149, 143, 133, 132)는 퇴역했다. 바뀌면 이유를 설명할 수 있어야 한다.

## 개인 정보와 배포

- `local/` 에는 실제 동네 위치 데이터(`town-data.json`)와 음악 검색 키가 있다. 올리지 않는다. 개발 서버에서만 읽고 배포 빌드에는 들어가지 않게 한다.
- 문서용 스크린샷은 `local/` 데이터가 없는 상태에서 찍는다. 실제 동네 지도와 거리가 화면에 찍혀 레포에 올라가면 안 된다.
- CrossFit 공식 브랜드, 대회 IP, 음악, 지도, 에셋의 상업 사용은 라이선스 확인 전까지 확정하지 않는다.

## Git

- 이 레포의 커밋 작성자는 반드시 `leeseooo <leeseoooo@naver.com>` 이다. 회사 계정으로 들어가면 안 된다. 커밋마다 `git log -1 --format='%an <%ae>'` 로 확인한다.
- push 는 `GH_TOKEN="$(gh auth token -u leeseooo)" git push` 로 한다. gh 활성 계정은 바꾸지 않는다.
- main 에 직접 커밋하지 않고 `feature/`, `fix/`, `chore/` 접두 브랜치에서 작업한다. 자잘한 문서 수정은 예외로 바로 푸시해도 된다.
