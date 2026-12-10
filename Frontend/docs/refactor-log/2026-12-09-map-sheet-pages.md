---
prs: 775
branch: refactor/#765
base: fd50de53
head: 3f0abf15
measured: 3f0abf15
date: 2026-12-09
---

# 지도 시트가 보여 줄 페이지를 직접 고르고, 페이지 내용은 각 Section과 표시 컴포넌트가 그리게 바꿨다 (#765, PR #775)

> 지도 화면 구조 개선(#768)의 두 번째 작업이다. #766 폴더 다음이고, 이 뒤에 #764 화면 작업이 이어진다. PR은 중간 브랜치 `refactor/#768`로 올린다. 그림은 OpenPencil `design_system` Map 페이지의 「#765 PR · 지도 시트 정리 (그림 위주)」에 있다.

## 문제

지도 바텀시트 `PlaceResultSheet.tsx`(1,596줄)는 props가 43개였다. 가장 불편했던 건 폴더 화면을 받는 방식이다.

- `MapScreen`이 폴더 화면 조각을 JSX로 직접 만들어 시트에 props 5개(`folderHeader`, `folderContent`, `backFolderHeader`, `backFolderContent`, `emptyContent`)로 넘겼다. 시트는 받은 JSX를 정해진 자리에 끼워 넣기만 했다.
- 그래서 폴더 상세 페이지(C) 하나를 그리는 코드가 세 군데에 나뉘어 있었다. 위쪽 헤더는 `MapScreen`의 `folderHeader`, 장소 목록은 시트, "폴더가 비어 있어요" 안내는 `MapScreen`의 `emptyContent`였다. `FolderDetailSection`이 있어도 폴더 상세 페이지 전체를 맡길 수 없었다.
- 뒤로 스와이프할 때 아래 페이지를 미리 보여 주느라 같은 JSX를 `back…` 이름으로 한 번 더 받았다.

그 밖에도 이런 문제가 있었다.

- 폴더 선택 시트를 여는 버튼은 시트의 장소 상세 안에 있는데, 열림 상태(`folderAssignPlace`)와 폴더 목록(`folderListItems`), 저장, 이벤트 처리는 `MapScreen`에 있었다. 장소 상세 화면도 같은 일을 따로 했다.
- 목록이 비었을 때 어떤 안내를 보여 줄지 정하는 값 4개(`emptyState`, `isSavedPlacesLoading`, `savedPlacesLoadFailed`, `isVisibleAreaUpdating`)가 따로따로 들어왔다. 아무도 넘기지 않는 props 2개(`openPlaceId`, `onVisibleHeightChange`)도 남아 있었다.
- 시트 안에서도 같은 코드가 두 번씩 있었다. 목록 시트(`renderListSheet`)와 장소 상세 시트(`renderDetailSheet`)가 시트 카드와 손잡이를 따로 그렸고, 시트 높이와 접힘·중간 위치를 보이는 시트용(`sheetHeight` 등)과 장소 상세 밑에 깔린 목록 시트용(`listHeight` 등)으로 거의 같은 식을 두 번 계산했다.

## 선택지와 결정

시트가 보여 주는 페이지는 네 가지다. A 장소 탭, B 폴더 탭, C 폴더 상세, D 장소 상세.

**페이지를 누가 고를까**

| 선택지 | 장점 | 단점 |
|---|---|---|
| `MapScreen`이 A·B·C를 골라 시트에 넘긴다 | 시트가 폴더를 몰라도 된다 | D는 이미 시트가 고르니 고르는 곳이 둘로 나뉜다 |
| **시트가 탭과 연 폴더 값을 받아 A~D를 고른다 (선택)** | 고르는 곳이 한 곳이다. JSX props 5개가 값으로 바뀐다 | 시트가 폴더 Section에 건네주기만 하는 값(`onOpenFolder` 등)이 생긴다 |

결정: 탭(`sheetView`)과 연 폴더(`openedFolder`)는 지도 핀을 거를 때도 쓰는 값이라 공통 부모인 `MapScreen`에 두고(🤝), 그 값으로 페이지를 고르는 일만 시트가 한다.

**세 목록(장소 탭, 폴더 탭, 폴더 상세)에 시트 상태를 어떻게 줄까**

세 목록 모두 시트 상태를 알아야 한다. 시트 높이에 따른 스크롤과 여백, 접혔을 때 끌기, 뒤로 스와이프 미리보기, 스크롤 위치 기억이다.

| 선택지 | 장점 | 단점 |
|---|---|---|
| 상태를 객체 하나로 묶어 props로 | 단순하다 | Section이 받아서 아래로 넘기기만 해 기준 1-5에 걸린다 |
| Context | props가 필요 없다 | 지도 안이라도 새 Context는 팀과 얘기한 뒤 정하기로 했다 |
| **시트가 만든 `renderList` 함수를 건넨다 (선택)** | Section이 직접 불러 쓰니 넘기기만 하는 props가 아니다. 이미 쓰는 `renderMap`, `renderPage`와 같은 방식이다 | 함수를 넘기는 방식이 하나 더 늘어난다 |

결정: 목록 틀은 표시 컴포넌트 `BottomSheetList`로 빼고, 시트가 상태를 채운 `renderList`를 건넨다. 장소 목록과 빈 안내는 표시 컴포넌트 `SavedPlaceList`로 빼서 장소 탭(A)과 폴더 상세(C)가 함께 쓴다.

**빈 목록 안내를 누가 정할까**

결정: 둘로 나눈다.
- 폴더가 비었는지(`folder.count === 0`)는 `FolderDetailSection`이 본다. 폴더 화면에 속한 일이기 때문이다.
- 보여 줄 장소가 0개인 이유(지도 영역 확인 중, 불러오는 중, 실패, 검색 결과 없음, 카테고리 결과 없음, 저장한 장소 없음, 지도 영역 밖)는 함수 `getPlaceResultEmptyState`가 정하고 `SavedPlaceList`가 그린다. 판단에 쓰는 값은 지도도 같이 써서 `MapScreen`에 있고, `MapScreen`은 결과 `emptyState` 하나만 넘긴다.
- "폴더가 비었음"을 `emptyState`의 한 종류로 넣는 방법도 봤다. 그러면 빈 폴더 안내가 다시 목록 안으로 들어가 끌 때 튕겨서 뺐다.

**폴더 선택 시트를 누가 열까**

결정: 여는 버튼이 있는 시트가 연다(기준 1-3). `FolderSelectSection`은 장소(`place`)와 화면 이름(`screenName`)만 받고, 폴더 목록·저장·새 폴더·이벤트는 직접 처리한다. 장소 상세 화면도 같은 Section을 쓴다.
- 폴더 개수는 두 화면 모두 "폴더에 담긴 장소 수"(`savedPlaceIds.length`)로 센다. 전에는 지도는 좌표가 있는 장소만, 장소 상세는 전부를 세어서 같은 시트인데 화면마다 숫자가 다를 수 있었다. 지도의 폴더 목록과 폴더 상세 개수도 같은 기준으로 맞췄고(7-2), 그래서 `placeCountByFolderId`가 없어졌다.
- 이벤트 이름은 그대로 두고 받은 `screenName`으로 보낸다. 이제 지도에서도 `folder_picker` 노출과 `folder_create`가 쌓인다.

**이름**

결정: `PlaceResultSheet` → `MapSheetStackSection`, `BottomSheetPage` → `MapPageState`.
- 이 컴포넌트는 이제 장소 결과만 보여 주지 않는다. 지도 위에 시트 페이지(검색창 포함)를 쌓고(Stack), 시트를 위아래로 끄는(Sheet) 일을 한다. 이름이 하는 일을 따르게 했다(사용자 결정).
- 처음부터 `MapPageStackSection`으로 짓는 방법도 봤다. 하지만 지금 코드의 절반이 시트 끌기라 하는 일이 그대로 드러나는 쪽을 골랐다.
- 나중에 시트 끌기가 페이지마다 따로 있는 `BottomSheet` Section으로 내려가면, 이름에서 Sheet를 빼 `MapPageStackSection`으로 바꾼다.

**시트 안 중복 걷어내기 (훅 없이)**

결정: 지금 기준(Screen, Section, 표시 컴포넌트, 일반 함수) 안에서만 한다.
- 시트 카드와 손잡이는 표시 컴포넌트 `BottomSheetFrame`으로 뺐다. 시트를 그리는 함수 4개(틀 2개, 내용 2개)는 `renderListPage`, `renderDetailPage` 2개로 합쳤다.
- 높이 계산은 일반 함수 `getSheetLayout()`으로 빼서 목록용과 장소 상세용으로 두 번 부른다. 페이지마다 넘기는 위치 정보는 `toPageState()`로 만든다.
- 시트 끌기(약 450줄)와 뒤로가기(약 300줄)를 훅으로 빼는 방법은 기준 1에 훅 이야기가 없어서 팀과 정한다("기준 1 다시 볼 것").

## 결과

### 핵심 지표

| 지표 | 이전 (`fd50de53`) | 이후 (`3f0abf15`) |
|---|---:|---:|
| 시트 props 수 (`(?<=type \w*Sheet(Stack\w*)?Props = \{[^}]*)\n  \w+\??:` · `src/pages/map/components`) | 43 | 36 |
| `MapScreen` 상태 수 (`useState[<(]` · `MapScreen.tsx`) | 28 | 27 |
| 폴더 컴포넌트 (`export function \w*Folder\w*\(` · `src/pages/map`) | 8개 (8파일) | 8개 (8파일) |
| `MapScreen` 안의 네이티브 지도 JSX | 1 | 1 |

- **시트 props 43 → 36:** 폴더 JSX 5개, 빈 안내 값 3개, 폴더 선택 2개, 안 쓰는 2개가 빠지고, 페이지를 고를 값 5개(`sheetView`, `onChangeSheetView`, `openedFolder`, `onOpenedFolderDeleted`, `onOpenFolder`)가 들어왔다. 중간에 45개까지 늘었다가(5단계) 줄었다.
- **`MapScreen` 상태 28 → 27:** `folderAssignPlace`가 시트로 갔다. 계획한 #765 목표치다.
- **폴더 컴포넌트, 네이티브 지도 JSX:** 이번 범위가 아니다. 네이티브 지도 JSX는 #764에서 바꾼다.

### 렌더 수

- 지도 검색창에 4번 입력했을 때 React 커밋 4번, 시트 렌더 1번, 지도 렌더 1번이다. 이후 코드에서 테스트가 통과했다.
- 이전 코드에서는 시트 이름과 경로가 바뀌어 같은 테스트를 돌릴 수 없어서 나란히 비교하지 못했다. 단계마다 돌린 `report`는 모두 "변화 없음(회귀 없음)"이었다.
- `savedBoxRenderCount`는 실패하지만 이번 작업 때문이 아니다. 없는 경로(`src/pages/saved-places/…`)를 import하고 있어서 기준 커밋에서도 똑같이 실패한다.

### 실기기 측정

- 6단계(빈 폴더 안내를 목록 밖으로)는 iOS 실기기에서 안내를 끌어도 튕기지 않는 것을 확인했다.
- 8-3~8-5단계와 색 토큰 뒤에 iOS 실기기에서 시트 세 높이로 끌기·손잡이 누르기, 장소 상세·폴더 상세에서 뒤로 스와이프, 끝까지 올린 장소 상세에서 뒤로가기, 폴더 선택 시트(지도·장소 상세), 시트 바탕색을 확인했다.
- 확인하다 찾은 기존 문제: 폴더 목록을 끝까지 올린 채 폴더를 열고 뒤로 스와이프하면, 돌아온 폴더 목록이 위쪽에서 나타났다가 중간 높이로 떨어진다. fe-dev에서도 같고(화면의 약 13%) 이번 PR 뒤에는 약 4%로 작아졌지만, 고친 게 아니라 타이밍이 바뀐 결과로 보여 따로 다룬다.

> TODO(작성자): 실기기 측정 고려 — 지도 검색 입력: 지도 탭 검색창에 "카페"를 입력하고, 키 입력 한 번마다 커밋 시간과 렌더된 컴포넌트 수를 React DevTools Profiler로 잰다. 렌더 수 테스트에서 바뀐 값이 없어 이번 작업의 대표 사례는 아니다.

### 코드 구조

| 지표 | 이전 | 이후 | 변화 |
|---|---:|---:|---:|
| 시트 파일 LOC (빈 줄 제외) | 1,534 (`PlaceResultSheet.tsx`) | 1,306 (`MapSheetStackSection.tsx`) | −228 |
| `MapScreen.tsx` LOC (빈 줄 제외) | 1,218 | 1,085 | −133 |
| 앱 소스 파일 수 | 167 | 170 | +3 |
| 앱 코드 LOC (빈 줄 제외) | 29,057 | 29,194 | +137 |
| 파일당 평균 LOC | 174 | 172 | −2 |
| 테스트 케이스 | 470 | 483 | +13 |

- 새 파일 3개: `BottomSheetList`(세 목록이 함께 쓰는 틀), `SavedPlaceList`(장소 목록과 빈 안내), `BottomSheetFrame`(시트 카드와 손잡이).
- 전체 LOC는 137줄 늘었다. 파일을 나누면서 import, 스타일, 타입이 늘었다. 8-5단계(높이 계산 함수)는 함수 선언과 설명 주석만큼 15줄 늘었는데, 이 단계는 줄 수보다 같은 계산이 한 곳에만 있게 된 게 효과다.
- 늘어난 테스트 13개는 빈 안내 규칙(`mapPlaceResultEmptyState.test.ts`, 8가지)과 빈 폴더 안내(`folderDetailSection.test.tsx`) 등이다.

## 변경 파급

- 리팩토링 직전 기준: `src/pages/map`을 건드린 fe-dev 기능·버그 PR 30개.
  - PR 하나가 고친 앱 코드 파일: 평균 8.9개, 중앙값 7개.
  - 화면 두 곳 이상을 함께 고친 PR: 67%.
- 이후 값은 PR 머지 뒤에 잰다.

## 흐름

| 커밋 | LOC | 무엇 |
|---|---:|---|
| `fd50de53` | 29057 | 기준 (#766 끝) |
| `baf3ead4` | 29089 | 5: 시트가 탭과 연 폴더로 페이지를 고른다. 폴더 JSX props 4개 → 값 6개 (props 43 → 45) |
| `dc91bb57` | 29077 | 6: 빈 폴더 안내를 `FolderDetailSection`으로 (45 → 44) |
| `ca750579` | 29229 | 6-2: 세 목록이 함께 쓰는 틀 `BottomSheetList` |
| `ae361015` | 29229 | 8-2: `PlaceResultSheet` → `BottomSheet` |
| `4bf5d098` | 29251 | 6-3: 장소 목록 `SavedPlaceList` |
| `e0807f27` | 29277 | 6-4: 빈 안내 값을 `emptyState` 하나로 (44 → 41) |
| `6e948524` | 29219 | 7: 폴더 선택 시트가 장소만 받고 나머지를 직접 처리 (41 → 39) |
| `a8b4d2e5` | 29198 | 7-2: 폴더 개수를 담긴 장소 수로 세고 `placeCountByFolderId` 없앰 (39 → 38) |
| `86bba4e5` | 29170 | 8: 안 쓰는 props 2개 삭제 (38 → 36) |
| `881655bf` | 29173 | 8-3: `BottomSheet` → `MapSheetStackSection` |
| `75c55b25` | 29179 | 8-4: `BottomSheetFrame`, 시트 그리는 함수 4개 → 2개 |
| `8ac107e9` | 29193 | 8-5: `getSheetLayout`, `toPageState` |
| `3f0abf15` | 29194 | 시트 카드 색을 디자인 토큰으로 (바탕 `#ffffff` → `bg.screen`) |

## 남은 일과 트레이드오프

- **기준 2 (12/11):** 화면과 시트가 같은 상태(장소 상세 열림, 펼침, 선택한 장소)를 각자 갖고, 숫자 신호 5개와 알림 3개로 맞추고 있다. 이번에는 고치지 않았다.
- **뒤로가기 설계 → 시트 끌기 옮기기:** 지금 `MapSheetStackSection`은 페이지 쌓기, 시트 끌기, 페이지 고르기를 모두 한다. 끌기는 시트 자신이 갖는 게 맞다. 그런데 페이지를 쌓는 쪽(뒤로가기)이 시트 높이를 읽고 있어서(`swipeCollapsesDetail`, `backSnapIndex`, `detailEntrySnapIndex`, 페이지 위치 정보) 지금 옮기면 같은 상태가 두 곳에 생긴다. 뒤로가기가 시트 높이를 몰라도 되게 먼저 설계하고, 그 뒤 페이지마다 `BottomSheet` Section이 끌기를 갖게 한다. 페이지 고르기도 그때 함께 옮길 수 있다. 바깥 컴포넌트는 페이지 쌓기만 남아 `MapPageStackSection`이 된다.
- **기준 1 다시 볼 것:** 끌기와 뒤로가기를 훅으로 덜어낼지, 상태가 없는 페이지 영역도 Section이라 부를지.
- **기준 3:** 지도 시트의 장소 상세(D)와 `PlaceDetailScreen`이 게시물, 상세 정보, 북마크, 열림 이벤트 코드를 거의 똑같이 따로 갖고 있다. 장소 상세는 보관함에서도 열려서 포도와 함께 정한다.
- **#764:** `renderMap` → `MapView`, `renderMapPage` → `MapOverlay`.

## 한 줄 요약 (이력서용)

지도 바텀시트가 화면에서 받던 폴더 JSX를 없애고, 시트가 보여 줄 페이지를 직접 골라 각 Section과 표시 컴포넌트가 그리게 바꿔 시트 props를 43개에서 36개로 줄였다.
