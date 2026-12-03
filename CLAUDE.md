# wod-sim

크로스핏 선수가 되어 일상을 보내고, 훈련하고, 기록을 갱신하고, 대회에 도전하는 3D 인생 시뮬레이션. 장기 목표는 Steam PC 싱글플레이 출시다.
개인 사이드프로젝트이고, 회사(스푼랩스) 일과 섞지 않는다. 2026-12-03 `hyrox-first-lap` 에서 이 레포로 떼어 왔다(wod-sim 이력 그대로).

## 작업 시작 전에 읽을 것

1. `docs/WOD_SIM_MASTER_PLAN.md` : 장기 목표, STEP 0~12 로드맵, 현재 진행 기록. 작업의 기준이다.
2. 관련 기존 문서(`docs/`), 최근 커밋, 실제 코드. 문서의 상태 표는 과거 계획일 수 있다. 사실은 최신 코드와 실행 결과가 먼저다.

## 작업 규칙

- **승인된 STEP 하나만 한다.** 끝나면 마스터 플랜의 「현재 진행 기록」을 갱신하고 멈춘다. 사용자가 직접 플레이해 PASS 하기 전에는 다음 STEP 에 착수하지 않는다.
- 기존 기능과 UI 디자인은 최대한 유지한다. 전체 재작성, UI 리디자인, 새 의존성, 엔진 변경은 따로 승인받는다.
- 코드는 테스트와 봇으로 검증할 수 있지만 재미는 사람이 판단한다. 봇 결과나 테스트 통과만으로 STEP 완료 처리하지 않는다.
- 테스트를 통과시키려고 기준을 약하게 만들지 않는다. 저장 호환성(localStorage 키 `wod-sim.profile`, `wod-sim.wallet`, `wod-sim.liftHistory`)을 지킨다.
- `window.__wodSim`(개발 훅), 봇, E2E 스크립트의 기존 용도를 지킨다.
- 새 에셋은 기존 Blender 파이프라인과 `docs/art-direction.md` 기준을 따르고, 라이선스는 `docs/assets/LICENSES.md` 에 적는다.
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
node scripts/bot-compare.mjs                # A/B 조작 봇 비교(안티 연타 기준)
node scripts/cmd-compare.mjs                # C(방향키 커맨드) 봇 비교
node scripts/world-walk.mjs                 # 집에서 박스까지 걷기 봇
```

- 화면 점검 스크립트(`scripts/shot.mjs` 등)는 개발 서버를 먼저 띄우고 시스템 Chrome 으로 Playwright 를 돌린다.
- 기준선 수치(STEP 0, 2026-12-03): Vitest 75파일 1095개, bot-compare A pace 149 / B pace 143, cmd-compare exact 133. 바뀌면 이유를 설명할 수 있어야 한다.

## 개인 정보와 배포

- `local/` 에는 실제 동네 위치 데이터(`town-data.json`)와 음악 검색 키가 있다. 올리지 않는다. 개발 서버에서만 읽고 배포 빌드에는 들어가지 않게 한다.
- 문서용 스크린샷은 `local/` 데이터가 없는 상태에서 찍는다. 실제 동네 지도와 거리가 화면에 찍혀 레포에 올라가면 안 된다.
- CrossFit 공식 브랜드, 대회 IP, 음악, 지도, 에셋의 상업 사용은 라이선스 확인 전까지 확정하지 않는다.

## Git

- 이 레포의 커밋 작성자는 반드시 `leeseooo <leeseoooo@naver.com>` 이다. 회사 계정으로 들어가면 안 된다. 커밋마다 `git log -1 --format='%an <%ae>'` 로 확인한다.
- push 는 `GH_TOKEN="$(gh auth token -u leeseooo)" git push` 로 한다. gh 활성 계정은 바꾸지 않는다.
- main 에 직접 커밋하지 않고 `feature/`, `fix/`, `chore/` 접두 브랜치에서 작업한다. 자잘한 문서 수정은 예외로 바로 푸시해도 된다.
