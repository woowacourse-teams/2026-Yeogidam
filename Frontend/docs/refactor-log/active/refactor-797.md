---
branch: refactor/#797
base: bcc36dd5
started: 2026-12-18
owner: goodsmell
log:
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 보관함 화면을 기준 1 보완(12/16)으로 다시 보고 맞춘다

## 문제
12/16 회의에서 기준 1을 보완했다(#794, #795). 보관함은 옛 기준으로 판단한 곳이 있다.
- 옛 5번 "props가 지나가기만 하면 나누지 않는다"로 나누지 않은 곳(`libraryBar`)과, 12/17 합의로 나눈 `SavedBoxList`가 새 기준(신호 1~3)에서도 맞는지 다시 봐야 한다.
- 표시 컴포넌트가 보여지는 상태를 가질 수 있게 되어, Screen에 둔 보여지는 상태를 내릴 수 있는지 봐야 한다.

## 범위
- `src/pages/saved-box/` (Screen과 components)
- 동작은 바꾸지 않는다. 데이터 로직 위치(기준 2)와 Library → Saved-box 이름 정리(기준 3)는 다루지 않는다.

## 계획
- [x] 1. 컴포넌트 이름이 새 역할 표와 맞는지 확인(보여지는 상태만 가진 것은 표시 컴포넌트, 기능적인 상태가 있으면 Section)
- [x] 2. Screen의 보여지는 상태(`scrollY`, `barReveal`, `libraryBarLayout`, `recentShareFocusRequest`)를 표시 컴포넌트로 내릴 수 있는지 보기 → 바 숨김·고정 상태를 배치용 표시 컴포넌트 `SavedBoxStickyLayout`으로 옮김
- [x] 3. `SavedBoxList` props를 신호 1~3으로 세고, 유지할지 `children`으로 바꿀지 정하기
- [x] 4. 옛 5번으로 나누지 않은 `libraryBar`(토글·칩)를 새 기준으로 다시 보기

## 비교 기준
- 기준 커밋: `bcc36dd5`
- 렌더 수 시나리오: `savedBoxRenderCount`(목록 구조를 바꿀 때만 의미 있음)
- 실기기 기준값 (고치기 전에 잰 값):

| 항목 | 값 | 기기·방법 |
|---|---|---|

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
Screen 애니메이션 값 | new Animated\.Value | src/pages/saved-box/SavedBoxScreen.tsx
Screen 바 숨김 계산 | reduceBarScroll | src/pages/saved-box/SavedBoxScreen.tsx
```

## 결정 기록
<!-- YYYY-MM-DD · 결정 · 이유. 중요한 선택을 할 때마다 한 줄씩 -->
- 2026-12-19 · 컴포넌트 이름은 바꾸지 않음 · `LinkDialogSection`(제출 중 상태, 저장 결과 처리)과 `RecentSharesSection`(장소 수 API 호출)은 기능적인 상태라 Section. `SavedPlacesStickyBar`·`SavedPlacesSkeleton`(애니메이션), `SavedPlacesHeader`(입력 중 글자), `PlaceGrid`·`PostGrid`(길게 누름 ref, 화면 너비)는 보여지는 상태만 있어 이미 표시 컴포넌트 이름임. Section이 아닌 파일에 API import는 없음
- 2026-12-19 · 바 숨김·고정 상태 5개(`scrollY`, `barReveal`, `barScrollStateRef`, `barRevealTargetRef`, `libraryBarLayout`)와 `updateBarVisibility`를 배치용 표시 컴포넌트 `SavedBoxStickyLayout`으로 옮김 · 처음엔 "지금 있는 컴포넌트 중 혼자 쓰는 곳이 없어 Screen에 둔다"고 봤으나 어드바이저 지적으로 쓰는 곳을 모두 찾아보니 스크롤 영역·고정 바 배치 JSX와 `onScroll`에서만 쓰였음. 새 기준에서 표시 컴포넌트는 보여지는 상태를 가질 수 있음. 헤더·오류 띠·토글·칩 줄·스크롤 내용은 노드로 받아 props가 지나가기만 하지 않음(신호 3이 권하는 `children` 모양). 더 불러오기와 `onScrollOffsetChange`는 `onScroll` 콜백으로, 맨 위로 올리기용 `scrollViewRef`는 Screen이 갖고 넘김. `SAVED_HEADER_HEIGHT`는 이 컴포넌트로 옮기고 Screen(검색 기록 패널 위치, 오류 띠 여백)이 가져다 씀
- 2026-12-19 · `recentShareFocusRequest`는 Screen에 둠 · Screen의 `saveLink`가 저장 결과로 정하고 `RecentSharesSection`이 읽어, 링크 입력창 → Screen → 최근 공유 줄로 잇는 값임
- 2026-12-19 · 장소가 없을 때(스켈레톤·오류 화면·빈 보관함)는 Screen이 헤더와 오류 띠를 직접 그림 · 이때는 스크롤 영역이 없어 바를 숨기거나 고정할 일이 없음. 검색 헤더 좌우 여백 스타일(`header`)은 두 파일에 같은 값으로 있음
- 2026-12-19 · 동작 차이 둘: (1) 장소가 없다가 생기면 바 상태가 처음 값에서 다시 시작함. 전에는 스크롤 영역은 새로 그려지는데 바 상태는 예전 값(위치·보임 정도)이 남아 있었음. 지금은 처음 들어왔을 때와 같음. (2) 장소가 없다가 생길 때 검색 헤더가 다시 마운트돼 입력 중 글자가 비워짐. 전에도 바 위치를 잰 직후 헤더가 `View`에서 고정 바로 바뀌며 다시 마운트됐어서, 오류 띠가 있어 고정하지 않는 경우에만 새로 생기는 차이임. 둘 다 드물고 첫 진입 때와 같은 모습이라 그대로 둠
- 2026-12-19 · `onScroll` 안의 순서가 "스크롤 위치 → 부모 알림 → 바 계산 → 더 불러오기"에서 "스크롤 위치 → 바 계산 → 부모 알림 → 더 불러오기"로 바뀜 · 부모 알림(`onScrollOffsetChange`)과 바 계산은 서로의 값을 읽지 않아 결과가 같음
- 2026-12-19 · `SavedBoxList`는 유지함 · 받는 12개 중 9개(편집·선택 4개, 장소·게시물 목록과 누름 콜백 4개, `postStatus`)가 그대로 지나가 신호 3(절반 초과)에 걸림. 12/17 기록의 8개는 `postStatus`를 빠뜨린 숫자. 그리드가 받은 값을 직접 써서 한 단계만 지나감(신호 2 통과). `children`으로 바꾸면 빈 결과·장소·게시물 세 갈래 분기 JSX가 Screen으로 돌아오고 `SavedBoxList`에는 빈 결과 분기 10줄쯤만 남아 "짧은 JSX는 나누지 않는다"에 걸림. 세 갈래 분기를 Screen에서 빼고 이 영역에 이름을 주는 것이 유지 이유
- 2026-12-19 · 토글·칩 줄(`libraryBar`)은 JSX 변수로 둠 · 12/8에 옛 5번으로 나누지 않은 곳이라 다시 봄. 컴포넌트로 빼면 6개 중 5개가 토글·칩으로 그대로 지나감(직접 쓰는 값은 칩을 보일지 정하는 `view` 하나). `SavedBoxList`와 달리 이미 변수 하나를 두 곳(스크롤 안, 고정 바)에서 써서 빼도 Screen에서 사라지는 분기나 반복이 없음. `SavedBoxStickyLayout`에는 노드(`bar`)로 넘김
- 2026-12-19 · 렌더 수 변화 없음 · `savedBoxRenderCount` 시나리오(링크 입력·칩·편집)는 바 위치 재기나 스크롤을 세지 않음. 바 위치를 잴 때 Screen 전체 대신 배치 컴포넌트만 다시 그려지는 것은 이 시나리오로 보이지 않음
- 2026-12-19 · 기준 1 "Screen에 남기는 것"의 "배치 상태: … 스크롤 위치"와 글자 그대로는 부딪히는 점을 PR에서 두부와 확인함 · 스크롤 위치 자체는 Screen이 여전히 다룸(`onScrollOffsetChange`로 부모에 알리기, `scrollViewRef`로 맨 위로 올리기). 옮긴 것은 바를 숨기고 고정하는 애니메이션용 값뿐이고, 12/16 보완으로 표시 컴포넌트가 가질 수 있게 된 "보여지는 것에 대한 상태"로 봄
