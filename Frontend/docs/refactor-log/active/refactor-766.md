---
branch: refactor/#766
base: 7a20c43f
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

브랜치는 보관함처럼 한 단계로 간다. 하위 이슈마다 최신 `refactor/#756`에서 따고 PR도 `refactor/#756`으로 올린다. `refactor/#768` 브랜치는 만들지 않는다.

- [ ] 0. 기준값 잡기 (이 파일)
- [x] 1. #766 폴더 패널 분리: `PlaceFolderPanel.tsx`의 6개 컴포넌트를 파일 하나에 하나씩 옮기고, 안 쓰는 `PlaceMarker.tsx`를 지운다. 로직은 그대로
- [ ] 2. #765 장소 결과 시트 정리: `FolderSelectSection`과 `folderAssignPlace`를 시트로 옮긴다(여는 컴포넌트가 갖는다). 안 쓰는 props 2개를 지운다. props 43 → 39
- [ ] 3. #764 지도 화면 분리: `renderMap` 본문 → 표시 컴포넌트 `MapView`, `renderMapPage` 본문 → `MapOverlay`. render 함수 구조는 뒤로 스와이프 미리보기 때문에 유지. 화면에 남는 공유 상태에 `// 기준 2` 주석
- 단계마다: `npm test -- map PlaceInfo placeDetailData usePlaceBookmark folder savedPlaceFolderIds` + `1-지도.md` 8절 수동 확인. 3단계는 `mapPageSwipe`와 실기기 뒤로 스와이프를 꼭 본다

## 비교 기준
- 기준 커밋: `7a20c43f` (`refactor/#756`, 지도 비포/애프터 문서까지)
- 렌더 수 시나리오: 지도 검색 입력(`mapSearchRenderCount`, `src/pages/map/` 전체가 범위). 3단계에서 렌더 수가 바뀌는지 본다
- 실기기 기준값 (고치기 전에 잰 값): 구조 정리가 목표라 지금은 재지 않았다. 3단계에서 비서가 측정을 권하면 그때 판단한다

| 항목 | 값 | 기기·방법 |
|---|---|---|

## 핵심 지표
```refactor-metrics
폴더 컴포넌트(파일 수 = 분리 정도) | export function \w*Folder\w*\( | src/pages/map
PlaceResultSheet props 수 | (?<=type PlaceResultSheetProps = \{[^}]*)\n  \w+\??: | src/pages/map/components/PlaceResultSheet.tsx
MapScreen 상태 수 | useState[<(] | src/pages/map/MapScreen.tsx
MapScreen 안의 네이티브 지도 JSX | <GoogleMapNativeComponent | src/pages/map/MapScreen.tsx
```

시작 값(7a20c43f): 폴더 컴포넌트 6개(1파일) · 시트 props 43 · MapScreen 상태 30 · MapScreen 안 네이티브 지도 JSX 1
목표: 폴더 컴포넌트 6개(6파일) · 시트 props 39 · MapScreen 상태 29(`folderAssignPlace`가 시트로) · 네이티브 지도 JSX 0(`MapView`로)

## 기준 2 후보 (12/11에 볼 것)

지도 작업 중 찾았지만 동작이 바뀌어 지금은 고치지 않는 상태 후보. 기준 2에서 이 목록부터 본다.

- **`FolderNameDialog` 저장 중 막기가 여는 쪽마다 다르다**: 다이얼로그는 "만들기"를 누를 때마다 `onSubmit`을 그대로 부르고, 저장 중인지는 모른다. MapScreen의 `handleSubmitFolderName`은 `isSubmittingFolderRef`로 두 번째 누름을 막지만, `FolderSelectSection`가 넘기는 `onSubmit`에는 이 검사가 없어 빠르게 두 번 누르면 만들기 요청이 두 번 나가 이름 중복(409) 안내가 뜰 수 있다(코드로만 확인, 실기기 재현 안 함). 보관함 `SavedPlacesLinkDialog`처럼 `isSubmitting`을 받아 저장 중에는 버튼을 끄는 식으로 다이얼로그가 막게 할지 본다

## 기준 3 후보 (12/15에 볼 것)

지도 작업 중 찾았지만 지금은 고치지 않는 공통 컴포넌트·이름·위치 후보. 기준 3에서 이 목록부터 본다.

- **"새 폴더 만들기" 행 2곳 + 행 틀 공통화**: `FolderList`(56 점선 상자, 목록 행 크기)와 `FolderSelectSection`(체크박스 크기 점선 상자)이 같은 모양을 따로 그리고 스타일(`createThumb`, `createText`)도 따로 있다. 폴더 행(`FolderListRow`)과는 행 틀(가로 배치·간격 14·여백 24/10)만 같고 안의 내용은 모두 달라, 지금은 `FolderList` 안에 둔다. 묶는다면 `variant`로 두 모양을 한 컴포넌트에 넣기보다 행 틀만 빼는 쪽을 먼저 본다
- **`FolderSelectSection` 위치**: 장소 상세(`PlaceDetailScreen`)도 쓰므로 `components/`로 옮길지
- **파일마다 복사한 스타일**: #766에서 파일을 나누며 복사한 공통 스타일(지도·장소 상세 lint 경고 128 → 138)
- **어색한 이름**: #766에서 `FolderSegmentHeader`만 바꿨고, 나머지 폴더 컴포넌트 이름은 기준 3에서 함께 정한다
  - `FolderNameDialog`: 이름이 애매하다. 이름과 색을 함께 받고(메뉴도 "이름·색상 변경") 새 폴더 만들기와 수정에 같이 쓰는데 이름에는 "이름"만 있다. 12/08에 후보(`FolderNameColorDialog`, `FolderFormDialog`, `FolderSettingsDialog`, `FolderCustomizeDialog`, `FolderInfoDialog` 등)를 봤지만 마음에 드는 게 없어 그대로 둔다. `FolderEditDialog`는 폴더에 장소를 넣고 빼는 것으로 읽혀서 뺐다
- **`FolderNameDialog` props `title`·`confirmLabel` → `mode` 하나로**: 두 값이 늘 함께 움직인다("새 폴더/만들기", "폴더 수정/변경"). 여는 쪽 두 곳(MapScreen, `FolderSelectSection`)이 같은 글자 쌍을 따로 고른다. `mode: 'create' | 'rename'`을 받아 다이얼로그 안에서 글자를 고르게 할지 본다. 글자가 다이얼로그 안에 고정되는 점도 함께 따진다
- **공통 입력칸(input)이 있으면 좋겠다**: `TextInput`을 쓰는 곳마다 입력칸 모양을 따로 그린다(`FolderNameDialog`, 보관함 `SavedPlacesLinkDialog`, 로그인 `AuthTextField`, 마이페이지 `ProfileEditScreen`·`AccountDeletionScreen`, `SearchBar`). `FolderNameDialog`는 회색 바탕, `SavedPlacesLinkDialog`는 흰 바탕 + 테두리처럼 모양도 다르다. 공통 입력칸 컴포넌트를 둘지 본다
- **`FolderMenuSheet`와 장소 상세 `PlaceDetailActionSheet` 이름·모양 맞추기**: 같은 역할(⋯·길게 누르기로 여는 행동 시트)인데 이름 방식이 다르고(Menu / Action), 장소 상세 쪽만 #757에서 디자인 토큰을 적용했다. 행동 버튼(아이콘 + 글자)도 비슷해 공통 액션 시트 후보로 본다

## 결정 기록
- 2026-12-08 · 작업 순서를 #766 → #765 → #764로 한다 · 바깥 끝의 작은 표시 컴포넌트부터 떼야 큰 `MapScreen`을 고칠 때 정리된 조각을 쓸 수 있다. 보관함도 작은 표시 컴포넌트부터 나눴다
- 2026-12-08 · `refactor/#768` 브랜치 없이 하위 이슈 브랜치를 `refactor/#756`에 바로 올린다 · 보관함과 같은 한 단계 구조라 리뷰·머지 방식이 같고, 중간 통합 브랜치를 한 번 더 머지할 필요가 없다. #768은 이슈로만 남긴다
- 2026-12-08 · `MapView`, `MapOverlay`는 Section이 아니라 표시 컴포넌트로 둔다 · 두 영역이 쓰는 상태(카메라, 검색, 카테고리, 지도 범위)를 시트도 함께 쓰므로 화면에 남는다
- 2026-12-08 · 숫자 신호·중복 상태는 이번에 고치지 않는다 · 컴포넌트 분리와 섞이면 무엇 때문에 깨졌는지 알기 어렵다. 기준 2에서 정한다
- 2026-12-08 · 계획 파일은 브랜치 이름을 따르므로, #765·#764 브랜치를 딸 때 이 파일을 `refactor-765.md` 등으로 이름만 옮기고 `branch:`를 바꾼다. `base:`는 `7a20c43f` 그대로 둔다 · 지도 리팩토링 전체의 맥락을 한 파일로 잇고, 효과를 처음부터 누적으로 보기 위해서(`7a20c43f`는 이후 `refactor/#756`의 조상이라 계속 비교할 수 있다)
- 2026-12-08 · #766은 원래 계획대로 파일만 나누고 구조는 바꾸지 않는다. 이름은 `FolderSegmentHeader`만 예외로 바꾸고 나머지는 기준 3(12/15)에서 함께 정한다 · 코드를 읽으며 어색한 이름(`PlaceFolderPanel` 등)과 공통 후보를 찾았다
- 2026-12-08 · `FolderSegmentHeader` → `BottomSheetViewToggle`(타입 `SheetMode` → `BottomSheetView`, 상태 `sheetMode` → `sheetView`, props `mode`·`onChangeMode` → `view`·`onChangeView`). 분석 이벤트 `sheet_mode`는 그대로 · 폴더 전용이 아니라 시트의 장소/폴더 보기를 바꾸는 탭인데 이름이 폴더·만든 방식(Segment)·놓인 자리(Header)를 가리켰다. 보관함 `SavedPlacesViewToggle`(`SavedLibraryView`, `libraryView`, `view`·`onChangeView`)과 같은 방식으로 짓되, 화면에 보이는 대로 "바텀시트의 보기를 바꾸는 토글"로 불렀다. 상태는 MapScreen 안에서만 쓰여 짧게 `sheetView`. 이벤트 이름은 쌓인 분석 데이터와 끊기지 않게 두었다
- 2026-12-08 · 여러 파일이 쓰는 타입은 대표 파일에서 export(`FolderListItem`→`FolderList.tsx`, `BottomSheetView`→`BottomSheetViewToggle.tsx`), 함께 쓰던 스타일은 파일마다 복사, import는 파일마다 직접 · 보관함과 같은 방식. 스타일 복사로 기존 디자인 토큰 경고가 복사본만큼 늘었다(지도·장소 상세 lint 경고 128 → 138). 공통 스타일은 기준 3
- 2026-12-08 · `FolderThumbnail`은 자기 파일 없이 `FolderList.tsx` 안에 둔다 (→ 아래 `FolderListRow` 결정으로 `FolderListRow.tsx` 안으로 옮김) · 기준 1 "한 곳에서만 쓰는 짧은 JSX"(11줄, `FolderList`만 씀)
- 2026-12-08 · `FolderList`의 폴더 행을 표시 컴포넌트로 뗄지는 파일 나누기 뒤에 따로 본다 · 지도 안에서만 쓰는 23줄이라 기준 1의 경계에 걸쳐 있고, 파일 이동과 섞지 않기 위해 (→ 아래에서 결정)
- 2026-12-08 · 폴더 행을 표시 컴포넌트 `FolderListRow`로 뗀다. `FolderThumbnail`은 행만 쓰므로 `FolderListRow.tsx` 안으로 옮기고, 색 점이 지워진 뒤 남은 빈 감싸기(`rowNameLine` View·스타일)를 지운다 · 기준 1-4 "같은 모양이 반복된다"(폴더 수만큼 반복). props는 그릴 값(`name`·`color`·`count`)과 콜백(`onPress`·`onLongPress`)만 받아 표시 컴포넌트다. `PlaceListRow`와 같은 방식. 화면 읽기 라벨·누르기·길게 누르기·글자·빈 목록 안내 출력이 바꾸기 전과 같음을 확인했다
- 2026-12-08 · (열린 질문) 폴더 관리 상태(`folderDialog`, `folderActionId`와 핸들러)를 `MapScreen`에서 폴더 Section으로 옮길지 · 폴더 영역만 쓰는 상태라 Section 근거가 있지만, `FolderList`가 뒤로 스와이프 미리보기로 두 번 그려지고 수정·삭제 시트를 `FolderDetailHeader`의 ⋯에서도 열어서 경계를 정해야 한다. 상태 위치라 기준 2와 겹친다
- 2026-12-08 · "새 폴더 만들기" 행은 `FolderListRow`로 합치지 않고 `FolderList` 안에 둔다. 공통화는 "기준 3 후보"에 적는다 · 폴더 행과 같은 건 행 틀뿐이고 왼쪽 상자·글자·`>`·길게 누르기·라벨이 모두 달라, 합치면 props가 전부 선택값이 되고 `variant` 분기가 생긴다. 한 번만 나오는 10줄이라 기준 1 "한 곳에서만 쓰는 짧은 JSX"
- 2026-12-08 · `FolderNameDialog`의 `title`·`confirmLabel` props를 `mode` 하나로 줄이는 것은 #766에서 하지 않고 기준 3 후보로 둔다 · 바꿔 봤지만 되돌렸다. 화면 글자는 그대로라 위험은 적지만 props 모양이 바뀌는 정리라, #766을 "파일 나누기 + 이름 하나 + 폴더 행 하나"로 두기 위해
- 2026-12-08 · `PlaceFolderAssignPicker`의 폴더 체크 한 줄을 표시 컴포넌트 `FolderCheckRow`로 뗀다. 머리(취소·폴더 선택·저장), 안내 문장, 새 폴더 만들기 줄은 한 번만 나오는 짧은 JSX라 두고, 시트의 상태(`selected`, `isCreating`)도 그대로 둔다 · 기준 1-4 "같은 모양이 반복된다"(폴더 수만큼). `FolderListRow`와 같은 이유·방식. props는 그릴 값(`name`·`color`·`count`·`checked`)과 `onPress`뿐. 이름은 화면에 보이는 대로 "체크하는 폴더 줄". 체크 상태·글자·색 점·스타일·누르기·저장 결과가 바꾸기 전과 같음을 확인했다. 스타일 복사로 lint 경고 29 → 32 (→ 아래 이름 결정으로 `FolderSelectRow`)
- 2026-12-08 · `PlaceFolderAssignPicker`를 기준 1의 Section으로 보고 `FolderSelectSection`으로, 안의 한 줄 `FolderCheckRow`를 `FolderSelectRow`로 바꾼다. 위치(`pages/map/components/`)는 그대로 두고 옮길지는 기준 3 · 열리면 화면을 덮는 한 영역이고, 그 영역만 쓰는 상태(`selected`, `isCreating`)와 effect(열릴 때 체크 맞추기)가 있으며 그 안에서 `FolderNameDialog`도 연다. 처음엔 "자기 UI 상태"로 보고 표시 컴포넌트라 했지만 그 예외는 입력 중인 값 정도라 범위가 넓다. 이름은 시트 제목 "폴더 선택" 그대로이고, 한 줄은 `FolderList`/`FolderListRow`처럼 부모 이름 + `Row`. 위치를 옮길 때 import를 한 번 더 고치게 되지만 고칠 곳이 적어 지금 바꾼다. 출력이 바꾸기 전과 같음을 확인했다
- 2026-12-08 · `FolderActionSheet` → `FolderMenuSheet`. 색 점 스타일 `assignDot` → `colorDot`. 역할은 표시 컴포넌트 그대로, 분석 이벤트 이름(`folder_action_sheet`, `action_sheet_edit` 등)은 그대로 · 상태가 없고 effect는 분석 이벤트뿐이라 Section이 아니다(열림 상태 `folderActionId`는 여는 곳이 FolderList·FolderDetailHeader 둘이라 MapScreen에 남는다). 이름은 ⋯ 메뉴·행동 메뉴로 누구나 읽히고, Edit처럼 장소를 넣고 빼는 것으로 읽힐 데가 없다. `PlaceDetailActionSheet`와 짝 맞추기는 기준 3. `assignDot`은 폴더 선택 시트에서 복사해 온 이름이라 이 파일에 맞게 바꿨다. 출력이 바꾸기 전과 같음을 확인했다
