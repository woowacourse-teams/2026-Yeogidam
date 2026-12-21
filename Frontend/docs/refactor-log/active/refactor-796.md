---
branch: refactor/#796
base: ec9c3a1
started: 2026-12-17
owner: boyeon
log:
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 지도 화면에 기준 1 보완 내용을 반영한다 (#796)

## 문제

12/16 회의에서 기준 1을 보완했다(#794).

- 표시 컴포넌트 범위: 기능적인 상태가 아니라 보여지는 것에 대한 상태를 가진 것도 표시 컴포넌트다(UI 컴포넌트를 넓힌 것).
- props를 넘기는 기준: 지나가기만 하는 props는 신호다. 받아서 쓰거나 분기하면 지나가는 게 아니고, 한 단계는 괜찮고, 받는 props의 절반이 넘게 지나가면 다시 본다. 그래도 나누면 이유를 한 줄 적는다.

지도(#764~#766, #783)는 예전 기준으로 판단한 곳이 있다.

- 시트 안 페이지(`renderListPage`·`renderDetailPage`)를 컴포넌트로 나누지 않았다. "그대로 컴포넌트로 바꾸면 시트 상태를 전부 props로 넘겨 기준 1-5에 걸린다"(`refactor-764.md` 133줄). #783에서 포도가 `snapIndex`·`preview`는 페이지가 직접 쓰니 전부 지나가는 건 아니라고 물었다.
- 지도 위 요소를 `MapOverlay`로 묶지 않았다. "검색창·칩에 줄 값 7개쯤을 받아 넘기기만 해 기준 1-5에 걸린다"(`refactor-764.md` 222줄).
- "Section은 영역인가, 상태 있는 영역인가"가 열린 질문으로 남아 있다(`refactor-764.md` 137줄). `SavedPlaceList`(페이드인 effect)는 예전 순서 2번("effect가 있으면 Section")과 맞지 않았다.

## 범위

- 바꿀 것: `src/pages/map/`
- 바꾸지 않을 것
  - 동작. 시트 높이, 뒤로 스와이프, 미리보기, 핀 선택, 스크린 리더, 분석 이벤트는 그대로
  - 뒤로가기 정리(검색바를 같이 밀지, `state-back`을 없앨지): 동작이 바뀌는 일이라 따로
  - 훅으로 책임 나누기, 끌기를 페이지별 `BottomSheet`로 옮기기: 이번 보완 범위가 아님
  - 보관함과 같이 쓰는 코드(`PlaceDetailContent` 등)

## 계획

- [x] 0. 기준값 잡기 (이 파일)
- [x] 1. 표시 컴포넌트 기준으로 지도 컴포넌트 이름 확인하기 → 바뀔 이름 없음 (`components/` 17개)

  | 컴포넌트 | 가진 상태·effect | 종류 | 판정 |
  |---|---|---|---|
  | `SavedPlaceList` | 자기 것은 없음. 안의 `FadeInOnChange`가 빈 안내 페이드인(`useRef` 애니메이션 값 + `useEffect`) | 보여지는 것 | 표시 |
  | `FolderNameDialog` | 입력 중 이름·고른 색, 열릴 때 초기화. 분석 이벤트(`modal`·`button`) | 보여지는 것 | 표시 |
  | `MapSearchBar` | 입력 중 검색어를 `useSyncExternalStore`로 구독(주인은 `MapScreen`. 입력할 때 검색창만 다시 그리려고 값 대신 저장소를 받음) | 보여지는 것 | 표시 |
  | `FolderDetailHeader` | 없음. ⋯ 누르면 분석 이벤트(`button('folder_more')`)를 보내고 `onMore`로 알림 | - | 표시 |
  | `BottomSheetFrame`·`BottomSheetList`·`BottomSheetViewToggle`·`MapView`·`MapMessage`·`CurrentLocationButton`·`FolderListRow`·`FolderSelectRow` | 없음 | - | 표시 |
  | `FolderDetailSection` | 메뉴 열림(`isMenuOpen`) → `FolderMenuSection`을 띄움 | 기능 | Section |
  | `FolderListSection` | 폴더 목록·만들기(`usePlaceFolders`), 만들기 다이얼로그 열림, 메뉴를 연 폴더, 저장 중 막기 | 기능 | Section |
  | `FolderMenuSection` | 폴더 수정·삭제(`usePlaceFolders`), 이름 바꾸는 폴더, 저장 중 막기 | 기능 | Section |
  | `FolderSelectSection` | 폴더 목록·담기(`usePlaceFolders`), 고른 폴더, 새 폴더 만드는 중 | 기능 | Section |
  | `MapSheetStackSection` | 고른 장소, 장소 상세 데이터·북마크, 시트 높이 등 | 기능 | Section |

- [x] 2. 시트 안 페이지 render 함수가 쓰는 시트 값을 가볍게 나눠 보기 (정확한 개수 대신, 컴포넌트로 빼면 그대로 내려갈 값과 목표 구조에서 갈 곳). 코드가 바뀌면 줄 번호·개수는 달라지니 묶음만 본다
  - **목록 페이지 `renderListPage`** (A 장소 탭 · B 폴더 탭 · C 열린 폴더): 쓰는 시트 값 30개쯤 중 그대로 내려가는 건 10개쯤(끌기 `panHandlers`·`toggleSheet`·누름 처리, `places`·`selectPlace`·`emptyState`·`onChangeSheetView`). 나머지는 A·B·C 고르기(`openedFolder`·`sheetView`·`hasFolderDetail`·`preview`), 높이·위치 계산, 스크롤 기억 ref를 묶어 `listControl` 만들기에 직접 쓴다 → 절반이 안 넘는다. #783 포도 질문("`snapIndex`·`preview`는 페이지가 직접 쓴다")이 맞다
  - **상세 페이지 `renderDetailPage`** (D 장소 상세): 쓰는 시트 값 35개쯤 중 절반 안팎이 그대로 내려간다. `PlaceDetailContent`로 14개쯤(`placeInfo`·`placeBlogs`·`detailTab`·`setDetailTab`·`selectedPlaceReels`·`reelsError`·`isReelsLoading`·`loadSelectedPlaceReels`·`onOpenReel`·`backToPlaceList`·`selectedPlaceViewContext`·북마크 표시 등), 시트 틀로 4개(끌기·손잡이·누름 처리). 직접 쓰는 건 `snapIndex`·`preview`로 높이·스크롤 가능 여부·미리보기 분기를 정하는 값들이다 → 예전 판단("전부 props로 넘긴다")은 지나쳤지만, 상세는 지나가는 값이 많다
  - **목표 구조** (2026-12-17 사용자 정리)
    ```
    MapScreen                 뒤로가기, 시트에 무엇을 넣을지(목록/폴더/상세), 시트 높이 단계
    │                         검색 결과·카메라·지도 범위 (// 기준 2: 지도 핀과 시트 목록이 같이 씀)
    │                         위치 권한·첫 현재 위치 요청 (// 기준 2: 지도 뷰와 현재 위치 버튼이 같이 씀)
    │                         안내 문구 mapMessage (// 기준 2: 지도 뷰가 띄우고 MapMessage가 보여 줌)
    ├─ MapView                표시: 핀·카메라를 받아 그리고, 마커 누름·카메라 이동을 콜백으로 알림
    ├─ MapSearchBar           표시: 검색어 입력, 제출·포커스를 콜백으로 알림
    ├─ CategoryFilterChips    표시: 선택된 카테고리를 받아 그림
    ├─ CurrentLocationButton  표시: 시트 높이를 받아 그 위에 붙음
    ├─ MapMessage             표시: 안내 문구가 있을 때만
    └─ MapBottomSheet         표시: snapIndex를 받아 높이를 맞추고, 끌어서 바뀌면 onSnapChange
       └─ children(주입)   목록Section(PlaceListSection·FolderListSection, 토글) | FolderSection | PlaceDetailSection
    ```
    시트에 넣는 Section 셋은 지도 스택의 장 셋과 하나씩 맞는다: 목록(`list`, A·B를 토글로 바꿈) · 열린 폴더(`folder-detail`, C) · 장소 상세(`detail`, D). 장소/폴더 토글은 페이지를 넘기는 게 아니라 한 페이지 안에서 내용만 바꾸는 것이라 목록Section 하나가 토글과 두 목록을 같이 갖는다. 목록Section 이름은 아직 정하지 않았다
  - **목표 구조에서 갈 곳**
    | 묶음 | 예 | 갈 곳 |
    |---|---|---|
    | 뒤로가기, 어느 페이지를 넣을지, 높이 단계 | `backToPlaceList`·뒤로 스와이프, `selectedPlace`·`openedFolder`·`hasFolderDetail`, `onOpenFolder`·`onOpenedFolderDeleted`, `snapIndex`, `onOpenReel`(앱에서 받은 콜백) | `MapScreen` |
    | 토글 상태 | `sheetView`·`onChangeSheetView` | `MapScreen`(지도 핀 범위도 이 값을 봄, `MapScreen.tsx` 366줄 `isFolderListVisible`) → 목록Section에 넘김 |
    | 끌기 애니메이션 | `translateY`·`panHandlers`·단계별 위치 계산(`snapOffsets`)·손잡이 탭(`toggleSheet`)·접힌 시트 누르면 펼치기·위로 당기기 | `MapBottomSheet` |
    | 장소 목록·폴더 목록 | `places`·`selectPlace`·`emptyState`, 목록 스크롤 기억 | 목록Section(`PlaceListSection`·`FolderListSection`) |
    | 열린 폴더 | 열린 폴더·그 폴더의 장소·빈 폴더 안내 | `FolderSection` |
    | 장소 상세 | `placeInfo`·`placeBlogs`·`selectedPlaceReels`·북마크·상세 탭·상세 스크롤 위치 | `PlaceDetailSection`(직접 불러옴). 지금 시트에 있는 건 미리보기 두 벌 그리기 때문 |
    | 미리보기 전용 | `preview`·`forceBackFolder`·`backPlaces`·미리보기 높이(`backSnapIndex`·`backOffset`) | 없어짐(`state-back` 두 벌 그리기가 사라지면) |
- [x] 3. 페이지를 지금 컴포넌트로 빼지 않는다(결정 기록 참고). 목표 구조로 바꿀 때 Section으로 나눈다
- [x] 4. `MapOverlay`를 안 나눈 판단이 새 기준으로도 맞는지 확인하기 → 맞다, 그대로 둔다(결정 기록 참고)
- 단계마다: `npm test -- map PlaceInfo placeDetailData usePlaceBookmark folder savedPlaceFolderIds` + `1-지도.md` 8절 수동 확인. 페이지를 나누면(3) 뒤로 스와이프 미리보기로 두 번 그려지는 곳이라 `mapPageSwipe`·렌더 수 테스트와 실기기 뒤로 스와이프·시트 끌기를 꼭 본다

## 비교 기준
- 기준 커밋: `ec9c3a1` (`refactor/#756`, #786까지)
- 렌더 수 시나리오: 지도 검색 입력(`mapSearchRenderCount`, `src/pages/map/` 전체가 범위). 3단계에서 렌더 수가 바뀌는지 본다
- 실기기 기준값 (고치기 전에 잰 값): 구조 정리가 목표라 재지 않는다. 3단계에서 비서가 측정을 권하면 그때 판단한다

| 항목 | 값 | 기기·방법 |
|---|---|---|

## 핵심 지표
```refactor-metrics
시트 안 페이지 render 함수 | const render\w*Page = | src/pages/map/components
MapSheetStackSection 상태 수 | useState[<(] | src/pages/map/components/MapSheetStackSection.tsx
바텀시트 props 수 | (?<=type \w*Sheet(Stack\w*)?Props = \{[^}]*)\n  \w+\??: | src/pages/map/components
```

기준값: 페이지 render 함수 2개, `MapSheetStackSection` 상태 12개, 바텀시트 props 34개.

## 결정 기록
- 2026-12-17 · `refactor/#796`을 최신 `origin/refactor/#756`(`ec9c3a1`)에서 딴다. 이슈는 #768 아래 하위 이슈로 두되 PR은 `#756`으로 바로 올린다 · `refactor/#768`은 #783으로 스쿼시 머지돼 거기서 이어 하면 이미 들어간 커밋이 다시 딸려 온다. 기준 1 보완(#794)도 스쿼시 머지될 예정이라 그 위에서 따지 않고, 머지되면 `#756`을 받아 온다
- 2026-12-17 · 1단계: 새 기준(상태의 종류로 가름)으로 지도 컴포넌트 17개를 다시 봤고 이름이 바뀔 곳은 없다. `refactor-764.md` 137줄 열린 질문("Section은 영역인가, 상태 있는 영역인가")은 이걸로 닫는다 · 예전 순서 2번("effect가 있으면 Section")에 걸릴 수 있던 `SavedPlaceList`(안의 `FadeInOnChange` 페이드인)는 보여지는 것에 대한 effect라 표시다. Section 다섯 개는 모두 데이터·API나 다른 컴포넌트를 띄우는 상태가 있다
- 2026-12-17 · 분석 이벤트(`useScreenAnalytics`의 `button`·`modal`·`selection`)는 Section/표시를 가르는 상태로 보지 않는다. `FolderDetailHeader`·`FolderNameDialog`는 표시 그대로다 · 분석 이벤트는 앱 기능이 아니라 팀이 보려고 남기는 기록이고, 값을 갖지 않으며 빼도 사용자가 겪는 동작이 바뀌지 않는다. 포도가 히스토리·릴스 상세에서 `trackButton`·`trackModal`을 props로 받게 한 건 렌더 수 테스트가 `useScreenAnalytics` 호출을 세기 때문이라 이 판단과 부딪히지 않는다. 표시 컴포넌트가 직접 보내도 된다는 데 같은 생각인지 포도와 확인한다
- 2026-12-17 · 열림 상태처럼 그 값 때문에 다른 컴포넌트가 나타나는 상태는 기능적인 상태로 본다. 보여지는 상태는 그 컴포넌트 안의 모습만 바꾸는 값이다(페이드인, 탭 고정, 입력 중 글자). 그래서 `FolderDetailSection`(`isMenuOpen` → `FolderMenuSection`)은 상태가 하나뿐이어도 Section이다 · 메뉴가 열리는 건 자기 안의 모습이 아니라 수정·삭제 기능이 있는 다른 컴포넌트를 보여 주는 일이다(사용자 판단). 기준 1이 "무엇이 열렸는지"를 배치 상태로 적은 것, 순서 3번(시트는 여는 컴포넌트가 갖는다)과도 맞는다
- 2026-12-17 · 2단계: 페이지 render 함수는 개수를 하나하나 세지 않고, 그대로 내려갈 값과 목표 구조에서 갈 곳으로 묶어서만 본다 · 정확한 개수·줄 번호는 코드가 바뀌면 틀려진다. 남길 가치는 포도 질문에 대한 답(목록은 직접 쓰는 값이 많고, 상세는 지나가는 값이 절반 안팎)과, 목표 구조로 갈 때 옮길 값의 체크리스트다
- 2026-12-17 · 3단계: `renderListPage`·`renderDetailPage`를 지금 컴포넌트로 빼지 않는다(두 함수 다). 목표 구조(2단계의 그림. `MapScreen`이 시트에 무엇을 넣을지 정하고, `MapBottomSheet`에 목록Section·`FolderSection`·`PlaceDetailSection`을 children으로 넣음)로 바꿀 때 Section으로 나눈다 · 새 기준으로는 목록 페이지는 빼도 된다. 하지만 빠져나온 컴포넌트가 하는 일이 A·B·C 고르기와 시트 스크롤 값 묶기뿐이라(실제 화면은 이미 `SavedPlaceList`·`FolderListSection`·`FolderDetailSection`), 목표 구조에서 그 일이 `MapScreen`·`MapBottomSheet`로 가면 지워진다. 상세는 지금 빼면 시트 상태를 props로 받는 모양이 되는데 목표 구조는 그 상태를 Section 안으로 옮기는 반대 모양이라 다시 뜯어야 한다(사용자 판단: 나중에 구조를 바꾸면 다시 고쳐야 한다). 처음 판단(`refactor-764.md` 133줄, 순서 ①②③ 뒤에 나눈다)과 결론은 같고 이유가 더해졌다
- 2026-12-17 · 다시 볼 조건: 뒤로가기 정책이 "지금 동작 유지(검색바 같이 밀기·`state-back` 유지)"로 정해지거나 목표 구조가 오래 미뤄지면, 목록 페이지를 지금 빼는 것을 다시 본다 · 목표 구조가 멀어지면 다시 뜯을 일도 멀어져, 시트 파일을 줄이는 이득이 커진다
- 2026-12-17 · 시트(`MapSheetStackSection`)가 받는 props 34개 중 자식에게 그대로 넘기는 건 5개(`onOpenReel`·`emptyState`·`onChangeSheetView`·`onOpenFolder`·`onOpenedFolderDeleted`)이고 모두 한 단계라 새 기준으로 고칠 것이 없다. 목표 구조로 가는 데 지금 해도 버려지지 않는 코드 수정은 숫자 신호 5개(`collapseSignal`·`expandSignal`·`openPlaceSignal`·`backToPlaceListSignal`·`mapPanCollapseSignal`)를 props·콜백으로 바꾸는 일인데, 기준 2 범위라 이번에 하지 않는다. 가장 큰 막힘은 뒤로가기 정책이라 따로 이슈로 올린다
- 2026-12-18 · 4단계: 지도 위 요소(검색창·카테고리 칩·현재 위치 버튼·안내 문구)를 `MapOverlay`로 묶지 않은 판단(`refactor-764.md` 222줄)은 새 기준으로도 맞다. 코드는 그대로 둔다 · `MapOverlay`가 받을 값은 검색창·칩·버튼·안내 문구에 줄 값이고 거의 다 그대로 넘긴다(직접 쓰는 건 칩 위치 계산의 `topInset` 정도). 받는 props의 절반이 넘게 지나가기만 해서 새 기준 신호 3에 걸린다. 목표 구조에서도 `MapScreen`이 넷을 직접 배치해 묶는 컴포넌트가 없다
