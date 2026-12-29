---
branch: refactor/#831
base: 45f7289
started: 2026-12-29
owner: boyeon
log:
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 지도 화면에 기준 2를 적용한다: 저장 장소는 store에서 읽고, 엮인 상태·로직은 훅·순수 함수로 (#831)

## 문제
- MapScreen(1,029줄)이 지도 화면의 상태와 로직을 거의 다 직접 든다. `useState` 22개, `useEffect`·`useLayoutEffect` 8개이고, 🤝 주석이 14개다. 기준 1(#830)로 영역은 나눴지만, 상태와 로직을 어디에 둘지(기준 2, 12/18 합의)는 아직 적용하지 않았다.
- 저장 장소
  - MapScreen이 폴러를 구독해 저장 장소를 상태 3개(`savedPlaces`, `isSavedPlacesLoading`, `savedPlacesLoadFailed`)로 직접 들고 `getSavedPlaces()`를 부른다. #805에서 만든 저장 장소 store가 있는데 지도는 아직 쓰지 않는다.
  - 다시 받을 때는 숫자 신호(`savedPlacesRefreshSignal`)를 올린다. 공유가 끝났을 때와 장소 상세에서 북마크를 바꿨을 때다. 북마크 변경은 콜백(`onSavedPlacesChanged`)으로 MapScreen까지 올라온다.
  - 기준 2 "화면을 넘어 쓰는 데이터는 store에 둔다"에 해당한다.
- 그 밖에 상태·effect가 세 개 넘게 엮였거나 서버를 부르는 묶음(검색, 지도 카메라, 위치 권한·첫 내 위치, 페이지 스택·높이·뒤로가기)이 MapScreen에 그대로 있다. 기준 2 "훅으로 뺀다"의 후보다.

## 범위
- 바꿀 것: `src/pages/map/` (MapScreen과 그 아래 Section)
  - 저장 장소: MapScreen과 장소 상세 Section이 저장 장소 store를 직접 읽는다. 상태 3개와 props, `savedPlacesRefreshSignal`, `onSavedPlacesChanged`를 지운다(이슈 #831 수정 항목).
  - 기준 2 후보: 검색, 지도 카메라, 위치 권한·첫 내 위치, 페이지 스택·높이·뒤로가기, 목록·핀 계산. 1단계에서 하나씩 기준 2(서버 호출 · 두 곳 이상 · 세 개 넘게 엮임)에 맞는지 보고, 훅·순수 함수로 뺄지와 어디서 부를지 정한다.
  - store·훅으로 옮긴 상태의 🤝 주석을 지운다.
  - 상태를 옮긴 뒤 MapScreen을 Section으로 나눌지 다시 본다(#830에서 넘겨받음).
- 바꾸지 않을 것
  - 다른 화면(보관함, 장소 상세 화면, 폴더, 공유 상세)을 store로 옮기는 것
  - 사용자가 보는 동작. 다른 화면 자동 갱신처럼 동작이 달라지는 것은 따로 뺀다
  - `memo`·`useCallback`을 넣는 조건(기준 2에서 아직 정하지 않음)

## #830에서 넘겨받은 것
- 상태를 옮긴 뒤 MapScreen을 나눌지 다시 보기. #830 결정 기록 190줄: "MapScreen은 #830에서 나누지 않는다 … 저장 장소 불러오기가 store로 빠진 뒤 다시 본다". 194줄의 "지도 · 시트 · 시트 위 버튼 Section 셋으로 나눈다"는 사용자 확인이 없는 비서 메모였고 확정된 적이 없다(5단계에서 바로잡음). 바텀시트 안을 페이지마다 Section으로 나눠 끼우는 것은 #830에서 이미 했다
- 저장 장소 🤝 주석 지우기. #830 6단계 결정에는 3개라고 적었다. 지금 MapScreen에 2개(저장 장소 목록, 다시 받기 신호)이고, 안내 문구(`mapMessage`) 주석에도 "장소 불러오기"가 들어 있어 함께 고친다
- 목록 시트를 놓을 때(높이 단계가 바뀔 때) 110ms 안팎 멈춤. MapScreen이 다시 그려지는 것으로 보이나 확인하지 않았다. 상태를 옮기면 다시 그리는 범위가 바뀌므로 이번에 다시 본다
- PR #833 리뷰를 기다리는 것: 뒤로가기 버튼 순서("가장 최근에 한 것부터"로 바꿀지), 폴더 줄(`FolderListRow`)의 `onRowPressIn`. 답에 따라 이 브랜치나 따로 이슈로 한다

## 계획
- [x] 1. 현황 파악: 저장 장소(MapScreen vs store, 정리함), 그리고 기준 2 후보 묶음마다 상태·effect·누가 쓰는지와 기준 2 판단
- [x] 2. 저장 장소: MapScreen이 store를 읽게 바꾸고 상태 3개 · 신호 · 콜백 지우기
- [x] 3. 기준 2 후보를 훅·순수 함수로 빼기(1단계에서 고른 것만, 묶음마다 커밋)
- [x] 4. 🤝 주석 정리(store·훅으로 옮긴 상태는 지움)
- [x] 5. MapScreen을 Section으로 나눌지 다시 보기(#830에서 넘겨받음). 목록 시트 110ms 멈춤도 다시 재 보기
- [ ] 6. 렌더 수 · 핵심 지표 재고 PR 올리기(base `refactor/#830`, #830 머지 뒤 `refactor/#756`으로 바꿈)

## 1단계: 현황

### 저장 장소: 지금 MapScreen이 저장 장소를 다루는 방법 vs store(`savedLibraryStore`)
| 때 | 지금 MapScreen | store | 차이 |
|---|---|---|---|
| 처음 · 탭이 보일 때 | `isActive`가 될 때마다 `getSavedPlaces()` | 화면이 `refreshSavedPlaces()`를 부르면 받음. 받는 중이면 그 요청을 같이 씀 | MapScreen이 보일 때 부르면 같다 |
| 앱 켤 때 미리 받은 응답 | 안 씀 | `takePrefetchedSavedPlaces()`를 먼저 씀 | 지도가 보관함보다 먼저 보이면 지도가 가져간다. 보통은 보관함이 먼저라 차이 없음 |
| 공유 완료 감지 | MapScreen이 폴러를 직접 구독(5초) | 읽는 화면이 있으면 store가 구독(5초) | 주기 같음. 지도가 처음으로 store를 읽는 화면이 된다(보관함은 아직 캐시만 씀) |
| 공유 완료 뒤 다시 받기 | 신호를 올려 `[0, 700, 1500, 3000, 5000]`ms 최대 5번 | `[0]` 1번 | #805(#808 리뷰)에서 백엔드가 장소 저장과 완료를 한 트랜잭션으로 묶어 1번으로 줄였다. 지금 지도는 신호가 한 번이라도 오르면 그 뒤 탭이 보일 때마다 5번씩 받는다 |
| 지도가 숨어 있을 때 완료 | 신호만 오르고, 보일 때 받음 | 숨어 있어도 마운트돼 있으면 받음 | 숨은 채 한 번 더 받는다. 보일 때 다시 받으므로 화면은 같다 |
| 장소 상세에서 북마크 바꿈 | 상세를 벗어날 때 `onSavedPlacesChanged` → 신호 → 다시 받기(이때도 최대 5번) | 없음. 화면이 `refreshSavedPlaces()`를 불러야 함 | 부를 곳을 정해야 한다 |
| 실패 | `savedPlacesLoadFailed` + `mapMessage`에 오류 문구 | `error`에 두고, `refreshSavedPlaces()`가 오류를 던짐 | 부른 쪽(MapScreen)이 받아 안내 문구를 띄우면 같다 |
| 로딩 | 처음 `true`, 첫 응답 뒤 `false` | `items === null`이고 받는 중일 때만 `true`. 부르기 전에는 `false` | 첫 요청을 부르기 전 한 번 그릴 때 "저장한 장소 없음"이 잠깐 보일 수 있다 |
| 비회원 | 빈 목록, 로딩 `false` | 세션이 비회원이 되면 비움(`items: null`) | `items ?? []`로 읽으면 같다 |
| 데이터 모양 | `toSavedPlaceDisplayPlace`로 바꾸고 `place.id`로 중복 제거해 상태에 저장 | 서버 응답(`SavedPlaceListItem[]`) 그대로 | 바꾸기 · 중복 제거는 MapScreen이 `useMemo`로 한다 |
| 폴더 소속 맞추기 | `syncSavedPlaceFolderIds` | store도 같은 함수를 부름 | 같다 |
| 바뀌지 않은 응답 | 새 배열을 넣어 다시 그림 | 내용이 같으면 알리지 않음(JSON 비교) | 폴링에서 변화가 없으면 지도가 다시 그려지지 않을 수 있다(렌더 수로 확인) |

### 저장 장소: 2단계에서 정할 것
- 공유 완료 뒤 다시 받기가 5번에서 1번으로 준다. #805에서 이미 정한 값이라 그대로 따를지
- 장소 상세 북마크를 바꾼 뒤 다시 받기를 누가 부를지: `PlaceDetailSection`이 `refreshSavedPlaces()`를 직접 부르면 `onSavedPlacesChanged`가 없어진다
- 첫 요청 전 로딩: 회원이면 `items === null`을 로딩으로 볼지

### 기준 2 후보 묶음 (`45f7289` 기준 MapScreen)
기준 2: 상태 없이 계산만 하면 순수 함수. 상태·effect가 있으면서 서버 호출 · 두 곳 이상 · 세 개 넘게 엮임 중 하나면 훅. 한 영역만 쓰면 그 Section에서, 두 영역 이상이면 공통 부모에서 부르고, 화면을 넘어 쓰면 store.

| 묶음 | 상태 · ref · effect | 쓰는 곳 | 기준 2 판단 | 제안 |
|---|---|---|---|---|
| 위치 권한 · 첫 내 위치 | `locationGranted`, `currentLocationRequestId`, ref `didRequestInitialCurrentLocation`, effect 2(권한 구독, 첫 요청), `handleCurrentLocation`(권한 묻기 · 분석 · 실패 안내) | 지도(내 위치 점 · 이동), 내 위치 버튼 | 다섯 개가 엮임, 두 영역 | 훅 `useMapCurrentLocation`, MapScreen에서 부름. 실패 안내는 `mapMessage`를 바꾸는 콜백으로 받음 |
| 검색 | `searchKeywordStore`, `hasActiveSearch`, `isSearchFocused`, `searchMatches`, ref `searchRequestIdRef`, `handleSearch`(`searchSavedPlaces` 서버 호출 · 늦은 응답 버림 · 실패 시 기기 안 검색), `handleSearchKeywordChange` | 검색창, 시트 목록(빈 안내), 지도 핀, 뒤로가기 | 서버 호출, 두 영역 이상 | 훅 `useMapSearch`, MapScreen에서 부름. 결과가 왔을 때 상세 닫기 · 높이 · 카메라 · 분석은 MapScreen이 콜백으로 넘김 |
| 지도 카메라 | `mapCenter`, `mapZoomLevel`, `cameraFitRequestId`, `cameraMoveRequestId`, ref 4(`lastMapCameraRef`, `detailCameraRef`, `listPlaceCameraRef`, `markerCameraRef`), `focusMapOnPlaces`, `focusMapOnListPlace`, `cameraBottomInset` 계산, `handleMapCameraChange` | 지도, 그리고 검색 · 폴더 · 카테고리 · 목록 · 핀이 카메라를 옮김 | 여덟 개 넘게 엮임 | 훅 `useMapCamera`, MapScreen에서 부름. `cameraBottomInset` 계산은 순수 함수로. #830이 MapScreen 나누기 전에 옮기라고 한 "카메라 등" |
| 페이지 스택 · 높이 · 뒤로가기 | `mapLayers`, `snapIndex`, `openPlace` · `closePlace` · `popLayer` · `goBack`, effect 3(상세 열림 알림, 비회원 펼침 안내, 안드로이드 뒤로가기) | 지도, 검색창, 시트, 시트 안 스택, 내 위치 버튼, App | 다섯 개 넘게 엮임, 두 영역 이상 | 훅 후보. 다만 `goBack`이 검색 상태 · 폴더 닫기(분석)까지 건드려 경계가 검색 훅과 맞물린다. 규칙은 이미 순수 함수(`mapPages.ts`). 스택 · 높이(`useMapPages`)와 안드로이드 뒤로가기 등록만 뺄지, 그대로 둘지 3단계 전에 정함 |
| 목록 · 핀 계산 | 상태 없음. `allPlacesWithCoordinates` → `folderScopedPlaces` → `placesWithCoordinates` · `searchedPlaces` → `placeList` · `markerPlaces` · `pinColorByPlaceId` · `cameraFitPointsJson` · `placeListEmptyState` | 지도 핀, 시트 목록, 카메라 | 계산만 함, 단계마다 이미 순수 함수(`mapPlaces`) | 그대로 둠. 저장 장소가 store로 바뀌면 첫 단계(`toSavedPlaceDisplayPlace` · 중복 제거)만 더함 |

### 그대로 두는 상태
- 배치 상태: `mapHeight`, `sheetView`(장소/폴더 탭), `selectedCategory`. effect 없이 두 영역 이상이 읽고 바꾸는 값이라 기준 1 "Screen에 남기는 것"이다.
- `mapMessage`: 지도 오류 · 내 위치 · 저장 장소가 쓰고 안내가 보여 준다. 두 영역 이상이 쓰는 값이라 MapScreen에 둔다(🤝 문구에서 "장소 불러오기"는 store로 옮긴 뒤 고친다).
- `visibleBounds`: 지도가 알려 주고 시트 목록이 읽는다. 카메라 훅에 넣을지는 3단계에서 본다.
- `usePlaceFolders`, `useSheetListScrollMemory`, `useScreenReaderEnabled`: 이미 훅이다.

### 기준 2 후보: 3단계 전에 정할 것
- 훅으로 뺄 묶음과 순서. 제안: 위치 → 검색 → 카메라 → (페이지 스택)
- 페이지 스택 · 뒤로가기를 훅으로 뺄지
- 훅이 MapScreen 상태를 바꿔야 할 때(검색 결과로 상세 닫기 · 높이) 콜백으로 받을지, 훅이 그 상태를 같이 가질지

## 2단계: 저장 장소를 store에서 읽기
- MapScreen: `useSavedPlaces()`로 읽고, `toSavedPlaceDisplayPlace` · 중복 제거는 `useMemo`로 한다. 탭이 보일 때 `refreshSavedPlaces()`를 부르고, 실패하면 `mapMessage`에 오류 문구를 띄운다
- 지운 것: 상태 3개(`savedPlaces` · `isSavedPlacesLoading` · `savedPlacesLoadFailed`), 신호 `savedPlacesRefreshSignal`, ref `completedReelIdsRef`, 폴러 구독 effect, 재조회 간격 상수 2개, 🤝 2개
- `PlaceDetailSection`: `onSavedPlacesChanged` prop을 없애고, 북마크를 바꾼 뒤 상세를 벗어나면 `refreshSavedPlaces()`를 직접 부른다
- 로딩: 회원이면 `items === null`이고 오류가 없을 때도 불러오는 중으로 본다
- 달라진 동작
  - 공유 완료 뒤 다시 받기 5번 → 1번. 받은 목록이 같으면 store가 알리지 않아 지도가 다시 그려지지 않는다(렌더 수 커밋 4 → 0)
  - 지도가 숨어 있어도 마운트돼 있으면 완료 뒤 store가 다시 받는다
  - 공유 완료 · 북마크로 store가 다시 받다 실패하면 `mapMessage`는 뜨지 않고, 목록의 "불러오지 못함" 안내만 보인다. 지도가 직접 부른 요청(탭이 보일 때)의 실패는 전처럼 `mapMessage`를 띄운다
  - 받는 중에 완료를 감지하면 새 요청을 보내지 않고 받는 중인 요청을 같이 쓴다(store의 중복 요청 막기)
- 테스트: `mapSavedPlacesCompletion`은 옛 동작(최대 5번 재조회, 지도 안의 요청 경쟁)을 보던 두 테스트를 지우고 "완료 뒤 다시 받은 장소가 목록에 보인다"로 바꿨다. 폴러 · 재조회 세부는 `savedLibraryStore` 테스트가 본다. 지도 테스트 4개 파일에 `resetSavedLibraryForTesting()`을 넣었다(store가 모듈 전역이라 테스트끼리 섞임)

## 3단계: 훅으로 빼기

### 위치 → `useMapCurrentLocation`
- 옮긴 것: 상태 2개(`locationGranted` · `currentLocationRequestId`), ref `didRequestInitialCurrentLocation`, effect 2개(권한 구독, 회원의 첫 자동 이동), 내 위치 버튼 핸들러. 🤝 2개를 지웠다
- MapScreen은 `useMapCurrentLocation({ isGuest, analytics, onError: setMapMessage })`를 부르고, 지도에 `locationGranted` · `currentLocationRequestId`를, 내 위치 버튼에 `requestCurrentLocation`을 넘긴다
- 위치는 `src/pages/map/`. 권한 값 자체는 이미 `src/lib/location-permission`이 앱 전체에 나눠 주고, App.tsx는 권한을 묻기만 해서 이 훅을 쓰지 않는다
- 테스트 `mapCurrentLocation`(4개)을 옮기기 전 코드에 맞춰 먼저 쓰고, 옮긴 뒤 그대로 통과하는 것을 확인했다. 지도가 받는 값과 안내 문구로만 봐서 위치 로직이 어디 있든 같은 테스트다

### 검색 → `useMapSearch`
- 옮긴 것: 상태 4개(검색어 store · `hasActiveSearch` · `isSearchFocused` · `searchMatches`), 요청 번호 ref, 서버 검색(실패하면 기기 안 검색 · 로그인 풀림 · 늦은 응답 버리기), 검색어 바꾸기. 🤝 2개를 지웠다
- 훅이 돌려주는 동작: `submitSearch` · `changeSearchKeyword` · `clearSearch`(검색어 · 결과만, 포커스는 그대로) · `blurSearch`(포커스 풀기 + 키보드 내리기) · `setIsSearchFocused`
- MapScreen에 남은 것: `onResult`에서 카테고리로 거르기 · `mapSearchSubmitted` 이벤트 · 상세 닫기 · 중간 높이 · 카메라. 탭 바꾸기 · 폴더 열기는 `clearSearch()`, 뒤로가기는 `clearSearch()` + `blurSearch()`(전과 같게 포커스까지 푼다)
- 테스트 `mapSearchFlow`(8개)를 옮기기 전 코드에 맞춰 먼저 쓰고(`915d758`), 옮긴 뒤 그대로 통과했다. 늦은 응답 버리기 조건을 지우면 그 테스트 2개가 실패하는 것도 확인했다

### 카메라 → `useMapCamera`
- 역할: 지도를 장소로 옮겨 달라고 요청하고, 장소 상세가 열린 동안 지도 하단 여백을 붙잡아 두고, 지도가 알려 준 카메라 · 보이는 범위를 기억한다
- 옮긴 것: 상태 5개(`mapCenter` · `mapZoomLevel` · `cameraMoveRequestId` · `cameraFitRequestId` · `visibleBounds`), ref 4개(`lastMapCameraRef` · `detailCameraRef` · `listPlaceCameraRef` · `markerCameraRef`), 장소로 옮기기 · 목록 장소로 옮기기 · 핀 카메라 기억 · 지도 카메라 받기, 상세 여백을 정하는 코드. 🤝 2개를 지웠다
- 순수 함수(`mapSheetLayout.ts`): `getMapTopOverlayHeight`(검색창 · 칩이 덮는 높이, `getMapSheetLayout`도 같이 씀), `getSheetCameraBottomInset`(상세가 아닐 때 여백), `getListPlaceCameraBottomInset`(목록에서 연 장소 여백)
- MapScreen에 남은 것: 맞출 점(`cameraFitPointsJson`)과 목록 · 핀 고르기, 시트 높이, 숨은 탭의 카메라 소식 무시(지도 오류 · 끌기와 같은 자리에서 `onCameraChange`를 거른다)
- 테스트 `mapCamera`(9개)를 옮기기 전 코드에 맞춰 먼저 쓰고(`2065f7d`), 옮긴 뒤 그대로 통과했다. `isActive` 검사를 지우면 1개, 상세 여백 고정을 지우면 2개가 실패하는 것도 확인했다

### 페이지 스택 · 높이 · 뒤로가기 → 그대로 둠
- `mapLayers`(시트 안에 쌓인 폴더 상세 · 장소 상세)와 `snapIndex`(시트 높이 단계), 이를 바꾸는 `openPlace` · `closePlace` · 폴더 열기 · 닫기 · 탭 바꾸기, `popLayer` · `goBack` · 안드로이드 뒤로가기는 MapScreen에 둔다
- 규칙(무엇을 닫을지 · 어떤 페이지가 보일지 · 뒤로가기가 할 일)은 이미 순수 함수(`mapPages.ts`)다
- 훅으로 뺀다면 스택과 높이는 한 훅이어야 한다. 장소 열기 · 검색 결과 · 폴더 열기가 둘을 함께 바꾼다("페이지를 열면 높이도 정한다"). 따로 떼면 각각 상태 1 · effect 1이라 훅 조건에 못 미친다
- 5단계에서 MapScreen을 Section으로 나눌 때 이 함수들을 누가 부를지 정해지면 다시 본다 → 5단계에서 나누지 않기로 해 그대로 둔다

### 3단계에서 남긴 것
- `focusOnPlaces`는 두 곳 이상이면 받은 장소가 아니라 화면이 넘기는 `cameraFitPointsJson`에 맞춘다. 지금 부르는 곳은 모두 같은 장소라 문제없다. 받은 장소로 맞추게 바꾸면 폴더가 열린 채 카테고리를 바꿀 때 등 동작이 달라질 수 있어 이번에는 두었다
- 숨은 탭의 지도 소식 무시(`onCameraChange` · `onMapError` · `onPanStart`)를 MapScreen 세 자리에서 각자 한다. `MapView`에 `enabled`를 넘겨 한곳에서 거르면 더 낫다 → 5단계 (5)에서 했다
- 안드로이드 뒤로가기 등록 effect(되돌릴 게 있는지 App에 알리고 시스템 뒤로가기를 잡아 `hardware_back` 이벤트 후 화면의 뒤로가기를 부름)가 지도 · 히스토리(`HistoryScreen`) · 보관함(`SavedBoxScreen`) 세 화면에 거의 같게 복사돼 있다. 다른 것은 "되돌릴 게 있나"와 "뒤로가기 함수"뿐이라 공용 훅으로 모을 만하다(기준 2 "두 곳 이상"). 다른 화면을 고쳐야 해 새 이슈로 넘긴다
- 상세가 열린 채 다른 핀을 누르면 상세는 새 장소로 바뀌지만 하단 여백은 처음 연 상세의 값을 계속 쓴다(지금 동작, `mapCamera` 테스트에 적음). 의도인지 확인이 필요하다

## 4단계: 🤝 주석 정리
- store · 훅으로 옮긴 상태의 🤝는 2 · 3단계에서 옮길 때마다 지웠다(16 → 8). 4단계에서는 남은 8개가 지금 코드와 맞는지 하나씩 봤다
- MapScreen에 직접 남은 상태 7개(`mapHeight` · `selectedCategory` · `sheetView` · `mapLayers` · `snapIndex` · `mapMessage` · `sheetTranslateY`)는 모두 두 곳 이상이 쓰므로 모두 🤝을 단다
- 고친 것: 카테고리 · 장소/폴더 탭 · 페이지 스택 · 시트 높이 · 안내 문구 · 시트 위치 값. 쓰는 곳마다 컴포넌트 이름을 붙이고, 빠진 쓰임(폴더 탭이면 폴더에 담긴 장소만 핀 · 상세면 시트 접힘 위치 · 시트를 끝까지 올리면 내 위치 버튼이 흐려짐)을 더했다. 안내 문구는 2단계 뒤로 "탭이 보일 때 저장 장소 불러오기 실패"만 문구를 띄우므로 그렇게 적었다
- 적는 방식: "한국어 이름(컴포넌트 이름, 무엇에 쓰나)"을 나열하고, 자식 컴포넌트를 앞에 · MapScreen 안의 훅과 밖의 App을 뒤에 둔다. 기준 1 문장은 "어떤 컴포넌트에서 쓰인 상태인지"이지만, 이 상태를 MapScreen에 붙잡아 두는 훅(`useMapCamera` 등) · App도 적었다. 5단계에서 Section으로 내릴 수 있는지 판단하려면 기대는 곳을 모두 알아야 해서다. 이름표를 붙여 줄을 나누는 방식 등도 비교했지만, 한국어 이름에 "훅" · "(App)"이 보여 따로 이름표 없이 구분되는 처음 방식을 골랐다
- 더한 것: `mapHeight`에 🤝이 빠져 있었다. 시트 배치(`getMapSheetLayout`)를 거쳐 시트 · 내 위치 버튼 · 카메라 훅 · 시트 목록 · 뒤로 스와이프 영역이 쓴다. 그래서 지도 🤝이 8 → 9로 하나 늘었다(빠진 표시를 채운 것)
- 그대로 둔 것: 폴더 Section 두 곳(`FolderListSection` · `FolderDetailSection`)의 🤝은 지금도 맞다. `MapBottomSheet`의 상태(`tapDirection` · 다시 그리기 · `isPageMode`)는 시트가 혼자 쓰거나 안의 내용 하나(장소 상세)에 알려 주는 것이라 🤝 대상이 아니다
- 1단계에서 보지 않은 것: 1단계는 MapScreen만 봤다. 4단계 뒤 범위(`src/pages/map/`) 안의 `PlaceDetailSection`과 `MapBottomSheet`를 기준 2로 봤다. 이번 브랜치에서는 고치지 않고 "포도와 얘기할 것"에 남긴다
  - `PlaceDetailSection`(지도 시트 안 장소 상세)은 장소 상세 화면 `PlaceDetailScreen`과 같은 장소 상세를 다른 자리에 그린다. 일부는 이미 같이 쓰고, 일부는 각자 쓰고 있다
  - `MapBottomSheet`는 서버 호출 없이 끌기 · 애니메이션만 한다(ref 11 · 상태 3 · `useLayoutEffect` 2). 놓았을 때 어느 높이로 갈지, 가장 가까운 높이 고르기는 상태 없는 계산이라 순수 함수 후보다

## 5단계: MapScreen을 나눌지 다시 보기
### 1. 지도 · 시트 · 시트 위 버튼으로 나눌 수 있나 → 나누지 않음
- 바텀시트 안은 #830에서 이미 페이지마다 나눠 끼웠다: 목록 페이지 `PlaceFolderList`(토글 + `PlaceList` · `FolderListSection`) · 폴더 상세 `FolderDetailSection` · 장소 상세 `PlaceDetailSection`. MapScreen에는 시트가 주는 `sheet` 값을 받아 이들에 넣는 `renderSheetListPage` · `renderPlaceDetailPage`만 남았다
- 그 위 단계(MapScreen을 지도 · 시트 · 시트 위 버튼 Section 셋으로)를 봤다. MapScreen에 남은 상태 7개와 훅 3개가 어느 영역에서 쓰이는지 셌다

| 상태 · 훅 | 지도 | 시트 | 시트 위 버튼 |
|---|:-:|:-:|:-:|
| `mapHeight` | 카메라 하단 여백 | 시트 배치 | 내 위치 버튼 위치 |
| `selectedCategory` | 핀 | 목록 | 칩 |
| `sheetView` | 핀 색 | 탭 토글 | |
| `mapLayers` | 고른 핀 | 스택 · 상세 높이 | 검색창 < 버튼 |
| `snapIndex` | 카메라 여백 · 지도 끌면 접기 | 시트 · 목록 | 내 위치 버튼 흐림 |
| `mapMessage` | 지도 오류가 씀 | | 보여 주고 닫음 |
| `sheetTranslateY` | | 끌어 움직임 | 버튼이 따라 움직임 |
| `useMapCurrentLocation` | 내 위치 점 · 이동 | | 버튼 누르기 |
| `useMapSearch` | 검색 결과 핀 | 검색 결과 목록 | 검색창 |
| `useMapCamera` | 카메라 값 | 보이는 범위로 목록 거르기 · 목록에서 열면 이동 | 칩 · 검색 뒤 맞추기 |

- 한 영역만 쓰는 것이 없다(세 영역 6개, 두 영역 4개). 기준 2대로 모두 공통 부모(MapScreen)에 남고, 세 Section은 자기 상태 없이 받은 props(대략 지도 17 · 시트 25 · 시트 위 15)를 거의 다 그대로 넘기기만 한다. 기준 1 "받는 props의 절반이 넘게 지나가기만 하면 나누지 않는다"에 걸린다
- 세 영역은 보이는 경계로는 나뉘지만 상태로는 나뉘지 않는다(시트 높이 → 카메라 · 내 위치 버튼, 카테고리 → 칩 · 핀 · 목록, 장소 열기 → 핀 · 높이 · 검색창)
- 판단이 바뀌는 조건: (1) 한 영역만 쓰는 상태가 생길 때, (2) 기준 2 "아직 정하지 않은 것"의 "지도 화면과 시트가 같은 상태를 각자 들고 숫자 신호로 맞추는 문제"가 정해져, 여러 영역이 같이 쓰는 상태를 화면 전용 Context · store에 두게 될 때
- 페이지 스택 · 높이 · 뒤로가기도 부르는 쪽이 계속 MapScreen이라 3단계 판단(그대로 둠)을 바꾸지 않는다

### 2. 목록 시트 110ms 멈춤 → 재지 않음
- #830에서 "상태를 옮기면 다시 그리는 범위가 바뀌므로 다시 본다"고 넘겨받았다. 상태는 store · 훅으로 옮겼지만 훅을 모두 MapScreen에서 부르고, 시트를 놓을 때 바뀌는 `snapIndex`도 MapScreen에 있어 다시 그리는 범위(MapScreen 전체)는 #830과 같다. 2~4단계 렌더 수도 저장 장소 폴링 말고는 바뀌지 않았고, 1에서 나누지 않기로 해 범위가 바뀔 일도 없다
- 줄이려면 `snapIndex`가 바뀔 때 다시 그리는 범위를 좁혀야 한다(`memo` 등). 기준 2에서 `memo` · `useCallback` 조건을 아직 정하지 않아 이번 범위 밖이다. 조건이 정해진 뒤 따로 본다

### 3. MapScreen이 대신 하던 일을 아래로
- MapScreen 122~597줄에서 아래 컴포넌트가 직접 할 수 있는 것을 찾았다: (1) 장소 상세에 넘기던 `guestReelsByPlace={isGuest ? {} : undefined}`, (2) 비회원이 시트를 올릴 때 로그인 안내(MapScreen 효과 + 시트에 넘기는 `onGuestExpandInteraction`), (3) 폴더를 목록 항목으로 바꾸기(`openedFolderItem`, `FolderListSection`과 같은 코드). 그 밖의 계산 · 핸들러는 여러 영역이 같이 쓰는 상태로 계산하거나 그 상태를 바꿔 MapScreen에 둔다
- (1) `guestReelsByPlace`를 지웠다. 장소 상세는 이미 `useIsGuest()`로 비회원인지 읽고 있었고, 이 값은 늘 `{}`이거나 없음이라 "비회원인가"를 두 번 알아내던 것이다. 지우기 버튼 · 정보 탭 불러오기 · 게시물 불러오기를 `isGuest`로 본다. 비회원 예시 게시물은 이제 보여 주지 않는다(사용자 확인). `mapPageSwipe` 테스트는 prop 대신 세션으로 비회원 · 회원을 정하고, 테스트마다 그린 화면을 언마운트한다(남아 있으면 다음 테스트의 세션 변경에 다시 그려짐). 회원 · 비회원 테스트 모두 코드를 망가뜨리면 실패하는 것을 확인했다
- (2) 비회원 시트 로그인 안내를 시트(`MapBottomSheet`)가 직접 띄운다. 안내 모달은 App에 하나 있고, 누구든 `showGuestLoginPrompt()`를 부르면 App이 구독해 띄운다(모듈 주석: "콜백을 props로 내려보내지 않으려고"). `SearchBar`도 직접 부른다. 지도만 MapScreen이 `isGuest ? showGuestLoginPrompt : undefined`를 시트에 내려주고, 끝까지 올라가면 띄우는 효과를 따로 들고 있었다. 두 곳은 잡는 경우가 달라 효과만 지우면 안 된다: 끌어 놓기는 중간까지만 올려도 잡지만 손잡이 탭으로 끝까지 올리는 것은 못 잡고, 효과는 그 반대다. 둘 다 시트로 옮겼다(끌어 놓을 때 직접 부르기 + `isExpanded` 효과). `isGuest` 검사는 `showGuestLoginPrompt`가 스스로 하므로 뺐다. MapScreen에서 효과 1 · prop 1 · import 1이 빠졌다
  - 테스트 `mapGuestSheetPrompt`(4개)를 옮기기 전 코드에 맞춰 먼저 쓰고, 옮긴 뒤 그대로 통과했다. 옮기기 전 · 뒤 모두 효과를 끄면 손잡이 탭 테스트가, 끌어 놓기 호출을 끄면 중간까지 올리는 테스트가 실패한다
  - 달라진 점 하나: 효과가 `isGuest`에 걸려 있어 시트를 끝까지 올린 채 비회원이 되면 안내가 떴다. 이제는 시트 높이가 바뀔 때만 본다. 시트를 끝까지 올린 채 로그아웃하는 경우라 거의 없지만, 확인하지는 않았다
- (3) 폴더를 그릴 모양(`{id, name, color, count}`)으로 바꾸는 코드가 세 곳(MapScreen `openedFolderItem` · `FolderListSection` · `FolderSelectSection`)에 같게 있었다. 순수 함수 `toFolderListItem`으로 모으고, 타입 `FolderListItem`과 함께 원천 타입 `PlaceFolder` 옆(`src/lib/usePlaceFolders.ts`)에 뒀다. 담긴 장소 수 기준(#765)이 한곳에 모인다. 처음에는 `src/entities/folder/`에 두려 했으나 `savedPlaceIds`가 있는 `PlaceFolder`가 `lib`에 있고 `entities`가 `lib`를 가져오면 방향이 거꾸로라 옮겼다. 지도 폴더(`FolderListSection`)에 두지 않은 것은 장소 상세 화면도 쓰는 `FolderSelectSection`이 나중에 `src/components/`로 가면 거꾸로 된 import가 하나 더 생기기 때문이다
  - 그리기용 모양은 폴더 상세만 쓰므로 `FolderDetailSection`이 원천 폴더(`PlaceFolder`)를 받아 직접 바꾼다. 폴더 목록 · 폴더 고르기 시트도 원천을 받아 안에서 바꾸고 있어 셋이 같아졌다. 어느 폴더가 열렸는지(`openedFolder`)는 핀 · 스택 · 목록 · 카메라가 함께 써서 MapScreen에 남는다. MapScreen은 `openedFolderItem`(9줄)을 지우고 "열린 폴더가 있나"는 `openedFolder`로 본다
  - 테스트 `folderDetailSection` · `mapPageSwipe`는 폴더를 원천 모양(`savedPlaceIds`)으로 넘기고, `mapCamera`의 폴더 모듈 대역은 `toFolderListItem`만 실제 것을 쓴다. 개수 세기를 망가뜨리면(`count: 0`) 2개가 실패한다
- 핸들러 · render 함수도 기준 2로 봤다. 핸들러는 모두 MapScreen 상태를 바꾸고 자기 상태가 없어 순수 함수도 훅도 아니다(여러 영역 상태를 한 번에 바꾸는 중계, 기준 1). render 함수는 기준 1 이야기이고, `renderSheetListPage`는 시트가 주는 `sheet` 값을 받아 같은 틀의 두 페이지(밑에 깔린 목록 · 폴더 상세)에 쓰여 함수로 둔다. App도 스택 페이지 내용을 render 함수로 만든다. `renderPlaceDetailPage`는 한 번만 불러 없어도 되지만 짝을 맞춰 두었다
- (4) 핸들러 안의 같은 계산 "스택에서 한 종류의 페이지 빼기"(6곳)를 순수 함수 `removeLayer`(`mapPages.ts`)로 모았다. `mapPages` 테스트에 한 개를 더했다. "폴더에 담긴 장소 고르기"(`handleOpenFolder` 안 2번)와 페이지 스택 · 높이 훅은 이득이 작아 두었다
- (5) 숨은 탭의 지도 소식(오류 · 끌기 · 카메라) 거르기를 MapScreen 세 곳의 `if (!isActive) return;`에서 `MapView`의 `enabled`로 옮겼다. 거를 것이 지도가 보낸 소식이라 그것을 처음 받는 `MapView`가 거르고, 새 지도 소식이 생겨도 빠뜨리지 않는다. 핀 누르기는 숨은 지도를 누를 수 없어 거르지 않는다. MapScreen은 `onMapError={setMapMessage}` · `onCameraChange={mapCamera.handleCameraChange}`처럼 받은 함수를 그대로 넘긴다
  - 테스트: 카메라는 있던 `mapCamera` 테스트, 오류 · 끌기는 옮기기 전에 두 개를 더 썼다. 옮긴 뒤 `MapView`의 거르기를 하나씩 끄면 각각 1개가 실패한다
  - 전체 jest에서 `reelDetailScreen` 테스트가 한 번 실패했다. 지도 코드를 쓰지 않고, 따로 6번 · 전체 3번 다시 돌리면 통과해 전체 실행 때 가끔 실패하는 테스트로 본다
- 그대로 둔 것: 장소를 열 때의 `viewContext`(`placeId` · `savedPlaceId` · `placeViewId` · `source`) 만들기와 `captureSavedPlaceSelected`가 MapScreen 두 곳(목록 · 핀)과 보관함(`SavedBoxScreen`)에 비슷하게 있다. 지도 두 곳만 모으면 이득이 작고, 셋을 모으려면 보관함을 고쳐야 하며, 이벤트를 어디서 보낼지("포도와 얘기할 것")와도 엮인다

## 포도와 얘기할 것
- **분석 이벤트를 훅 안에서 보낼지, 화면에서 보낼지.** 기준 2는 상태 · 로직을 둘 곳만 정하고 이벤트는 정하지 않았다
  - 사례 1: 위치 훅(`useMapCurrentLocation`)은 `analytics`를 받아 훅 안에서 `current_location` · `location_settings_*`를 보낸다. 버튼 하나의 동작(권한 묻기 → 결과)이 훅 안에서 끝난다
  - 사례 2: 검색 훅(`useMapSearch`)은 이벤트를 보내지 않고 MapScreen이 `onResult`에서 `mapSearchSubmitted`를 보낸다. `result_count`가 카테고리로 거른 개수라, 훅이 모르는 카테고리가 필요하다
  - 후보 기준: 이벤트에 필요한 값을 훅이 다 가지면 훅 안, 아니면 화면
  - 정해지면 기준 2 "아직 정하지 않은 것"에 더하거나 기준에 넣자고 제안한다. 그때까지 두 훅은 지금대로 두고, 기준이 정해지면 이벤트 몇 줄만 옮긴다
- **🤝 주석에 훅 · App도 적나.** 기준 1은 "어떤 컴포넌트에서 쓰인 상태인지"를 적으라고 한다(훅이 생기기 전 기준). 이번에는 자식 컴포넌트 뒤에 그 상태를 쓰는 훅(MapScreen 안)과 App(MapScreen 밖)도 적었다. 🤝이 "추후 합의를 위함"이라 옮길 수 있는지 판단에 필요한 곳을 모두 보이게 하려고
- **기준 1 "Screen에 남기는 것"과 훅의 관계.** 기준 1은 배치 상태(무엇이 열렸는지 · 뒤로가기 등)를 Section으로 내리지 말라는 뜻이고, Screen이 부르는 훅으로 빼는 것은 막지 않는다고 해석했다(훅을 Screen이 부르면 상태는 여전히 Screen 것). 기준 문서에는 적혀 있지 않다
- **지도 시트 안 장소 상세와 장소 상세 화면이 겹치는 것.** 둘은 같은 장소 상세를 지도 시트 안(`PlaceDetailSection`)과 화면 전체(`PlaceDetailScreen`)에 그린다
  - 이미 같이 쓰는 것: 상세 본문 `PlaceDetailContent`(`src/pages/place-detail/components/`) · 정보 · 블로그 탭 `usePlaceDetailData`(`src/pages/place-detail/`) · 북마크 `usePlaceBookmark`(`src/pages/place-detail/`) · 폴더 고르기 시트 `FolderSelectSection`(`src/pages/map/components/`)
  - 같은 일을 하는 코드, 게시물 불러오기: `PlaceDetailSection.tsx:136-158` · `PlaceDetailScreen.tsx:93-117`. 흐름(비회원이면 가진 게시물 · 아니면 `getPlaceReels` · 실패면 오류)은 같고 세부가 다르다. 서버 호출(`getPlaceReels`)에 상태 3개가 엮여 기준 2로는 공용 훅(예: `usePlaceReels`) 후보다. 다른 점이 셋 있다
    - 로그인 풀림(401): 화면은 `onAuthenticationRequired`를 부르고, 지도 시트는 부르지 않는다. 지도에서는 로그인 요청이 안 뜨므로 버그일 수 있다
    - 처음 불러오는 중 값: 화면은 `true`, 지도 시트는 `false`
    - 비회원 게시물 모양: 화면은 배열(`guestReels`), 지도 시트는 장소별 묶음(`guestReelsByPlace`)
  - 같은 코드, 장소 열람 이벤트(`captureSavedPlaceOpened`): `PlaceDetailSection.tsx:118-131` · `PlaceDetailScreen.tsx:77-91`. 본문이 같고 effect 의존 목록만 다르다(`place` · `place.savedAt`)
  - 거꾸로 된 import: `PlaceDetailScreen.tsx:16`이 지도 폴더의 `FolderSelectSection`을 가져다 쓴다. 기준 1 "여러 기능이 함께 쓰면 `components/`"에 따라 `src/components/`로 옮길 신호다
  - 그대로 둘 것: 지도 시트에만 있는 본문 당겨 시트 내리기 제스처(`isDetailAtTop` · ref 4 · PanResponder)
  - 얘기할 것: 이 정리를 누가 언제 할지(장소 상세 쪽 이슈로 할지), 401 · 처음 값 차이를 어느 쪽에 맞출지
- **`MapBottomSheet` 끌기 상태를 어떻게 볼지.** 서버 호출이 없고 ref 11 · 상태 3이 끌기 · 애니메이션에 엮여 있다. 기준 1로는 "보여지는 것에 대한 상태"(표시 컴포넌트)인데, 기준 2 "상태 · effect가 세 개 넘게 엮여 있다"에도 걸린다. 애니메이션 · 제스처 상태를 기준 2의 개수에 넣을지 정하지 않았다
  - 후보: 놓았을 때 갈 높이 고르기 · 가장 가까운 높이 고르기를 순수 함수로 빼고 테스트를 단다. 지금 시트만 다루는 테스트는 없다(`mapPageSwipe.test.tsx`가 실제 시트를 그릴 뿐)

## 비교 기준
- 기준 커밋: `45f7289`
- 렌더 수 시나리오: 지도 저장 장소 폴링(`map.savedPlacesPoll.`), 지도 검색 입력(`map.search.`). 둘 다 이미 있어 새로 추가할 테스트는 없다
- 실기기 기준값: 목표가 성능이 아니라 재지 않는다. 고친 뒤 "측정 권장"이 뜨면 다시 본다 → 6단계에서 "측정 권장"(지도 저장 장소 폴링)을 쟀다. 아래 "실기기 측정"

### 실기기 측정 (6단계)
- 방법: iPhone 13(iOS 27.2.1), **개발 빌드**(`com.yeogidamm.app.dev`), React Native DevTools Profiler. 지도 탭에서 녹화 시작 → 인스타그램에서 새 릴스 공유 → 앱이 보관함으로 넘어가면 바로 지도 탭 → 새 장소가 보이고 10초 뒤 녹화 끝. 저장한 프로필(`profiling-data.*.json`)을 읽어 셌다. 전 · 후 한 번씩이다
- 공유하면 보관함으로 넘어가 지도가 보이는 채 완료되는 경우는 실제로 드물다. 같은 폰에서 공유해야 해 지도 탭으로 바로 돌아오는 방식으로 쟀다
- 개발 빌드라 ms는 실제보다 크다. 비교는 횟수로 본다

| | 전 `45f7289` | 후 `589cd71` |
|---|---|---|
| 녹화에 남은 커밋 수 | 24 (22초) | 11 (10초) |
| `MapScreen`이 다시 그려진 커밋 | 15 | 4 |
| └ 탭 바뀜(`isActive`) | 2 | 2 |
| └ 보관함 갱신과 같은 커밋 | 4 | 0 |
| └ `MapScreen` 자기 상태 변화 | 9 (0.8 · 1.7 · 3 · 5초로 벌어지며 두 번) | 2 (지도로 돌아와 다시 받기 1 · 새 장소 1) |
| `MapScreen` 렌더 시간 합 | 약 1,884ms | 약 559ms |
| `MapScreen` 한 번 렌더 | 98 ~ 208ms(대부분 110ms 안팎) | 108 ~ 211ms |

- `MapScreen`이 그려질 때마다 시트 · 지도 · 목록까지 컴포넌트 1,464개가 함께 다시 그려진다(전 · 후 같음). 한 번의 비용은 그대로이고, 횟수가 15 → 4로 줄었다
- 전의 "자기 상태 변화" 9번은 매번 훅 두 개가 함께 바뀌었고 간격이 점점 벌어진다. 지도가 스스로 저장 장소를 여러 번 다시 받던 것(공유 처리 중 · 완료 뒤)으로 본다. 후에는 store가 받고 바뀐 것이 있을 때만 지도가 그린다
- 후의 녹화는 마지막 커밋(새 장소, 10.3초)에서 끝난다. 그 뒤 10초 동안 다시 그린 것이 없어 Profiler에 커밋이 남지 않았다


## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
MapScreen이 직접 든 저장 장소 상태 | \bset(?:Is)?SavedPlaces(?:Loading)?(?:LoadFailed)?\b | src/pages/map
지도 저장 장소 다시 받기 신호 | savedPlacesRefreshSignal | src/pages/map
지도 저장 장소 바뀜 콜백 | onSavedPlacesChanged | src/pages/map
저장 장소를 직접 불러오는 곳 | getSavedPlaces\(\) | src
MapScreen useState | \buseState[<(] | src/pages/map/MapScreen.tsx
MapScreen effect | \buse(?:Layout)?Effect\( | src/pages/map/MapScreen.tsx
지도 🤝 주석 | 🤝 | src/pages/map
MapScreen useRef | \buseRef[<(] | src/pages/map/MapScreen.tsx
```
- 기준값(`45f7289`): 저장 장소 상태 10개(1파일), 다시 받기 신호 3개(1파일), 바뀜 콜백 4개(2파일), 직접 불러오는 곳 10개(8파일), MapScreen `useState` 22개, effect 8개, 지도 🤝 16개(3파일, MapScreen 14개), MapScreen `useRef` 7개
- 최종값(6단계, 5단계까지 커밋한 뒤): 저장 장소 상태 0개, 다시 받기 신호 0개, 바뀜 콜백 0개, 직접 불러오는 곳 9개(7파일), MapScreen `useState` 7개, effect 4개, 지도 🤝 9개(3파일), MapScreen `useRef` 0개. 렌더 수는 지도 저장 장소 폴링 2번 동안 React 커밋 · 바텀시트 · 지도 렌더 4 → 0, 저장 장소 요청 5 → 1이고 지도 검색 입력은 그대로다. MapScreen은 1,029줄 → 736줄
- 둘째~넷째 줄은 #805 계획 파일의 지표를 이어받았다. 다섯째~일곱째 줄은 범위를 MapScreen 전체 기준 2로 넓히며 더했다. 마지막 줄(`useRef`)은 3단계 카메라에서 ref 4개를 옮기며 더했다(기준값은 `45f7289`에서 잼)

## 결정 기록
<!-- YYYY-MM-DD · 결정 · 이유. 중요한 선택을 할 때마다 한 줄씩 -->
- 2026-12-29 · 기준 커밋은 #830의 마지막 커밋 `45f7289`로 한다 · 이슈 #831에 적은 대로. #805 계획 파일은 `bcc36dd`를 기준으로 적었지만, 그 사이 #830이 지도 구조를 바꿔 이번 작업의 효과만 보려면 #830 끝에서 재야 한다
- 2026-12-29 · `refactor/#830`에서 따고 PR base도 `refactor/#830`으로 연다 · #830 결정 기록대로. #830이 `refactor/#756`에 머지되면 `refactor/#756`을 merge해 base를 바꾼다(squash 머지라 rebase하면 #830 커밋이 다시 들어옴)
- 2026-12-29 · 1단계: 지도는 store와 같은 일(폴러 구독 · 완료 감지 · 다시 받기 · 폴더 소속 맞추기)을 따로 하고 있다. 옮기면 공유 완료 뒤 다시 받기 횟수(5 → 1), 숨은 채 받기, 첫 요청 전 로딩이 달라진다 · 2단계에서 정할 것 세 가지를 뽑았다
- 2026-12-29 · 범위를 저장 장소 store 적용에서 MapScreen 전체 기준 2 적용으로 넓히고, #830에서 넘겨받은 것을 적는다. 1단계를 다시 연다 · 이슈 제목이 "지도 화면에 기준 2 적용"이고 수정 항목은 저장 장소만 적혀 있었다(사용자 확인). #830이 MapScreen 나누기를 "상태를 store·훅으로 옮긴 뒤"로 미뤄, 이번에 상태를 옮겨야 다시 볼 수 있다
- 2026-12-29 · 1단계(기준 2 후보): 위치 · 검색 · 카메라는 훅 조건에 맞고 MapScreen에서 부른다. 페이지 스택 · 뒤로가기는 조건에 맞지만 검색과 맞물려 따로 정한다. 목록 · 핀 계산은 이미 순수 함수라 그대로 둔다 · 묶음마다 상태 · effect · 쓰는 곳을 세어 기준 2에 맞췄다
- 2026-12-29 · 2단계: 공유 완료 뒤 다시 받기는 store 값(1번)을 따른다 · #805(#808 리뷰)에서 백엔드가 장소 저장과 완료를 한 트랜잭션으로 묶어 정한 값이다
- 2026-12-29 · 2단계: 북마크를 바꾼 뒤 다시 받기는 `PlaceDetailSection`이 `refreshSavedPlaces()`를 직접 부른다 · store가 있어 MapScreen을 거칠 이유가 없고, `onSavedPlacesChanged` prop이 없어진다
- 2026-12-29 · 2단계: 회원이면 `items === null`(첫 응답 전)을 불러오는 중으로 본다 · 첫 요청 전 한 번 그릴 때 "저장한 장소 없음"이 잠깐 보이지 않게
- 2026-12-29 · 3단계 순서는 위치 → 검색 → 카메라, 페이지 스택 · 뒤로가기는 그 셋을 뺀 뒤 정한다. 훅이 MapScreen 상태를 바꿔야 하면 콜백으로 받고 그 상태를 가지지 않는다 · 1단계 제안 그대로(사용자 확인)
- 2026-12-29 · 위치 훅은 `analytics`를 넘겨받는다 · MapScreen이 이미 `useScreenAnalytics('map')`를 부르고 있어 같은 화면 분석 객체를 둘 만들지 않는다
- 2026-12-29 · 위치 훅 테스트는 훅 단독이 아니라 MapScreen을 그려 지도가 받는 값으로 본다 · 옮기기 전 코드에서도 같은 테스트를 돌려 동작이 같은지 확인하려고
- 2026-12-29 · 위치 훅은 `src/pages/map/`에 두고 App.tsx는 그대로 둔다 · App은 권한을 묻기만 하고 지도 이동 · 지도 안내 문구가 없다. 둘이 같이 쓰는 권한 함수는 이미 `src/lib/location-permission`에 있다
- 2026-12-29 · 검색 훅은 검색(검색어 · 포커스 · 결과 · 서버 검색 · 늦은 응답 버리기)만 갖고 카테고리 · 분석 이벤트는 갖지 않는다. 결과 뒤의 일(카테고리로 거르기 · 이벤트 · 상세 닫기 · 높이 · 카메라)은 MapScreen이 `onResult`에서 한다 · 훅이 무엇을 가질지 먼저 정하고 이벤트는 그에 따랐다(사용자 지적). 카테고리는 칩 · 핀 · 목록 · 폴더가 함께 쓰는 배치 상태다. 이벤트 위치는 "포도와 얘기할 것"에 남겼다
- 2026-12-29 · 카메라 훅과 위치 훅은 합치지 않는다 · 같이 쓰는 상태가 없고(내 위치 이동은 네이티브가 하고 카메라 훅은 지도가 알린 카메라로만 안다), 바뀌는 이유가 다르다(권한 정책 vs 시트 배치 · 지도 옮기기). 두 이동이 서로를 알아야 하는 요구가 생기면 다시 본다
- 2026-12-29 · 카메라 훅은 보이는 범위(`visibleBounds`)를 갖고, "맞춰" 신호만 보내며 맞출 점은 MapScreen이 고른다 · 범위는 카메라와 한 소식으로 온다. 맞출 점을 고르려면 검색 · 폴더 · 카테고리를 알아야 해 카메라 일이 아니다
- 2026-12-29 · 숨은 탭의 카메라 소식 무시는 카메라 훅이 아니라 MapScreen이 한다 · 처음엔 훅에 넘기려 했으나, 숨었을 때 무시하는 지도 소식이 카메라 · 지도 오류 · 끌기 세 개라 지도 전체의 규칙이다(사용자 질문으로 확인)
- 2026-12-29 · 페이지 스택 · 높이 · 뒤로가기는 지금 그대로 두고 3단계를 마친다 · 훅으로 빼면 스택과 높이를 한 훅으로 묶어야 하는데 이득이 작고(상태 2 · effect 2), 5단계 Section 나누기에서 이 함수를 누가 부를지 바뀔 수 있어 그때 다시 본다. 처음에 "기준 1이 Screen에 두라고 했다"고 설명했으나 기준 1은 훅을 막지 않는다(사용자 지적으로 바로잡음)
- 2026-12-29 · 안드로이드 뒤로가기 공용 훅은 새 이슈로 넘긴다 · 지도 · 히스토리 · 보관함 세 화면을 같이 고쳐야 효과가 있는데 이번 범위(지도만)를 넘는다
- 2026-12-29 · `mapHeight`는 MapScreen에 두고 🤝만 단다 · 재는 View가 MapScreen 것이라 MapScreen만 잴 수 있고, 시트 배치를 거쳐 여러 영역이 쓴다. 상태 1개 · effect 없음이라 훅 조건에 못 미친다
- 2026-12-29 · `PlaceDetailSection` · `MapBottomSheet`는 이번 브랜치에서 고치지 않고 "포도와 얘기할 것"에 남긴다 · 장소 상세는 장소 상세 화면과 같이 고쳐야 효과가 있어 지도 범위를 넘고, 시트 끌기 상태는 기준 2에서 애니메이션 상태를 어떻게 셀지 먼저 정해야 한다. 이슈는 포도와 얘기한 뒤 정한다(사용자 결정)
- 2026-12-29 · 5단계: MapScreen을 지도 · 시트 · 시트 위 버튼 Section 셋으로 나누지 않는다 · 남은 상태 7개 · 훅 3개를 모두 두 영역 이상이 써서 MapScreen에 남고, 나누면 세 Section이 받은 props를 거의 다 넘기기만 한다(기준 1 "나누지 않는 경우"). 바텀시트 안을 페이지마다 나눈 것은 #830에서 이미 했고, 세 Section 안은 #830 계획 파일 194줄의 확정되지 않은 비서 메모였다(사용자 확인)
- 2026-12-29 · 5단계: 목록 시트 110ms 멈춤은 다시 재지 않는다 · 다시 그리는 범위가 #830과 같아(훅을 MapScreen에서 부르고 `snapIndex`도 MapScreen에 있음) 같은 값이 나온다. 줄이는 일은 `memo` 조건이 정해진 뒤 따로 한다(사용자 판단)
- 2026-12-29 · 장소 상세의 `guestReelsByPlace` prop을 지우고 세션의 `isGuest`로 본다 · MapScreen이 늘 `{}`/없음만 넘겼고 장소 상세가 이미 세션에서 비회원 여부를 읽고 있었다. 비회원 예시 게시물은 더 보여 주지 않는다(사용자 확인)
- 2026-12-29 · 비회원 시트 로그인 안내(끌어 놓을 때 · 끝까지 올렸을 때)를 MapScreen에서 시트로 옮기고 시트가 `showGuestLoginPrompt()`를 직접 부른다 · 안내 모듈이 "어디서든 직접 부르기"로 만들어져 있고 `SearchBar`도 그렇게 쓴다. "비회원이 시트를 올리려 한다"는 시트의 동작이다. 효과만 지우면 손잡이 탭으로 올릴 때 안내가 빠져 둘 다 옮겼다(사용자 확인)
- 2026-12-29 · 폴더를 그릴 모양으로 바꾸는 코드를 `toFolderListItem`(`src/lib/usePlaceFolders.ts`)으로 모으고, 폴더 상세는 원천 폴더를 받아 직접 바꾼다 · 같은 코드가 세 곳에 있었고, 그리기용 모양은 그리는 쪽만 쓴다(폴더 목록 · 고르기 시트와 같은 방식). 폴더 상세가 직접 바꾸는 쪽은 사용자 확인. 장소 열기 `viewContext` 중복은 보관함 · 이벤트 위치와 엮여 이번에는 두기로 비서가 제안했다
- 2026-12-29 · 스택에서 한 종류의 페이지를 빼는 계산을 `removeLayer`로 모은다. 핸들러와 render 함수는 그대로 둔다 · 핸들러는 여러 영역 상태를 같이 바꾸는 중계라 기준 1대로 Screen에, 안의 같은 계산만 기준 2의 순수 함수로. 숨은 탭 거르기는 `MapView`로 옮긴다(사용자 선택)
- 2026-12-29 · 숨은 탭의 지도 소식 거르기를 `MapView`의 `enabled`로 옮긴다 · 3단계에서 "지도 전체의 규칙"이라 MapScreen에 뒀던 것을, 그 소식을 처음 받는 지도 컴포넌트에 둔다(사용자 선택)
