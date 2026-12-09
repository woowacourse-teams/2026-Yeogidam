---
prs: 772
branch: refactor/#766
base: 7a20c43f
head: b9ceb13d
measured: b9ceb13d
date: 2026-12-09
---

# 지도 폴더 패널을 파일별로 나누고, 폴더 상태를 MapScreen에서 폴더 Section으로 옮겼다 (#766)

> 지도 화면 구조 개선(#768)의 첫 하위 작업이다. 순서는 #766 폴더 → #765 시트 → #764 화면이다. PR은 중간 브랜치 `refactor/#768`로 올렸다.

## 문제

- 폴더 컴포넌트 6개(`FolderSegmentHeader`·`FolderList`·`FolderDetailHeader`·`FolderActionSheet`·`FolderNameDialog`·`PlaceFolderAssignPicker`)가 `PlaceFolderPanel.tsx`(862줄) 한 파일에 있었다. 폴더 행 모양 하나를 고치려 해도 862줄을 열어야 했다.
- 폴더를 만들고, 고치고, 지우는 상태와 처리가 `MapScreen`에 있었다. 상태는 `folderDialog`·`folderActionId`·`isSubmittingFolderRef`이고, 처리는 `handleCreateFolder`·`handleSubmitFolderName`·`confirmDeleteFolder`·`showFolderActions`다. 폴더 컴포넌트는 그리기만 해서, 누를 때마다 `MapScreen`까지 올라갔다가 다시 내려왔다.
  - 예: 폴더를 길게 눌러 이름을 바꾸면 이렇게 지나갔다.
    1. `FolderList`
    2. `MapScreen`: 메뉴를 연 폴더를 저장한다.
    3. `FolderActionSheet`
    4. `MapScreen`: 수정 창을 연다.
    5. `FolderNameDialog`
    6. `MapScreen`: 저장을 요청한다.
- 그래서 `MapScreen`이 지도와 시트뿐 아니라 폴더 화면의 동작까지 알아야 했다. 리팩토링 기준 1(2026-12-08 합의)의 목표는 "상태를 쓰는 곳 가까이"인데, 거기서 멀었다.

## 선택지와 결정

**폴더 작업을 어디까지 할까**

| 선택지 | 장점 | 단점 |
|---|---|---|
| 파일만 나누고 `MapScreen`은 그대로 둔다 (처음 계획) | 바뀌는 것이 적어 리뷰가 쉽다 | `MapScreen`이 폴더 상태를 계속 갖는다. 기준 1의 목표에 닿지 않는다 |
| **폴더 Section까지 만들어 상태를 옮긴다 (고름)** | 폴더 영역만 쓰는 상태가 그 영역 안으로 들어간다. 지금 시트 칸에 그대로 끼워져서 #765 없이도 끝난다 | 바뀌는 파일과 줄이 많아진다 |

결정: 목표 구조(시트 = 틀 + 페이지 A/B/C/D)를 먼저 그렸다. 그다음 거꾸로 이슈별 일을 나눴고, #766에서는 Section 4개까지 만들었다.

| Section | 맡는 일 | 갖는 상태 |
|---|---|---|
| `FolderListSection` (옛 `FolderList`) | 폴더 목록, 새 폴더 만들기, 길게 눌러 폴더 메뉴 열기 | `isCreateDialogOpen` · `isSubmittingRef` · 🤝 `menuFolderId` |
| `FolderDetailSection` (새로) | 열린 폴더의 상단, ⋯로 폴더 메뉴 열기 | 🤝 `isMenuOpen` |
| `FolderMenuSection` (옛 `FolderActionSheet` + `MapScreen`의 수정·삭제 처리) | 메뉴 시트, 이름·색 수정, 삭제 확인과 요청 | `renamingFolderId` · `isSubmittingRef` |
| `FolderSelectSection` (옛 `PlaceFolderAssignPicker`) | 장소를 폴더에 넣기 | `selected` · `isCreating` |

**폴더별 개수를 누가 셀까**

| 선택지 | 장점 | 단점 |
|---|---|---|
| **`MapScreen`이 세어 숫자만 넘긴다 (고름)** | 핀·목록과 같은 데이터로 세서 숫자가 맞는다. 넘기는 값이 작다 | `MapScreen`에 계산 값 하나가 남는다 |
| 저장 장소 전체를 Section에 넘긴다 | Section이 직접 센다 | 개수 하나 때문에 큰 목록을 넘긴다 |
| Section이 서버에서 따로 불러온다 | `MapScreen`과 끊긴다 | 요청이 하나 늘고, 숫자가 핀·목록과 어긋날 수 있다 |

결정: `MapScreen`이 좌표 있는 저장 장소로 센 `placeCountByFolderId`만 넘긴다.
- 저장 장소는 지도(핀·카메라)와 시트(목록·검색·빈 목록 안내)가 함께 쓴다. 그래서 둘의 공통 부모인 `MapScreen`에 있다.
- 개수도 같은 데이터로 세야 핀·목록과 숫자가 맞는다.
- 저장 장소를 여러 곳이 함께 보는 저장소는 새 store다. 보관함과 같이 쓰는 코드라 포도와 정해야 해서 기준 2 후보로 넘겼다.

**폴더 이름·색과 수정 함수를 어떻게 받을까**

결정: Section이 `usePlaceFolders()`로 직접 읽는다.
- 이미 있는 공유 저장소라 새 store가 아니다.
- `MapScreen`이 넘기면 아래로 지나가기만 하는 props가 된다(기준 1-5).

문제가 하나 있었다. Section은 폴더 탭을 열거나 폴더를 열고 닫을 때마다 새로 붙는다. 그래서 붙을 때마다 서버에서 폴더 목록을 다시 받게 된다.
- 해결: 훅에 `{ refresh: false }`(받아 둔 목록만 읽기) 옵션을 더했다.
- 기본값은 그대로라 기존 호출(지도·장소 상세·보관함)은 바뀌지 않는다. 서버 요청 수도 전과 같다.

**폴더 메뉴 시트를 따로 둘까**

결정: 시트 모양(`FolderMenuSheet`)과 처리(`FolderMenuSection`)를 처음엔 나눴다가 합쳤다.
- 시트를 쓰는 곳이 이 Section 하나뿐이다.
- `FolderSelectSection`도 자기 시트를 직접 그린다.

**공통 부모에 둔 상태 표시 (🤝)**

결정: 둘 이상의 컴포넌트가 같이 써서 부모에 둔 상태에는 `// 🤝 같이 쓰는 컴포넌트(무엇에 쓰나) — 왜 여기 두나` 주석을 단다. 이유에는 "부모라서"가 아니라 왜 그 부모까지 올라가야 했는지를 쓴다.

| 상태 | 둔 곳 | 이유 |
|---|---|---|
| `menuFolderId` | `FolderListSection` | 메뉴는 행마다 뜨지 않고 목록 전체에 하나만 뜬다. 어느 행이 눌렸는지와 메뉴를 함께 아는 곳은 행들과 메뉴를 같이 그리는 이 Section뿐이다 |
| `isMenuOpen` | `FolderDetailSection` | ⋯ 버튼은 `FolderDetailHeader` 안에 있지만 메뉴는 그 밖에 형제로 뜬다. 둘을 함께 그리는 가장 가까운 공통 부모다 |
| `placeCountByFolderId` | `MapScreen` | 위 "폴더별 개수를 누가 셀까"와 같다 |

**이름**

- `FolderSegmentHeader` → `BottomSheetViewToggle`. 폴더 전용이 아니라 시트의 장소/폴더 보기를 바꾸는 토글이다. 보관함 `SavedPlacesViewToggle`과 같은 방식으로 지었다. 분석 이벤트 이름 `sheet_mode`는 쌓인 데이터와 끊기지 않게 그대로 뒀다.
- 나머지 어색한 이름(`FolderNameDialog` 등)은 기준 3(12/15)에서 함께 정한다.

## 결과

### 핵심 지표

| 지표 | 이전 (`7a20c43f`) | 이후 (`b9ceb13d`) |
|---|---:|---:|
| 폴더 컴포넌트(`export function \w*Folder\w*\(` · `src/pages/map`) | 6개 (1파일) | 8개 (8파일) |
| `MapScreen` 상태 수(`useState[<(]` · `MapScreen.tsx`) | 30 | 28 |
| `PlaceResultSheet` props 수 | 43 | 43 |
| `MapScreen` 안의 네이티브 지도 JSX | 1 | 1 |

- **폴더 컴포넌트:** 한 파일에 몰려 있던 폴더 컴포넌트가 파일마다 하나씩 됐다. 수가 늘어난 것은 폴더 수만큼 반복되는 한 줄을 표시 컴포넌트(`FolderListRow`·`FolderSelectRow`)로 떼고, `FolderDetailSection`을 새로 만들었기 때문이다.
- **`MapScreen` 상태 수:** `folderDialog`·`folderActionId`가 폴더 Section으로 빠졌다. 계획한 #766 목표치(28)다.
- **시트 props · 네이티브 지도 JSX:** 이번 범위가 아니다. 각각 #765, #764에서 바꾼다.

### 렌더 수

- 지도 검색 4번 입력: React 커밋 4, 결과 시트 렌더 1, 지도 렌더 1. 이후 코드에서 테스트가 통과했다.
- 이전 코드(`7a20c43f`)에서는 같은 테스트를 실행할 수 없어 나란히 비교하지 못했다. 테스트가 이번에 생긴 파일(`FolderDetailHeader`·`FolderListSection`)을 mock하기 때문이다. 작업 트리 기준 `report`는 "변화 없음(회귀 없음)"이라고 판단했다.
- `savedBoxRenderCount`는 실패했지만 이번 작업 때문이 아니다. 테스트가 `src/pages/saved-places/…`를 import하는데 그 경로가 이 브랜치에 없고, `refactor/#768`에서도 똑같이 실패한다.

### 실기기 측정

기능은 iOS 실기기에서 확인했다.
- 새 폴더 만들기
- 목록을 길게 눌러 수정·삭제
- 상세 ⋯로 수정·삭제(지우면 폴더가 닫힌다)
- 뒤로 스와이프, 시트 끌기
- 메뉴 바깥 누르기·뒤로가기로 닫기

성능 수치는 재지 않았다. 구조 정리가 목표라서다.

> TODO(작성자): 실기기 측정 고려 — 지도 검색 입력: 지도 탭 검색창에 "카페"를 입력하고 키 입력 1회당 커밋 시간·렌더된 컴포넌트 수(React DevTools Profiler), 입력 → 화면 반영 지연. 렌더 수 테스트에서 바뀐 값이 없어 이번 작업의 대표 사례는 아니다.

### 코드 구조

| 지표 | 이전 | 이후 | 변화 |
|---|---:|---:|---:|
| `MapScreen.tsx` LOC (빈 줄 제외) | 1337 | 1218 | −119 |
| 300줄 이상 파일 | 14 | 13 | −1 |
| 파일당 평균 LOC | 180 | 174 | −6 |
| 앱 소스 파일 수 | 160 | 167 | +7 |
| 앱 코드 LOC (빈 줄 제외) | 28868 | 29057 | +189 |

- `PlaceFolderPanel.tsx`가 300줄 이상 파일 목록에서 빠졌다.
- `MapScreen`에서는 폴더 다이얼로그·메뉴의 상태와 처리, 그리고 그것을 그리는 JSX가 빠졌다.
- 전체 LOC는 189줄 늘었다. 파일을 나누며 import와 스타일을 파일마다 복사했기 때문이다. 스타일 복사로 디자인 토큰 lint 경고도 복사본만큼 늘었다(지도·장소 상세 128 → 138, 계획 파일 결정 기록).

## 변경 파급

- 리팩토링 직전 기준선: `src/pages/map`을 건드린 fe-dev 기능·버그 PR 30개.
  - PR당 수정한 앱 코드 파일: 평균 8.9개, 중앙값 7개.
  - 화면 2곳 이상을 함께 고친 PR: 67%.
- 이후 값은 PR 머지 후 측정한다.

## 흐름

| 커밋 | LOC | 300줄+ | 무엇 |
|---|---:|---:|---|
| `7a20c43f` | 28868 | 14 | 기준 |
| `a179e12c` | 28896 | 13 | `PlaceFolderPanel`을 파일마다 나누고 `PlaceMarker` 삭제. 300줄 이상 파일이 하나 줄었다 |
| `407b2f75` | 29007 | 13 | 폴더 메뉴의 수정·삭제를 `FolderMenuSection`으로 |
| `b0b552e5` | 29049 | 13 | `FolderListSection`: 새 폴더 만들기·폴더 메뉴를 안으로 |
| `ba0cb042` | 29023 | 13 | `FolderMenuSheet`를 `FolderMenuSection`에 합쳤다(−26) |
| `12267606` | 29047 | 13 | `FolderDetailSection`: 폴더 상단과 ⋯ 메뉴 |
| `b9ceb13d` | 29057 | 13 | 🤝 주석, 정렬 되돌리기 |

## 남은 일과 트레이드오프

- **#765:** 바텀시트(`PlaceResultSheet`)는 바꾸지 않았다. `MapScreen`이 만든 폴더 화면을 시트가 칸 props 5개로 받는 구조는 그대로이고, #765에서 시트를 "틀 + 페이지"로 다시 짠다.
- **#765:** `MapScreen`에 폴더 값 `folderAssignPlace`(상태)·`folderListItems`(계산 값)가 남았다. 폴더 선택을 여는 버튼이 시트(장소 상세) 안에 있어서 #765에서 옮긴다.
- **기준 3:** 공통 스타일 복사로 LOC와 lint 경고가 늘었다. 공통화와 남은 이름은 기준 3에서 본다.
- **기준 2:** `FolderSelectSection`의 새 폴더 만들기에는 두 번 저장 막기가 없다(이번 PR 전부터). 기준 2 후보로 적었다.
- **기준 2:** 저장 장소를 다섯 곳이 각자 불러온다. 공유 저장소가 생기면 `placeCountByFolderId` prop을 뺀다.
- **포도와 정할 것:** 보관함과 같이 쓰는 `usePlaceFolders`에 옵션을 더했고, `PlaceDetailScreen`의 import 이름이 바뀌었다(`PlaceFolderAssignPicker` → `FolderSelectSection`). 장소 상세를 작업 중인 포도에게 알려야 한다.

## 한 줄 요약 (이력서용)

862줄 한 파일의 지도 폴더 컴포넌트를 파일 8개와 기준에 맞춘 Section 4개로 나눠, 폴더를 만들고 고치고 지우는 상태와 처리를 화면 컴포넌트(`MapScreen`)에서 그 상태를 쓰는 폴더 영역 안으로 옮겼다.
