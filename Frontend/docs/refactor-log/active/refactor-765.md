---
branch: refactor/#765
base: fd50de53
started: 2026-12-08
owner: boyeon
log:
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 지도 화면을 기준 1에 맞춰 컴포넌트로 나누고 상태를 쓰는 곳 가까이 옮긴다 (#768)

## 문제

비포/애프터 전체는 `docs/refactor-cycles/1-지도.md`에 있다. 요약:

- `MapScreen.tsx`(1,386줄)가 저장 장소·검색·폴더·카메라·시트 연결·렌더링(A~F)을 한 파일에 갖는다. 지도와 검색창 JSX도 render 함수로 화면 안에 있다.
- `PlaceResultSheet.tsx`(1,596줄)는 props가 43개이고, 그대로 지나가는 props와 아무도 넘기지 않는 props(`openPlaceId`, `onVisibleHeightChange`)가 있다.
- `PlaceFolderPanel.tsx`(862줄) 한 파일에 폴더 컴포넌트 6개가 있다. 폴더 행 모양 하나를 고치려 해도 862줄을 연다.
- 화면과 시트가 같은 상태(상세 열림, 펼침, 선택된 장소)를 두 군데에 갖고 숫자 신호 5개로 맞춘다. 이번 작업에서는 고치지 않는다(기준 2).

## 범위

- 바꿀 것: `src/pages/map/` (이슈 #768 아래 #766 → #765 → #764)
- 바꾸지 않을 것
  - 동작. 시트 높이, 뒤로 스와이프, 핀 선택, 스크린 리더, 분석 이벤트는 그대로
  - 숫자 신호·중복 상태·카메라 명령 정리 → 기준 2(12/11)
  - 공통 컴포넌트로 빼기, 이름 정리, `FolderSelectSection` 위치 → 기준 3(12/15)
  - 네이티브 지도 코드(iOS·Android)와 그 props
  - 보관함과 같이 쓰는 코드(`usePlaceFolders`, `PlaceDetailContent`, `PlaceListRow`, `CategoryFilterChips`, `recent-shares-poller`)는 포도와 정한 뒤에만

## 계획

브랜치는 중간 브랜치 `refactor/#768`(부모 `refactor/#756`)을 두고, 하위 이슈마다 최신 `refactor/#768`에서 따서 PR도 `refactor/#768`으로 올린다. 마지막에 `refactor/#768` → `refactor/#756` PR 하나로 합친다. 계획 파일은 하위 이슈 브랜치를 딸 때 `refactor-765.md` 등으로 이름을 옮기고 `branch:`·`base:`를 바꾼다.

**목표 구조** (OpenPencil `design_system` 문서): `MapScreen` = 지도(`MapView`) · 검색창 · 카테고리 · 바텀시트. 바텀시트는 틀(손잡이·높이·끌기)은 그대로 두고, 안의 페이지(토글 포함)가 탭·열린 폴더·고른 장소에 따라 통째로 바뀐다.
- A 장소 탭: 토글 + 장소 목록
- B 폴더 탭: 토글 + `FolderListSection`
- C 폴더 열림: `FolderDetailSection`(폴더 상단 + 시트가 넣어 준 장소 목록 + 빈 폴더 안내)
- D 장소 상세: `PlaceDetailContent`, 폴더 버튼 → `FolderSelectSection`
- 그림: 「지도 · 애프터 — 시트 안을 토글로 나누는 구조」, 화면별 비포/애프터는 「지도 · 폴더 화면 비포/애프터」
- 지킬 제약: ① 뒤로 스와이프 미리보기 때문에 시트가 페이지마다 지도·검색창을 그리는 render 함수 구조는 유지한다 ② 장소 목록의 끌기·스크롤 처리는 시트에 두고, 시트가 다 만든 목록을 페이지 Section에 `children`으로 넣어 준다

- [x] 0. 기준값 잡기 (이 파일)
- **#766 폴더** — 폴더 Section을 만들어 지금 있는 시트 칸에 넣는다. 시트는 건드리지 않는다
  - [x] 1. 파일 나누기: `PlaceFolderPanel.tsx`의 6개 컴포넌트를 파일 하나에 하나씩 옮기고, 안 쓰는 `PlaceMarker.tsx`를 지운다. 이름 바꾸기(`BottomSheetViewToggle`, `FolderSelectSection`, `FolderMenuSheet`)와 한 줄 떼기(`FolderListRow`, `FolderSelectRow`)
  - [x] 2. `FolderMenuSection`(Section, 새로): 폴더 메뉴 시트·이름 수정 다이얼로그·삭제 확인과 수정·삭제 처리를 `MapScreen`에서 옮긴다. 받는 것 `folder`·`onClose`·`onDeleted`. 저장 중 막기(`isSubmittingFolderRef`)도 함께 옮긴다
  - [x] 3. `FolderList` → `FolderListSection`: 새 폴더 만들기(다이얼로그·개수 제한 알림·만들기)와 길게 눌러 `FolderMenuSection` 열기를 Section 안으로. 받는 것은 `placeCountByFolderId`(폴더별 개수, 좌표 있는 장소로 셈)와 `onOpenFolder`. 이름·색은 `usePlaceFolders`에서 직접, 아래 여백 상수는 Section 안으로
  - [x] 4. `FolderDetailSection`(새로): `FolderDetailHeader`를 감싸고 ⋯로 `FolderMenuSection`를 연다. 받는 것은 열린 폴더(이름·색·개수)와 `onDeleted`(열린 폴더가 지워지면 `MapScreen`이 닫음). 지금 시트 칸 `folderHeader`에 들어간다
  - 끝나면 `MapScreen`에서 `folderDialog`·`folderActionId`·`isSubmittingFolderRef`·`handleCreateFolder`·`handleSubmitFolderName`·`confirmDeleteFolder`·`showFolderActions`와 폴더 다이얼로그·메뉴 그리기가 빠진다. 지도의 폴더 선택 시트가 쓰는 `folderListItems`는 #765까지 남긴다(`// #765에서 빠짐`)
- **#765 시트** — 시트를 "틀 + 페이지 A/B/C/D"로 다시 짠다
  - [x] 5. 폴더 칸 5개(`folderHeader`·`folderContent`·`backFolderHeader`·`backFolderContent`·`emptyContent`) 대신 탭·열린 폴더를 받아 시트가 페이지를 고른다. 장소 목록은 시트가 만들어 A(토글 아래)·C(`FolderDetailSection` 안)에 `children`으로 넣는다
  - [x] 6. 빈 폴더 안내를 `MapScreen`에서 `FolderDetailSection`으로 옮긴다. 폴더 목록 아래 여백을 장소 목록처럼 시트가 정하게 맞출지 본다(→ 6-2에서 여백은 그대로 두기로 함)
  - [x] 6-2. 시트 목록 틀 `BottomSheetList`(새로, 표시 컴포넌트): 장소 탭·폴더 탭·폴더 상세의 세 목록이 같이 쓴다. 시트가 시트 상태(높이 단계·접혔을 때 끌기·미리보기·스크롤 기억)를 담은 `renderList` 함수를 만들어, 장소 탭은 시트가, 폴더 탭은 `FolderListSection`이, 폴더 상세는 `FolderDetailSection`이 `renderList({ data, renderItem, ... })`로 각자 그린다. `FolderDetailSection`은 children 대신 `places`·`onSelectPlace`를 받는다. 폴더 목록은 `bottomPadding`(320)을 직접 주고 스크롤 기억은 꺼서 지금과 같게 둔다
  - [x] 6-3. 장소 목록 `SavedPlaceList`(새로, 표시 컴포넌트): 장소 탭(A)의 장소 줄(`PlaceListRow`)과 빈 안내(불러오는 중·실패·지도 영역 확인 중·`PlaceResultEmptyMessage`)를 시트에서 옮긴다. 열린 폴더(C)도 같이 써서 `FolderDetailSection` = 상단 + ⋯ 메뉴 + (0개면 빈 폴더 안내 / 아니면 `SavedPlaceList`)가 된다. 빈 안내가 빠지면 `BottomSheetListControl`에는 시트 일(스크롤·여백·눌림 알림·스크롤 기억)만 남는다
  - [ ] 6-4. 빈 안내 값 4개(`emptyState`·`isSavedPlacesLoading`·`savedPlacesLoadFailed`·`isVisibleAreaUpdating`)를 `MapScreen`이 계산하는 `emptyState` 하나로 묶는다(불러오는 중·실패·영역 확인 중을 종류로 더함). 시트 props 44 → 41, `FolderDetailSection`이 넘기기만 하는 값 4 → 1. 이때 `FolderDetailSection`은 불러오는 중·실패가 아닐 때만 빈 폴더 안내를 보이고, 불러오는 중·실패면 `SavedPlaceList`의 안내에 맡긴다(폴더 장소 수를 아직 몰라 "비어 있어요"가 틀린 말이 됨). 지도 영역 확인 중은 폴더가 지도 영역으로 거르지 않아 상관없으니 빈 폴더 안내가 그대로 먼저다. 테스트로 남긴다: 불러오는 중인 빈 폴더 → 불러오는 중 안내, 실패한 빈 폴더 → 실패 안내, 지도 영역 확인 중인 빈 폴더 → 빈 폴더 안내
  - [ ] 7. `FolderSelectSection`과 `folderAssignPlace`를 시트로 옮긴다(여는 버튼이 시트 장소 상세에 있다). 폴더 선택 시트의 폴더 목록을 누가 만들지 장소 상세(`savedPlaceIds`로 셈)와 함께 정하고, `MapScreen`의 `folderListItems`를 없앤다
  - [ ] 8. 아무도 넘기지 않는 props(`openPlaceId`, `onVisibleHeightChange`)를 지운다
  - [x] 8-2. (6-2 뒤로 당겨서 함) 이름 바꾸기: `PlaceResultSheet` → `BottomSheet`(파일·`MapSheetPage` 같은 관련 타입·테스트·핵심 지표 "PlaceResultSheet props 수"의 경로·OpenPencil 제목). 이제 장소 결과뿐 아니라 끌기·높이 단계·페이지 A~D를 고르는 지도 바텀시트 틀이다
- **#764 화면**
  - [ ] 9. `renderMap` 본문 → 표시 컴포넌트 `MapView`, `renderMapPage` 본문(검색창·카테고리 등) → `MapOverlay`. render 함수 구조는 유지. 화면에 남는 공유 상태(탭·열린 폴더·검색·카테고리·저장 장소·카메라)에 `// 🤝` 주석
- 단계마다: 바꾸기 전·후 출력을 비교하는 임시 테스트 + `npm test -- map PlaceInfo placeDetailData usePlaceBookmark folder savedPlaceFolderIds` + `1-지도.md` 8절 수동 확인 + OpenPencil 그림 반영. 분석 이벤트 이름·화면 이름(`map`)은 그대로 옮긴다. 뒤로 스와이프 미리보기로 페이지가 한 번 더 그려지는 단계(3·5·9)는 `mapPageSwipe`·렌더 수 테스트와 실기기 뒤로 스와이프·시트 끌기를 꼭 본다

## 비교 기준
- 기준 커밋: `fd50de53` (`refactor/#768`, #766 스쿼시 머지 #772까지). 지도 리팩토링 전체의 누적 효과는 처음 기준 `7a20c43f`와 마지막 `refactor/#768` → `refactor/#756` PR에서 비교한다
- 렌더 수 시나리오: 지도 검색 입력(`mapSearchRenderCount`, `src/pages/map/` 전체가 범위). 3단계에서 렌더 수가 바뀌는지 본다
- 실기기 기준값 (고치기 전에 잰 값): 구조 정리가 목표라 지금은 재지 않았다. 3단계에서 비서가 측정을 권하면 그때 판단한다

| 항목 | 값 | 기기·방법 |
|---|---|---|

## 핵심 지표
```refactor-metrics
폴더 컴포넌트(파일 수 = 분리 정도) | export function \w*Folder\w*\( | src/pages/map
바텀시트 props 수(전 PlaceResultSheet) | (?<=type \w*SheetProps = \{[^}]*)\n  \w+\??: | src/pages/map/components
MapScreen 상태 수 | useState[<(] | src/pages/map/MapScreen.tsx
MapScreen 안의 네이티브 지도 JSX | <GoogleMapNativeComponent | src/pages/map/MapScreen.tsx
```

시작 값(7a20c43f): 폴더 컴포넌트 6개(1파일) · 시트 props 43 · MapScreen 상태 30 · MapScreen 안 네이티브 지도 JSX 1
#766 끝 값(fd50de53): 폴더 컴포넌트 8개(8파일) · 시트 props 43 · MapScreen 상태 28 · MapScreen 안 네이티브 지도 JSX 1
목표: 폴더 컴포넌트 8개(파일마다 하나, `FolderMenuSheet`는 `FolderMenuSection`에 합침, Section 4개: `FolderListSection`·`FolderDetailSection`·`FolderMenuSection`·`FolderSelectSection`) · 시트 props 줄어듦(안 쓰는 2개 + 폴더 칸 5개 → 페이지를 고를 값, 숫자는 #765에서 정함) · MapScreen 상태 27(`folderDialog`·`folderActionId`는 폴더 Section으로 → #766 끝 28, `folderAssignPlace`는 시트로 → #765 끝 27) · 네이티브 지도 JSX 0(`MapView`로)

## 기준 1 다시 볼 것
- **Section은 "영역"인가 "상태 있는 영역"인가**: AGENTS.md 기준 1의 역할 표는 Section을 "화면의 한 영역을 맡는다"라고 하고, 나눌 때 묻는 순서 2번은 "그 영역만 쓰는 상태나 effect가 있으면 Section, 없으면 표시 컴포넌트"라고 한다. 지도 시트처럼 페이지가 여럿이면 두 읽기가 갈린다. (가) 상태가 있어야 Section: 이름만 보고 상태가 있는 곳을 안다. 지금까지 지도 컴포넌트 이름은 모두 이 기준이다(`FolderMenuSection`·`FolderSelectSection`·`FolderListSection`·`FolderDetailSection`은 상태 있음, `FolderDetailHeader`·`FolderListRow`·`BottomSheetViewToggle`·`BottomSheetList`는 없음). (나) 페이지 영역이면 상태가 없어도 Section: 페이지 A/B/C가 모두 Section이라 구조가 한눈에 맞는다. 6-3단계의 장소 목록은 상태가 없어 (가)로 `SavedPlaceList`라 했고, (나)로 정하면 `PlaceListSection`이 된다. 스크롤 기억은 뒤로 스와이프 미리보기 목록(다른 인스턴스)도 읽어서 목록 안에 들어올 수 없으니, 목록에 상태가 생기려면 정렬·밀어서 삭제·당겨서 새로고침 같은 기능이 생겨야 한다. 기준 1은 12/08 팀 합의라 고치려면 팀과 이야기한다

## 기준 2 후보 (12/11에 볼 것)

지도 작업 중 찾았지만 동작이 바뀌어 지금은 고치지 않는 상태 후보. 기준 2에서 이 목록부터 본다.

- **`FolderNameDialog` 저장 중 막기가 여는 쪽마다 다르다**: 다이얼로그는 "만들기"를 누를 때마다 `onSubmit`을 그대로 부르고, 저장 중인지는 모른다. 폴더 목록·메뉴 Section(`FolderListSection`·`FolderMenuSection`)은 `isSubmittingRef`로 두 번째 누름을 막지만, `FolderSelectSection`가 넘기는 `onSubmit`에는 이 검사가 없어 빠르게 두 번 누르면 만들기 요청이 두 번 나가 이름 중복(409) 안내가 뜰 수 있다(코드로만 확인, 실기기 재현 안 함). 보관함 `SavedPlacesLinkDialog`처럼 `isSubmitting`을 받아 저장 중에는 버튼을 끄는 식으로 다이얼로그가 막게 할지 본다
- **저장 장소를 여러 곳이 각자 불러온다**: `getSavedPlaces()`를 지도(`MapScreen`), 보관함(`saved-box`), 장소 상세 북마크(`usePlaceBookmark`), 폴더 저장소(`usePlaceFolders`), 미리 불러오기(`savedPlacesPrefetch`) 다섯 곳이 따로 부른다. 지도에서는 `MapScreen`이 자기 상태(`savedPlaces`)로 갖는다. 지도 핀(네이티브 지도의 `savedPlacesJson`)·카메라 맞추기와 시트의 장소 목록·검색·빈 목록 안내가 함께 쓰는 데이터라 둘의 공통 부모인 `MapScreen`에 있는 것이 기준 1에 맞다. 그래서 폴더 목록 Section이 개수를 세려면 `MapScreen`에서 넘겨받아야 한다. 훅으로만 빼면 부르는 곳마다 데이터가 따로라 해결되지 않고, `usePlaceFolders`처럼 여러 곳이 같은 데이터를 보는 공유 저장소가 있어야 한다. 새 저장소이고(AGENTS: 소통 후 결정) 보관함과 같이 쓰는 코드라 포도와 정한다. #766에서는 `MapScreen`이 좌표 있는 장소로 센 폴더별 개수(`placeCountByFolderId`)만 폴더 목록 Section에 넘긴다. 이름·색까지 묶은 폴더 목록(`folderListItems`)은 지도의 폴더 선택 시트가 받으므로, 누가 만들지는 그 시트가 장소 결과 시트로 옮겨가는 #765에서 장소 상세(`savedPlaceIds`로 개수를 셈)와 함께 정한다
- **시트가 페이지 Section에 건네주기만 하는 값**: #765 5단계에서 시트가 탭·열린 폴더를 받아 페이지를 고르면, 폴더별 개수(`placeCountByFolderId`)와 콜백(폴더 열기·닫기, 탭 바꾸기, 열린 폴더 삭제)은 시트가 쓰지 않고 폴더 Section·토글에 건네주기만 한다. 탭·열린 폴더는 지도 핀(`folderScopedPlaces`)·핀 색도 써서 `MapScreen`에 있어야 하므로 지금은 피할 수 없다. 훅으로만 빼면 부르는 곳마다 상태가 따로라 지도와 시트가 어긋나고, `usePlaceFolders`처럼 여러 곳이 같은 값을 보는 공유 저장소가 있어야 줄어든다(개수는 위 저장 장소 저장소, 탭·열린 폴더와 콜백은 지도 화면 상태 저장소). 저장소를 만들어도 시트 props만 빠지고 "시트가 페이지를 고른다"는 구조는 그대로다

## 기준 3 후보 (12/15에 볼 것)

지도 작업 중 찾았지만 지금은 고치지 않는 공통 컴포넌트·이름·위치 후보. 기준 3에서 이 목록부터 본다.

- **"새 폴더 만들기" 행 2곳 + 행 틀 공통화**: `FolderListSection`(56 점선 상자, 목록 행 크기)와 `FolderSelectSection`(체크박스 크기 점선 상자)이 같은 모양을 따로 그리고 스타일(`createThumb`, `createText`)도 따로 있다. 폴더 행(`FolderListRow`)과는 행 틀(가로 배치·간격 14·여백 24/10)만 같고 안의 내용은 모두 달라, 지금은 `FolderListSection` 안에 둔다. 묶는다면 `variant`로 두 모양을 한 컴포넌트에 넣기보다 행 틀만 빼는 쪽을 먼저 본다
- **`FolderSelectSection` 위치**: 장소 상세(`PlaceDetailScreen`)도 쓰므로 `components/`로 옮길지
- **폴더 목록 아래 여백을 장소 목록 규칙에 맞추기**: 6-2에서 `BottomSheetList`를 세 목록이 같이 쓰지만, 폴더 목록(`FolderListSection`)만 아래 여백을 320으로 고정해 준다(`bottomPadding`). 장소 목록은 하단 탭 92 + 시트가 화면 아래로 가려진 높이라, 중간 높이에선 대개 더 크고 펼친 상태에선 더 작다. 맞추면 화면이 바뀌어(끝까지 끌어올릴 수 있는 위치) 이번엔 하지 않았다. 맞추기로 하면 `FolderListSection`의 `bottomPadding={BOTTOM_PADDING}` 한 줄과 상수를 지우면 된다
- **파일마다 복사한 스타일**: #766에서 파일을 나누며 복사한 공통 스타일(지도·장소 상세 lint 경고 128 → 138)
- **어색한 이름**: #766에서 `FolderSegmentHeader`만 바꿨고, 나머지 폴더 컴포넌트 이름은 기준 3에서 함께 정한다
  - `FolderNameDialog`: 이름이 애매하다. 이름과 색을 함께 받고(메뉴도 "이름·색상 변경") 새 폴더 만들기와 수정에 같이 쓰는데 이름에는 "이름"만 있다. 12/08에 후보(`FolderNameColorDialog`, `FolderFormDialog`, `FolderSettingsDialog`, `FolderCustomizeDialog`, `FolderInfoDialog` 등)를 봤지만 마음에 드는 게 없어 그대로 둔다. `FolderEditDialog`는 폴더에 장소를 넣고 빼는 것으로 읽혀서 뺐다
- **`FolderNameDialog` props `title`·`confirmLabel` → `mode` 하나로**: 두 값이 늘 함께 움직인다("새 폴더/만들기", "폴더 수정/변경"). 여는 쪽 두 곳(MapScreen, `FolderSelectSection`)이 같은 글자 쌍을 따로 고른다. `mode: 'create' | 'rename'`을 받아 다이얼로그 안에서 글자를 고르게 할지 본다. 글자가 다이얼로그 안에 고정되는 점도 함께 따진다
- **공통 입력칸(input)이 있으면 좋겠다**: `TextInput`을 쓰는 곳마다 입력칸 모양을 따로 그린다(`FolderNameDialog`, 보관함 `SavedPlacesLinkDialog`, 로그인 `AuthTextField`, 마이페이지 `ProfileEditScreen`·`AccountDeletionScreen`, `SearchBar`). `FolderNameDialog`는 회색 바탕, `SavedPlacesLinkDialog`는 흰 바탕 + 테두리처럼 모양도 다르다. 공통 입력칸 컴포넌트를 둘지 본다
- **폴더 메뉴 시트(지금 `FolderMenuSection` 안, 옛 `FolderMenuSheet`)와 장소 상세 `PlaceDetailActionSheet` 이름·모양 맞추기**: 같은 역할(⋯·길게 누르기로 여는 행동 시트)인데 이름 방식이 다르고(Menu / Action), 장소 상세 쪽만 #757에서 디자인 토큰을 적용했다. 행동 버튼(아이콘 + 글자)도 비슷해 공통 액션 시트 후보로 본다

## 결정 기록
- 2026-12-08 · 작업 순서를 #766 → #765 → #764로 한다 · 바깥 끝의 작은 표시 컴포넌트부터 떼야 큰 `MapScreen`을 고칠 때 정리된 조각을 쓸 수 있다. 보관함도 작은 표시 컴포넌트부터 나눴다
- 2026-12-08 · `refactor/#768` 브랜치 없이 하위 이슈 브랜치를 `refactor/#756`에 바로 올린다 · 보관함과 같은 한 단계 구조라 리뷰·머지 방식이 같고, 중간 통합 브랜치를 한 번 더 머지할 필요가 없다. #768은 이슈로만 남긴다 (→ 아래 12/09 결정으로 `refactor/#768`을 만듦)
- 2026-12-08 · `MapView`, `MapOverlay`는 Section이 아니라 표시 컴포넌트로 둔다 · 두 영역이 쓰는 상태(카메라, 검색, 카테고리, 지도 범위)를 시트도 함께 쓰므로 화면에 남는다
- 2026-12-08 · 숫자 신호·중복 상태는 이번에 고치지 않는다 · 컴포넌트 분리와 섞이면 무엇 때문에 깨졌는지 알기 어렵다. 기준 2에서 정한다
- 2026-12-08 · 계획 파일은 브랜치 이름을 따르므로, #765·#764 브랜치를 딸 때 이 파일을 `refactor-765.md` 등으로 이름만 옮기고 `branch:`를 바꾼다. `base:`는 `7a20c43f` 그대로 둔다 · 지도 리팩토링 전체의 맥락을 한 파일로 잇고, 효과를 처음부터 누적으로 보기 위해서(`7a20c43f`는 이후 `refactor/#756`의 조상이라 계속 비교할 수 있다) (→ 아래 12/09 결정으로 `base:`는 바꿈)
- 2026-12-08 · #766은 원래 계획대로 파일만 나누고 구조는 바꾸지 않는다. 이름은 `FolderSegmentHeader`만 예외로 바꾸고 나머지는 기준 3(12/15)에서 함께 정한다 · 코드를 읽으며 어색한 이름(`PlaceFolderPanel` 등)과 공통 후보를 찾았다
- 2026-12-08 · `FolderSegmentHeader` → `BottomSheetViewToggle`(타입 `SheetMode` → `BottomSheetView`, 상태 `sheetMode` → `sheetView`, props `mode`·`onChangeMode` → `view`·`onChangeView`). 분석 이벤트 `sheet_mode`는 그대로 · 폴더 전용이 아니라 시트의 장소/폴더 보기를 바꾸는 탭인데 이름이 폴더·만든 방식(Segment)·놓인 자리(Header)를 가리켰다. 보관함 `SavedPlacesViewToggle`(`SavedLibraryView`, `libraryView`, `view`·`onChangeView`)과 같은 방식으로 짓되, 화면에 보이는 대로 "바텀시트의 보기를 바꾸는 토글"로 불렀다. 상태는 MapScreen 안에서만 쓰여 짧게 `sheetView`. 이벤트 이름은 쌓인 분석 데이터와 끊기지 않게 두었다
- 2026-12-08 · 여러 파일이 쓰는 타입은 대표 파일에서 export(`FolderListItem`→`FolderList.tsx`, 지금은 `FolderListSection.tsx`, `BottomSheetView`→`BottomSheetViewToggle.tsx`), 함께 쓰던 스타일은 파일마다 복사, import는 파일마다 직접 · 보관함과 같은 방식. 스타일 복사로 기존 디자인 토큰 경고가 복사본만큼 늘었다(지도·장소 상세 lint 경고 128 → 138). 공통 스타일은 기준 3
- 2026-12-08 · `FolderThumbnail`은 자기 파일 없이 `FolderList.tsx` 안에 둔다 (→ 아래 `FolderListRow` 결정으로 `FolderListRow.tsx` 안으로 옮김) · 기준 1 "한 곳에서만 쓰는 짧은 JSX"(11줄, `FolderList`만 씀)
- 2026-12-08 · `FolderList`의 폴더 행을 표시 컴포넌트로 뗄지는 파일 나누기 뒤에 따로 본다 · 지도 안에서만 쓰는 23줄이라 기준 1의 경계에 걸쳐 있고, 파일 이동과 섞지 않기 위해 (→ 아래에서 결정)
- 2026-12-08 · 폴더 행을 표시 컴포넌트 `FolderListRow`로 뗀다. `FolderThumbnail`은 행만 쓰므로 `FolderListRow.tsx` 안으로 옮기고, 색 점이 지워진 뒤 남은 빈 감싸기(`rowNameLine` View·스타일)를 지운다 · 기준 1-4 "같은 모양이 반복된다"(폴더 수만큼 반복). props는 그릴 값(`name`·`color`·`count`)과 콜백(`onPress`·`onLongPress`)만 받아 표시 컴포넌트다. `PlaceListRow`와 같은 방식. 화면 읽기 라벨·누르기·길게 누르기·글자·빈 목록 안내 출력이 바꾸기 전과 같음을 확인했다
- 2026-12-08 · (열린 질문) 폴더 관리 상태(`folderDialog`, `folderActionId`와 핸들러)를 `MapScreen`에서 폴더 Section으로 옮길지 · 폴더 영역만 쓰는 상태라 Section 근거가 있지만, `FolderList`가 뒤로 스와이프 미리보기로 두 번 그려지고 수정·삭제 시트를 `FolderDetailHeader`의 ⋯에서도 열어서 경계를 정해야 한다. 상태 위치라 기준 2와 겹친다
- 2026-12-08 · "새 폴더 만들기" 행은 `FolderListRow`로 합치지 않고 `FolderList` 안에 둔다. 공통화는 "기준 3 후보"에 적는다 · 폴더 행과 같은 건 행 틀뿐이고 왼쪽 상자·글자·`>`·길게 누르기·라벨이 모두 달라, 합치면 props가 전부 선택값이 되고 `variant` 분기가 생긴다. 한 번만 나오는 10줄이라 기준 1 "한 곳에서만 쓰는 짧은 JSX"
- 2026-12-08 · `FolderNameDialog`의 `title`·`confirmLabel` props를 `mode` 하나로 줄이는 것은 #766에서 하지 않고 기준 3 후보로 둔다 · 바꿔 봤지만 되돌렸다. 화면 글자는 그대로라 위험은 적지만 props 모양이 바뀌는 정리라, #766을 "파일 나누기 + 이름 하나 + 폴더 행 하나"로 두기 위해
- 2026-12-08 · `PlaceFolderAssignPicker`의 폴더 체크 한 줄을 표시 컴포넌트 `FolderCheckRow`로 뗀다. 상단 줄(취소·폴더 선택·저장), 안내 문장, 새 폴더 만들기 줄은 한 번만 나오는 짧은 JSX라 두고, 시트의 상태(`selected`, `isCreating`)도 그대로 둔다 · 기준 1-4 "같은 모양이 반복된다"(폴더 수만큼). `FolderListRow`와 같은 이유·방식. props는 그릴 값(`name`·`color`·`count`·`checked`)과 `onPress`뿐. 이름은 화면에 보이는 대로 "체크하는 폴더 줄". 체크 상태·글자·색 점·스타일·누르기·저장 결과가 바꾸기 전과 같음을 확인했다. 스타일 복사로 lint 경고 29 → 32 (→ 아래 이름 결정으로 `FolderSelectRow`)
- 2026-12-08 · `PlaceFolderAssignPicker`를 기준 1의 Section으로 보고 `FolderSelectSection`으로, 안의 한 줄 `FolderCheckRow`를 `FolderSelectRow`로 바꾼다. 위치(`pages/map/components/`)는 그대로 두고 옮길지는 기준 3 · 열리면 화면을 덮는 한 영역이고, 그 영역만 쓰는 상태(`selected`, `isCreating`)와 effect(열릴 때 체크 맞추기)가 있으며 그 안에서 `FolderNameDialog`도 연다. 처음엔 "자기 UI 상태"로 보고 표시 컴포넌트라 했지만 그 예외는 입력 중인 값 정도라 범위가 넓다. 이름은 시트 제목 "폴더 선택" 그대로이고, 한 줄은 `FolderList`/`FolderListRow`처럼 부모 이름 + `Row`. 위치를 옮길 때 import를 한 번 더 고치게 되지만 고칠 곳이 적어 지금 바꾼다. 출력이 바꾸기 전과 같음을 확인했다
- 2026-12-08 · `FolderActionSheet` → `FolderMenuSheet`. 색 점 스타일 `assignDot` → `colorDot`. 역할은 표시 컴포넌트 그대로, 분석 이벤트 이름(`folder_action_sheet`, `action_sheet_edit` 등)은 그대로 · 상태가 없고 effect는 분석 이벤트뿐이라 Section이 아니다(열림 상태 `folderActionId`는 여는 곳이 FolderList·FolderDetailHeader 둘이라 MapScreen에 남는다). 이름은 ⋯ 메뉴·행동 메뉴로 누구나 읽히고, Edit처럼 장소를 넣고 빼는 것으로 읽힐 데가 없다. `PlaceDetailActionSheet`와 짝 맞추기는 기준 3. `assignDot`은 폴더 선택 시트에서 복사해 온 이름이라 이 파일에 맞게 바꿨다. 출력이 바꾸기 전과 같음을 확인했다
- 2026-12-08 · 폴더 상세 상단 `FolderDetailHeader`를 감싸는 Section `FolderDetailSection`을 만든다. #766에서는 폴더 상단과 ⋯ 메뉴(`FolderMenu`)를 갖고 지금 시트 칸(`folderHeader`)에 들어가며, #765에서 시트가 장소 목록을 `children`으로 넣어 주고 빈 폴더 안내도 옮겨 폴더 상세 페이지 전체가 된다 · ⋯ 메뉴를 여는 상태는 수정·삭제처럼 데이터를 바꾸는 메뉴를 열어 입력 중 글자처럼 모양만 바꾸는 "자기 UI 상태"가 아니라 그 영역만 쓰는 상태로 본다. 장소 목록은 끌기·스크롤 처리가 시트에 묶여 있어 시트가 다 만든 목록을 건네주면 로직을 바꾸지 않고 Section에 넣을 수 있다. 이름은 결국 상세 페이지 전체를 맡게 되므로 `FolderDetailHeaderSection`·`OpenedFolderSection` 대신 `FolderDetailSection`
- 2026-12-08 · 계획을 다시 짠다. #766은 파일 나누기에서 멈추지 않고 폴더 Section(`FolderMenu`, `FolderListSection`, `FolderDetailSection`)까지 만들어 `MapScreen`의 폴더 다이얼로그·메뉴 상태를 옮기고, #765는 시트를 "틀 + 페이지 A/B/C/D"로 다시 짠다. 이슈 나눔과 순서(#766 → #765 → #764)는 그대로 · 처음 계획(파일만 나누고 `MapScreen`은 그대로)으로는 `MapScreen`이 폴더 화면을 계속 그리고 상태도 계속 가져 기준 1의 목표("상태를 쓰는 곳 가까이")에 닿지 않는다. 목표 구조를 먼저 그리고 거꾸로 이슈별 일을 나눴다. #766의 Section은 지금 시트 칸에 그대로 끼워 #765 없이도 끝나고, #765는 넣는 자리만 바꾼다. 위의 (열린 질문) 폴더 관리 상태 위치는 이 결정으로 닫는다
- 2026-12-08 · 폴더 목록 Section은 `MapScreen`에게서 폴더별 개수(`placeCountByFolderId`)만 받는다 · 개수는 좌표 있는 저장 장소로 세야 지금과 같은데(백엔드 좌표가 `null`일 수 있음) 저장 장소는 `MapScreen`이 갖는다. 지도 핀·카메라와 시트 목록·검색이 함께 쓰는 데이터라 공통 부모인 `MapScreen`에 있는 것이 맞고, 개수도 같은 데이터로 세야 핀·목록과 숫자가 맞는다. 폴더 목록이 따로 받아 오면 요청이 하나 더 늘고 숫자가 어긋날 수 있다. 장소 전체를 넘기면 개수 때문에 너무 많이 받고, 그릴 목록 전체를 넘기면 그리는 방식을 `MapScreen`이 안다. 저장 장소 공유 저장소가 생기면(기준 2 후보) 이 prop을 뺀다
- 2026-12-08 · 바텀시트 공통 틀(`BottomSheet`)은 이번에 만들지 않는다 · 지금은 시트마다 틀을 따로 그리고, 같은 틀을 쓸 수 있는 곳이 폴더 메뉴·장소 상세 행동 시트뿐이다. 공통화는 기준 3 후보(`FolderMenuSheet` ↔ `PlaceDetailActionSheet`)에서 본다
- 2026-12-08 · `FolderMenuSection`은 폴더 이름·색과 수정·삭제 함수를 `usePlaceFolders()`로 직접 읽고, `MapScreen`에게서는 메뉴를 열 폴더(`folder`, 개수 포함)·`onClose`·`onDeleted`만 받는다. 만들기 창과 저장 중 막기(`isSubmittingFolderRef`)는 만들기 쪽 것만 3단계까지 `MapScreen`에 남는다(`folderDialog` → `isCreateFolderDialogOpen`) · 공유 저장소를 읽는 것이라 새 store가 아니고, 화면에 붙을 때 다시 받기(`refreshFolders`)는 같은 순간의 `MapScreen` 요청과 합쳐져 서버 요청이 늘지 않는다. 함수를 props로 넘기면 `MapScreen`이 아래로 지나가기만 하는 props가 된다. 메뉴 열기·닫기, 수정 성공·실패, 만들기, 삭제 취소·성공·실패, 열린 폴더 삭제 시 닫힘까지 분석 이벤트·요청·화면 출력이 바꾸기 전과 같음을 확인했다
- 2026-12-08 · `FolderMenu` → `FolderMenuSection` · 수정 창·삭제 확인을 열고 요청까지 하는 상태(`renamingFolderId`, 저장 중 막기)가 있어 기준 1의 Section이고, Section 파일 이름 규칙(`{이름}Section.tsx`)과 다른 폴더 Section(`FolderListSection`·`FolderDetailSection`·`FolderSelectSection`)에 맞춘다. 상태 없는 시트 모양 `FolderMenuSheet`는 표시 그대로. 위 계획 기록의 `FolderMenu`는 이 이름을 말한다
- 2026-12-09 · `FolderList`를 `FolderListSection`으로 바꾸고 새 폴더 만들기(창·개수 제한 알림·두 번 저장 막기)와 길게 눌러 여는 폴더 메뉴(`FolderMenuSection`)를 안으로 옮긴다. `MapScreen`에게서는 `placeCountByFolderId`·`onOpenFolder`만 받는다. 아래 여백 상수와 `FolderListItem` 타입도 이 파일로 옮긴다. 폴더 상세 ⋯ 메뉴용 `folderActionId`·`FolderMenuSection`·`folderListItems`는 4단계·#765까지 `MapScreen`에 남는다 · 폴더 목록은 폴더 탭을 열 때·폴더를 열고 닫을 때마다 새로 붙어서, 그대로 `usePlaceFolders()`를 부르면 붙을 때마다 서버에서 폴더 목록을 다시 받는다(지금은 지도 화면을 처음 열 때 한 번). 그래서 훅에 `{ refresh: false }`(받아 둔 목록만 읽기)를 더해 두 Section이 쓰고, 서버 요청은 지금과 같게 둔다. `MapScreen`이 이름·색을 넘기는 방법은 계획("이름·색은 Section이 직접")과 달라 고르지 않았다. 목록·개수(좌표 없는 장소 빼기)·만들기 성공·실패·두 번 누르기·개수 제한·메뉴 수정·삭제·폴더 열기까지 분석 이벤트·요청·화면 출력이 바꾸기 전과 같고, `refresh: false`로는 요청이 가지 않음을 확인했다
- 2026-12-09 · `FolderMenuSheet`를 `FolderMenuSection`에 합친다. 시트 모양을 Section이 직접 그리고 `FolderMenuSheet.tsx`는 지운다. 분석 이벤트 이름과 화면 이름(`folder_action_sheet`·`action_sheet_edit`·`action_sheet_delete`는 `folder_panel`)은 그대로 · 3단계에서 `FolderList`를 따로 두지 않고 `FolderListSection`에 합친 것(같은 영역을 두 겹으로 두지 않음)과 같은 기준이고, `FolderSelectSection`도 자기 시트를 직접 그린다. 시트를 쓰는 곳이 이 Section 하나뿐이라 따로 둬서 얻는 것이 없다. 장소 상세 행동 시트와 모양을 맞추는 일(기준 3)은 그때 틀만 떼면 된다. 열기·수정·삭제·바깥 누르기·뒤로가기의 화면 트리와 분석 이벤트가 바꾸기 전과 같음을 확인했다
- 2026-12-09 · `FolderDetailSection`을 만들어 폴더 상단(`FolderDetailHeader`)과 ⋯ 메뉴(`FolderMenuSection`)를 갖게 하고 시트 칸 `folderHeader`에 넣는다. 받는 것은 열린 폴더(`folder`: id·이름·색·개수)와 `onDeleted`. 메뉴 열림은 Section 안 `isMenuOpen`으로 두고, `MapScreen`의 `folderActionId`·`showFolderActions`와 화면 끝의 `FolderMenuSection`을 지운다. 이로써 #766에서 빼기로 한 폴더 다이얼로그·메뉴 상태와 처리가 `MapScreen`에서 모두 빠졌다(`folderListItems`는 폴더 선택 시트가 써서 #765까지 남음) · 메뉴가 여는 폴더는 이제 열린 폴더 하나뿐이라 id 대신 열림 여부만 가지면 된다. 메뉴 상단의 개수는 전에는 `folderListItems`(폴더별 개수)에서, 이제는 폴더 상단과 같은 `folderScopedPlaces.length`에서 오는데 둘 다 좌표 있는 장소 수라 값이 같다. 폴더 열기·⋯ 메뉴 열고 닫기·수정·삭제 실패·취소·성공(성공하면 폴더가 닫힘)·빈 폴더까지 분석 이벤트·요청·화면 출력이 바꾸기 전과 같음을 확인했다
- 2026-12-09 · 중간 브랜치 `refactor/#768`을 `refactor/#756`(`7a20c43f`)에서 만들고, #766·#765·#764 PR은 `refactor/#768`으로 올린다. 마지막에 `refactor/#768` → `refactor/#756`으로 한 번 합친다. 위 12/08 "`refactor/#768` 없이" 결정을 바꾼다 · #766·#765·#764가 따로 떨어진 일이 아니라 같은 화면(`MapScreen`·`PlaceResultSheet`)을 이어서 고쳐서, `refactor/#756`에 하나씩 올리면 다른 작업과 엉키고 중간 상태가 `refactor/#756`에 남는다
- 2026-12-09 · 계획 파일은 하위 이슈 브랜치를 딸 때 이름(`refactor-765.md` 등)과 `branch:`를 바꾸고, `base:`는 그 브랜치를 딴 `refactor/#768` 끝으로 바꾼다. 위 12/08 "`base:`는 `7a20c43f` 그대로" 결정을 바꾼다 · PR이 `refactor/#768`으로 가므로 PR마다 그 PR의 효과만 보여야 리뷰하기 쉽다. 지도 리팩토링 전체의 누적 효과는 마지막 `refactor/#768` → `refactor/#756` PR에서 `7a20c43f`와 한 번 비교한다
- 2026-12-09 · 2~4단계(폴더 Section)를 실기기에서 확인했다: 새 폴더 만들기, 목록 길게 눌러 수정·삭제, 상세 ⋯로 수정·삭제(지우면 폴더가 닫힘), 뒤로 스와이프, 시트 끌기, 메뉴 바깥 누르기·뒤로가기로 닫기
- 2026-12-09 · 시트 안 페이지(A 장소 / B 폴더 목록 / C 열린 폴더 / D 장소 상세)는 시트가 고른다. `MapScreen`은 지도와 함께 쓰는 상태(검색·카테고리·탭·열린 폴더)와 그것을 바꾸는 콜백만 넘기고, 시트가 그 값으로 페이지를 고르며 토글과 폴더 Section도 시트의 페이지 안에서 그린다. 계획 5단계 그대로 · 탭(`sheetView`)·열린 폴더(`openedFolderId`)는 지도 핀(`folderScopedPlaces`)·핀 색도 쓰는 필터라 공통 부모인 `MapScreen`에 두고, 그 값을 실제로 써서 판단하는 쪽은 시트다. 장소 상세(D)는 이미 시트가 고르므로 A~D를 한 곳에서 고르게 된다. `MapScreen`이 A/B/C를 고르고 시트가 `renderListPage(page, 장소 목록)`로 받는 방법도 봤지만, 고르는 곳이 `MapScreen`(A/B/C)과 시트(D)로 나뉘어 뺐다. 시트가 폴더 Section에 건네주기만 하는 값(폴더별 개수·콜백)이 생기는 것은 받아들이고, 공유 저장소로 줄이는 일은 "기준 2 후보"에 적었다
- 2026-12-09 · 5단계: 시트가 폴더 칸 4개(`folderHeader`·`folderContent`·`backFolderHeader`·`backFolderContent`) 대신 `sheetView`·`onChangeSheetView`·`openedFolder`·`onOpenedFolderDeleted`·`placeCountByFolderId`·`onOpenFolder`를 받아 A/B/C 페이지를 고른다. 토글·`FolderListSection`·`FolderDetailSection`은 시트가 그리고, 장소 목록은 A에선 토글 아래, C에선 `FolderDetailSection`의 `children`으로 넣는다. 비회원은 `sheetView`를 넘기지 않아 토글 없이 장소 목록만 나온다. `emptyContent`는 빈 폴더 안내를 `FolderDetailSection`으로 옮기는 6단계에서 함께 없앤다 · 빈 폴더 안내는 지금 시트 목록(`FlatList`)의 빈 칸 안에 있어서, 빼는 위치(목록 안/밖)를 정하는 일이 6단계 그 자체라 섞지 않았다. 시트 props는 43 → 45(칸 4개 → 값 6개)로 늘었고, 8단계(안 넘기는 2개)·6단계(`emptyContent`)에서 줄어든다. 장소 탭·폴더 탭·폴더 열림(뒤 화면 B 포함)·다시 장소 탭·빈 폴더·비회원 6개 장면의 화면 트리가 바꾸기 전과 같음을 임시 테스트로 확인했다. `FolderDetailSection` 안 순서는 출력이 같도록 상단 → 메뉴 → 목록으로 두었다(메뉴는 모달이라 화면 순서와 상관없다)
- 2026-12-09 · (6단계 방향) 빈 폴더 안내는 `FolderDetailSection`이 맡는다. 받은 개수(`folder.count`)가 0이면 children(장소 목록) 대신 안내를 그리고, 시트의 `emptyContent`와 그 분기를 없앤다. 장소 목록은 지금처럼 시트가 만들어 children으로 넘긴다 · 빈 폴더 안내는 "이 폴더가 비었다"는 폴더 화면의 안내라 열린 폴더를 맡은 Section이 하는 게 맞다. 조건도 지금(`folderScopedPlaces.length === 0`)과 같은 값이다. 폴더에 장소는 있는데 카테고리로 걸러져 빈 경우는 지금처럼 시트의 기본 안내가 나온다. Section이 장소 데이터와 목록 동작(끌기·스크롤·미리보기) 묶음을 받아 `FlatList`를 직접 그리는 방법도 봤다. 시트가 동작을 묶어 주면 props는 3개 안팎이지만, 안내를 목록 밖에 두면 Section은 자리만 정하면 되어 children으로 충분하다. 장소 탭(A)도 같은 목록을 써서 공통 목록 컴포넌트가 따로 생긴다. 안내가 `FlatList` 밖으로 나오므로 위치·여백·접힌 시트 끌기를 실기기로 본다
- 2026-12-09 · 6단계(빈 폴더 안내): `FolderDetailSection`이 `folder.count === 0`이면 children 대신 빈 폴더 안내(일러스트·제목·도움말)를 그린다. `MapScreen`의 `emptyContent` JSX·`folderEmpty…` 스타일 4개와 시트의 `emptyContent` prop·분기·`customEmptyResult` 스타일을 지웠다. 안내가 `FlatList` 빈 칸 안에서 밖으로 나오면서 같은 자리에 오도록 여백을 합쳐 맞췄다(좌우 29 = 목록 13 + 빈 칸 16, 위 12) · 위 6단계 방향 결정대로. 빈 폴더 장면을 뺀 5개 장면(장소 탭·폴더 탭·폴더 열림·다시 장소 탭·비회원)의 화면 트리가 바꾸기 전과 같고, 빈 폴더 장면은 같은 글자에 목록 대신 안내만 그려짐을 임시 테스트로 확인했다. 안내가 스크롤 영역 밖이라 iOS에서 안내를 끌 때 튕기던 동작은 없어진다(실기기로 확인). `folderDetailSection.test.tsx`로 "비면 안내, 아니면 목록"을 남겼다. 시트 props 45 → 44
- 2026-12-09 · 장소 탭·폴더 탭·폴더 상세의 세 목록이 같이 쓰는 시트 목록 틀 `SheetList`를 6-2단계로 #765에 넣는다. 시트 상태는 시트가 만든 `renderList` 함수로 건넨다. 폴더 목록은 아래 여백(320)을 직접 주고 스크롤 기억을 꺼서 지금 동작을 지킨다 · 세 목록은 줄 모양(`PlaceListRow`·`FolderListRow`)과 빈 안내는 다르지만 "시트 안에서 스크롤되는 목록"이라는 틀이 같고, 시트와 얽힌 상태(높이 단계에 따른 스크롤·여백, 접혔을 때 끌기, 뒤로 스와이프 미리보기, 상세에서 돌아올 때 스크롤 복원)는 모두 시트 상태에서 나온다. 지도 안에서만 쓰는 컴포넌트라 기준 1-4(같은 모양 반복)로 지금 해도 되고 기준 3(기능 사이 공통)과 다르다. 건네는 방법은 Context(지도 안이라도 새 Context는 소통 후 결정)와 render 함수를 봤고, Section이 함수를 직접 불러 쓰므로 지나가는 props가 아니고 `renderMap`·`renderPage`와 같은 방식이라 render 함수를 골랐다. 이로써 `FolderDetailSection`이 children 없이 `places`·`onSelectPlace`만 받아 목록을 그린다(사용자 제안). 폴더 목록은 공통 틀을 써도 접혔을 때 끌기는 지금도 시트가 위아래 끌기를 먼저 가로채(`onMoveShouldSetPanResponderCapture`) 차이가 없고, 바뀌는 건 아래 여백 규칙뿐이라 `bottomPadding`으로 지금 값을 지켰다. 여백 맞추기는 "기준 3 후보". 스크롤 기억 ref 6개와 effect를 옮기는 일이라 뒤로 스와이프·상세에서 돌아왔을 때 스크롤 위치를 실기기로 본다
- 2026-12-09 · 6-2단계(`BottomSheetList`): 새 표시 컴포넌트 `BottomSheetList`(`pages/map/components/BottomSheetList.tsx`)가 `FlatList` 틀(스타일·`scrollEnabled`·아래 여백·스크롤 기억 props·빈 결과 안내)을 맡는다. 시트는 `renderListContent` 안에서 시트 상태 묶음(`BottomSheetListControl`: `scrollEnabled`·`bottomPadding`·`onRowPressIn`·`resultEmpty`·`scrollMemoryProps`)을 채운 `renderList`를 만들어 장소 탭은 직접, 폴더 탭은 `FolderListSection`, 열린 폴더는 `FolderDetailSection`에 건넨다. `FolderDetailSection`은 children 대신 `places`·`onSelectPlace`·`renderList`를 받고, `FolderListSection`은 `ScrollView` 대신 `renderList`로 폴더 줄을 그리고 새 폴더 만들기·도움말은 목록 아래(`ListFooterComponent`)에 둔다 · 스크롤 기억 ref·함수는 옮기지 않고 시트에 두었다. 시트가 장소를 누를 때(`selectPlace`) 위치를 저장하므로 시트가 갖는 게 맞고, `BottomSheetList`는 받은 props를 `remembersScroll`일 때만 건다(장소 탭·열린 폴더는 켬, 둘은 동시에 안 그려짐. 폴더 목록은 끔). 열린 폴더에서도 카테고리·검색으로 걸러 비면 지금처럼 시트의 결과 안내가 나오도록 `showsResultEmpty`를 둔다. 줄의 `onPressIn`(접힌 시트에서 줄을 눌러도 시트가 펼쳐지지 않게)은 `renderItem`에 `onRowPressIn`으로 건네고, 폴더 줄은 지금처럼 걸지 않는다. 숨긴 스크롤 막대의 여백(`scrollIndicatorInsets`)은 막대가 안 보여 효과가 없어 뺐다. 임시 테스트로 비회원·장소 탭·다시 장소 탭은 화면 트리가 같고(막대 여백만 빠짐), 폴더 목록이 보이는 3개 장면은 폴더 목록 밖은 같고 안의 줄·만들기·도움말도 같으며 틀만 `ScrollView` → `FlatList`로 바뀜을 확인했다. 폴더 목록에서 바뀌는 것: 접힌 높이에서 목록 스크롤이 꺼지고(전에는 켜져 있었지만 위아래 끌기는 시트가 먼저 가로챔), iOS 안전 영역 자동 여백이 꺼진다(`contentInsetAdjustmentBehavior="never"`, 장소 목록과 같게). 실기기로 폴더 목록 스크롤·접힌 시트 끌기, 장소 탭·열린 폴더에서 상세 다녀온 뒤 스크롤 위치, 뒤로 스와이프를 본다. `folderDetailSection.test.tsx`에 "장소를 누르면 몇 번째인지와 함께 알린다"를 더했다. 시트 props 44 그대로
- 2026-12-09 · 이름: 시트 목록 틀은 `BottomSheetList`, 시트가 채우는 값은 `BottomSheetListControl`(전 `SheetListSheetState`), 건네는 함수 타입은 `RenderBottomSheetList`로 한다(`renderList`는 그대로). `PlaceResultSheet`는 8-2단계에서 `BottomSheet`로 바꾼다 · `PlaceResultSheet`는 이제 끌기·높이 단계·페이지 A~D를 고르는 지도 바텀시트 틀이라 "장소 결과"는 그 안의 페이지 하나일 뿐이다. 지도 폴더 안에서만 쓰고 이미 `BottomSheetViewToggle`·`BottomSheetView`가 있어 앞에 `Map`을 붙이지 않았다(공용 `components/`와 패키지에 `BottomSheet`가 없어 겹치지 않음). 시트 이름은 바꿀 곳(파일·테스트·핵심 지표 경로·OpenPencil)이 넓어 시트 props를 다 줄인 뒤 한 번에 바꾼다. 건네는 방식은 함수(`renderList`)·묶음 객체·Context를 다시 봤고, 묶음 객체는 Section이 넘기기만 해서 기준 1-5에 걸리고 Context는 아직 열지 않기로 해서 함수를 유지했다. Section 쪽 `renderList` 주석에 "시트 상태는 시트가 채워 두어 여기서는 데이터와 줄 모양만 준다"를 적었다
- 2026-12-09 · 8-2단계(이름 바꾸기)를 6-2 바로 뒤로 당겨 했다. `PlaceResultSheet` → `BottomSheet`(파일 `BottomSheet.tsx`), `PlaceResultSheetProps` → `BottomSheetProps`, `MapSheetPage` → `BottomSheetPage`. `PlaceResultEmptyState`는 장소 탭(A)의 빈 결과 안내라 그대로 뒀다. 테스트 4개·주석·`docs/posthog` 파일 이름을 고쳤고, 지난 기록 문서(`refactor-cycles`·`refactor-log`)는 그때 이름 그대로 둔다. 핵심 지표는 `바텀시트 props 수(전 PlaceResultSheet)`로 이름을 바꾸고 정규식을 `type \w*SheetProps`, 범위를 `src/pages/map/components`로 넓혀 기준 커밋(옛 이름)과 지금(새 이름)을 같이 잰다(지표 줄이 `|`로 나뉘어 `(A|B)`는 못 씀. 그 폴더에 다른 `…SheetProps` 타입은 없다) · 바꿀 곳은 지금이나 나중이나 같고, 7·8단계부터 새 이름으로 일하는 게 낫다(사용자 제안). 6-2와 섞지 않으려 따로 커밋한다. 이름만 바꿔 동작은 같다(타입 검사·테스트 12묶음 66개 통과, 렌더 수 변화 없음)
- 2026-12-09 · 6-3단계를 넣는다: 장소 탭(A)의 장소 줄과 빈 안내를 표시 컴포넌트 `SavedPlaceList`로 시트에서 옮기고 열린 폴더(C)도 같이 쓴다. 토글(`BottomSheetViewToggle`)은 A·B 위에 함께 뜨는 머리말이라 시트에 그대로 둔다 · C는 `FolderDetailSection`이 자기 목록과 빈 안내를 그리는데 A는 시트가 직접 그려 페이지마다 모양이 달랐고, `<PlaceListRow>` 그리기가 시트와 `FolderDetailSection`에 두 번 있었다(기준 1-4). 장소 목록은 자기 상태가 없어(장소·빈 이유·불러오는 중은 `MapScreen`이 내려 줌) 지금 기준 1 문서대로 표시 컴포넌트로 하고, 이름은 `PlaceResultList`(폴더 안에서는 "결과"가 아님)·`PlaceList`(공용처럼 보임)·`BottomSheetPlaceList`(틀과 헷갈림)를 봤고 A·C 어디서나 뜻이 맞는 `SavedPlaceList`로 했다(사용자 결정). Section으로 부를지는 기준 1 읽기가 갈려 "기준 1 다시 볼 것"에 적었다
- 2026-12-09 · 6-3단계(`SavedPlaceList`): 새 표시 컴포넌트 `SavedPlaceList`가 장소 줄(`PlaceListRow`)·줄 높이·좌우 여백과 빈 안내(지도 영역 확인 중·불러오는 중·실패·`PlaceResultEmptyMessage`·`FadeInOnChange`)를 그린다. 빈 이유 타입 `PlaceResultEmptyState`와 안내 스타일도 이 파일로 옮겼다(`MapScreen`은 여기서 타입을 가져옴). 시트는 장소 탭(A)에서 `<SavedPlaceList>`를 그리고, `FolderDetailSection`도 같은 컴포넌트로 목록을 그린다. `BottomSheetList`는 `showsResultEmpty`·`listControl.resultEmpty` 대신 쓰는 쪽이 `ListEmptyComponent`를 주게 바꿔, 시트가 채우는 값에는 시트 일만 남았다 · 빈 안내 값 4개는 그대로 옮기고(사용자 결정) 6-4단계에서 하나로 묶는다. 그동안 `FolderDetailSection`이 4개를 넘기기만 한다. 임시 테스트로 비회원·장소 탭·폴더 탭·폴더 열림·다시 장소 탭·빈 폴더·저장 장소 없음(지도 영역 확인 중 안내) 7개 장면의 화면 트리가 바꾸기 전과 같음을 확인했다(폴더 목록의 빈 칸 `null`이 값 없음으로 바뀐 것만 다름). `BottomSheet.tsx` 1,632 → 1,454줄. 시트 props 44 그대로
- 2026-12-09 · 빈 안내는 둘로 나눠 맡는다: 폴더가 비었는지(`folder.count === 0`)는 `FolderDetailSection`이, 보여 줄 장소가 왜 0개인지(불러오는 중·실패·지도 영역 확인 중·검색·카테고리·지도 영역)는 `SavedPlaceList`가 정한다. 6단계 결정 그대로 · 둘은 다른 질문이다. "폴더가 비었다"는 폴더 화면의 상태라 폴더를 맡은 Section이 보고, `SavedPlaceList`는 폴더를 몰라도 장소 탭과 같이 쓴다. "폴더 빔"을 `emptyState`의 한 종류로 넣어 `MapScreen`이 모든 이유와 순서를 한 곳에서 정하고 `SavedPlaceList`가 다 그리는 방법도 봤다(빈 폴더 안내가 다시 목록 안으로 들어가 끌면 튕김, 6단계를 뒤집음). 두 질문이 겹치는 곳은 불러오는 중·실패뿐이다(이때는 폴더 장소 수를 아직 모른다). 지금은 빈 폴더 안내가 먼저 나와 불러오는 중에 폴더를 열면 "폴더가 비어 있어요"가 보이므로(6단계 전부터 같은 동작), 6-4에서 불러오는 중·실패면 `SavedPlaceList`의 안내가 먼저 나오게 고친다. 6-3 결정 기록의 "`<PlaceListRow>` 그리기가 시트와 `FolderDetailSection`에 두 번 있었다"는 원래 있던 문제가 아니라 6-2에서 children을 없애며 생긴 중복이고, 6-3에서 걷어냈다(6단계까지는 시트가 만든 목록 하나를 A·C가 같이 썼다)
