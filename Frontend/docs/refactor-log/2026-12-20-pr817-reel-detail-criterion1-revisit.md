---
prs: 817
branch: refactor/#799
base: bcc36dd5
head: be2b7001
date: 2026-12-20
---

# 릴스 상세에서 펼친 캡션만 쓰는 상태를 표시 컴포넌트로 내려 캡션을 펼치고 접을 때 Screen 렌더를 4번에서 2번으로 줄였다

12/16에 보완한 기준 1(#794, #795)을 릴스 상세에 다시 적용한 작업이다. 이슈 #799, 상위 #763. PR은 통합 브랜치 `refactor/#756`으로 올렸다. 이 문서는 머지 전 PR 커밋(`be2b7001`)으로 쟀다.

## 문제
릴스 상세는 12/14에 그 전 기준으로 나눴다(#786). 기준이 바뀌면서 다시 볼 곳이 셋 생겼다.

- `ReelMediaSection`과 `ReelCollapsedCaptionSection`은 Section 이름이지만 가진 상태가 하나씩뿐이었다.
  - 앞의 것은 불러온 이미지 비율(`postImageRatio`), 뒤의 것은 줄바꿈을 재서 만든 말줄임 글(`captionPreview`)이다.
  - 둘 다 보여지는 것에 대한 상태이고 API 호출과 effect가 없다.
  - #786에서 "기준을 정할 때 함께 본다"고 미뤄 둔 것이다.
- 펼친 캡션을 닫히는 애니메이션 동안 그려 두는 `isCaptionRendered`가 `ReelDetailScreen`에 있었다.
  - 이 값을 읽는 곳은 펼친 캡션을 그릴지 정하는 Screen JSX 한 곳뿐이었다.
  - 그런데 Screen에 있어서, 값이 바뀔 때마다(펼친 뒤 true, 접기가 끝난 뒤 false) Screen 전체와 장소 행 10개가 다시 그려졌다.
- `ReelPlacesSection`이 `ReelReportSection`으로 넘기는 props를 새 "props를 넘기는 기준"으로 세어 본 적이 없었다.

## 선택지와 결정

| 정할 것 | 고른 것 | 고르지 않은 것 | 이유 |
|---|---|---|---|
| 상태가 보여지는 것뿐인 Section 2개 | `ReelPostImage`, `ReelCollapsedCaption`으로 이름만 바꿈 | Section 이름 유지 | 새 기준에서 표시 컴포넌트다. 이름은 사용자가 골랐다. `ReelMedia`보다 이미지 영역을 그리는 일이 이름에 드러난다 |
| `isCaptionRendered` 위치 | `ReelCaptionOverlay` 안의 `isRendered`로 옮김 | Screen에 둠 | 읽는 곳이 펼친 캡션 하나뿐이다. 펼친 캡션은 늘 마운트해 두고, 접혀 있으면서 애니메이션도 끝났으면 `null`을 돌려준다 |
| 접기가 끝난 때를 아는 방법 | 펼친 캡션이 `progress`에 리스너를 달아 값이 0에 닿을 때 | `Animated.timing` effect를 펼친 캡션으로 통째로 옮겨 `.start` 콜백 그대로 쓰기 | `captionProgress`는 접힌 캡션 투명도도 쓴다. effect를 옮기면 Screen이 가진 값을 표시 컴포넌트가 움직이게 되고, 접힌 캡션 모습이 펼친 캡션에 매인다 |
| `ReelPlacesSection`, `ReelReportSection` 이름 | Section 유지 | 표시 컴포넌트로 바꿈 | 장소 영역은 장소 조회와 북마크 API를 부르고 장소 목록, 북마크 중인 장소, 다른 화면 북마크 구독을 가진다. 제보 영역은 제보 API를 부르고 제보 완료, 제보 중 상태를 가진다 |
| 장소 영역에서 제보 영역으로 가는 props | 그대로 둠 | 제보 영역을 `children`으로 받기 | 받는 11개 중 그대로 지나가는 것은 `onReported`, `trackModal` 2개다. `reel`과 `trackButton`은 장소 영역도 직접 쓴다. 한 단계만 지나가고 절반에 못 미친다 |

결정:
- 리스너 쪽은 새 로직이라 엇나가기 쉬운 두 경우를 `reelDetailScreen.test.tsx`에 테스트로 더했다.
  - 접는 중에 다시 펼치는 경우
  - 펼치자마자 접는 경우
- 펼친 캡션의 리스너는 Screen이 애니메이션을 시작하기 전에 붙는다. 자식 effect가 부모 effect보다 먼저 돌기 때문이다.
- Screen에 남은 상태와 ref는 쓰는 곳을 하나씩 찾아봤고, 모두 그대로 뒀다.
  - `isCaptionOpen`, `isSheetExpanded`, `notice`, `sheetTop`, `captionProgress`, `captionScrollYRef`, 캡션 포커스 ref 2개는 두 곳 이상이 쓴다.
  - 나머지 ref 9개는 화면 전체 `View`에 붙은 끌기 제스처의 것이다. 제스처가 캡션 열림과 캡션 스크롤까지 읽어서, 한 영역으로 뺄 묶음이 없었다.

## 결과

### 핵심 지표

| 지표 | 정규식과 범위 | 이전 | 이후 |
|---|---|---:|---:|
| Screen의 useState | `useState[(<]`, `src/pages/reel-detail/ReelDetailScreen.tsx` | 4 | 3 |
| 이름이 Section인 컴포넌트 | `export function \w+Section\b`, `src/pages/reel-detail/components` | 4 | 2 |

- **Screen의 useState**: `isCaptionRendered`가 빠졌다. 남은 3개(캡션 열림, 시트 펼침, 토스트 `notice`)는 모두 여러 영역이 함께 쓴다.
- **이름이 Section인 컴포넌트**: 남은 2개(`ReelPlacesSection`, `ReelReportSection`)는 API를 부르는 영역이다. 이제 이름만 봐도 어디서 데이터를 다루는지 알 수 있다.

### 렌더 수

장소 10곳 기준, `reelDetailRenderCount`로 쟀다.

| 장면 | Screen 렌더 | 커밋 | 장소 행 렌더 |
|---|---|---|---|
| 캡션 펼치고 접기 1번 | 4 → 2 | 5 → 5 | 40 → 20 |

- 줄어든 Screen 렌더 2번은 `isCaptionRendered`가 true, false로 바뀌던 때다. 이제는 펼친 캡션만 다시 그려진다.
- 커밋 수는 그대로다. Screen 대신 펼친 캡션이 그려질 뿐 커밋은 같은 횟수로 일어난다.
- 목표는 구조였고 렌더 수는 따라온 결과다. 다른 장면은 바뀌지 않았다.

### 실기기 측정
> TODO(작성자): 실기기 측정 권장 — 릴스 상세: 캡션을 펼치고 접을 때의 JS FPS와 드롭 프레임(Perf Monitor). 목표가 구조라 기준 커밋 값을 재지 않아 전후 비교를 할 수 없다.

동작은 iOS 실기기에서 확인했다. 확인한 것은 아래와 같다.
- 캡션을 접을 때 페이드
- 아래로 당겨 캡션 닫기
- 시트 끌기
- 캡션을 펼친 채 시트 올리기

나머지 둘은 실기기에서 보지 않았다.
- 접는 중에 다시 펼치기: 0.2초 안에 눌러야 해서 자동 테스트로 대신했다.
- VoiceOver 포커스 이동: 확인하지 않았다. 포커스를 옮기는 `toggleCaption`과 ref는 바꾸지 않았다. 다만 펼친 캡션이 처음부터 마운트되어 있게 된 점이 달라졌다.

### 코드 구조

| 지표 | 이전 | 이후 |
|---|---:|---:|
| 앱 코드 LOC (빈 줄 제외) | 29,833 | 29,840 |
| 테스트 케이스 | 519 | 520 |

- LOC가 7줄 늘었다. 펼친 캡션에 `isRendered`와 리스너 effect가 들어가고, Screen에서는 조건부 마운트와 상태가 빠졌다.

## 변경 파급
- **리팩토링 직전 기준선**: `src/pages/reel-detail`를 건드린 fe-dev 기능, 버그 PR 14개
  - PR당 앱 코드 파일 평균 12개(중앙값 9.5)를 고쳤다.
  - 79%가 화면 2곳 이상을 함께 고쳤다.
  - 12/14 기록(#786)과 같은 PR 14개다. 그 뒤로 이 폴더를 건드린 fe-dev 기능 PR이 없다.
- **머지 뒤 효과**: 통합 브랜치가 fe-dev에 머지된 뒤 `churn --after`로 잰다.

## 흐름

| 커밋 | 무엇을 | Screen의 useState | 이름이 Section인 컴포넌트 | 테스트 |
|---|---|---:|---:|---:|
| `bcc36dd5` | 기준 | 4 | 4 | 519 |
| `c8d9f41d` | 이름 바꾸기 | 4 | 2 | 519 |
| `51d7c5f2` | `isCaptionRendered`를 펼친 캡션으로 | 3 | 2 | 519 |
| `be2b7001` | 접는 중 다시 펼치기 테스트 | 3 | 2 | 520 |

## 남은 일과 트레이드오프
- VoiceOver에서 캡션을 펼치고 접을 때 포커스 이동은 실기기에서 아직 보지 않았다. PR에서 두부에게 시간이 되면 봐 달라고 했다.
- 펼친 캡션이 늘 마운트되어 있다. 접혀 있을 때는 `null`을 돌려줘 그리는 것은 없지만, Screen이 다시 그려질 때마다 함께 불린다. 전에는 접혀 있을 때 아예 없었다.
- 접기가 끝난 때를 "값이 0에 닿을 때"로 본다. 앞으로 `captionProgress`를 다른 곳에서도 0으로 움직이면 그때도 펼친 캡션이 사라진다.
- `ReelPlacesSection`(300줄 넘음)은 이번 범위가 아니다.

## 한 줄 요약 (이력서용)
펼친 캡션만 쓰는 애니메이션 유지 상태를 화면에서 표시 컴포넌트로 내려, 캡션을 펼치고 접을 때 화면 렌더를 4번에서 2번으로, 장소 행 렌더를 40번에서 20번으로 줄였다.
