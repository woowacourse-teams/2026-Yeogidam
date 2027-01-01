---
branch: refactor/#828
base: 2cfa6334
started: 2026-12-21
owner: goodsmell
log: written
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 히스토리 화면에 기준 2(상태와 로직을 두는 곳)를 적용해 불러오기, 재시도, 카드 노출 계산, 제보를 훅으로 옮기고 필요 없는 코드를 지운다

기준은 `AGENTS.md` "상태와 로직을 두는 곳"(12/18 합의)을 따른다. 이슈 #828, 상위 #762. PR base는 `refactor/#756`.

## 문제
- `HistoryScreen.tsx`(469줄)에 화면 배치와 함께 히스토리 응답(`GET /api/v1/shares`) 불러오기, 3초 폴링 구독, 더 보기, 재시도와 조용한 재시도 타이머가 모두 있다. 상태 10개, ref 6개, effect 5개 중 배치 상태는 3개뿐이다. #785(기준 1)는 "불러오기 로직은 기준 2에서 다시 본다"는 주석을 남기고 Screen에 뒀다.
- `HistoryListSection.tsx`(402줄)에 카드 노출 분석(ref 6개, effect 3개, `evaluateVisibleCards`)과 스크롤 복원(ref 4개, effect 2개)이 `scrollOffsetRef`를 같이 읽으며 섞여 있다. #762 기록이 "노출 분석을 훅으로 빼는 것은 기준 2 때 다시 봄"으로 남겼다.
- 받은 공유를 합치는 계산(폴링 첫 페이지 합치기, 더 보기 이어 붙이기, 방금 보낸 공유 만들기, 날짜로 묶기)이 `setState` 안이나 렌더 중간에 섞여 있어 따로 읽기 어렵다.

## 범위
- 바꿀 것: `src/pages/history/` (Screen, `HistoryListSection`, `HistoryItem`, `HistoryFailureDetailSection`, `HistoryFailureActionsSection`, `historyReel.ts`, 새 훅 파일 `pages/history/hooks/use*.ts`)
- 바꾸지 않을 것
  - 동작, 분석 이벤트, 렌더 수. `memo`와 `useCallback`을 새로 넣지 않는다(넣는 조건은 아직 정하지 않음)
  - `recent-shares-poller`(폴러) 자체와 그것을 쓰는 다른 화면 4곳
  - 이름과 폴더 정리 → 기준 3. 비회원 분기는 12/31에 이 작업에서 지웠다
  - `HistoryScreen` export 이름과 경로, 렌더 수 테스트가 재는 장면과 값(기준 커밋 코드에 덮어써 돌리므로 새 훅 파일을 import하지 않는다)

## 판단 (상태, effect, 로직마다)
"무엇을 어디로 빼나"(순수 함수 → 훅 → 컴포넌트)와 "어디서 부르나"(1 한 영역 → 그 Section, 2 두 영역 이상 → 공통 부모, 3 화면을 넘어 → store)에 하나씩 댄다.

| 대상 | 지금 있는 곳 | 판단 | 근거 | 부르는 곳 |
|---|---|---|---|---|
| 히스토리 응답 불러오기: `reels`, `cursor`, `loading`, `loadingMore`, `loadMoreFailed`, `error`, ref 5개(`historyViewedRef`, `loadingMoreRef`, `hasLoadedMoreRef`, `hasReelsRef`, `sharesSubscriptionRef`), `applyFirstPage`, `load`(12/31에 `loadFirstPage`, `refresh`, `loadNextPage`로 나눔), `showErrorIfEmpty`, 폴링 구독 effect, 첫 불러오기 effect | Screen | 훅 `useHistoryReels` | 서버 호출이 있다. 상태와 effect가 세 개 넘게 엮여 있다 | Screen (2번). `reels`를 `HistoryListSection`이 그리고 실패 상세의 재시도와 제보가 바꾼다 |
| 재시도: `retryHistoryReel`, `silentRetryIds`, `silentRetryTimersRef`, 타이머 정리 effect | Screen | 훅 `useHistoryRetry` | 서버 호출이 있다 | Screen (2번). 실패 상세가 부르고 `HistoryListSection`이 `silentRetryIds`를 그린다 |
| 받은 공유를 합치는 계산: 폴링 첫 페이지 합치기, 더 보기 이어 붙이기, 재시도로 접수된 공유 끼우기 | `setReels` 안 | 순수 함수 | 상태 없이 계산만 한다 | `useHistoryReels` 안 |
| 배치 상태: `selectedReel`(`selectedFailure`와 `scrollOnReturn`은 12/31에 지움), `initialFailureReel` 맞추기 effect, 뒤로가기 effect(`BackHandler`), `getItemPress` | Screen | 컴포넌트에 둠 | 기준 1의 "Screen에 남기는 것"(무엇이 열렸는지, 스크롤 위치, 뒤로가기, 화면 사이 잇기). 서버 호출이 없다 | Screen. 🤝 주석은 그대로 둔다 |
| 스크롤 복원: `scrollViewRef`, `scrollOffsetRef`, `shouldRestoreScrollRef`, `detailWasOpenRef`, 상세가 닫힐 때 effect, 복원 effect | `HistoryListSection` | 지움(12/31에 바꾼 판단) | 처음에는 ref 4개와 effect 2개가 엮여 있어 훅 `useHistoryScrollRestore`로 옮겼다. 상세 뒤에 히스토리가 남아 있어 되돌릴 필요가 없다 | 없음 |
| 카드 노출 분석: ref 6개(`viewportHeightRef`, `groupOffsetsRef`, `cardLayoutsRef`, `seenCardsRef`, `visibleTimersRef`, `cardStatesRef`), `evaluateVisibleCards`, effect 3개 | `HistoryListSection` | 훅 `useHistoryCardVisibility`(12/31에 `useHistoryCardImpressions`에서 이름을 바꿈) | 상태와 effect가 세 개 넘게 엮여 있다 | `HistoryListSection` (1번). 스크롤 위치도 이 훅이 갖는다 |
| 카드의 노출 상태 계산(`loading`, `success`, `failed`, `processing`) | `HistoryListSection` 렌더 중 | 순수 함수 | 상태 없이 계산만 한다 | 노출 분석 훅 안 |
| 방금 보낸 공유: `pendingShare`, 구독 effect | `HistoryListSection` | 컴포넌트에 둠 | 상태 1개, effect 1개다. 구독하는 `subscribeSharedSaveState`는 앱 안 저장 상태라 서버 호출이 아니다. `HistoryListSection`만 쓴다 | `HistoryListSection` |
| 저장 상태를 처리 중 공유로 바꾸는 계산, 화면에 그릴 공유(조용한 재시도와 방금 보낸 공유 반영), 날짜로 묶기 | `HistoryListSection` effect와 렌더 중 | 순수 함수 | 상태 없이 계산만 한다. 지금 시각은 인자로 받는다 | `HistoryListSection` 안 |
| 제보: `reported`, 공유가 바뀌면 맞추는 effect, `reportHistoryReel` 호출과 실패 시 되돌리기 | `HistoryFailureActionsSection` | 훅 `useHistoryReport` | 서버 호출이 있다 | `HistoryFailureActionsSection` (1번) |
| 재시도 중 표시: `retrying` | `HistoryFailureActionsSection` | 컴포넌트에 둠 | 상태 1개이고 서버 호출은 부모가 준 `onRetry`가 한다 | `HistoryFailureActionsSection` |
| 상세 조회: `useHistoryReelDetail` | `HistoryFailureDetailSection` | 지움(12/31에 바꾼 판단) | 실패한 공유는 서버에 묻지 않고 받은 값을 그대로 돌려준다 | 없음 |
| 실패 상세의 화면 높이(`containerHeight`), 상세 열림 분석 effect | `HistoryFailureDetailSection` | 컴포넌트에 둠 | 보여지는 상태와 effect 1개다 | |
| 화면 높이에 맞춰 사진과 여백을 줄이는 비율(`compactScale`) 계산 | `HistoryFailureDetailSection` 렌더 중 | 순수 함수 | 상태 없이 계산만 한다(12/30에 바꾼 판단) | `HistoryFailureDetailSection` 안 |
| 처리 중 배지 깜빡임 | `HistoryItem` | 컴포넌트에 둠 | 보여지는 상태다(기준 1 보완, #798) | |

store(3번)는 쓰지 않는다. 첫 페이지는 이미 앱 공용 폴러(`recent-shares-poller`)가 마지막 응답을 들고 하단 탭 배지, 진행 화면, 지도, 보관함과 나눈다. 히스토리의 `reels`는 그 첫 페이지에 더 보기 페이지, 재시도로 접수된 공유, 제보함 표시를 더한 것이고 히스토리만 쓴다.

## 계획
- [x] 0. 스크롤 복원, 카드 노출 분석, 더 보기 이벤트, 재시도, 제보를 보는 테스트를 고치기 전 코드에서 먼저 통과시키기
- [x] 1. Screen: `useHistoryReels`, `useHistoryRetry`로 옮기고 받은 공유를 합치는 계산을 순수 함수로. 옮긴 상태의 🤝 주석(`reels`, `silentRetryIds`)과 "기준 2에서 다시 본다" 주석을 지움
- [x] 2. `HistoryListSection`: `useHistoryScrollRestore`, `useHistoryCardImpressions`로 옮기고 방금 보낸 공유, 그릴 공유, 날짜 묶기, 카드 노출 상태를 순수 함수로
- [x] 3. `HistoryFailureActionsSection`: `useHistoryReport`로 옮김
- [x] 4. 히스토리를 그리는 jest 5개, `npx tsc --noEmit`, report로 렌더 수가 그대로인지 확인
- [x] 5. 릴스 상세(#827)와 맞추기: `compactScale` 계산을 순수 함수로, `HistoryFailureActionsSection`의 `trackButton`, `trackModal` props 제거(12/30에 추가)
- [x] 6. 훅마다 하는 일과 props를 다시 보고 실행되지 않는 코드, 스크롤 복원, 가짜 홈 표시 막대 지우기(12/31에 추가)
- [x] 7. `useHistoryReels`의 `load`를 하는 일마다 나누기(12/31에 추가)
- [x] 8. 실기기 확인 뒤 PR (`refactor/#756`으로). 12/31에 iPhone 15에서 디버거로 버튼을 불러 불러오기, 폴링, 다음 페이지, 상세 열고 닫기, 스크롤 위치를 확인했다. 손으로 밀어서 닫기, 다시 시도, 제보는 아직 보지 않았다

## 옮길 때 지킬 것
- `useScreenAnalytics('history')`는 Screen에서만 부른다. 렌더 수 테스트가 이 호출 수로 Screen 렌더를 센다.
- 더 보기: 바닥에서 부르는 더 보기는 지금처럼 커서와 `loadingMoreRef`를 먼저 보고 `load_more`를 보낸다. "다시 불러오기"는 지금처럼 `load_more`를 보내지 않고, 커서가 없어졌으면 처음부터 받는다.
- 재시도: 접수 뒤 상세 닫기, 접수된 공유 끼우기, 조용히 다시 읽기가 지금처럼 한 흐름에서 이 순서로 돈다. 상세를 닫는 일(배치 상태)은 Screen이 콜백으로 넘긴다.
- effect 순서: 폴링 구독이 첫 불러오기보다 먼저(`loadFirstPage`가 `sharesSubscriptionRef`를 읽음). `HistoryListSection`의 스크롤 복원 effect 순서는 12/31에 스크롤 복원을 지워 볼 필요가 없어졌다.
- 노출 상태 계산은 처리 중일 때만 제목을 확인하는 지금 순서를 지킨다. 제목 확인이 `normalizeReelTitle`을 불러 카드 렌더 수에 섞인다.

## 비교 기준
- 기준 커밋: `2cfa6334` (`refactor/#756`, #832 머지 직후)
- 렌더 수 시나리오: 히스토리(`historyRenderCount`). 훅을 같은 컴포넌트에서 부르므로 값이 그대로여야 한다. 렌더를 줄이는 작업이 아니다.
- 실기기 기준값: 고치기 전에는 재지 않았고, 12/31에 기준 커밋, 기준 2만 적용한 커밋, PR을 올릴 때의 코드를 한 앱에서 번갈아 쟀다.

| 항목 | 기준 `2cfa6334` | 기준 2만 `27f8146f` | PR을 올릴 때 |
|---|---|---|---|
| 폴링 1회 렌더 시간(내용이 같을 때) | 44.3ms | 43.0ms | 47.3ms |
| 폴링 1회 렌더 시간(카드 하나의 처리 상태가 바뀔 때) | 45.5ms | 45.0ms | 50.0ms |
| 폴링 1회 렌더 시간(실패 상세를 연 채) | 45.5ms | 46.4ms | 50.1ms |
| 6초 빠른 스크롤의 JS FPS | 49.7 | 49.7 | 47.4 |
| 6초 빠른 스크롤에서 놓친 프레임 | 64개 | 63개 | 83개 |
| 6초 빠른 스크롤의 커밋 수 | 22번 | 22번 | 38번 |

- 기기와 방법: iPhone 15(iOS 27.2.1), 개발용 앱에 배포용 JS 묶음(`dev=false`)과 시간을 재는 React 렌더러를 넣었다. 카드 50개에서 시작하고 스크롤하면 150개까지 받는다. 서버 대신 가짜 공유 데이터를 썼다. 폴링은 3초 대신 0.25초마다 부르고 `React.Profiler`의 `actualDuration`을 44번씩, 스크롤은 3번씩 재서 중앙값을 적었다. 네이티브 코드는 개발용 빌드라 절대값보다 세 코드의 차이를 본다. UI 스레드 FPS는 재지 않았다
- 기준 2만 적용한 코드는 기준 커밋과 차이가 보이지 않았다. 느려진 것은 링(`46dfcf41`)과 장소 수(`aac1aecc`)를 넣은 뒤다. `aac1aecc`와 PR을 올릴 때의 코드를 따로 3회씩 비교하니 폴링 47.0ms와 45.6ms, JS FPS 47.0과 47.0이라, 12/31에 지우고 나눈 커밋들에서는 느려진 것이 보이지 않았다. 스크롤에서 늘어난 커밋은 장소 수가 올 때마다 카드 전체를 다시 그려서 생긴 것으로 보인다
- 첫 측정에서 앱이 두 번 멈췄다(PR을 올릴 때의 코드에서 43초, 기준 2만 적용한 코드에서 한 번, 멈춘 시간은 재지 못함). 측정 중에 iPhone 미러링을 연 때와 겹치지만 원인은 확인하지 못했다. 첫 측정의 스크롤 값은 쓰지 않고 새로 9번 재서 표에 적었다. 따로 비교한 6번까지 15번 동안은 멈추지 않았다
- 세 코드 모두 폴링마다 카드 50개를 전부 다시 그린다. 바뀐 카드만 그리게 하는 일은 `memo` 조건을 정할 때 이 값으로 판단한다

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
Screen의 useState | useState[(<] | src/pages/history/HistoryScreen.tsx
Screen의 useRef | useRef[(<] | src/pages/history/HistoryScreen.tsx
Screen의 useEffect | useEffect[(] | src/pages/history/HistoryScreen.tsx
HistoryListSection의 useRef | useRef[(<] | src/pages/history/components/HistoryListSection.tsx
HistoryListSection의 useEffect | useEffect[(] | src/pages/history/components/HistoryListSection.tsx
```

지금 값(기준 커밋): Screen `useState` 10개, `useRef` 6개, `useEffect` 5개. `HistoryListSection` `useRef` 10개, `useEffect` 6개. 훅 파일로 옮긴 만큼 줄고 훅 파일에서 늘어나므로, 줄어든 숫자는 "컴포넌트가 직접 들고 있는 것"으로 읽는다.

## 결정 기록
<!-- YYYY-MM-DD · 결정 · 이유. 중요한 선택을 할 때마다 한 줄씩 -->
- 2026-12-21 · 재시도는 `useHistoryReels`에 합치지 않고 `useHistoryRetry`로 따로 둠 · 불러오기와 재시도는 서버 API도 상태도 다르고, 재시도가 `reels`에 하는 일은 접수된 공유 끼우기와 조용히 다시 읽기 두 가지뿐이라 그 두 함수만 받으면 됨
- 2026-12-21 · 렌더 수 테스트에 "처리 중 카드 하나가 완료로 바뀌는 폴링" 장면은 이번에 넣지 않음 · #762 기록은 기준 2에서 폴링을 손볼 때 넣자고 했지만, 그 장면은 바뀐 카드만 다시 그리게(`memo`) 고칠 때 의미가 있고 `memo` 조건은 아직 정하지 않음
- 2026-12-28 · 이슈 #828을 만들고(포도 결정) 브랜치와 계획 파일을 `refactor/#828`에 맞춤. 기준 커밋은 `2cfa6334` · 12/21 계획의 기준(`8173f94d`) 뒤로 #808과 #832가 머지됐다. 두 PR은 `src/pages/history/`를 바꾸지 않았다
- 2026-12-30 · 옮길 동작을 보는 테스트 17개(`historyScreenBehavior.test.tsx`)를 고치기 전 코드에서 먼저 통과시킴 · 그 전에는 스크롤 복원, 카드 노출 분석, 제보 결과, `load_more` 이벤트를 보는 테스트가 없었다. 분석 이벤트는 가짜 PostHog 객체가 받은 이름과 속성으로 본다
- 2026-12-30 · 바닥에서 부르는 `loadMore`는 요청을 보냈는지를 돌려주고, "다시 불러오기"는 `retryLoadMore`로 따로 둠 · `load_more`는 요청을 보냈을 때만 남겨야 하고, `HistoryListSection`의 분석 이벤트는 Screen에서 보내기로 했다(2026-12-11 포도 결정). 다음 페이지를 못 받은 뒤 폴링으로 커서가 없어지면 "다시 불러오기"는 처음부터 받아야 해서 같은 확인을 넣지 않는다
- 2026-12-30 · 재시도 뒤 실패 상세를 닫는 일은 Screen이 `onCloseDetail`로 넘김 · 접수와 `MEDIA400_016` 두 곳에 같은 네 줄(`setScrollOnReturn`, `setSelectedFailure`, `setSelectedReel`, `onInitialFailureExit`)이 있었다. 배치 상태라 Screen에 남긴다
- 2026-12-30 · 재시도 함수의 `useCallback`은 옮기며 뺌 · effect가 의존하지 않고 `memo`로 감싼 컴포넌트에 넘기지도 않아 효과가 없었다. effect가 의존하는 `applyFirstPage`, `load`, `showErrorIfEmpty`의 `useCallback`은 그대로 둔다
- 2026-12-30 · 제보함 표시는 순수 함수로 빼지 않고 `useHistoryReels` 안에 둠(12/21 판단을 바꿈) · 한 번만 쓰는 세 줄이다. 릴스 상세에서도 한 줄에서 세 줄짜리 계산은 그대로 뒀다(#827)
- 2026-12-30 · 카드를 스켈레톤으로 그릴지 정하는 계산(`isHistoryMetadataPending`)을 `HistoryItem`과 카드 노출 분석이 같이 씀 · 두 곳에 같은 식이 있었다. 여러 곳이 같이 쓰는 계산은 순수 함수로 둔다(기준 2)
- 2026-12-30 · `HistoryScrollOnReturn` 타입은 `useHistoryScrollRestore.ts`로 옮김 · `HistoryListSection.tsx`에 두면 훅과 컴포넌트가 서로 import한다
- 2026-12-30 · 스크롤 복원 effect가 카드 노출 계산 effect보다 먼저 돌게 됨(전에는 뒤) · 훅 두 개로 나누면서 순서가 바뀌었다. 복원은 다음 프레임에 스크롤만 옮기고 노출 계산은 타이머만 걸어 서로의 결과를 읽지 않는다. 둘이 함께 읽는 `scrollOffsetRef`를 정하는 effect는 지금도 맨 먼저 돈다
- 2026-12-30 · 제보 확인창과 `retrying`은 `HistoryFailureActionsSection`에 두고 요청과 되돌리기만 `useHistoryReport`로 옮김 · 확인창은 여는 컴포넌트가 갖는다(기준 1). `retrying`은 상태 1개이고 서버 호출은 부모가 준 `onRetry`가 한다
- 2026-12-30 · Screen에서 `useHistoryReels`와 `useHistoryRetry`를 뒤로가기 effect 아래에서 부름 · 위에서 부르면 폴링 구독과 첫 불러오기가 `initialFailureReel` 맞추기와 뒤로가기 effect보다 먼저 돈다. 서로 읽는 값은 없지만 고치기 전 순서를 지킨다
- 2026-12-30 · 실패 상세의 `compactScale` 계산을 순수 함수 `getFailureDetailScale`로 뺌(포도 결정, 12/21 판단을 바꿈) · 릴스 상세에서 비슷한 계산을 `getPostImageFrame`으로 뺀 것과 맞춘다(#827)
- 2026-12-30 · `HistoryFailureActionsSection`의 `trackButton`, `trackModal` props를 없애고 `useScreenAnalytics`를 직접 부름(포도 결정) · 릴스 상세와 맞춘다(#827). props가 9개에서 7개로 줄었다
- 2026-12-30 · 렌더 수 테스트는 실패 상세 렌더를 `useScreenAnalytics` 호출 수 대신 인스타그램 아이콘을 그린 수로 셈 · 이제 두 컴포넌트가 `useScreenAnalytics`를 불러 호출 수가 섞인다. `HistoryFailureDetailSection`을 감싸면 그 파일이 없는 `fe-dev`를 기준으로 잴 때 테스트가 깨진다. 바꾸기 전과 값 11개가 모두 같다
- 2026-12-30 · 히스토리 카드의 썸네일을 보관함 최근 공유 줄과 같은 `ShareStatusRing`으로 바꿈(포도 요청) · 기준 2와 별개로 화면이 바뀌는 변경이라 커밋을 따로 둔다. 처리 상태로 링 모양을 정하는 `toShareStatus`는 두 화면이 같이 써서 `ShareStatusRing.tsx`로 옮겼다. 장소 수 숫자는 완료된 공유마다 서버에 따로 물어야 해서 넣지 않았다
- 2026-12-31 · 카드 링에 장소 수를 넣고(포도 결정) `useHistoryPlaceCounts`가 화면에 보인 완료 카드만 물음 · 히스토리 응답에 장소 수가 없어 카드마다 요청이 한 번 필요하다. 한 페이지가 50개인데 서버(nginx)는 IP마다 초당 10번, 순간 30번까지만 받고 넘으면 429를 준다. 카드 노출 분석이 이미 아는 "반 이상 0.5초 보인 카드"를 그대로 쓴다. 50ms 동안 모아 묻고 결과를 한 번에 넣어 다시 그리는 횟수를 줄인다. 못 읽으면 최근 공유 줄처럼 다시 묻지 않는다
- 2026-12-31 · 앱에서 실행되지 않는 코드를 지움(포도 요청, 비회원 분기는 기준 3에서 보려던 것) · 실패 상세의 `useHistoryReelDetail`은 실패한 공유면 `getHistoryReelDetail`이 서버에 묻지 않고 받은 값을 그대로 돌려줘 결과가 같다. `guestReels`는 늘 빈 배열이라 `useIsGuest`로 바꾸고, `guestDetails`는 넘기는 곳이 없었다. 비회원이 되면 `HistoryScreen`이 새로 만들어지고, 히스토리로 가는 `openMainScreen`이 `historyFailureEntry`를 비운다. 그래서 비회원은 실패 상세를 열 수 없다. 실패 이유는 서버 DB가 다섯 가지만 저장해(`chk_shared_media_failure_reason`) 나머지 문구를 지웠다
- 2026-12-31 · `selectedFailure`를 지우고 `selectedReel`이 있는지로 판단 · 두 값은 늘 같이 바뀌었다. Screen에 남은 것은 상태 1개와 effect 2개라 훅으로 빼지 않는다
- 2026-12-31 · `useHistoryScrollRestore`와 `scrollOnReturn`을 지움 · 상세를 열면 히스토리가 사라지던 때(#202)에 넣은 코드다. #446부터 `SwipeBackStack`이 상세 뒤에 히스토리를 남겨 스크롤이 그대로다. iOS 시뮬레이터에서 버튼과 스와이프로 닫아 위치가 같은 것을 봤다. 안드로이드는 보지 않았다. 재시도 뒤 스크롤 위치를 0으로 적던 것도 없어져, 그 뒤 카드 노출은 실제 위치로 계산한다
- 2026-12-31 · `useHistoryCardImpressions`를 `useHistoryCardVisibility`로 바꾸고 `onCardSeen`만 부르게 함 · 장소 수를 넣으면서 보인 카드 계산, 분석 이벤트, 장소 수 요청을 한 훅이 했다. 훅은 보인 카드만 알리고, 이벤트와 장소 수 요청은 `HistoryListSection`이 잇는다
- 2026-12-31 · 히스토리와 실패 상세 아래에 그리던 회색 막대(`homeIndicator`)와 Figma 임시 이미지 주소를 지움 · 막대는 iOS 홈 표시를 흉내 낸 그림으로 이 두 화면에만 있었다. 이미지 주소는 404라 지금도 빈 자리로 보였고, 자리 크기는 그대로 둔다
- 2026-12-31 · `useHistoryReels`의 `load`를 `loadFirstPage`, `refresh`, `loadNextPage`로 나눔(포도 결정) · 한 함수가 `nextCursor`와 `silent` 값에 따라 세 가지 일을 했다. 상태와 ref를 같이 써서 훅은 나누지 않는다. `useCallback`은 effect가 의존하는 `loadFirstPage`에만 있다. `refresh`는 `loading`을 건드리지 않는다. 전에는 끝날 때 `loading`을 껐는데, `loading`은 첫 불러오기를 기다리는 처음 값과 `loadFirstPage`만 켜고, `loadFirstPage`가 끝날 때 끈다. 테스트가 없던 동작 2개는 나누기 전 코드에서 먼저 통과시켰다
- 2027-01-01 · 훅 5개를 `pages/history/hooks/`로 옮김(포도 결정) · 보관함(#829)과 훅 파일의 자리를 맞춘다. import 경로만 바뀌고 동작은 그대로다

## 기준 3에서 볼 것
- 제보를 다른 화면의 제보와 합칠지(#834의 `reportedReelStore`), 실패 상세의 제보를 릴스 상세의 훅(#827)과 합칠지
- Screen의 뒤로가기 effect를 보관함의 `useNestedBack`(#829)과 합칠지
- 훅 파일을 `hooks/` 폴더에 모을지. 이번에는 Screen 옆에 뒀다
- 장소 수 조회를 보관함 최근 공유 줄의 `useExtractedPlaceCounts`(#829)와 합칠지. 히스토리 응답에 장소 수가 들어오면 두 훅 모두 필요 없다(백엔드와 정할 일)
- 실패 상세를 `HistoryScreen` 밖으로 빼고 성공한 릴스처럼 `App.tsx`가 열게 하기(12/31 포도 결정으로 기준 3에서 함)
  - 지금 `HistoryScreen`은 히스토리와 실패 상세, 화면 두 개를 그려서 `SwipeBackStack`으로 감싼다. 바깥의 `App.tsx`도 `SwipeBackStack`을 써서 두 개가 겹치고, `onNestedBackStateChange`로 바깥쪽 스와이프를 끈다
  - 빼면 `HistoryScreen`에서 `SwipeBackStack`, 뒤로가기 effect, `selectedReel`, `onNestedBackStateChange`가 없어진다. 위의 `useNestedBack`과 합치는 일도 필요 없어진다
  - 재시도로 접수된 공유와 제보 결과를 히스토리에 반영하는 길을 새로 정해야 한다
  - 보관함에서 실패한 공유를 바로 열었을 때, 미는 동안 밑에 보관함이 아니라 히스토리가 보이는지 화면에서 확인한다(코드만 보고 짐작한 것)
