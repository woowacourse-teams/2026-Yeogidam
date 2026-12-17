---
branch: refactor/#764
base: 409b82a8
head: 62a8a70e
measured: 62a8a70e
date: 2026-12-13
---

# 지도 화면이 직접 그리던 지도·내 위치 버튼·안내를 표시 컴포넌트로, 장소 거르기 계산을 순수 함수로 옮겼다 (#764)

> 지도 화면 구조 개선(#768)의 세 번째이자 마지막 작업이다. #766 폴더, #765 시트 다음이다. PR은 중간 브랜치 `refactor/#768`로 올린다. 그림은 OpenPencil `design_system` Map 페이지의 「#764 PR · 지도 화면 분리 비포/애프터 (그림 위주)」에 있다.

## 문제

`MapScreen.tsx`(1,128줄)는 #765 뒤에도 서로 관계없는 일을 한 함수에 다 갖고 있었다.

- `renderMap`(약 145줄) 안에 네이티브 지도 JSX가 그대로 있었다. 값 20여 개를 넘기고, 핀 목록을 네이티브용 JSON으로 바꾸고, 지하철역·줌별 스타일 같은 지도 전용 상수와 네이티브 이벤트 4개 처리까지 들어 있었다. 지도 모양 하나를 고치려 해도 화면 파일을 열어야 했다.
- `renderMapPage`(약 110줄) 안에 내 위치 버튼(아이콘, 시트 위치에 따라 흐려지는 계산, 스타일)과 지도 안내 JSX가 그대로 있었다.
- `renderMap` 앞 약 550줄에 위치 권한, 저장 장소 불러오기, 장소 거르기 계산(`useMemo` 안의 if·filter), 검색·폴더 핸들러, 뒤로가기가 이어 붙어 있었다. 시트 목록과 뒤로 스와이프 미리보기 목록은 같은 지도 범위 비교를 따로 하고 있었고, 핀 색 규칙(가장 최근에 담은 폴더 색)은 테스트가 없었다.
- 아무도 넘기지 않는 prop(`onDeleteGuestPlaces`, #446에서 App 쪽 없이 다시 들어옴), 이름만 바꾼 별칭(`activeCategory`·`isCurrentPage`), 만들어 넘기기만 하는 값(`sheetTranslateY`), 안 쓰는 스타일, 하는 일 없는 감싸는 View가 남아 있었다. 그 View는 검색창 옆 빈 곳의 터치를 삼켜 지도를 끌 수 없게 했다.

## 선택지와 결정

**지도 위 요소(내 위치 버튼·검색창·칩·안내)를 어떻게 나눌지**

| 선택지 | 장점 | 단점 |
|---|---|---|
| A. 계획대로 `MapOverlay` 하나로 묶기 | `renderMapPage`가 `<MapOverlay>` 한 줄이 된다 | 검색창·칩에 줄 값 7개를 `MapOverlay`가 받아 넘기기만 해 기준 1-5("props가 지나가기만 하면 경계를 잘못 그은 것")에 걸린다 |
| B. 직접 그리는 덩어리만 표시 컴포넌트로 | 넘기기만 하는 props가 없다. 버튼 아이콘·흐려짐 계산·스타일 약 90줄이 빠진다 | `MapOverlay`라는 이름이 안 생기고, 검색창·칩 배치(약 40줄)는 `renderMapPage`에 남는다 |
| C. `MapOverlay`는 겹쳐 놓기만(children) | 기준 1-5를 피한다 | 배치 View 두 겹뿐이라 얻는 게 적고, 버튼·안내는 따로 정리해야 한다 |

결정: B. 이미 컴포넌트인 검색창·칩은 자리에 놓기만 하고, MapScreen이 직접 그리던 내 위치 버튼과 안내만 `CurrentLocationButton`·`MapMessage`로 뺐다. 네이티브 지도는 `MapView`로 옮기되, 카메라 계산(ref 3개)·핀 누름 분석 이벤트·"지금 화면일 때만" 검사처럼 화면 상태를 바꾸는 일은 `renderMap`에 남겼다. 표시 컴포넌트가 화면 상태를 정하지 않게 하려는 것이다. 뒤로 스와이프 미리보기 때문에 시트가 페이지마다 지도를 그리는 render 함수 구조는 그대로 두었다.

**`MapScreen`의 상태·로직 약 550줄을 어떻게 줄일지**

| 선택지 | 장점 | 단점 |
|---|---|---|
| 상태를 다른 컴포넌트로 옮기기 | 기준 1의 목표("상태를 쓰는 곳 가까이")에 맞다 | 27개를 하나씩 따라가 보니 거의 다 지도·시트·지도 위 요소 중 둘 이상이 같이 써서 옮길 곳이 없었다 |
| 저장 장소·위치 권한을 훅으로 빼기 | 상태 4개·effect 2개 등이 통째로 빠진다 | 훅은 기준 1에 없어 팀과 정하기로 했다(12/09). 저장 장소는 다섯 곳이 각자 불러와 훅이 아니라 공유 저장소가 답이다 |
| 계산 본문만 순수 함수로 빼기 | 기준 1 안이다(`getSheetLayout`·`mapSearch.ts`와 같은 방식). 화면 없이 테스트할 수 있다 | `useMemo`와 상태는 그대로라 줄어드는 양이 적다 |

결정: 순수 함수. `src/pages/map/mapPlaces.ts`에 6개(`getFolderScopedPlaces`·`getPinColorByPlaceId`·`getPlaceList`·`getBackPlaceList`·`getCameraFitPointsJson`·`isInVisibleBounds`)를 두고, `useMemo`·의존 값·상태는 `MapScreen`에 그대로 두어 다시 계산하는 때와 렌더 수를 바꾸지 않았다. 처음에는 카메라 쪽 JSON 변환만 빼고 "검색 결과 → 열린 폴더 → 맞추지 않음" 판단과 미리보기 목록은 화면에 남겼는데, 규칙이 함수 안에 들어가야 테스트로 드러나서 다시 나눴다. 폴더 거르기와 핀 색은 합치지 않았다. 합치면 검색 중 핀 색이 옛 값이 되고 다시 계산하는 횟수가 늘어난다.

### 단계별 결정

**9-1. 네이티브 지도 → `MapView`**
- 네이티브 지도 JSX, 핀 목록 JSON(`savedPlacesJson`), 지도 전용 상수(지하철역·줌별 스타일·로고 위치), 스타일(`map`·`mapViewport`)을 옮겼다. `MapCamera` 타입도 `MapView`에서 내보낸다.
- 네이티브 이벤트는 `onPressMarker(placeId, camera)`·`onCameraChange(camera, bounds | null)`·`onPanStart`·`onMapError(message)`로 바꿔 알린다. 제스처 중에 뒤집혀 오는 범위는 `MapView`가 `bounds = null`로 바꾼다.
- `renderMap` 안의 `mapHeight > 0` 검사를 지웠다. 시트(`MapSheetStackSection`)를 `mapHeight > 0`일 때만 그려서 `renderMap`도 그때만 불리므로 늘 참이었다.

**9-2. 내 위치 버튼·지도 안내 → `CurrentLocationButton`·`MapMessage`**
- 버튼은 흐려짐 계산·아이콘·스타일 7개를, 안내는 문구·스타일 2개를 가져갔다.
- 버튼의 바닥 위치(`sheetBottomOffset + sheetHeight + 16`)와 안내의 `top`은 `renderMapPage`가 계산해 넘긴다. 안내를 보일지(`mapMessage ?`), 닫을 때의 분석 이벤트(`close_message`)와 `setMapMessage(null)`도 `renderMapPage`에 남겼다. 표시 컴포넌트가 보일지 말지와 화면 상태를 정하지 않게 하려는 것이다.
- 버튼 쪽 `mapHeight > 0` 검사도 9-1과 같은 이유로 지웠다.
- 이름 `MapMessage`는 그대로 두었다. `mapMessage` 상태, `close_message` 이벤트와 짝이 맞고, 이 저장소에서 "Notice"는 공지·안내 화면을 뜻한다. 안내에 뜨는 것은 오류뿐이다(저장 장소 불러오기 실패, 위치 권한 확인 실패, 네이티브 지도 오류).
- `renderMapPage` 이름도 그대로 두었다. 지도는 `renderMap`이 맨 뒤에 따로 그려서 "지도까지 그리는 페이지"처럼 읽힐 수 있지만, 받는 타입 `MapPageState`, 시트 쪽 prop `renderPage`와 짝이 맞는다.

**9-2 뒤. 검색창·칩을 감싼 안쪽 빈 View 제거**
- 검색창·칩은 View 두 겹 안에 있었다. 확인해 보니 지도는 따로 맨 뒤 층에 있고, 시트는 absolute이며, 시트는 칩 아래에서 멈춰 검색창과 겹치지 않는다.
- 안쪽 View는 스타일이 없어 모양에 영향이 없었다. 흐려짐 애니메이션을 지울 때(`1a9df6c9`) 남은 상자로 본다. 그런데 터치를 받는 기본값이라 화면 맨 위~칩 아래 띠의 빈 곳(상태바, 검색창 양옆, 검색창과 칩 사이) 터치를 삼켜 지도를 끌 수 없게 했다. 지웠다.
- 바깥 View(`searchOverlay`)는 `box-none`이라 터치를 막지 않고, 지우면 안드로이드 elevation 순서를 다시 봐야 해서 남겼다.
- 동작이 바뀌는 유일한 변경이라 따로 커밋했다(`f022a344`). 그림: OpenPencil Map 「#764 · 검색창을 감싼 View 두 겹 (막힌 띠)」

**10-1. 그냥 지워도 되는 것**
- 별칭 `activeCategory`(= `selectedCategory`)·`isCurrentPage`(= `isActive`)와 안 쓰는 스타일 `inactiveContainer`를 지웠다.
- `onDeleteGuestPlaces` prop을 지웠다. #404에서 App의 `deleteGuestPlaces`와 함께 생겼고, #444 비회원 로직 정리에서 App 쪽이 지워졌는데, #446에서 `MapScreen` prop만 다시 들어와 늘 `undefined`였다.
- `sheetTranslateY`를 지웠다. `MapScreen`은 만들어 넘기기만 했고, 시트는 받은 값을 처음 그릴 때 `setValue(middleOffset)`로 맞췄다. 안 받으면 `new Animated.Value(middleOffset)`로 만들어 처음 위치가 같다. 시트를 그리는 곳은 `MapScreen` 하나라 시트의 `translateY` prop과 렌더 중 `setValue` 하던 코드도 지웠다. 그 prop을 넘겨 `setValue`를 엿보던 `mapPageSwipe` 테스트는 `Animated.Value.prototype`을 엿보게 바꿨다(확인 내용은 같다).
- 시트 목록과 미리보기 목록의 같은 지도 범위 비교 4줄을 `isInVisibleBounds(place, bounds)`로 합쳤다.

**10-2. 시트의 비회원 장소 지우기 분기 제거**
- 늘 `undefined`인 `onDeleteGuestPlaces` 때문에만 있던 분기다. `canOpenDetailMore`는 `guestReelsByPlace === undefined`(회원)로, 지우기 버튼은 `bookmark.toggle()`만, `isBookmarked`는 `bookmark.isBookmarked`로 줄었다. 회원은 지우기 = 북마크 해제, 비회원은 버튼 없음 그대로다.
- 비회원 분기를 타던 `mapPageSwipe` 테스트는 실제로 타는 회원 길(`bookmark.toggle` 호출)을 보게 바꾸고, "비회원 장소 상세에는 지우기 버튼이 없다" 테스트를 더했다.

**10-3. 장소 거르기 → 순수 함수**
- 위 표의 결정대로 `mapPlaces.ts`에 6개를 두었다. 폴더를 따로 만들지 않고 화면 폴더 바로 아래에 두었다. 다른 화면도 로직 파일을 그 자리에 둔다(`mapSearch.ts`·`placeDetailFormat.ts`·`shareStatusMessages.ts`).
- 시트 목록 이름에서 옛 시트 이름(`PlaceResultSheet`)의 흔적인 "result"를 뺐다. `resultPlaces` → `placeList`, `resultEmptyState` → `placeListEmptyState`. 지도 코드가 이미 쓰는 "place list"(`SavedPlaceList`·`PlaceListRow`), 뒤로 스와이프가 쓰는 "back"(`backPlaces`·`isBackPreview`)에 맞췄다.

**상태 점검 (10단계 중)**
- 27개를 하나씩 보았는데, 다른 값으로 계산할 수 있는(파생) 상태는 없었다.
- 합칠 수 있는 것은 저장 장소의 불러오는 중+실패(저장 장소와 함께 보류)와 카메라 위치+줌(기준 2)이다.
- 시트 상태 복사본 2개(`isPlaceDetailVisible`·`isSheetExpanded`)와 숫자 신호 9개는 기준 2다.
- `hasActiveSearch`는 바깥 `searchKeywordStore`를 요약한 값으로, 검색어를 칠 때마다 화면이 다시 그려지지 않게 일부러 둔 것이다.

**11. 🤝 주석**
- 같이 쓰는 상태 16곳에 `// 🤝 무슨 상태인지. 누가 같이 쓰는지` 한 줄씩 달았다.
- 처음엔 시트 상태 복사본·숫자 신호에 `// 기준 2:`를 달아 🤝와 섞었는데, AGENTS.md에서 둘은 같은 뜻이라 🤝로 통일했다. 그다음 "누가 쓰는지"만으로는 무슨 상태인지 알 수 없어 "무슨 상태인지"를 앞에 더했다. 나중에 정리할 후보라는 내용은 계획 파일에만 둔다.
- `mapHeight`와 `searchKeywordStore`에는 달지 않았다.

### 계획을 바꾼 것
- 처음 계획의 9-2는 `MapOverlay` 하나였다. 위 표의 이유로 B로 바꿨다.
- 10단계(상태·effect 정리)는 처음 계획에 없었다. 상태·로직 약 550줄이 화면 대부분을 차지해서 9단계 뒤에 넣었다.
- 처음엔 10-3~10-5를 훅(`useMapPlaces`·`useSavedPlaces`·`useCurrentLocation`)으로 계획했다. 12/09 결정(훅은 기준 1을 넓히는 일이라 팀과 정한다)을 놓친 것이라, 10-3은 순수 함수로만 하고 10-4(저장 장소)·10-5(위치)는 보류했다.
- 처음 계획의 9-3(🤝 주석)은 10단계 뒤 11단계로 옮겼다. 지우고 옮긴 뒤 남은 모양에 달아야 해서다.
- 핵심 지표 "폴더 컴포넌트"의 경로를 `src/pages/map/components`로 좁혔다(아래 핵심 지표 참고).

## 결과

### 핵심 지표

| 지표 | 이전 | 이후 |
|---|---:|---:|
| MapScreen 안의 네이티브 지도 JSX | 1 | 0 |
| 바텀시트 props 수 | 36 | 34 |
| MapScreen 상태 수 | 27 | 27 |
| 폴더 컴포넌트 | 8 | 8 |

- 네이티브 지도 JSX 1 → 0: 지도 모양·이벤트를 고칠 때 `MapView.tsx`(183줄)만 열면 된다.
- 바텀시트 props 36 → 34: 아무도 넘기지 않던 `onDeleteGuestPlaces`와 넘기기만 하던 `translateY`가 빠졌다.
- MapScreen 상태 27 → 27: 의도한 결과다. 상태는 둘 이상이 같이 써서 옮길 곳이 없었고, 숫자 신호·시트 상태 복사본·카메라 명령 정리는 기준 2로 넘겼다.
- 폴더 컴포넌트 8 → 8: #764 범위 밖이다. 지표 경로를 `src/pages/map/components`로 좁혔다. 순수 함수 `getFolderScopedPlaces`가 정규식에 걸려 8 → 9로 잘못 나왔기 때문이다(기준 커밋 값은 같다).

정규식과 범위는 계획 파일 `refactor-metrics` 블록 그대로다.

### 렌더 수

변화 없음(회귀 없음). 지도 검색 4번 입력 중 React 커밋 4, 바텀시트 렌더 1, 지도 렌더 1이 전후 같다. 보관함 렌더 수 테스트(`savedBoxRenderCount`)는 기준 커밋에서도 실패하던 것이라 이번 변경과 관계없다.

### 실기기 측정

기기에서 동작만 확인했다(검색창 옆 빈 곳에서 지도 끌기, 시트 처음 높이와 끌기). 수치는 재지 않았다.

> TODO(작성자): 실기기 측정 고려 — 지도 검색 입력: 지도 탭 검색창에 "카페" 입력, 키 입력 1회당 커밋 시간·렌더된 컴포넌트 수(React DevTools Profiler). 구조 정리가 목표이고 Jest 렌더 수가 같아 생략해도 된다.

### 코드 구조

| 지표 | 이전 | 이후 |
|---|---:|---:|
| `MapScreen.tsx` LOC (빈 줄 제외) | 1085 | 845 |
| `MapSheetStackSection.tsx` LOC | 1306 | 1289 |
| 앱 소스 파일 수 | 170 | 174 |
| 파일당 평균 LOC | 172 | 169 |
| 앱 코드 LOC (빈 줄 제외) | 29194 | 29408 |
| 테스트 케이스 | 483 | 500 |

- `MapScreen.tsx`는 빈 줄을 빼고 240줄(1,085 → 845), `wc -l`로는 245줄(1,128 → 883) 줄었다. 그 코드는 새 파일 4개(`MapView`·`CurrentLocationButton`·`MapMessage`·`mapPlaces.ts`)로 갔다.
- 앱 코드 전체는 214줄 늘었다. 새 파일마다 props 타입과 import가 생기고, 🤝 주석과 함수 주석이 더해졌기 때문이다.
- 테스트 17개 중 16개는 `mapPlaces.test.ts`다. 테스트가 없던 핀 색·폴더 거르기·목록 범위 규칙을 덮는다. 나머지 1개는 "비회원 장소 상세에는 지우기 버튼이 없다"다.

## 변경 파급

리팩토링 직전 `src/pages/map`을 건드린 기능·버그 PR 30개는 평균 8.9개(중앙값 7개) 파일을 고쳤고, 67%가 화면 2곳 이상을 함께 고쳤다. 머지 뒤 효과는 PR 머지 후 측정한다.

## 흐름

| 커밋 | 한 일 | 앱 LOC | 테스트 |
|---|---|---:|---:|
| `c0bd6eba` | 네이티브 지도 JSX → `MapView` | 29285 | 483 |
| `fe5d255b` | 내 위치 버튼·지도 안내 → 표시 컴포넌트 | 29327 | 483 |
| `f022a344` | 검색창·칩을 감싼 빈 View 제거(동작 변화) | 29325 | 483 |
| `e9aa5c8b` | 별칭·안 쓰는 prop·시트 위치 값 정리 | 29305 | 483 |
| `c7f17842` | 시트의 비회원 지우기 분기 제거 | 29296 | 484 |
| `ef571828` | 장소 거르기 계산 → 순수 함수 | 29395 | 500 |
| `d59655e3` | 공유 상태에 🤝 주석 | 29408 | 500 |

단계마다 바꾸기 전과 후가 같은지 임시 스냅샷 테스트(`tmpMapViewSnapshot`)로 확인했다.
- 9-1: 네이티브 지도 props, 시트에 가는 값, 화면 트리를 이벤트 9가지마다 비교했다.
- 9-2: 세 경우(끄는 중이라 시트 위치가 애니메이션 값인 페이지, 안내 닫기, 내 위치 버튼 누르기)를 더해 바꾸기 전 기준을 다시 찍고 비교했다.
- 10-1~10-3: 같은 스냅샷으로 핀 색, 시트 목록(`places`·`backPlaces`·`emptyState`), 카메라 맞출 점이 그대로인지 보았다.
- 11단계 뒤에 테스트를 지웠다(커밋하지 않았다).

그 밖의 확인: 단계마다 지도 테스트 묶음, 타입 검사, lint(오류 0, 경고 수 그대로)를 돌렸다. 마지막에 `npm test` 전체 568개가 통과했다(`savedBoxRenderCount`만 실패, 기준 커밋에서도 실패).

## 남은 일과 트레이드오프

- 상태 수는 그대로다. 숫자 신호 9개, 시트 상태 복사본 2개(상세 열림·펼침), 카메라 위치·줌을 정리하는 일은 기준 2에서 한다.
- 저장 장소 불러오기와 위치 권한을 훅으로 빼는 일(10-4·10-5)은 보류했다. 저장 장소는 보관함과 같이 쓰는 공유 저장소로 포도와 정한다.
- `getBackPlaceList`는 지도 범위를 모르면 전부 보여 주고 `getPlaceList`는 빈 목록을 보여 준다. 이 차이는 #130·#446부터 있었고 이유는 기록에 없다. 바꾸지 않고 함수 주석과 테스트로 드러냈다.
- `PlaceDetailScreen`에도 늘 `undefined`인 `onDeleteGuestPlaces`가 남아 있다(장소 상세 범위).
- `SavedPlaceList.tsx`의 `getPlaceResultEmptyState`에도 "result"가 남아 있다(이름 정리 = 기준 3).
- 저장 장소를 못 불러왔을 때 안내가 지도 위와 시트 두 곳에 뜬다. 따로 볼 일이다.
- `onOpenReel`처럼 `MapScreen`이 받아 시트에 넘기기만 하는 prop이 남아 있다. App이 화면 이동을 상태(`detailLayers`)로 갖는 구조에서 오는 것이라 이번 범위 밖이다.
## 한 줄 요약 (이력서용)

지도 화면이 직접 그리던 네이티브 지도·내 위치 버튼·안내를 표시 컴포넌트 3개로, 장소 거르기 계산을 테스트한 순수 함수 6개로 옮겨 `MapScreen`을 1,128줄에서 883줄로 줄였다.
