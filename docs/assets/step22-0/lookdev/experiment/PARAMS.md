# 룩 B (Warm Broadcast) 최종 값

three.js r187, 장면과 카메라와 애니메이션 위상은 A, B 모두 같다. 모델과 재질 값은 건드리지 않았다.
값은 `lookdev-shots.mjs` 맨 위 `P` 객체가 정본이다.

## 톤과 그림자

| 항목 | 룩 A (지금) | 룩 B (최종) | 비고 |
|---|---|---|---|
| 톤 매핑 | 없음 | ACESFilmic, exposure 1.0 | AgX 도 찍어 비교했다. AgX 는 노란 선과 동네가 바랜 듯 납작해서 ACES 를 골랐다 |
| 그림자 종류 | PCF | PCF (`PCFShadowMap`) | r187 에는 `PCFSoftShadowMap` 이 없다(콘솔 경고 후 PCF 로 대체). 부드러움은 `shadow.radius` 로 낸다 |
| 그림자 radius | 기본 | 4 | 해와 박스 키 라이트 둘 다 |

## 동네

| 항목 | 룩 A | 룩 B |
|---|---|---|
| 배경 | 단색 | 세로 그라디언트 CanvasTexture, 위 `#6FB6F2` 에서 아래 `#FFE3B3` |
| 안개 색 | 기존 | `#FFE3B3` (지평선 색) |
| 해 색, 세기 | `#fff1d6`, 2.6 | `#FFD9A0`, 2.6 x 1.15 = 2.99 |
| 해 위치 오프셋 | [-8, 14, 6] | [-8, 6.5, 6] (높이만 낮춰 그림자를 길게) |
| 하늘빛 반구광 | 하늘 `#d6ecff`, 땅 `#92a070` | 하늘 `#BFE0FF`, 땅 `#8A7A5A` |

## 박스(체육관)

| 항목 | 룩 A | 룩 B |
|---|---|---|
| 키 라이트 색 | `#fff0dd` (2.4) | `#FFD9B0` (세기 그대로) |
| 림 라이트 | `#9fb8ff`, 1.2 | `#6FA8FF`, 2.0 |
| 빨간 타이머 점광 | 없음 | `#FF4B3E`, 세기 3, distance 6, decay 2. 선수 뒤 1.3 m, 높이 1.25 m, 카메라 반대쪽을 따라간다 |
| 바닥 반사 | 기존 | 손대지 않음 |

집 안은 해, 조명 값을 바꾸지 않았다(톤 매핑, 윤곽선, 후처리만 적용).

## 윤곽선(뒤집은 껍질)

| 항목 | 값 |
|---|---|
| 대상 | 선수(남, 여) 몸과 옷 SkinnedMesh, 머리카락, 박스 NPC SkinnedMesh. 소품과 기구는 제외 |
| 재질 | `MeshBasicMaterial({ color: '#101622', side: BackSide })`, 같은 geometry 와 skeleton 공유 |
| 두께 | 박스 0.012 m(기본), 집 안 0.016 m, 동네 0.022 m (카메라가 멀어 키움) |
| 깊이 밀기 `depthBias` | 박스 0.03 m, 동네 0.05 m. 껍질을 시선 방향으로 뒤로 밀어 얼굴 굴곡 사이로 껍질이 비치는 지저분함을 막는다 |

씬별 두께 / 깊이 밀기: 01, 02 동네 0.022 / 0.05, 03 ~ 06 과 08 박스 0.012 / 0.03, 07 집 0.016 / 0.03.
(`P.outline` 기본값이 0.012 / 0.03 이고, 동네만 씬 설정 `bias: 0.05` 로 덮는다.)
09 옷장 배경: 두께 0.012 / 0.03. 카메라 (2.6, 0.55, 3.0), 바라보는 점 (0, 0.95, 0), fov 38, `setViewOffset(1280, 720, 290, 0, 1280, 720)` 로 화면을 왼쪽으로 290 px 밀어 캐릭터를 왼쪽 3분의 1에 둔다(시선은 기울이지 않는다). 몸은 카메라 방위에서 오른쪽으로 30도, 버피 `stand` 진행 0 자세, 바벨과 로워 숨김. 씬마다 `clearViewOffset()` 으로 되돌린다.

## 후처리(근사)

| 항목 | 값 |
|---|---|
| 캔버스 CSS filter | `saturate(1.12) contrast(1.06)` |
| 비네트 | 가장자리 0.35 어두움의 radial-gradient div (중심 55% 이후) |

주의: 이 두 가지는 나중에 셰이더 패스로 만들 효과의 근사다. CSS filter 는 톤 매핑 뒤 sRGB 값에 적용되므로 실제 패스와 색이 조금 다를 수 있다.

## 재현

```bash
# 개발 서버(5223)는 패치된 워크트리에서 띄운다. 패치는 src/main.js 에 window.__lookdev 핸들만 더한다.
cd <worktree> && git apply docs/assets/step22-0/lookdev/experiment/lookdev.patch
npx vite --port 5223 --host 127.0.0.1
# 촬영
cd docs/assets/step22-0/lookdev/experiment && node lookdev-shots.mjs [장면 정규식]
# 환경변수: URL, OUT, MODE=a(A만), TONE=AgXToneMapping
```
