---
branch: refactor/#830
base: e1b183e
started: 2026-12-28
owner: boyeon
log:
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 지도 시트를 표시 컴포넌트로 바꾸고 시트 내용을 MapScreen이 정한다 (#830)

## 문제
- 시트(`MapSheetStackSection`, 1,348줄)가 시트에 무엇을 넣을지(목록/폴더/상세)와 높이 단계를 직접 들고 있다.
- MapScreen은 시트를 움직이려고 숫자 신호 5개(`searchResultSignal`, `backToPlaceListSignal`, `collapseSignal`, `mapPanCollapseSignal`, `openedMarker.signal`)를 올리고, 시트는 `handled*Signal` ref로 이미 처리한 값인지 따로 기억한다.
- 검색창과 뒤로가기가 시트 상태를 알아야 해서 MapScreen이 시트 값을 따라 저장한 복사본 2개(`isPlaceDetailVisible`, `isSheetExpanded`)를 들고 있다.
- 페이지 스택(목록 → 폴더 디테일 → 장소 상세)을 시트가 관리한다. 시트가 `SwipeBackStack`의 `activeKey`·`backKey`를 직접 계산하고, 시트 높이처럼 페이지가 아닌 상태를 되돌릴 때도 `'state-back'`이라는 가짜 페이지를 만든다.
- 뒤로가기가 두 곳에 나뉘어 있다. 검색창의 `<` 버튼과 안드로이드 시스템 뒤로가기는 MapScreen의 `handleSearchBack`이 처리한다. 장소 상세의 뒤로 버튼은 시트의 `backToPlaceList`가 처리한다. 뒤로가기 스와이프는 시트가 먼저 처리하고, 시트가 처리할 게 없으면 `onPageBack`으로 `handleSearchBack`을 부른다. MapScreen 쪽에서 시트 안의 스택과 높이를 움직이려고 `backToPlaceListSignal`·`collapseSignal`이 생겼다.

## 범위
- 바꿀 것: `src/pages/map/` (MapScreen, 시트와 시트 안 Section들)
  - 시트에 무엇을 넣을지와 높이 단계(snapIndex)를 MapScreen 상태로 올린다.
  - 시트는 snapIndex를 받아 높이를 맞추고 끌어서 바뀌면 `onSnapChange`로 알리는 표시 컴포넌트(`MapBottomSheet`)가 된다. 시트 안 Section은 MapScreen이 children으로 넣는다.
  - MapScreen이 Section을 페이지처럼 보고 페이지 스택을 관리한다. 페이지는 세 개다: 장소/폴더 목록, 폴더 디테일, 장소 상세.
  - 상태가 바뀔 때는 스택에 쌓지 않는다. 장소/폴더 탭 전환, 카테고리, 시트 높이, 검색은 페이지가 아니다. 다만 뒤로가기를 누르면 지금처럼 하나씩 되돌린다.
  - 뒤로가기 입력 네 가지(장소 상세의 `<` 버튼, 안드로이드 시스템 뒤로가기, 뒤로가기 스와이프, 검색창의 `<` 버튼인 검색 뒤로가기)가 MapScreen의 뒤로가기 함수 하나를 부른다.
  - 시트에 보내던 숫자 신호와 시트 상태 복사본을 지운다.
- 바꾸지 않을 것
  - 저장 장소 불러오기(`savedPlaces`, `savedPlacesRefreshSignal`, `onSavedPlacesChanged`): #831에서 store로 옮긴다.
  - 사용자가 보는 동작(시트 끌기, 검색하면 펼침, 핀을 누르면 상세 열기, 뒤로가기 스와이프)
  - 뒤로가기 순서: 장소 상세 닫기 → 폴더 닫기 → 끝까지 펼친 시트 내리기 → 검색 지우기 → 검색창 포커스 풀기
- 목표 구조

```
MapScreen                 뒤로가기, 시트에 무엇을 넣을지(목록/폴더/상세), 시트 높이 단계
│                         검색 결과·카메라·지도 범위 (🤝 지도 핀과 시트 목록이 같이 씀)
│                         위치 권한·첫 현재 위치 요청 (🤝 지도 뷰와 현재 위치 버튼이 같이 씀)
│                         안내 문구 mapMessage (🤝 지도 뷰가 띄우고 MapMessage가 보여 줌)
├─ MapView                표시: 핀·카메라를 받아 그리고, 마커 누름·카메라 이동을 콜백으로 알림
├─ MapSearchBar           표시: 검색어 입력, 제출·포커스를 콜백으로 알림
├─ CategoryFilterChips    표시: 선택된 카테고리를 받아 그림
├─ CurrentLocationButton  표시: 시트 높이를 받아 그 위에 붙음
├─ MapMessage             표시: 안내 문구가 있을 때만
└─ MapBottomSheet         표시: snapIndex를 받아 높이를 맞추고, 끌어서 바뀌면 onSnapChange
   └─ children(주입)      목록 Section(PlaceListSection·FolderListSection, 토글) | FolderSection | PlaceDetailSection
```

## 계획
- [ ] 1. 현황 파악: 시트가 들고 있는 상태와 ref, 숫자 신호 5개가 각각 무엇을 일으키는지, 복사본 2개를 누가 읽는지, 뒤로가기 입력 네 가지가 지금 어디서 무엇을 하는지 정리
- [ ] 2. 고치기 전 실기기 기준값 재기(시트 끌기 FPS)
- [ ] 3. 페이지 스택(목록/폴더 디테일/장소 상세)과 높이 단계를 MapScreen 상태로 올리기. 상태 변경은 스택에 쌓지 않기
- [ ] 4. 뒤로가기 입력 네 가지를 MapScreen의 뒤로가기 함수 하나로 모으기(지금 순서 그대로)
- [ ] 5. `MapSheetStackSection`을 `MapBottomSheet`(표시)와 Section들로 나누고 Section을 children으로 넣기. `SwipeBackStack`을 어디서 그릴지 정하기
- [ ] 6. 숫자 신호, 시트 상태 복사본, `'state-back'` 지우고 🤝 주석 정리
- [ ] 7. 렌더 수·핵심 지표 재고 PR 올리기(base `refactor/#756`), 그다음 `refactor/#830`에서 `refactor/#831` 따기

## 비교 기준
- 기준 커밋: `e1b183e`
- 렌더 수 시나리오: 지도 검색 입력(`map.search.`), 지도 저장 장소 폴링(`map.savedPlacesPoll.`). 둘 다 `src/pages/map/`을 보므로 새로 추가할 테스트는 없다
- 실기기 기준값 (고치기 전에 잰 값):

| 항목 | 값 | 기기·방법 |
|---|---|---|
| 시트 끌어올리고 내릴 때 JS FPS·드롭 프레임 | | Perf Monitor |

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
시트 숫자 신호 | \b(?!(?:set)?[sS]avedPlacesRefresh)[A-Za-z]+Signal\b | src/pages/map
시트 상태 복사본(장소 상세 열림) | PlaceDetailVisible\b | src/pages/map
시트 상태 복사본(끝까지 펼침) | SheetExpanded\b | src/pages/map
```
- 기준값(`e1b183e`): 시트 숫자 신호 68개(2파일), 장소 상세 열림 복사본 9개(1파일), 끝까지 펼침 복사본 8개(1파일)

## 결정 기록
<!-- YYYY-MM-DD · 결정 · 이유. 중요한 선택을 할 때마다 한 줄씩 -->
- 2026-12-28 · 구조 정리(#830)와 기준 2 적용(#831)을 이슈 둘로 나누고, #831은 이 브랜치에서 따서 PR base를 이 브랜치로 연다 · 기준이 달라 리뷰와 효과 측정을 따로 하려고. 화요일에 두 PR을 함께 리뷰하고 #830을 `refactor/#756`에 먼저 머지한 뒤, #831은 `refactor/#756`을 merge해 base를 바꾸고 머지한다(squash 머지라 rebase하면 #830 커밋이 다시 들어옴)
- 2026-12-28 · 브랜치를 `origin/fe-dev`가 아니라 `refactor/#756`에서 땀 · 리팩토링 PR을 `refactor/#756`에 모으고 있어서
- 2026-12-28 · 시트 상태 복사본 2개는 #831이 아니라 이 이슈에서 지운다 · 시트 높이와 내용을 MapScreen이 갖게 되면 복사본이 필요 없어져, 구조를 바꾸면서 함께 사라진다
- 2026-12-28 · 페이지 스택과 뒤로가기 모으기를 이 이슈에 넣는다 · 시트를 표시 컴포넌트로 만들려면 시트가 계산하던 `activeKey`·`backKey`가 MapScreen으로 올라가야 하고, `backToPlaceListSignal`·`collapseSignal`은 뒤로가기가 두 곳에 나뉘어 생긴 신호라 뒤로가기를 모아야 지울 수 있다. 동작은 새로 만들지 않고 지금 동작을 옮긴다
- 2026-12-28 · 시트 높이·검색 같은 상태 변경은 스택에 쌓지 않지만 뒤로가기로는 지금처럼 하나씩 되돌린다 · 스택에는 페이지(목록/폴더 디테일/장소 상세)만 둔다. 뒤로가기 순서를 바꾸면 동작이 바뀌어 리팩토링 범위를 벗어난다
- 2026-12-28 · 핵심 지표에 `MapSheetStackSection` 줄 수는 넣지 않음 · 파일을 나누면 그 파일이 없어져 전후 비교가 안 된다. 줄 수는 `report`의 코드 구조 줄에서 본다
