# 기준선 장부

의도한 밸런스 변경은 여기에 새 버전 줄로 더한다. 바꾼 STEP, 이유, 측정 명령을 같이 적는다.

- **v0 줄은 고치지 않는다.** 이후 STEP 이 숫자를 바꾸면 v1, v2 로 새 줄을 만든다.
- 조작이 다른 값끼리는 직접 견주지 않는다. 같은 조작의 이전 버전과 견준다.
- 숫자는 모두 12분 AMRAP(데드리프트 10, 버피 10, 로잉 200m, 135 lb, 체력 있음) 기준이다. 봇 시드는 1부터 5까지 평균이다.

## 한눈에 보기

| 버전 | STEP | 무엇이 바뀌었나 | 상태 |
|---|---|---|---|
| v0 | 21 시작 전 | 기준선 | 얼림 |
| v1 | 21 | 새 조작 C2 를 더함. A, B, C 수치는 그대로 | 확정(사람 손맛 검수 대기) |
| v2 | 26 | WOD 길이 축약 | 예정 |
| v3 | 46 | 밸런싱 | 예정 |

## v0 (얼림)

STEP 21 을 시작하기 직전 커밋(`91377e9`)의 값이다.

| 항목 | 값 | 측정 명령 |
|---|---|---|
| Vitest | 97파일 1604개 | `npx vitest run --dir src --exclude '.claude/**'` |
| bot-compare A 조작, pace 봇 | 149 | `node scripts/bot-compare.mjs` |
| bot-compare B 조작, pace 봇 | 143 | `node scripts/bot-compare.mjs` |
| cmd-compare C 조작, exact 봇 | 133 | `node scripts/cmd-compare.mjs` |
| cmd-compare C 조작, human 봇 | 131.8 | `node scripts/cmd-compare.mjs` |
| cmd-compare C 조작, late 봇 | 125.8 | `node scripts/cmd-compare.mjs` |
| cmd-compare C 조작, random 봇 | 61.4 | `node scripts/cmd-compare.mjs` |
| cmd-compare C 조작, mash 봇 | 0 | `node scripts/cmd-compare.mjs` |

참고: `CLAUDE.md` 의 「기준선 수치(STEP 0)」 는 Vitest 75파일 1095개로 더 옛날 값이다. 위 표가 STEP 21 이후 기준이다.

## v1 (STEP 21, 조작 C2)

### 바꾼 것

- **C2 를 더했다.** 방향키를 쥐고 있는 동안 진행하고, 체크포인트에서 다음 키로 갈아 누르는 순간을 판정한다. 세 운동(데드리프트, 버피, 로잉)이 모두 C2 로 돈다.
- **B 는 Tab 순환에서만 뺐다.** 코드, 봇, 개발 훅 `setMode('B')` 는 그대로다. C 도 순환에서만 빠졌다.
- **No Rep 은 C2 에서만 느슨하게 했다.** BAD 와 MISS 는 No Rep 을 만들지 않는다. 코어에 넘기는 판정 여유를 1.5배로 넓혔다. A, B, C 는 그대로다.

### 이유

- 사용자 방향(2026-12-03): B 는 별로, C 와 A 를 섞어 커맨드 입력으로 운동하고 싶다, No Rep 은 세지 않게.
- 연타와 무작위 입력으로 점수를 못 얻는 성질은 유지해야 한다(안티 연타). 그래서 쥐지 않으면 진행하지 않는다.
- 값 설계 근거는 `docs/step21-control-design.md`.

### 값

| 항목 | 값 | 측정 명령 |
|---|---|---|
| Vitest | 100파일 1680개 | `npx vitest run --dir src --exclude '.claude/**'` |
| bot-compare A 조작, pace 봇 | 149 (불변) | `node scripts/bot-compare.mjs` |
| bot-compare B 조작, pace 봇 | 143 (불변) | `node scripts/bot-compare.mjs` |
| cmd-compare C 조작, exact 봇 | 133 (불변) | `node scripts/cmd-compare.mjs` |

C2, 12분 WOD:

| 봇 | 점수 | 데드리프트 | 버피 | 로잉 | 노렙 | 기술 점수 |
|---|---|---|---|---|---|---|
| exact | 132.0 | 40 | 32 | 600 m | 0 | 100 |
| human | 132.0 | 40 | 32 | 600 m | 0 | 95 |
| late | 119.0 | 30 | 30 | 590 m | 0 | 20 |
| random | 0 | 0 | 0 | 0 | 0 | 없음 |
| mash | 0 | 0 | 0 | 0 | 0 | 없음 |

C2, 연습 1분(체력 없음, 로잉은 스트로크 수):

| 운동 | exact | human | late | random | mash |
|---|---|---|---|---|---|
| 데드리프트 | 16 | 16 | 12 | 0 | 0 |
| 버피 | 23 | 23 | 19 | 0 | 0 |
| 로잉 | 25 | 25 | 19 | 0 | 0 |

- 측정 명령: `node scripts/cmd-compare.mjs` 의 C2 구역. 봇 정의는 `src/sim/hold-bots.js`.
- late 는 늘 0.25초 늦게 갈아 누르는 봇이다. 완주는 하지만 기술 점수가 20 으로 낮다.

### 읽는 법

- exact 의 132 는 A 의 149 보다 낮다. 조작이 다르므로 같게 맞추지 않았고, 점수 균형은 STEP 46 에서 한꺼번에 본다.
- human 이 exact 와 점수가 같은 것은 타이밍 오차가 PERFECT 와 GOOD 안에 들어서다. 사람 손의 오차는 이 봇보다 클 수 있어서 사람 검수로 본다.
- 로잉 연습에서 random 과 mash 는 BAD 판정이 쌓여 기술 점수가 21과 20으로 찍히지만, 쥐지 못해 진행은 0 이라 렙은 0 이다. 판정이 쌓이는 것과 진행하는 것은 별개다.
- 봇은 타이밍을 정확히 맞춘다. 쥐는 맛, 갈아 누르는 맛, 판정 창이 너그러운지는 봇 숫자로 알 수 없다.

## v2 (STEP 26, 예정)

WOD 길이를 줄이면서 점수 기준과 `wodVersion` 을 다시 잰다. 이 줄은 그때 채운다.

## v3 (STEP 46, 예정)

밸런싱 결과를 여기에 적는다.
