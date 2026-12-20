---
branch: refactor/#798
base: bcc36dd5
started: 2026-12-20
owner: goodsmell
log:
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 히스토리 화면을 기준 1 보완(12/16)으로 다시 보고 맞춘다

## 문제
12/16 회의에서 기준 1을 보완했다(#794, #795). 히스토리는 12/14에 그 전 기준으로 나눴다(#785).
- `HistoryItem`은 처리 중 배지 애니메이션 effect 때문에 "Section인지 표시 컴포넌트인지" 경계 사례로 남아 있었다.
- 실패 상세가 버튼 영역으로 넘기기만 하는 props 3개를 옛 5번("props 대부분이 지나가기만 할 때")으로 판단했다. 새 신호 3은 "절반이 넘으면"이라 다시 세야 한다.
- 표시 컴포넌트가 보여지는 상태를 가질 수 있게 되어, Screen에 둔 보여지는 상태를 내릴 수 있는지 봐야 한다.

## 범위
- `src/pages/history/` (Screen과 components)
- 동작은 바꾸지 않는다. 불러오기와 폴링 로직 위치(기준 2), 앱에서 닿지 않는 비회원 분기 정리(기준 3)는 다루지 않는다.

## 계획
- [x] 1. 컴포넌트 이름이 새 역할 표와 맞는지 확인(보여지는 상태만 가진 것은 표시 컴포넌트, 기능적인 상태가 있으면 Section)
- [x] 2. Screen의 상태와 ref를 쓰는 곳과 읽는 곳으로 따라가, 보여지는 상태가 남았는지 보기
- [x] 3. `HistoryListSection` props 17개를 직접 쓰는 값과 지나가는 값으로 세기
- [x] 4. `HistoryFailureDetailSection` props 7개를 세고, 신호 3에 걸리면 `children`과 나누지 않기를 따져 보기

## 비교 기준
- 기준 커밋: `bcc36dd5`
- 렌더 수 시나리오: `historyRenderCount`(코드를 고칠 때만 의미 있음)
- 실기기 기준값 (고치기 전에 잰 값):

| 항목 | 값 | 기기·방법 |
|---|---|---|

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
```

## 결정 기록
<!-- YYYY-MM-DD · 결정 · 이유. 중요한 선택을 할 때마다 한 줄씩 -->
- 2026-12-20 · 컴포넌트 이름은 바꾸지 않음 · `HistoryListSection`(스크롤 복원, 카드 노출 분석, `pendingShare` 구독), `HistoryFailureDetailSection`(상세 조회 API), `HistoryFailureActionsSection`(재시도 중과 제보함 상태, 제보 API)은 기능적인 상태가 있어 Section. `HistoryItem`은 처리 중 배지를 깜빡이는 `Animated.Value` 하나와 그 effect만 있어 보여지는 상태이고, 12/14 기록의 경계 사례는 12/16 보완으로 표시 컴포넌트로 정리됨. `HistoryHeader`와 `HistoryEmptyState`는 상태가 없음. Section이 아닌 파일에 API import는 없음
- 2026-12-20 · Screen에 보여지는 상태는 남아 있지 않음 · 상태 10개와 ref 6개를 쓰는 곳과 읽는 곳으로 따라감. 배치 상태: `selectedFailure`, `scrollOnReturn`(🤝). 두 영역이 함께 쓰는 데이터: `reels`, `selectedReel`, `silentRetryIds`(🤝). 불러오기 로직이 쓰고 목록이 그리는 기능적인 상태: `cursor`, `loading`, `loadingMore`, `loadMoreFailed`, `error`. 불러오기와 폴링, 재시도 안에서만 쓰는 ref: `historyViewedRef`, `loadingMoreRef`, `hasLoadedMoreRef`, `hasReelsRef`, `sharesSubscriptionRef`, `silentRetryTimersRef`. 애니메이션 값은 없음. 기능적인 상태와 ref는 기준 2에서 다시 봄
- 2026-12-20 · `HistoryListSection`은 그대로 둠 · 받는 17개 중 지나가기만 하는 것은 2개(`onPressBack` → `HistoryHeader`, `onPressLogin` → `HistoryEmptyState`)이고 한 단계라 신호 2와 3을 모두 통과함. 나머지는 직접 씀: `isGuest`는 `pendingShare` 구독 effect에서 읽고 빈 화면에도 넘김, `getItemPress`는 카드마다 불러 누를 때 할 일을 받음, `onRetryLoad`와 `onRetryLoadMore`는 이 Section의 `Pressable`에 바로 닮, `onReachBottom`은 `onScroll`에서 조건을 따져 부름, 상태 값 10개(`isActive`, `detailOpen`, `scrollOnReturn`, `reels`, `silentRetryIds`, `loading`, `error`, `loadingMore`, `loadMoreFailed`, `hasMore`)는 분기와 계산에 씀
- 2026-12-20 · `HistoryFailureDetailSection`은 그대로 두고, 버튼 영역도 나눈 채로 둠 · 받는 7개 중 4개(`onRetry`, `onRequireLogin`, `onReported` → `HistoryFailureActionsSection`, `backLabel` → `HistoryHeader`)가 지나가기만 해 신호 3(절반 초과)에 걸림. 12/14 기록은 `backLabel`을 빼고 3개로 세어 옛 5번 "대부분"으로 판단했음. 신호 3이 권하는 두 방법을 따져 봄. (1) `children`: 버튼 영역이 받는 `canRetry`(조회한 상세의 원본 링크), `compactScale`(이 Section이 잰 화면 높이), `trackButton`과 `trackModal`(이 Section의 `useScreenAnalytics('history_detail_failure')`)이 모두 실패 상세 안에서 만들어져, Screen이 버튼 영역을 직접 그릴 수 없음. 값을 돌려주는 render prop으로 바꾸면 같은 값이 거꾸로 지나가 복잡해지기만 함. (2) 나누지 않기: 버튼 영역에 재시도 중과 제보함 상태, 제보 상태를 맞추는 effect, 제보 API와 확인창 2개가 있어 나눌 이유가 있고, 합치면 실패 상세가 400줄 안팎으로 300줄 신호를 넘음. 두 Section 모두 자기 상태와 effect가 있고 한 단계만 지나가므로(신호 2) 유지함. PR에서 두부와 확인함
- 2026-12-20 · 코드는 바꾸지 않음 · 이슈 #798 고려 사항대로 확인만 하고 바꿀 게 없어 결정 기록으로 남김. 렌더 수와 핵심 지표는 재지 않음(`src/` 변경 없음)
- 2026-12-20 · Screen의 `onRetry`에 있는 비회원 분기(`guestReels`가 있으면 `onRequireLogin`)는 그대로 둠 · 버튼 영역이 `isGuest`면 `onRetry`를 부르기 전에 로그인을 요청하므로 이 분기에 닿지 않음. 비회원 분기는 앱에서도 닿지 않아(`App.tsx`는 `guestDetails`를 넘기지 않음) 기준 3에서 함께 정리함
