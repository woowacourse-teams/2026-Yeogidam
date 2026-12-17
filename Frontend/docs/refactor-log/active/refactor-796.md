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

- [ ] 2. 시트 안 페이지 render 함수의 props 세기: `renderListPage`·`renderDetailPage`가 컴포넌트가 되면 받을 값을 하나씩 "직접 씀 / 분기에 씀 / 한 단계 지나감 / 두 단계 이상 지나감"으로 나누고, 절반이 넘게 지나가는지 본다
- [ ] 3. 2의 결과에 따라 페이지를 컴포넌트로 나누거나, 나누지 않는 이유를 남긴다. 나누면 역할(Section/표시)과 이름도 이때 정한다
- [ ] 4. `MapOverlay`를 안 나눈 판단이 새 기준으로도 맞는지 확인하고 결정 기록을 고친다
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
