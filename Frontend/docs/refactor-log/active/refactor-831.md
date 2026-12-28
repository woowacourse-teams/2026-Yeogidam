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
- MapScreen을 지도 · 시트 · 시트 위 버튼 Section 셋으로 나누기. #830 결정: "지도와 시트가 같이 쓰는 상태(카메라 등)를 store·훅으로 옮긴 뒤(#831 이후) 나눈다", "저장 장소 불러오기가 store로 빠진 뒤 다시 본다"
- 저장 장소 🤝 주석 지우기. #830 6단계 결정에는 3개라고 적었다. 지금 MapScreen에 2개(저장 장소 목록, 다시 받기 신호)이고, 안내 문구(`mapMessage`) 주석에도 "장소 불러오기"가 들어 있어 함께 고친다
- 목록 시트를 놓을 때(높이 단계가 바뀔 때) 110ms 안팎 멈춤. MapScreen이 다시 그려지는 것으로 보이나 확인하지 않았다. 상태를 옮기면 다시 그리는 범위가 바뀌므로 이번에 다시 본다
- PR #833 리뷰를 기다리는 것: 뒤로가기 버튼 순서("가장 최근에 한 것부터"로 바꿀지), 폴더 줄(`FolderListRow`)의 `onRowPressIn`. 답에 따라 이 브랜치나 따로 이슈로 한다

## 계획
- [ ] 1. 현황 파악: 저장 장소(MapScreen vs store, 정리함), 그리고 기준 2 후보 묶음마다 상태·effect·누가 쓰는지와 기준 2 판단
- [ ] 2. 저장 장소: MapScreen이 store를 읽게 바꾸고 상태 3개 · 신호 · 콜백 지우기
- [ ] 3. 기준 2 후보를 훅·순수 함수로 빼기(1단계에서 고른 것만, 묶음마다 커밋)
- [ ] 4. 🤝 주석 정리(store·훅으로 옮긴 상태는 지움)
- [ ] 5. MapScreen을 Section으로 나눌지 다시 보기(#830에서 넘겨받음). 목록 시트 110ms 멈춤도 다시 재 보기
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

## 비교 기준
- 기준 커밋: `45f7289`
- 렌더 수 시나리오: 지도 저장 장소 폴링(`map.savedPlacesPoll.`), 지도 검색 입력(`map.search.`). 둘 다 이미 있어 새로 추가할 테스트는 없다
- 실기기 기준값: 목표가 성능이 아니라 재지 않는다. 고친 뒤 "측정 권장"이 뜨면 다시 본다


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
```
- 기준값(`45f7289`): 저장 장소 상태 10개(1파일), 다시 받기 신호 3개(1파일), 바뀜 콜백 4개(2파일), 직접 불러오는 곳 10개(8파일), MapScreen `useState` 22개, effect 8개, 지도 🤝 16개(3파일, MapScreen 14개)
- 둘째~넷째 줄은 #805 계획 파일의 지표를 이어받았다. 아래 세 줄은 범위를 MapScreen 전체 기준 2로 넓히며 더했다

## 결정 기록
<!-- YYYY-MM-DD · 결정 · 이유. 중요한 선택을 할 때마다 한 줄씩 -->
- 2026-12-29 · 기준 커밋은 #830의 마지막 커밋 `45f7289`로 한다 · 이슈 #831에 적은 대로. #805 계획 파일은 `bcc36dd`를 기준으로 적었지만, 그 사이 #830이 지도 구조를 바꿔 이번 작업의 효과만 보려면 #830 끝에서 재야 한다
- 2026-12-29 · `refactor/#830`에서 따고 PR base도 `refactor/#830`으로 연다 · #830 결정 기록대로. #830이 `refactor/#756`에 머지되면 `refactor/#756`을 merge해 base를 바꾼다(squash 머지라 rebase하면 #830 커밋이 다시 들어옴)
- 2026-12-29 · 1단계: 지도는 store와 같은 일(폴러 구독 · 완료 감지 · 다시 받기 · 폴더 소속 맞추기)을 따로 하고 있다. 옮기면 공유 완료 뒤 다시 받기 횟수(5 → 1), 숨은 채 받기, 첫 요청 전 로딩이 달라진다 · 2단계에서 정할 것 세 가지를 뽑았다
- 2026-12-29 · 범위를 저장 장소 store 적용에서 MapScreen 전체 기준 2 적용으로 넓히고, #830에서 넘겨받은 것을 적는다. 1단계를 다시 연다 · 이슈 제목이 "지도 화면에 기준 2 적용"이고 수정 항목은 저장 장소만 적혀 있었다(사용자 확인). #830이 MapScreen 나누기를 "상태를 store·훅으로 옮긴 뒤"로 미뤄, 이번에 상태를 옮겨야 다시 볼 수 있다
