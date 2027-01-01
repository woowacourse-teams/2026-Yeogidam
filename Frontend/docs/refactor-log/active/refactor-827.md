---
branch: refactor/#827
base: e1b183ec
started: 2026-12-21
owner: goodsmell
log: written
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 릴스 상세 화면에 기준 2(상태와 로직을 두는 곳)를 적용해 시트 끌기, 장소 불러오기와 북마크, 제보를 훅으로 빼고, 캡션은 Section으로 묶고, 제보한 게시물은 store로 옮긴다

기준은 `AGENTS.md` "상태와 로직을 두는 곳"(12/18 합의, #806)을 따른다. 이슈 #827, 상위 #763. 기준 1 기록(#786, #817)에서 "기준 2에서 본다"고 넘긴 항목이 출발점이다.

## 문제
- `ReelDetailScreen`에 시트 끌기 제스처와 캡션 펼치기가 한데 엮여 있다. 상태 2개(`isCaptionOpen`, `isSheetExpanded`), effect 2개(캡션 진행도 애니메이션, `sheetTop` 리스너), `useRef` 14개, `panResponder`, `snapSheet`, `toggleCaption`이 서로를 읽는다. Screen 355줄 중 절반 가까이가 이 묶음이라 영역 배치를 읽기 어렵다.
- `ReelPlacesSection`(302줄, 300줄 신호)과 `ReelReportSection`이 API를 직접 부른다. 기준 2는 서버 호출이 있으면 훅으로 뺀다.
- 제보한 게시물의 id를 `App.tsx`의 `reportedReelIdsRef`가 기억한다. 그래서 `onReported`가 Screen, `ReelPlacesSection`, `ReelReportSection`을 거쳐 내려간다. 기준 2는 화면을 넘어 쓰는 데이터를 store에 둔다.

## 기준 2에 대어 본 결과

순수 함수 → 훅 → 컴포넌트에 둠 순서로 판단했다. 훅을 부르는 자리는 "어디서 부르나" 1~3번을 따른다.

### ReelDetailScreen

| 대상 | 판단 | 이유 |
|---|---|---|
| 캡션 묶음: `captionProgress`와 그 effect, 포커스 ref 2개, `toggleCaption` | 훅으로 빼지 않고 새 Section `ReelCaptionSection`에 둠 | 접힌 캡션과 펼친 캡션만 쓴다. 서버 호출이 없고 상태와 effect도 세 개를 넘지 않는다 |
| 캡션을 펼쳤는지 `isCaptionOpen` | Screen에 둠, 🤝 유지 | 캡션 영역과 `useReelSheet`가 같이 쓰는 배치 상태("무엇이 열렸는지")다. 상태 하나뿐이라 훅으로 빼도 `useState`를 감싸기만 한다 |
| 시트 묶음: `isSheetExpanded`, `sheetTop`과 리스너 effect, `snapSheet`, `panResponder`, 나머지 제스처 ref | 훅 `useReelSheet`로 빼고 Screen에서 부름(어디서 부르나 2번) | 시트 상태에 끌기 제스처와 리스너 effect가 ref로 엮여 있다. 캡션 영역과 장소 영역이 `isSheetExpanded`를 같이 쓰고, `panHandlers`는 화면 전체 `View`에 붙는다. 캡션에서 받는 것은 `isCaptionOpen`과 `closeCaption`(`onExpand`로 넘김) 두 개다 |
| 캡션을 아래로 끌어 닫는 제스처, 캡션 스크롤 위치 | 표시 컴포넌트 `ReelCaptionOverlay`로 옮김 | 펼친 캡션만 쓴다. 서버 호출과 상태가 없고 스크롤 위치는 ref로 든다. 스크롤을 당겨 닫는 `onScrollEndDrag`가 이미 이 파일에 있다 |
| `clamp`, 캡션 애니메이션 시간과 포커스 지연 상수 | `clamp`는 `useReelSheet`로, 상수는 `ReelCaptionSection`으로 옮김 | 옮긴 곳만 쓴다 |
| 토스트 `notice`, `showNotice` | Screen에 둠, 🤝 유지 | 상태 하나에 effect가 없다. 장소 영역이 정하고 화면 전체를 감싼 토스트가 띄운다. `isCaptionOpen`과 같은 판단이다 |
| 원본 열기 `openOriginal` | Screen에 둠 | 상태가 없다. 확인창을 띄우고 분석을 남기는 콜백이다 |
| 작성자와 캡션 글 만들기 | 순수 함수 `getCaptionTexts`로 빼고 두 캡션이 각자 부름 | 상태 없이 게시물(`reel`)로만 만든다. 두 캡션만 쓰고 `ReelCaptionSection`은 쓰지 않는다 |
| 접힌 캡션의 위치와 투명도(`captionOpacity`, `infoOpacity`, `overlayBottom`) | 표시 컴포넌트 `ReelCollapsedCaption`으로 옮김 | 접힌 캡션만 쓴다. `sheetTop`과 `captionProgress`를 받아 계산한다 |
| 시트 위치 `sheetTranslateY` | Screen에 둠 | 영역 배치 값이다. 훅이 내준 `sheetTop`으로 Screen이 계산한다 |
| 접힌 시트와 펼친 시트의 윗선 위치 `collapsedTop`, `expandedTop` | 순수 함수 `getSheetTops`로 뺌 | 상태 없이 화면 높이로만 계산한다. 접힌 위치를 구하는 식이 Screen과 `getReelBackGestureRegion`에 똑같이 있었다. Screen, `ReelPlacesSection`, `ReelCollapsedCaption`, `ReelCaptionOverlay`, `ReelPostImage`가 이 함수로 같은 값을 얻는다 |
| 화면 크기 `useWindowDimensions`, 안전 영역 `useSafeAreaInsets` | 쓰는 컴포넌트가 각자 부름(Screen, `ReelPlacesSection`, 표시 컴포넌트 4개) | 기기에서 정해지는 값이고, Screen과 그 아래 컴포넌트 사이에 `SafeAreaProvider`가 없어 어디서 읽어도 같다. `HistoryListSection`, `SavedBoxStickyLayout`, `PostGrid`도 직접 읽는다. 훅 `useReelSheet`는 Screen이 구한 시트 위치를 인자로 받는다 |

### ReelPlacesSection

| 대상 | 판단 | 이유 |
|---|---|---|
| 장소 불러오기: `placesState`, `getHistoryReelDetail` effect | 훅(`useReelPlaces`)으로 빼고 Section에서 부름(어디서 부르나 1번) | 서버 호출이 있다. 장소 영역만 쓴다 |
| 북마크: `savingPlaceIds`, `toggleSavedPlace` | 같은 훅에 넣음. 해제는 `deleteSavedPlaces` 대신 store의 `deleteSavedPlacesInStore`를 부르고, 저장은 `saveMediaPlace`를 그대로 부름 | 서버 호출이 있고, 바꾸는 `savedPlaceId`가 `placesState` 안에 있다. 해제하면 store의 저장 장소에서도 빠져야 한다. 저장은 store에 장소를 더하는 함수가 아직 없다 |
| 다른 화면 북마크 구독 `subscribeSavedPlaceChanged` | 같은 훅에 넣음. 이벤트는 그대로 씀 | `placesState`를 바꾼다. 이벤트를 보내는 `usePlaceBookmark`(장소 상세)가 아직 store를 쓰지 않아 이 화면만 바꾸면 장소 상세에서 바꾼 북마크를 알 수 없다 |
| `sheetHeaderHeight`, 스크린 리더 여부, 비회원 여부 | Section에 둠 | 앞의 것은 제목 줄 높이를 잰 보여지는 상태 하나, 뒤의 둘은 이미 있는 훅을 부른다 |
| 찾은 장소가 없을 때 문구 고르기(`processing_status`에 따라 세 문구) | Section에 둠 | 값 하나로 문구를 고르는 다섯 줄짜리 JSX 분기다. 순수 함수로 빼기로 한 보관함의 `emptyResult`(#829)는 54줄이고 여러 값을 본다(경계 사례. 12/21과 12/28에 포도에게 알렸고 다른 의견은 아직 없다) |

똑같이 두 곳에 있던 `places.map(...)` 갱신은 순수 함수 `withSavedPlaceId` 하나로 모은다.

### ReelReportSection

| 대상 | 판단 | 이유 |
|---|---|---|
| `isReporting`, `reportHistoryReel` 호출과 결과 분석 | 훅(`useReelReport`)으로 빼고 Section에서 부름(어디서 부르나 1번) | 서버 호출이 있다. 제보 영역만 쓴다 |
| 이미 제보했는지: `isReported`, `reel.reported` 맞추기 effect, `App.tsx`의 `reportedReelIdsRef` | 새 store `reportedReelStore`로 옮기고 훅이 읽음(어디서 부르나 3번) | 릴스 상세가 닫힌 뒤에도 남아야 하고, 보관함, 히스토리, 장소 상세 어디서 다시 열어도 같아야 한다 |
| 제보 영역을 보일지 `visible` | 없앰. 장소를 다 불러왔을 때만 `ReelReportSection`을 그림 | 제보 상태를 잃지 않으려고 늘 그려 두던 것이다. "제보 완료"인지는 이제 store에 있다. 보내는 중인지(`isReporting`)는 영역이 사라지면 함께 사라지지만, 그때 또 제보해도 성공으로 처리된다 |
| 확인창과 버튼 분석 | Section에 둠 | 화면의 확인창 흐름이다. 확인을 누르면 훅의 `report()`를 부른다. 분석 함수는 `ReelCaptionSection`, `ReelPlacesSection`과 똑같이 `useScreenAnalytics('reel_detail')`로 직접 얻는다 |

### 표시 컴포넌트

`ReelPostImage`(`postImageRatio`), `ReelCollapsedCaption`(`captionPreview`), `ReelCaptionOverlay`(`isRendered`와 `progress` 리스너)의 상태는 그대로 둔다. 모두 보여지는 것에 대한 상태이고 서버 호출이 없다. `ReelCaptionOverlay`에는 캡션을 끌어 닫는 제스처가, `ReelCollapsedCaption`에는 자기 위치와 투명도 계산이 더해진다. 두 캡션은 글을 하나씩 받지 않고 게시물(`reel`)을 받아 만든다. `ReelTopBar`까지 표시 컴포넌트 4개 모두 필요한 화면 크기나 안전 영역을 직접 읽는다. #786에서 넘긴 "자기 UI 상태" 문제는 #817에서 이름을 표시 컴포넌트로 바꿔 끝냈다.

`ReelPostImage`가 사진 비율, 접힌 시트 위치, 화면 폭으로 사진의 위치와 높이를 정하던 계산은 순수 함수 `getPostImageFrame`으로 빼서 `reelDetailLayout.ts`에 둔다. 상태 없이 계산만 한다.

그 자리에서 한 번만 쓰는 한 줄에서 세 줄짜리 계산은 빼지 않는다. 시트를 놓았을 때 펼칠지 정하는 조건(`useReelSheet`), 캡션을 놓았을 때 닫을지 정하는 조건(`ReelCaptionOverlay`), 스크린 리더를 켰을 때 장소 영역의 높이(`ReelPlacesSection`)가 그렇다.

## 범위
- 바꿀 것: `src/pages/reel-detail/` (훅 파일 3개를 `pages/reel-detail/hooks/`에, `ReelCaptionSection.tsx`를 `components/`에 추가). 제보한 게시물을 옮기는 `src/entities/content/reportedReelStore.ts`, `src/app/sessionSubscriptions.ts`, `App.tsx`
- 바꾸지 않을 것
  - 분석 이벤트 이름, 그리고 결정 기록에 적은 세 가지(이전 버튼과 원본 버튼 위의 동작, 북마크 해제 실패 문구, 같은 게시물을 겹쳐 열었을 때의 제보 표시)를 뺀 나머지 동작. 훅은 코드를 그대로 옮긴다(effect 의존성 `[reel]`, `useMemo([sheetTop])`, ref를 고치는 순서 포함)
  - `savedPlaceId`를 store에서 읽기, `notifySavedPlaceChanged` 이벤트 없애기 → 장소 상세를 store로 옮길 때 함께
  - 히스토리 실패 상세의 제보(`HistoryFailureActionsSection`의 상태와 `HistoryScreen`의 `onReported`) → 기준 3에서 합칠지 볼 때 함께
  - `React.memo`, `CopyToastProvider` 값 고정 → `memo`, `useCallback`을 넣는 조건은 AGENTS.md "아직 정하지 않은 것"이다. Provider는 `place-detail` 폴더라 범위 밖이기도 하다
  - Screen의 다시 export 4개(`App.tsx`와 테스트가 import)
- 렌더 수 테스트가 Screen 렌더를 세는 방법은 `useScreenAnalytics('reel_detail')` 호출 수에서 `ReelDetailScreen` 호출 수로 바꾼다. `useReelSheet`는 Screen이 부르는 훅이라 Screen의 `analytics`를 그대로 인자로 받는다

## 계획
- [x] 1. `useReelReport`로 제보 상태와 API 호출 빼기
- [x] 2. `useReelPlaces`로 장소 불러오기, 북마크, 다른 화면 북마크 구독 빼기
- [x] 3. 손가락으로 끄는 동작을 흉내 낸 테스트를 고치기 전 코드로 먼저 만든 뒤, `useReelSheetGesture`로 시트 끌기와 캡션 묶음 빼기. 옮긴 상태의 🤝 주석 6개 지우기
- [x] 4. 관련 jest(`reelDetailScreen`, `reelDetailRenderCount`, `placeReelNavigation`, `savedPlacesOptimisticReel`, `savedLibraryStore`), `npx tsc --noEmit`, report
- [x] 5. 캡션이 닫히는 두 경우(끌어 닫기, 시트를 펼쳐서 닫힘)를 가르는 테스트를 먼저 만든 뒤, `useReelSheetGesture`를 `useReelCaption`과 `useReelSheet`로 나누기
- [x] 6. 캡션을 아래로 끌어 닫는 제스처를 `ReelCaptionOverlay`로 옮기기
- [x] 7. 캡션을 펼치고 접을 때 스크린 리더 포커스가 가는 곳을 보는 테스트를 먼저 만든 뒤, 접힌 캡션과 펼친 캡션을 `ReelCaptionSection`으로 묶고 `useReelCaption` 지우기
- [x] 8. 제보 실패, 다른 화면에서 다시 열기, 로그아웃을 보는 테스트를 먼저 만든 뒤, 제보한 게시물을 `reportedReelStore`로 옮기기
- [x] 9. 사진 비율마다 위치와 높이를 보는 테스트를 먼저 만든 뒤, `ReelPostImage`의 사진 위치 계산을 `getPostImageFrame`으로 빼기
- [x] 10. 캡션과 장소 영역의 위치를 보는 테스트를 먼저 만든 뒤, 두 Section이 화면 크기와 안전 영역을 직접 읽게 하기. 시트 위치 계산은 `getSheetTops`로 빼기
- [x] 11. 분석 이벤트의 화면 이름을 보는 테스트를 먼저 만들고 렌더 수 테스트가 Screen 렌더를 세는 방법을 바꾼 뒤, 세 Section이 분석 함수를 직접 얻게 하기
- [x] 12. 캡션이나 시트를 펼치면 접힌 캡션이 사라지는지 보는 테스트를 먼저 만든 뒤, `ReelCollapsedCaption`과 `ReelCaptionOverlay`가 게시물을 받아 글을 만들고 화면 크기와 안전 영역을 직접 읽게 하기
- [x] 13. 이전 버튼과 원본 버튼의 위치를 보는 테스트를 먼저 만든 뒤, `ReelPostImage`와 `ReelTopBar`도 화면 크기와 안전 영역을 직접 읽게 하기
- [x] 14. 실기기 확인(시트 끌기와 탭, 캡션 펼치고 접기, 아래로 당겨 닫기, VoiceOver로 캡션을 펼치고 접을 때 읽는 곳, 북마크, 제보하고 나갔다가 다시 열기, 릴스보다 짧은 사진의 위치) 뒤 PR (`refactor/#756`으로)

## 비교 기준
- 기준 커밋: `e1b183ec` (`refactor/#756`, store PR #808 머지 직후)
- 렌더 수 시나리오: 릴스 상세(`reelDetailRenderCount`). 훅으로 옮기기만 해서 값은 그대로일 것으로 본다. 줄었다고 말하지 않는다
- 실기기 기준값: 구조 정리가 목표라 따로 재지 않는다

| 항목 | 값 | 기기·방법 |
|---|---|---|
| 북마크를 네 번 눌렀을 때의 응답 시간 | 478~1588ms | iPhone 15, 2026-12-30, 앱 로그. 고친 코드로만 쟀다 |

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
Screen의 useRef | useRef[(<] | src/pages/reel-detail/ReelDetailScreen.tsx
Screen의 useEffect | useEffect\( | src/pages/reel-detail/ReelDetailScreen.tsx
Section의 API import | entities/[a-z]+/[a-z-]*api. | src/pages/reel-detail/components
Screen의 LOC | [^\n]*\S[^\n]* | src/pages/reel-detail/ReelDetailScreen.tsx
장소 영역의 LOC | [^\n]*\S[^\n]* | src/pages/reel-detail/components/ReelPlacesSection.tsx
제보 영역의 LOC | [^\n]*\S[^\n]* | src/pages/reel-detail/components/ReelReportSection.tsx
릴스 상세의 onReported | onReported | src/pages/reel-detail
장소 영역의 props | (?<=type ReelPlacesSectionProps = \{[^}]*)\n  \w+\??: | src/pages/reel-detail/components/ReelPlacesSection.tsx
펼친 캡션의 props | (?<=type ReelCaptionOverlayProps = \{[^}]*)\n  \w+\??: | src/pages/reel-detail/components/ReelCaptionOverlay.tsx
접힌 캡션의 props | (?<=type ReelCollapsedCaptionProps = \{[^}]*)\n  \w+\??: | src/pages/reel-detail/components/ReelCollapsedCaption.tsx
사진의 props | (?<=type ReelPostImageProps = \{[^}]*)\n  \w+\??: | src/pages/reel-detail/components/ReelPostImage.tsx
상단 바의 props | (?<=type ReelTopBarProps = \{[^}]*)\n  \w+\??: | src/pages/reel-detail/components/ReelTopBar.tsx
화면 크기와 안전 영역 props | \n  \w+: number; | src/pages/reel-detail/components
```

지금 값(기준 커밋): Screen의 useRef 14개, Screen의 useEffect 2개, Section의 API import 4개(장소 영역 3, 제보 영역 1), 릴스 상세의 `onReported` 12곳. 결과: 모두 0. props는 `ReelPlacesSection` 11 → 5, `ReelCaptionOverlay` 12 → 5, `ReelCollapsedCaption` 9 → 6, `ReelPostImage` 4 → 1, `ReelTopBar` 3 → 2. 화면 크기, 안전 영역, 접힌 시트의 위치(`collapsedTop`)를 받는 props는 컴포넌트 5개에 11개 → 0개(기준 커밋에서 `number`로 받는 props가 모두 이 값이었다. 애니메이션 값 `sheetTop`은 `ReelCaptionSection`과 `ReelCollapsedCaption`이 그대로 받는다). 빈 줄을 뺀 줄 수는 `ReelDetailScreen` 355 → 150, `ReelPlacesSection` 302 → 196, `ReelReportSection` 124 → 86. 렌더 수는 변화 없음. 앱 코드 전체 LOC는 86줄 늘었다(훅 파일 3개, `ReelCaptionSection`, `reportedReelStore`, `getPostImageFrame`의 import, 타입, 반환값, 그리고 두 번째 `PanResponder`). `App.tsx`는 렌더 수 테스트가 없다. 보관함과 히스토리에 넘기는 `onOpenReel`은 `useCallback`에서 `setReelDetail`로 바뀌었고, 둘 다 렌더마다 새로 만들어지지 않는다.

## 결정 기록
- 2026-12-28 · 이슈 #827을 만들고 브랜치를 `refactor/#827`로, 기준 커밋을 `e1b183ec`로 둠 · 그 사이 #808이 머지돼 최신 `refactor/#756`에서 시작했다. 기본값(fe-dev와 갈라진 지점)은 기준 1 작업까지 섞인다
- 2026-12-21 · 시트 끌기와 캡션을 훅 하나로 둠 · 둘로 나누면 서로의 ref와 setter를 주고받는다. 기준 2의 "세 개 넘게 엮임"도 묶음 전체에 해당한다
- 2026-12-28 · 북마크와 다른 화면 북마크 구독도 `useReelPlaces`로 옮김(12/21 계획에서 바꿈, 포도 결정) · 12/21에는 #808이 머지 전이라 Section에 남기려 했다. 12/22에 머지됐고, #805 계획도 공유 상세는 기준 2를 적용할 때 옮긴다고 적었다
- 2026-12-28 · 지금은 어느 화면도 store를 읽지 않아 store에 받아 둔 저장 장소가 없다 · 그래서 해제 함수를 바꿔도 서버 요청과 화면은 전과 같다. store를 읽는 화면이 생기면 해제는 store에 바로 반영되지만 저장은 반영되지 않는다. 그 화면을 옮길 때 저장도 store에 반영할지 정해야 한다
- 2026-12-28 · 손가락으로 끄는 동작을 흉내 낸 테스트 4개를 제스처를 옮기기 전 코드에서 먼저 통과시킴 · 그 전 테스트는 끌기를 받을지 정하는 순수 함수와 시트 탭만 봤다. `panResponder`를 옮긴 뒤에도 같은지 볼 기준이 필요했다
- 2026-12-21 · 히스토리 실패 상세에도 `reportHistoryReel`, `getHistoryReelDetail` 호출이 있고 장소 상세 `usePlaceBookmark`도 북마크를 한다 · 합치는 것은 기준 3(공통화) 후보로 남김. 이번에는 릴스 상세 안에서만 훅으로 뺀다
- 2026-12-28 · 시트 끌기와 캡션을 훅 두 개로 나눔(12/21 결정을 바꿈, 포도 결정) · 훅 하나일 때 이름은 `useReelSheetGesture`인데 캡션의 열림 상태, 애니메이션, 포커스까지 맡았다. 12/21에 적은 "서로의 ref와 setter를 주고받는다"는 틀렸다. 캡션 코드는 시트 값을 읽지 않고, 시트 쪽만 캡션 값을 쓴다
- 2026-12-28 · 캡션을 닫는 함수를 `toggleCaption(false)`와 `closeCaptionSilently` 두 개로 둠 · 끌어 닫거나 접기를 누르면 `caption_close`를 기록하고 "캡션 접힘"을 읽어 준다. 시트를 펼쳐서 닫힐 때는 둘 다 하지 않는다. 하나로 합치면 시트를 펼칠 때도 기록이 남고, 가려진 접힌 캡션으로 스크린 리더 포커스가 간다
- 2026-12-28 · 캡션을 아래로 끌어 닫는 제스처를 `ReelCaptionOverlay`로 옮김(포도 결정) · 훅만 나누면 이 제스처가 `useReelSheet`에 남는다. 옮기면 `useReelSheet`가 캡션에서 받는 것이 4개에서 2개로 줄고 `captionScrollYRef`와 `onScrollY`가 없어진다. React Native는 바깥 `View`가 받지 않은 끌기를 안쪽 `View`에 차례로 묻기 때문에 `PanResponder`를 두 개로 나눌 수 있다
- 2026-12-28 · 캡션을 펼쳤을 때 이전 버튼과 원본 버튼 위의 동작이 바뀐다 · 버튼 위에서부터 아래로 끌면 캡션이 닫히지 않는다(전에는 닫혔다). 버튼 위에서 시작해 버튼 아래 30pt 안에서 손을 떼면 버튼을 누른 것이 된다(전에는 6pt만 내려가도 눌리지 않았다). 캡션을 닫으려고 이전 버튼 위에서 짧게 튕기면 화면에서 나간다. 캡션과 시트가 모두 접혀 있을 때와 같은 동작이다. `ReelTopBar`가 펼친 캡션보다 위에 그려져 그 터치가 `ReelCaptionOverlay`를 지나지 않는다. 두 버튼 사이 빈 곳은 `pointerEvents="box-none"`으로 넘겨 전과 같이 닫힌다
- 2026-12-28 · 접힌 캡션과 펼친 캡션을 `ReelCaptionSection`으로 묶고 `useReelCaption`을 없앰(같은 날 나눈 훅을 바꿈, 포도 결정) · `captionProgress`와 포커스 ref 2개는 두 캡션만 쓰는데, 두 캡션이 Screen 바로 아래에 따로 있어 Screen을 거쳤다. #817에서는 끌기 제스처가 캡션 상태와 스크롤을 읽어 뺄 묶음이 없었고, 제스처를 `ReelCaptionOverlay`로 옮긴 뒤에는 `isCaptionOpen`만 시트와 같이 쓴다. Section이 받는 props 11개 중 그대로 지나가는 것은 `topInset`, `windowWidth` 2개였다(같은 날 props에서 뺐다)
- 2026-12-28 · 캡션이 닫히는 두 경우의 차이는 그대로 둠 · 사용자가 접으면 Section의 `toggleCaption(false)`가 `caption_close`를 기록하고 "캡션 접힘"을 읽어 준다. 시트를 펼쳐서 닫힐 때는 Screen의 `closeCaption`(전 이름 `closeCaptionSilently`)이 상태만 바꾼다
- 2026-12-28 · 포커스가 가는 곳을 보는 테스트를 묶기 전 코드에서 먼저 통과시킴 · 그 전에는 펼칠 때 포커스를 접힌 캡션으로 보내도 테스트가 모두 통과했다. jest는 ref가 붙은 글자까지만 본다. 두 ref는 `Text`에 붙어 있는데 iOS의 `Text`는 포커스 이동 요청을 받지 못한다는 주석이 `PlaceDetailHeader`에 있어, VoiceOver가 실제로 옮겨 가는지는 실기기에서 본다
- 2026-12-28 · 이전 버튼과 원본 버튼 위에서 바뀐 동작을 그대로 둠(포도 결정) · 막으려면 두 버튼의 `pressRetentionOffset`을 0으로 줄여야 하는데, 캡션이 접혀 있을 때의 버튼까지 바뀐다. 버튼 위에서 끌어 캡션을 닫던 동작이 돌아오지도 않는다. PR 본문의 바뀐 동작에 적는다
- 2026-12-28 · `useReelPlaces`를 나누지 않음 · 장소 불러오기, 북마크, 장소 상세에서 바뀐 북마크 반영이 모두 `placesState`를 바꾼다. 북마크 여부(`savedPlaceId`)가 장소 데이터 안에 있어서다. 나누면 `placesState`를 바꾸는 함수를 Section이 받아 다른 훅에 넘기기만 해야 한다
- 2026-12-28 · 북마크 해제에 실패하면 "북마크를 해제하지 못했어요."로 안내함(포도 결정) · 저장과 해제가 실패 문구를 같이 써서 해제에 실패해도 "장소를 저장하지 못했어요."가 떴다. #603부터 있던 문제라 옮긴 커밋과 나눠 고친다
- 2026-12-28 · 저장 장소를 처음 받는 중에 해제가 먼저 끝나면 store가 `isLoading: true`로 남는 것을 찾고 고치지 않음 · `deleteSavedPlacesInStore`가 받던 응답을 버리고 다시 받지 않는다. 다음에 `refreshSavedPlaces`를 부르면 풀린다. 지금은 store를 읽는 화면이 없어 생기지 않으니, 보관함(#829)이 화면에 보일 때 다시 받는 코드를 남길지 정할 때 같이 본다
- 2026-12-28 · 제보한 게시물을 `App.tsx`의 ref에서 새 store `reportedReelStore`로 옮김(포도 결정) · 릴스 상세가 닫힌 뒤에도 남아야 하고 보관함, 히스토리, 장소 상세 어디서 다시 열어도 같아야 해서 "화면을 넘어 쓰는 데이터"로 보았다. ref에 있을 때는 `onReported`를 컴포넌트 3개가 넘기기만 했고, 훅에는 `reel.reported`를 상태로 옮기는 effect가, 제보 영역에는 늘 그려 두는 `visible`이 필요했다. 이제 셋 다 없다. 로그아웃하거나 회원이 바뀌면 store가 스스로 비운다
- 2026-12-28 · `savedLibraryStore`에 넣지 않고 따로 둠 · 그 store는 서버에서 받은 저장 장소와 게시물을 담는다. 이것은 앱을 켠 동안 제보한 게시물의 id만 담고, 히스토리와 장소 상세에서 연 게시물도 들어간다
- 2026-12-28 · 같은 게시물을 장소 상세에서 다시 열어 제보하고 돌아오면 아래에 있던 릴스 상세도 "제보 완료"로 바뀐다(전에는 "제보하기"로 남았다) · ref는 바뀌어도 화면을 다시 그리지 않았다. 그때 한 번 더 제보해도 서버가 `MEDIA409_001`을 주고 앱은 성공으로 처리해 실패로 보이지는 않았다. PR 본문의 바뀐 동작에 적는다
- 2026-12-28 · 제보를 보내는 중에 나갔다가 다시 열면 응답이 온 뒤 "제보 완료"로 바뀐다(전에는 "제보하기"로 남았다) · 응답이 오기 전에는 버튼이 눌린다. 전에는 화면이 닫히는 0.2초 안에 다시 열었을 때만 눌리지 않았는데, 이제 다 닫힌 뒤에 다시 연 경우와 같다
- 2026-12-28 · 장소 상세에서 연 게시물은 앱을 다시 켜면 제보했어도 "제보하기"로 보인다(전과 같음) · 장소 상세의 게시물 응답에 제보 여부가 없다. 서버 응답이 바뀌어야 해서 이번에 고치지 않는다
- 2026-12-28 · 게시물 사진의 위치와 높이 계산을 `ReelPostImage`에서 순수 함수 `getPostImageFrame`으로 뺌(포도 결정) · 기준 2의 "상태 없이 계산만 하면 순수 함수로 뺀다"에 해당한다. 계획을 세울 때 이 컴포넌트는 상태만 보고 계산을 빠뜨렸다. 이 계산을 보는 테스트가 없어서, 사진 비율마다 위치와 높이를 보는 테스트 6개를 빼기 전 코드에서 먼저 통과시켰다
- 2026-12-28 · 화면 크기, 안전 영역, 시트 위치를 props로 받지 않고 `ReelCaptionSection`과 `ReelPlacesSection`이 직접 읽음(포도 결정) · props가 11개와 10개였고, 그중 5개와 3개가 이 값이었다. 지나가기만 하는 props는 2개와 1개라 기준 1의 신호에는 걸리지 않는다. 그래도 Screen에서 받을 이유가 없는 값이고, 다른 화면의 Section은 이미 직접 읽는다. `ReelCaptionSection`이 읽은 `topInset`과 `windowWidth`는 표시 컴포넌트에 한 번 넘긴다(같은 날 두 캡션이 직접 읽게 바꿨다)
- 2026-12-28 · 이 위치들을 보는 테스트 5개를 옮기기 전 코드에서 먼저 통과시킴 · 그 전에는 장소 영역이 펼친 시트의 위치를 쓰거나 위쪽과 아래쪽 안전 영역을 바꿔 써도 테스트가 모두 통과했다
- 2026-12-28 · 분석 함수를 props로 받지 않고 `ReelCaptionSection`, `ReelPlacesSection`, `ReelReportSection`이 `useScreenAnalytics('reel_detail')`로 직접 얻음(#763의 2026-12-14 결정을 바꿈, 포도 결정) · props로 받은 이유는 렌더 수 테스트가 이 훅의 호출 수로 Screen 렌더를 세는 것 하나였다. 그대로 두고 옮기면 화면을 여는 동안의 Screen 렌더가 1번에서 7번으로 잘못 세어진다. 이제 테스트가 `ReelDetailScreen`이 불린 횟수를 센다. 옮기기 전 코드를 두 방법으로 재니 15개 값이 모두 같았다. 분석 문서(`docs/posthog/UI_EVENTS.md`)도 컴포넌트에서 이 훅을 부르라고 적었다
- 2026-12-28 · 두 Section에 남은 props는 5개씩이다 · 캡션은 `reel`, `isOpen`, `onOpenChange`, `isSheetExpanded`, `sheetTop`, 장소는 `reel`, `isSheetExpanded`, `onToggleSheet`, `onOpenPlace`, `onNotice`다. 게시물이거나, Screen이 가진 상태이거나, Screen이 하는 일이다. 지나가기만 하는 props는 없다(같은 날 두 캡션의 props를 줄인 뒤로 캡션의 `reel`과 `sheetTop`은 지나가기만 한다)
- 2026-12-28 · 히스토리의 `HistoryFailureActionsSection`은 그대로 `trackButton`, `trackModal`을 props로 받음 · 같은 이유로 #762에서 정한 것이라 히스토리에 기준 2를 적용할 때(#828) 본다
- 2026-12-28 · `ReelCaptionOverlay`의 props를 11개에서 5개로, `ReelCollapsedCaption`의 props를 9개에서 6개로 줄임(표시 컴포넌트는 화면 크기를 props로 받는다고 한 같은 날 판단을 바꿈, 포도 결정) · `ReelCaptionSection`이 쓰지 않으면서 읽거나 만들어 넘기는 값이 있었다. 화면 크기와 안전 영역은 두 캡션이 직접 읽는다. 표시 컴포넌트인 `PostGrid`와 `PlaceListRow`도 화면 크기를 직접 읽는다. 글은 게시물을 받아 `getCaptionTexts`로 만든다. 접힌 캡션의 위치와 투명도는 그 컴포넌트만 써서 안으로 옮겼다. 대신 Section의 props 5개 중 `reel`과 `sheetTop` 2개가 지나가기만 하는데, 절반이 안 되고 한 단계뿐이라 기준 1의 신호에는 걸리지 않는다
- 2026-12-28 · 접힌 캡션이 사라지는지 보는 테스트 2개를 옮기기 전 코드에서 먼저 통과시킴 · 그 전에는 캡션이나 시트를 펼쳐도 접힌 캡션이 남게 바꿔도 테스트가 모두 통과했다
- 2026-12-28 · `ReelPostImage`와 `ReelTopBar`는 이번에 바꾸지 않음 · 이번에 정한 범위는 두 캡션이다. 이 둘도 화면 크기나 안전 영역을 Screen에서 props로 받는다. 직접 읽게 하면 props가 4개에서 1개, 3개에서 2개가 되고, 임시로 바꿔 보니 그린 결과가 같았다. 포도에게 알렸다(같은 날 두 컴포넌트도 바꿨다)
- 2026-12-28 · `ReelPostImage`의 props를 4개에서 1개로, `ReelTopBar`의 props를 3개에서 2개로 줄임(포도 결정) · `windowWidth`와 `insets.top`은 Screen이 쓰지 않고 넘기려고만 읽었다. 두 캡션과 같은 이유로 직접 읽게 했다. 이전 버튼과 원본 버튼이 아래쪽 안전 영역을 써도 테스트가 모두 통과해서, 위치를 보는 테스트를 바꾸기 전 코드에서 먼저 통과시켰다
- 2026-12-28 · 훅 `useReelSheet`의 인자 5개는 그대로 둠(포도 결정) · `analytics`와 `expandedTop`은 Screen도 직접 쓰는 값이다. 훅이 직접 읽게 하면 인자는 2개가 되지만 Screen과 훅이 같은 값을 두 번 읽는다
- 2026-12-29 · PR #834를 `refactor/#756`으로 올림(포도 결정) · 실기기 확인은 PR을 올린 뒤에 했다
- 2026-12-30 · 14단계의 확인을 iPhone 15와 iOS 시뮬레이터로 나눠 함 · 포도가 iPhone 15에서 시트 끌기, 아래로 당겨 닫기, VoiceOver, 북마크, 제보하고 나갔다가 다시 열기를 봤다. 눌러서 펼치고 접기와 릴스보다 짧은 사진의 위치는 시뮬레이터에서 봤다. Android는 확인하지 않았다
- 2026-12-30 · 북마크가 느리게 느껴지는 문제를 이슈 #836으로 나눔(포도 결정) · 응답을 받은 뒤에 아이콘을 바꾸는 방식은 이 작업 전에도 같았다. 이번 범위는 코드의 자리를 옮기는 것이다
- 2026-12-30 · Screen의 `useRef` 개수를 12개에서 14개로 고침 · 세는 식이 `useRef\(`라 `useRef<RNText>(`처럼 타입이 붙은 2개를 빠뜨렸다. 식을 `useRef[(<]`로 바꿨다. 결과가 0개인 것은 같다
- 2026-12-30 · 기록 문서 `docs/refactor-log/2026-12-30-pr834-reel-detail-criterion2.md`를 씀(포도 결정)
- 2027-01-01 · 훅 3개(`useReelPlaces`, `useReelReport`, `useReelSheet`)를 `pages/reel-detail/hooks/`로 옮김(포도 결정) · 보관함(#829)과 훅 파일의 자리를 맞춘다. import 경로만 바뀌고 동작은 그대로다
