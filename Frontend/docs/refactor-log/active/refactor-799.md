---
branch: refactor/#799
base: bcc36dd5
started: 2026-12-20
owner: goodsmell
log: written
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 릴스 상세 화면을 기준 1 보완(12/16)으로 다시 보고 맞춘다

## 문제
12/16 회의에서 기준 1을 보완했다(#794, #795). 릴스 상세는 12/14 옛 기준으로 나눴다(#786).
- `ReelMediaSection`(이미지 비율)과 `ReelCollapsedCaptionSection`(말줄임 글)은 가진 상태가 자기 측정값 하나뿐인데 Section 이름이다. #786에서 "기준을 정할 때 함께 본다"고 미뤄 둔 것이다.
- 펼친 캡션을 닫히는 애니메이션 동안 남겨 두는 `isCaptionRendered`는 펼친 캡션만 쓰는 보여지는 상태인데 Screen에 있다.
- 새로 생긴 "props를 넘기는 기준"으로 `ReelPlacesSection` → `ReelReportSection` 사이를 세어 본 적이 없다.

## 범위
- `src/pages/reel-detail/` (Screen과 components)
- 동작은 바꾸지 않는다. 데이터 로직 위치(기준 2)와 `ReelPlacesSection` 300줄 넘는 문제는 다루지 않는다.

## 계획
- [x] 1. `ReelMediaSection` → `ReelPostImage`, `ReelCollapsedCaptionSection` → `ReelCollapsedCaption`으로 이름 바꾸기(로직 변경 없음)
- [x] 2. `isCaptionRendered`를 `ReelCaptionOverlay` 안으로 내리기(`captionProgress`는 접힌 캡션 투명도와 같이 쓰니 Screen에 둠)
- [x] 3. `ReelPlacesSection`, `ReelReportSection`이 Section으로 맞는지 확인하기
- [x] 4. `ReelPlacesSection`이 `ReelReportSection`으로 넘기는 props를 이름으로 세기
- [x] 5. Screen에 남은 상태와 ref를 쓰는 곳마다 확인해 남길 이유 적기
- [x] 6. 실기기에서 캡션 펼치고 접기, 시트 끌기, 스크린 리더 포커스 이동 확인

## 비교 기준
- 기준 커밋: `bcc36dd5`
- 렌더 수 시나리오: `reelDetailRenderCount`(캡션 펼치고 접기 장면이 `isCaptionRendered` 위치와 관련 있음)
- 실기기 기준값 (고치기 전에 잰 값):

| 항목 | 값 | 기기와 방법 |
|---|---|---|

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
Screen의 useState | useState[(<] | src/pages/reel-detail/ReelDetailScreen.tsx
이름이 Section인 컴포넌트 | export function \w+Section\b | src/pages/reel-detail/components
```

## 결정 기록
<!-- YYYY-MM-DD · 결정 · 이유. 중요한 선택을 할 때마다 한 줄씩 -->
- 2026-12-20 · 새 이름은 `ReelPostImage`, `ReelCollapsedCaption` · 사용자 결정. 뒤의 Section만 뺀 `ReelMedia`보다 이미지 영역을 그리는 일이 이름에 드러남
- 2026-12-20 · `ReelMediaSection` → `ReelPostImage`, `ReelCollapsedCaptionSection` → `ReelCollapsedCaption`으로 이름만 바꿈 · 둘이 가진 상태는 불러온 이미지 비율(`postImageRatio`)과 줄바꿈을 재서 만든 말줄임 글(`captionPreview`) 하나씩이고, 둘 다 보여지는 것에 대한 상태임. API 호출과 effect가 없어 새 기준에서 표시 컴포넌트. 로직은 바꾸지 않고 파일 이름, 컴포넌트 이름, props 타입 이름과 Screen import만 바꿈
- 2026-12-20 · `isCaptionRendered`를 `ReelCaptionOverlay` 안의 `isRendered`로 옮기고, 펼친 캡션은 늘 마운트해 두되 접혀 있고 애니메이션도 끝났으면 `null`을 돌려줌 · 이 상태를 읽는 곳은 펼친 캡션을 그릴지 정하는 Screen JSX 한 곳뿐이었음. 접기가 끝난 때는 펼친 캡션이 `progress`에 리스너를 달아 값이 0에 닿을 때로 봄. 고르지 않은 안: `Animated.timing` effect를 통째로 펼친 캡션으로 옮기기. `.start` 콜백을 그대로 옮길 수 있지만, Screen이 가진 `captionProgress`(접힌 캡션 투명도도 씀)를 표시 컴포넌트가 움직이게 되어, 접힌 캡션의 투명도가 펼친 캡션이 그려져 있는지에 매이게 됨. 리스너 쪽은 새 로직이라 접는 중에 다시 펼치기, 펼치자마자 접기를 `reelDetailScreen.test.tsx`에 테스트로 더함
- 2026-12-20 · 캡션 펼치고 접기 장면에서 Screen 렌더 4 → 2, 장소 행 렌더 40 → 20 · `isCaptionRendered`가 바뀔 때마다(펼친 뒤 true, 접기가 끝난 뒤 false) Screen 전체가 다시 그려지던 2번이 펼친 캡션 안으로 들어감. 목표는 구조였고 렌더 수는 따라온 결과
- 2026-12-20 · `ReelPlacesSection`, `ReelReportSection`은 Section 이름 유지 · 장소 영역은 장소 조회 API와 북마크 API를 부르고 장소 목록, 북마크 중인 장소, 다른 화면 북마크 구독을 가짐. 제보 영역은 제보 API를 부르고 제보 완료, 제보 중 상태를 가짐. 둘 다 기능적인 상태와 effect가 있음
- 2026-12-20 · `ReelPlacesSection` → `ReelReportSection` props는 그대로 둠 · `ReelPlacesSection`이 받는 11개 중 그대로 지나가는 것은 `onReported`, `trackModal` 2개(장소 영역은 읽지 않음). `reel`(장소 조회, 처리 상태 분기)과 `trackButton`(북마크 버튼 분석)은 장소 영역도 직접 써서 지나가는 게 아님. 한 단계만 지나가고(신호 2 통과) 절반에 못 미침(신호 3 통과). `ReelReportSection`은 받는 5개를 모두 씀
- 2026-12-20 · Screen에 남은 상태와 ref는 그대로 둠 · `isCaptionOpen`(접힌 캡션 숨김, 펼친 캡션, 끌기 제스처), `isSheetExpanded`(장소 영역, 접힌 캡션 숨김, 끌기 제스처), `notice`(장소 영역이 정하고 토스트가 띄움), `sheetTop`(시트 위치, 접힌 캡션 위치와 투명도, 끌기 제스처), `captionProgress`(펼친 캡션 막, 접힌 캡션 투명도), `captionScrollYRef`(펼친 캡션이 쓰고 끌기 제스처가 읽음), 캡션 포커스 ref 2개(두 캡션이 붙이고 `toggleCaption`이 씀)는 모두 두 곳 이상이 씀. 나머지 ref(`layoutRef`, `dragStartTopRef`, `sheetTopRef`, `snapSheetRef`, `isSheetExpandedRef`, `isCaptionOpenRef`, `isCaptionDismissDragRef`, `toggleCaptionRef`, `analyticsRef`)는 화면 전체 `View`에 붙은 끌기 제스처의 것이고, 제스처가 캡션 열림과 캡션 스크롤까지 읽어 한 영역으로 뺄 묶음이 없음
- 2026-12-20 · iOS 실기기에서 접을 때 페이드, 아래로 당겨 닫기, 시트 끌기와 캡션을 펼친 채 시트 올리기를 확인함. 접는 중에 다시 펼치기는 손으로 0.2초 안에 누르기 어려워 자동 테스트로 대신했고, VoiceOver 포커스 이동은 확인하지 않음(사용자 결정) · 포커스를 옮기는 `toggleCaption`과 ref는 바꾸지 않았고, 펼친 캡션이 처음부터 마운트되어 있게 된 것만 달라짐
