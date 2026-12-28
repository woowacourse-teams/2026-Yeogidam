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
- 뒤로가기가 두 곳에 나뉘어 있다. 검색창의 `<` 버튼과 안드로이드 시스템 뒤로가기는 MapScreen의 `handleSearchBack`이 처리한다(장소 상세는 지도에서 `hideBack`으로 자기 뒤로 버튼을 숨기고, 폴더 디테일에는 뒤로 버튼이 없다). 뒤로가기 스와이프는 시트가 먼저 처리하고, 시트가 처리할 게 없으면 `onPageBack`으로 `handleSearchBack`을 부른다. MapScreen 쪽에서 시트 안의 스택과 높이를 움직이려고 `backToPlaceListSignal`·`collapseSignal`이 생겼다.
- 스택의 페이지 하나가 자기 시트(`BottomSheetFrame`)와 검색창·칩·현재 위치 버튼을 통째로 갖는다. MapScreen이 `renderPage`로 검색창과 칩을 페이지마다 그려 주고, 시트 높이 애니메이션 값도 목록용·상세용 두 개로 나뉘어 있다. 스와이프하면 검색창까지 포함한 페이지 전체가 옆으로 밀린다.

## 범위
- 바꿀 것: `src/pages/map/` (MapScreen, 시트와 시트 안 Section들)
  - 시트에 무엇을 넣을지와 높이 단계(snapIndex)를 MapScreen 상태로 올린다.
  - 시트는 snapIndex를 받아 높이를 맞추고 끌어서 바뀌면 `onSnapChange`로 알리는 표시 컴포넌트(`MapBottomSheet`)가 된다. 시트 안 Section은 MapScreen이 children으로 넣는다.
  - MapScreen이 Section을 페이지처럼 보고 페이지 스택을 관리한다. 페이지는 세 개다: 장소/폴더 목록, 폴더 디테일, 장소 상세.
  - 상태가 바뀔 때는 스택에 쌓지 않는다. 장소/폴더 탭 전환, 카테고리, 시트 높이, 검색은 페이지가 아니다.
  - 시트는 하나다. 검색창·칩·현재 위치 버튼은 스택 밖에 하나씩 두고, 스택은 시트 안에서 Section만 쌓는다. 스와이프하면 시트 안의 Section만 옆으로 밀리고 밑에 이전 Section이 보인다(동작 변경).
  - 뒤로가기 입력은 두 가지이고, 하는 일이 다르다.
    - 뒤로가기 스와이프: 페이지만 닫는다. 장소 상세 닫기 → 폴더 닫기. 목록 페이지에서는 밑에 보일 페이지가 없어 스와이프하지 않는다.
    - 뒤로가기 버튼(검색창 `<`, 안드로이드 시스템 뒤로가기): 스와이프가 하는 일을 모두 하고, 검색 뒤로가기를 더 한다. 장소 상세 닫기 → 폴더 닫기 → 검색어 지우기 → 검색창 포커스 풀기.
  - 검색은 페이지가 아니라서 페이지를 닫을 때 지우지 않는다. 검색 결과에서 상세를 열었다 닫으면 검색 결과 목록으로 돌아온다.
  - 높이만 바뀌는 뒤로가기는 없앤다(동작 변경). 목록 시트를 끝까지 펼친 채 뒤로가기를 하면 지금은 중간으로 내리고, 상세를 중간·접힘에서 열어 끝까지 펼친 채 뒤로가기를 하면 지금은 닫지 않고 연 높이로만 내린다. 둘 다 없애고 다음 순서로 넘어간다.
  - 상세를 닫으면 목록은 지금 시트 높이 그대로 보인다(동작 변경). 지금은 상세를 열기 전 높이로 돌아간다. 시트가 하나라 스와이프 미리보기도 지금 높이로 보이므로 놓은 뒤의 모습과 맞춘다.
  - 목록 시트는 하단 탭 위에, 상세 시트는 화면 바닥까지 놓여 바닥 위치와 높이 계산이 다르다. 시트가 하나가 되면서 상세를 열고 닫을 때 이 차이를 어떻게 맞출지 5단계에서 정한다.
  - 시트에 보내던 숫자 신호와 시트 상태 복사본을 지운다.
- 바꾸지 않을 것
  - 저장 장소 불러오기(`savedPlaces`, `savedPlacesRefreshSignal`, `onSavedPlacesChanged`): #831에서 store로 옮긴다.
  - 위의 동작 변경을 뺀 나머지 사용자가 보는 동작(시트 끌기, 검색하면 펼침, 핀을 누르면 상세 열기)
- 목표 구조

```
MapScreen                 뒤로가기, 페이지 스택(목록/폴더/상세), 시트 높이 단계
│                         검색 결과·카메라·지도 범위 (🤝 지도 핀과 시트 목록이 같이 씀)
│                         위치 권한·첫 현재 위치 요청 (🤝 지도 뷰와 현재 위치 버튼이 같이 씀)
│                         안내 문구 mapMessage (🤝 지도 뷰가 띄우고 MapMessage가 보여 줌)
├─ MapView                표시: 핀·카메라를 받아 그리고, 마커 누름·카메라 이동을 콜백으로 알림
├─ MapSearchBar           표시: 검색어 입력, 제출·포커스를 콜백으로 알림
├─ CategoryFilterChips    표시: 선택된 카테고리를 받아 그림
├─ CurrentLocationButton  표시: 시트 높이를 받아 그 위에 붙음
├─ MapMessage             표시: 안내 문구가 있을 때만
└─ MapBottomSheet         표시: snapIndex를 받아 높이를 맞추고, 끌어서 바뀌면 onSnapChange
   └─ SwipeBackStack      표시: 스택의 Section을 겹쳐 그리고, 시트 안에서 스와이프하면 onBack
      ├─ 목록 Section(PlaceListSection·FolderListSection, 토글)
      ├─ FolderSection
      └─ PlaceDetailSection
```
처음 정한 트리(`MapBottomSheet` 아래 children으로 셋 중 하나)에 시트 안 스택을 그려 넣은 것이다.

## 계획
- [x] 1. 현황 파악: 시트가 들고 있는 상태와 ref, 숫자 신호 5개가 각각 무엇을 일으키는지, 복사본 2개를 누가 읽는지, 뒤로가기 입력이 지금 어디서 무엇을 하는지 정리
- [ ] 2. 고치기 전 실기기 기준값 재기(시트 끌기 FPS)
- [x] 3. 페이지 스택(목록/폴더 디테일/장소 상세)과 높이 단계를 MapScreen 상태로 올리기. 상태 변경은 스택에 쌓지 않기
- [ ] 4. 뒤로가기를 MapScreen으로 모으기: 페이지 닫기(스와이프·버튼이 같이 씀)와 검색 뒤로가기(버튼만)를 나누고, 높이만 바뀌는 뒤로가기 없애기
- [ ] 5. `MapSheetStackSection`을 `MapBottomSheet`(표시)와 Section들로 나누고 `SwipeBackStack`을 시트 안으로 옮겨 Section을 쌓기. 검색창·칩을 스택 밖으로 빼기. 목록·상세 시트의 바닥 위치 차이 맞추기
- [ ] 6. `'state-back'`, `renderPage`·`clearsSearch`·`isBackPreview` 지우고 🤝 주석 정리 (숫자 신호와 시트 상태 복사본은 3단계에서 지움)
- [ ] 7. 렌더 수·핵심 지표 재고 PR 올리기(base `refactor/#756`), 그다음 `refactor/#830`에서 `refactor/#831` 따기

## 1단계: 현황

### 시트(`MapSheetStackSection`)가 가진 상태와 ref
| 묶음 | 예 | 갈 곳 |
|---|---|---|
| 스택과 높이 | `selectedPlace`, `selectedPlaceViewContext`, `activeSnapIndex`, `detailEntrySnapIndex`(상세를 연 높이), `isPageMode` | MapScreen (3단계) |
| 장소 상세 데이터 | 게시물 목록·오류·로딩, `detailTab`, `usePlaceDetailData`, `usePlaceBookmark`, `folderSelectPlace`, 조회 분석 ref | `PlaceDetailSection` |
| 목록 스크롤 기억 | `resultsScrollOffsetRef` 등 5개. 상세를 열 때 저장하고 돌아올 때 되살림 | 목록 Section. 저장하는 때가 "상세 열기"라 MapScreen과 이어져야 함 |
| 끌기·애니메이션 | `listTranslateY`, `detailTranslateY`, `currentOffset`, 끌기 시작 위치, `completingPageSwipe`, 접힌 시트 탭 판정, `tapDirection` | `MapBottomSheet`(보여지는 상태). 시트가 하나가 되면 translateY도 하나로 |
| 상세 본문 당겨 내리기 | `isDetailAtTop`, `detailScrollOffset`, `detailScrollRef`, 스크롤 잠금 ref 2개 | 시트 끌기와 상세 스크롤이 엮여 있어 5단계에서 경계를 따로 봄 |
| 처리한 신호 기억 | `handled*Signal` ref 5개 | 지움 |

### 숫자 신호 5개
| 신호 | 누가 올리나 | 시트가 받으면 |
|---|---|---|
| `searchResultSignal` | 검색 결과가 왔을 때 | 상세를 닫고 중간 높이로 |
| `backToPlaceListSignal` | 상세가 열린 채 검색 뒤로가기나 카테고리를 고를 때 | `backToPlaceList`. 상세를 중간·접힘에서 열어 끝까지 펼쳤으면 닫지 않고 연 높이로만 내림 |
| `collapseSignal` | 시트를 펼친 채 폴더를 열거나 검색 뒤로가기를 할 때 | 펼쳤으면 중간으로, 중간이면 접힘으로 |
| `mapPanCollapseSignal` | 지도를 끌기 시작할 때 | 중간이면 접힘으로 |
| `openedMarker.signal` | 핀을 눌렀을 때 | 연 높이를 기억하고 상세를 열어 중간 높이로 |

### 복사본 2개를 읽는 곳
| 복사본 | 읽는 곳 |
|---|---|
| `isPlaceDetailVisible` | 상세 카메라 초기화, 카테고리 선택, `handleSearchBack`, 안드로이드 뒤로가기 등록. App에도 알려 바텀 내비게이션을 숨김 |
| `isSheetExpanded` | 폴더 열기, `handleSearchBack`, 안드로이드 뒤로가기 등록. 비회원이면 펼칠 때 로그인 안내 |

### 뒤로가기 (고치기 전)
| 입력 | 경로 |
|---|---|
| 검색창 `<` | 보일 때만 `handleSearchBack`. 순서: 상세 → 폴더 → 펼친 시트 → 검색어 → 포커스 |
| 안드로이드 뒤로가기 | 되돌릴 게 있을 때만 등록하고 `handleSearchBack`. 없으면 App이 처리 |
| 스와이프 | 시트가 `'state-back'` 미리보기를 만들고, 상세면 `backToPlaceList`, 펼쳤으면 중간으로, 나머지는 `handleSearchBack` |

- 폴더를 연 채 시트를 끝까지 펼쳤을 때만 순서가 달랐다: 버튼은 폴더를 먼저 닫고, 스와이프는 시트를 먼저 내린다. 높이 뒤로가기를 없애면서 이 차이도 없어진다.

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
시트 상태 복사본(장소 상세 열림) | setIsPlaceDetailVisible\b | src/pages/map
시트 상태 복사본(끝까지 펼침) | setIsSheetExpanded\b | src/pages/map
```
- 기준값(`e1b183e`): 시트 숫자 신호 68개(2파일), 장소 상세 열림 복사본 2개(1파일), 끝까지 펼침 복사본 2개(1파일)
- 3단계 뒤: 시트 숫자 신호 0개, 복사본 0개·0개. 렌더 수 변화 없음

## 결정 기록
<!-- YYYY-MM-DD · 결정 · 이유. 중요한 선택을 할 때마다 한 줄씩 -->
- 2026-12-28 · 구조 정리(#830)와 기준 2 적용(#831)을 이슈 둘로 나누고, #831은 이 브랜치에서 따서 PR base를 이 브랜치로 연다 · 기준이 달라 리뷰와 효과 측정을 따로 하려고. 화요일에 두 PR을 함께 리뷰하고 #830을 `refactor/#756`에 먼저 머지한 뒤, #831은 `refactor/#756`을 merge해 base를 바꾸고 머지한다(squash 머지라 rebase하면 #830 커밋이 다시 들어옴)
- 2026-12-28 · 브랜치를 `origin/fe-dev`가 아니라 `refactor/#756`에서 땀 · 리팩토링 PR을 `refactor/#756`에 모으고 있어서
- 2026-12-28 · 시트 상태 복사본 2개는 #831이 아니라 이 이슈에서 지운다 · 시트 높이와 내용을 MapScreen이 갖게 되면 복사본이 필요 없어져, 구조를 바꾸면서 함께 사라진다
- 2026-12-28 · 페이지 스택과 뒤로가기 모으기를 이 이슈에 넣는다 · 시트를 표시 컴포넌트로 만들려면 시트가 계산하던 `activeKey`·`backKey`가 MapScreen으로 올라가야 하고, `backToPlaceListSignal`·`collapseSignal`은 뒤로가기가 두 곳에 나뉘어 생긴 신호라 뒤로가기를 모아야 지울 수 있다. 동작은 새로 만들지 않고 지금 동작을 옮긴다
- 2026-12-28 · 스택에는 페이지(목록/폴더 디테일/장소 상세)만 두고, 높이만 바뀌는 뒤로가기는 없앤다. 검색 뒤로가기(검색어 지우기, 포커스 풀기)는 남긴다 · 12/17 포도와 정한 뒤로가기 관리 방향(MapScreen이 Section을 페이지처럼 보고 스택을 관리, 상태 변경은 스택에 쌓지 않음)을 따른다. 높이 뒤로가기를 없애는 것은 동작 변경이라 PR 본문에도 적는다. 없애면 폴더를 연 채 시트를 펼쳤을 때 버튼(폴더 먼저 닫기)과 스와이프(시트 먼저 내리기)의 순서가 달랐던 것도 함께 없어진다
- 2026-12-28 · 뒤로가기 입력은 버튼(검색창 `<`, 안드로이드 시스템 뒤로가기)과 스와이프 두 가지로 본다 · 지도에서 보이는 `<`는 검색창 버튼뿐이다. 장소 상세는 `hideBack`으로 자기 버튼을 숨기고 폴더 디테일에는 버튼이 없다
- 2026-12-28 · 핵심 지표에 `MapSheetStackSection` 줄 수는 넣지 않음 · 파일을 나누면 그 파일이 없어져 전후 비교가 안 된다. 줄 수는 `report`의 코드 구조 줄에서 본다
- 2026-12-28 · 시트는 하나로 두고 스택은 시트 안에서 Section만 쌓는다 · 12/17 기록의 "MapScreen 역할: 검색 바·필터 칩·현재 위치 버튼·바텀시트(section 주입)"와 "section을 페이지처럼 보고 stack 관리"를 따른다. 페이지마다 시트·검색창을 두는 지금 구조와 달리 스와이프 때 시트 안 내용만 밀리므로 동작 변경으로 PR 본문에 적는다
- 2026-12-28 · 스와이프는 페이지만 닫고, 버튼(검색창 `<`·안드로이드)은 스와이프가 하는 일에 검색 뒤로가기를 더 한다 · 12/17 기록에서 버튼이 "스와이프 기능"과 "검색 뒤로가기"를 함께 한다고 정했다. 목록 페이지에서는 스와이프하지 않으므로 지금처럼 스와이프로 검색을 지우던 동작은 없어진다
- 2026-12-28 · 상세를 닫으면 목록은 지금 시트 높이 그대로 보인다 · 시트가 하나라 스와이프 미리보기도 지금 높이로 보여, 놓은 뒤의 모습과 맞춘다. 12/17 기록에 없던 부분이라 따로 정했다
- 2026-12-28 · 페이지 스택은 App의 `detailLayers`처럼 레이어 배열(`mapLayers`)로 든다. 목록(`list`)은 맨 아래에 늘 깔려 있어 레이어로 두지 않고, 그 위에 `folderDetail`(폴더 하나를 연 화면)·`placeDetail`(장소 상세)을 쌓는다. `activeKey`·`backKey`는 맨 위와 그 아래 레이어로 정한다(`getMapLayerKeys`) · 앱과 같은 방식으로 관리하려고. 4단계 뒤로가기가 "맨 위 레이어를 뺀다" 하나로 정리된다. 처음엔 값 두 개(`openedFolderId`·`openedPlace`)에서 스택을 계산했는데(`getMapPages`), 쌓인 순서 규칙이 뒤로가기와 `backKey` 두 곳에 흩어져 바꿨다. 배열은 잘못된 모양(폴더 위 폴더 등)을 막아 주지 않으므로 열고 닫는 함수가 규칙을 지킨다
- 2026-12-28 · 페이지 이름은 `list`·`folderDetail`·`placeDetail` · `folder`는 폴더 탭 목록(`folders`)과 헷갈리고, `detail`은 무엇의 상세인지 드러나지 않는다. App의 `reelDetail`과 표기를 맞췄다
- 2026-12-28 · 장소 상세 위에서 핀을 누르면 쌓지 않고 맨 위 `placeDetail`을 바꿔 끼운다 · 지금 동작 그대로. 지도 핀은 옆으로 바꿔 보는 흐름이라 쌓으면 본 장소 수만큼 뒤로가기를 해야 한다. 쌓기로 바꾸려면 따로 이슈로 낸다
- 2026-12-28 · 폴더 목록에서 사라진 폴더(지운 직후 등)의 `folderDetail` 레이어는 시트에 넘기지 않는다 · 값 두 개 방식에서 폴더를 찾지 못하면 폴더 페이지를 그리지 않던 동작을 지키려고
- 2026-12-28 · 숫자 신호 5개와 시트 상태 복사본 2개를 6단계가 아니라 3단계에서 지운다 · 상태를 MapScreen으로 올리면 신호가 할 일이 없어진다. 남겨 두면 같은 일을 두 길로 한다
- 2026-12-28 · 3단계는 동작을 바꾸지 않는다. 상세를 연 높이(`entrySnapIndex`)도 지금 동작(높이만 바뀌는 뒤로가기, 상세를 닫으면 예전 높이)에 필요해 함께 올렸다 · 상태를 옮긴 것과 동작을 바꾼 것을 단계로 나눠 확인하려고. 동작 변경은 4~5단계에서 하고, 그때 `entrySnapIndex`가 없어진다
- 2026-12-28 · 시트는 높이 단계를 props로 받고, 마지막으로 맞춘 단계(`committedSnapIndex`)와 다를 때만 움직인다 · 시트가 끌어서 바꾼 높이가 props로 돌아올 때 애니메이션을 다시 시작하지 않으려고. MapScreen이 바꾼 높이(검색 결과, 핀, 폴더 열기, 지도 끌기, 뒤로가기)만 따라간다
- 2026-12-28 · 높이만 바뀌는 뒤로가기(`backToPlaceList`의 첫 분기)가 4단계까지 시트(스와이프)와 MapScreen(검색창 `<`·카테고리) 두 곳에 있다 · 스와이프로 닫을 때는 시트가 애니메이션 없이 높이를 맞춰야 해서 시트에 남겼다. 4단계에서 높이 뒤로가기를 없애면 함께 없어진다
- 2026-12-28 · 복사본 지표를 이름(`PlaceDetailVisible`)이 아니라 setter(`setIsPlaceDetailVisible`)로 센다 · 복사본을 없앤 뒤에도 같은 이름의 계산값(`openedPlace !== null`)이 남아 이름으로는 줄지 않는다. 복사본인지는 값을 따로 써 넣는 setter가 있는지로 갈린다. 기준 커밋도 같은 지표로 다시 쟀다
- 2026-12-28 · 시트 테스트(`mapPageSwipe.test.tsx`)는 MapScreen처럼 상태를 들고 시트를 그리는 감싸개(`ControlledSheet`)로 그린다 · 시트가 상태를 props로 받게 되어 혼자서는 움직이지 않는다. 확인하는 동작은 바꾸지 않았다
