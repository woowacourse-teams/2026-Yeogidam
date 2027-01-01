---
prs: 834
branch: refactor/#827
base: e1b183ec
head: dfc535a2
date: 2026-12-30
---

# 릴스 상세의 시트 끌기와 API 호출을 훅으로, 제보한 게시물을 store로 옮겨 Screen을 355줄에서 150줄로 줄였다

12/18에 합의한 기준 2(상태와 로직을 두는 곳, #806)를 릴스 상세에 적용한 작업이다. 이슈 #827, 상위 #763. PR은 통합 브랜치 `refactor/#756`으로 올렸다. 이 문서는 머지 전 PR 커밋(`dfc535a2`)으로 쟀다. 실제 화면 위에 컴포넌트를 표시한 전후 구조도는 PR #834 본문에 있다.

## 문제
릴스 상세는 기준 1(#786)과 그 보완(#817)까지만 반영되어 있었다. 영역은 나뉘었지만 상태와 로직이 있는 자리는 그대로였다.

- `ReelDetailScreen`에 시트 끌기와 캡션 펼치기가 엮여 있었다.
  - 상태 2개, effect 2개, `useRef` 14개가 서로를 읽었다.
  - 355줄 중 절반 가까이가 이 코드라 영역 배치를 읽기 어려웠다.
- `ReelPlacesSection`과 `ReelReportSection`이 API를 직접 불렀다.
- 제보한 게시물의 id를 `App.tsx`의 `reportedReelIdsRef`가 기억했다. `onReported`가 `ReelDetailScreen`, `ReelPlacesSection`, `ReelReportSection`을 거쳐 내려갔다.
- 화면 크기, 안전 영역, 접힌 시트의 위치를 Screen이 props로 내렸다. 이런 props가 컴포넌트 5개에 11개 있었다.

## 선택지와 결정

### 시트와 캡션을 나누는 방법
세 가지를 차례로 해 보고 마지막 것을 골랐다.

| 선택지 | 장점 | 단점 |
|---|---|---|
| 훅 하나(`useReelSheetGesture`) | 제스처 코드를 그대로 옮길 수 있다 | 이름은 시트인데 캡션의 열림 상태, 애니메이션, 포커스까지 맡는다 |
| 훅 두 개(`useReelSheet`, `useReelCaption`) | 시트와 캡션의 상태가 나뉜다 | 캡션을 끌어 닫는 제스처가 시트 훅에 남고, 두 캡션만 쓰는 값이 Screen을 거쳐 내려간다 |
| `useReelSheet`와 새 Section `ReelCaptionSection` (고름) | 두 캡션만 쓰는 값과 제스처가 캡션 영역 안에 있다 | 끌기 제스처가 둘로 나뉘어 이전 버튼과 원본 버튼 위에서 끌 때의 동작이 바뀐다 |

12/21 계획에서는 "둘로 나누면 서로의 ref와 setter를 주고받는다"고 보고 훅 하나로 정했다. 코드를 옮긴 뒤 다시 보니 틀린 판단이었다. 캡션 코드는 시트 값을 읽지 않고, 시트 쪽만 캡션 값을 썼다.

### 그 밖의 결정

| 정할 것 | 고른 것 | 고르지 않은 것 | 이유 |
|---|---|---|---|
| 캡션을 펼쳤는지 `isCaptionOpen` | Screen에 둠 | 훅으로 뺌 | 캡션 영역과 `useReelSheet`가 같이 쓴다. 상태 하나뿐이라 훅으로 빼도 `useState`를 감싸기만 한다 |
| 장소 불러오기와 북마크 | 훅 하나(`useReelPlaces`) | 훅 두 개 | 북마크 여부가 장소 데이터 안에 있어 둘 다 `placesState`를 바꾼다. 나누면 상태를 바꾸는 함수를 Section이 받아 다른 훅에 넘기기만 한다 |
| 제보한 게시물의 id | 새 store `reportedReelStore` | `App.tsx`의 ref, `savedLibraryStore` | 릴스 상세가 닫힌 뒤에도 남아야 하고 보관함, 히스토리, 장소 상세 어디서 다시 열어도 같아야 한다. `savedLibraryStore`는 서버에서 받은 저장 장소와 게시물을 담는 곳이다 |
| 화면 크기와 안전 영역 | 쓰는 컴포넌트가 직접 읽음 | Screen이 props로 내림 | 기기에서 정해지는 값이라 어디서 읽어도 같다. Screen이 쓰지 않으면서 넘기려고만 읽던 값도 있었다 |
| 분석 함수 | Section이 `useScreenAnalytics('reel_detail')`를 직접 부름 | props로 받음(#786의 결정) | props로 받은 이유는 렌더 수 테스트가 이 훅의 호출 수로 Screen 렌더를 세는 것 하나였다. 테스트가 `ReelDetailScreen`이 불린 횟수를 세게 바꿨다 |
| 훅 `useReelSheet`의 인자 5개 | 그대로 둠 | 훅이 `analytics`와 `expandedTop`을 직접 읽음 | 직접 읽으면 인자는 2개가 된다. 그런데 이 값들은 Screen도 쓰고 있어서 Screen과 훅이 같은 값을 두 번 읽게 된다 |
| 사진 위치, 시트 위치, 캡션 글 계산 | 순수 함수 `getPostImageFrame`, `getSheetTops`, `getCaptionTexts` | 컴포넌트 안에 둠 | 상태 없이 계산만 한다. 접힌 시트의 위치를 구하는 식은 두 곳에 똑같이 있었다 |

### 동작이 그대로인지 확인한 방법
- 끌기에 대한 그 전 테스트는 시트를 누르는 것과 끌기를 받을지 정하는 순수 함수만 봤다. 끌기, 포커스 이동, 위치를 보는 테스트를 옮기기 전 코드에서 먼저 통과시킨 뒤에 코드를 옮겼다.
- 렌더 수를 세는 방법을 바꿀 때는 옮기기 전 코드를 두 방법으로 쟀다. 15개 값이 모두 같았다.

## 결과

### 핵심 지표

| 지표 | 정규식과 범위 | 이전 | 이후 |
|---|---|---:|---:|
| Screen의 줄 수 (빈 줄 제외) | `[^\n]*\S[^\n]*`, `ReelDetailScreen.tsx` | 355 | 150 |
| Screen의 useRef | `useRef[(<]`, `ReelDetailScreen.tsx` | 14 | 0 |
| Screen의 useEffect | `useEffect\(`, `ReelDetailScreen.tsx` | 2 | 0 |
| Section의 API import | `entities/[a-z]+/[a-z-]*api.`, `components` | 4 | 0 |
| 릴스 상세의 `onReported` | `onReported`, `src/pages/reel-detail` | 12 | 0 |
| 화면 크기, 안전 영역, 접힌 시트의 위치를 받는 props | `\n  \w+: number;`, `components` | 11 | 0 |

`ReelDetailScreen.tsx`와 `components`는 `src/pages/reel-detail` 아래에 있다.

- **Screen의 줄 수**: 남은 것은 상태 2개(`isCaptionOpen`, `notice`), 훅 `useReelSheet` 호출, 영역 배치다.
- **useRef와 useEffect**: 없어진 것이 아니라 쓰는 곳으로 옮겨 갔다. 시트의 것은 `useReelSheet`, 캡션의 것은 `ReelCaptionSection`과 `ReelCaptionOverlay`에 있다.
- **Section의 API import**: 서버 호출은 `useReelPlaces`와 `useReelReport`에서만 한다.
- **`onReported`**: 제보한 게시물을 store에서 읽어서, 세 컴포넌트가 넘기기만 하던 props가 없어졌다.

컴포넌트가 받는 props도 줄었다. 세는 식은 계획 파일의 `refactor-metrics` 블록에 있다.

| 컴포넌트 | 이전 | 이후 |
|---|---:|---:|
| `ReelPlacesSection` | 11 | 5 |
| `ReelCaptionOverlay` | 12 | 5 |
| `ReelCollapsedCaption` | 9 | 6 |
| `ReelPostImage` | 4 | 1 |
| `ReelTopBar` | 3 | 2 |

### 렌더 수
변화 없음(회귀 없음). `reelDetailRenderCount`의 15개 값이 모두 같다. `App.tsx`는 렌더 수 테스트가 없어 재지 못했다.

### 실기기 측정
> TODO(작성자): 실기기 측정 고려. 릴스 상세에서 시트를 끌 때와 캡션을 펼치고 접을 때의 JS FPS와 드롭 프레임(Perf Monitor). 목표가 구조라 기준 커밋 값을 재지 않았다.

동작은 아래와 같이 확인했다.
- iPhone 15(12/30): 시트 끌기, 아래로 당겨 캡션 닫기, VoiceOver로 캡션을 펼치고 접을 때 읽는 곳, 북마크 저장과 해제, 제보하고 나갔다가 다시 열기
- iOS 시뮬레이터: 캡션을 펼친 채 시트 올리기, 릴스보다 짧은 사진의 위치, 이전 버튼 위에서 끌 때 바뀐 동작
- Android는 확인하지 않았다.

아이폰에서 북마크가 느리게 느껴졌다. 앱 로그에서 네 번 누른 응답 시간은 478~1588ms였다. 응답을 받은 뒤에 아이콘을 바꾸는 방식은 이 작업 전에도 같아서, 여기서 고치지 않고 이슈 #836으로 나눴다.

### 코드 구조

| 지표 | 이전 | 이후 |
|---|---:|---:|
| 앱 코드 줄 수 (빈 줄 제외) | 30,276 | 30,362 |
| 앱 소스 파일 수 | 195 | 200 |
| 300줄 이상 파일 | 16 | 14 |
| 테스트 케이스 | 547 | 577 |

- 앱 코드는 86줄 늘었다. 새 파일 5개의 import, 타입, 반환값과 둘로 나뉜 끌기 제스처 때문이다.
- 300줄 이상 파일에서 `ReelDetailScreen`(355줄)과 `ReelPlacesSection`(302줄, 지금 196줄)이 빠졌다.

### 바뀐 동작
1. 캡션을 펼친 상태에서 이전 버튼이나 원본 버튼 위에서 아래로 끌면 캡션이 닫히지 않는다. 버튼 아래 30pt 안에서 손을 떼면 버튼이 눌린다.
2. 북마크 해제에 실패하면 "북마크를 해제하지 못했어요."라고 안내한다. 전에는 저장에 실패했을 때의 문구가 떴다.
3. 장소 상세에서 같은 게시물을 다시 열어 제보하고 돌아오면, 아래에 있던 릴스 상세도 "제보 완료"로 바뀐다.
4. 제보를 보내는 중에 나갔다가 다시 열면, 응답이 온 뒤 "제보 완료"로 바뀐다.

## 변경 파급
- **리팩토링 직전 기준선**: `src/pages/reel-detail`를 건드린 fe-dev 기능, 버그 PR 14개
  - PR당 앱 코드 파일 평균 12개(중앙값 9.5)를 고쳤다.
  - 79%가 화면 2곳 이상을 함께 고쳤다.
  - #786, #817 기록의 기준선과 값이 같다.
- **머지 뒤 효과**: 통합 브랜치가 fe-dev에 머지된 뒤 `churn --after`로 잰다.

## 흐름

| 커밋 | 무엇을 | Screen 줄 수 | Section의 API import | `onReported` | 화면 크기 등을 받는 props | 테스트 |
|---|---|---:|---:|---:|---:|---:|
| `e1b183ec` | 기준 | 355 | 4 | 12 | 11 | 547 |
| `8dc84426` | 제보를 `useReelReport`로 | 355 | 3 | 15 | 11 | 547 |
| `c1afb689` | 장소와 북마크를 `useReelPlaces`로 | 355 | 0 | 15 | 11 | 549 |
| `bab6182e` | 시트와 캡션을 훅 하나로 | 208 | 0 | 15 | 11 | 553 |
| `152a94f1` | 훅 두 개로 나눔 | 215 | 0 | 15 | 11 | 556 |
| `dcb6a2ab` | 캡션을 끌어 닫는 제스처를 `ReelCaptionOverlay`로 | 209 | 0 | 15 | 11 | 557 |
| `fcc8078c` | 두 캡션을 `ReelCaptionSection`으로 | 170 | 0 | 15 | 16 | 558 |
| `4bade0f3` | 제보한 게시물을 store로 | 168 | 0 | 0 | 16 | 565 |
| `d102f578` | 두 Section이 화면 크기와 안전 영역을 직접 읽음 | 159 | 0 | 0 | 8 | 573 |
| `ffbf1e88` | Section이 분석 함수를 직접 부름 | 156 | 0 | 0 | 8 | 573 |
| `823fc358` | 두 캡션이 게시물을 받아 글과 위치를 정함 | 156 | 0 | 0 | 4 | 576 |
| `dfc535a2` | 사진과 상단 버튼도 화면 크기와 안전 영역을 직접 읽음 | 150 | 0 | 0 | 0 | 577 |

`fcc8078c`에서 props가 11개에서 16개로 늘었다. `ReelCaptionSection`이 새로 생기면서 같은 값을 한 번 더 받았기 때문이다. 이것을 보고 쓰는 컴포넌트가 직접 읽게 바꿨다.

## 남은 일과 트레이드오프
- 바뀐 동작 1번은 그대로 두었다. 막으려면 두 버튼의 `pressRetentionOffset`을 0으로 줄여야 하는데, 캡션이 접혀 있을 때의 버튼까지 바뀐다.
- 북마크 저장과 장소 상세의 북마크는 아직 store를 거치지 않는다. `subscribeSavedPlaceChanged` 이벤트를 남겨 두었고, 장소 상세를 store로 옮길 때 함께 본다.
- 저장 장소를 처음 받는 중에 북마크 해제가 먼저 끝나면 `savedLibraryStore`가 불러오는 중으로 남는다. 지금은 store를 읽는 화면이 없어 보이지 않고, #829에서 고친다.
- 히스토리 실패 상세에도 제보를 보내는 코드가 따로 있다. 합칠지는 기준 3에서 본다.
- 표시 컴포넌트가 화면 크기를 직접 읽는 것과 Section이 분석 함수를 직접 부르는 것은 이 화면에서 정한 것이다. 다른 화면까지 적용하는 규칙으로 정하지는 않았다.

## 한 줄 요약 (이력서용)
화면 파일에 섞여 있던 시트 제스처와 API 호출을 훅으로, 여러 화면이 함께 쓰는 제보 상태를 store로 옮겨 릴스 상세 화면 파일을 355줄에서 150줄로 줄였다.
