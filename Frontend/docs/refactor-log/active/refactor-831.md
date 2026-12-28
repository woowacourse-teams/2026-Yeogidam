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

# 지도 화면이 저장 장소를 store에서 직접 읽는다 (#831)

## 문제
- MapScreen이 폴러를 구독해 저장 장소를 상태 3개(`savedPlaces`, `isSavedPlacesLoading`, `savedPlacesLoadFailed`)로 직접 들고 `getSavedPlaces()`를 부른다. #805에서 만든 저장 장소 store가 있는데 지도는 아직 쓰지 않는다.
- 다시 받을 때는 숫자 신호(`savedPlacesRefreshSignal`)를 올린다. 공유가 끝났을 때와 장소 상세에서 북마크를 바꿨을 때다.
- 장소 상세의 북마크 변경은 콜백(`onSavedPlacesChanged`)으로 MapScreen까지 올라와 신호를 올린다.
- 지도 핀과 시트 목록이 같이 써서 🤝 주석 2개가 붙어 있다. 기준 2 "화면을 넘어 쓰는 데이터는 store에 둔다"에 해당한다.

## 범위
- 바꿀 것: `src/pages/map/` (MapScreen과 장소 상세 Section)
  - MapScreen(지도 핀 · 카메라 · 시트 목록)이 저장 장소 store를 직접 읽는다.
  - `savedPlaces` · `isSavedPlacesLoading` · `savedPlacesLoadFailed` 상태와 그 props를 지운다.
  - `savedPlacesRefreshSignal`, `onSavedPlacesChanged`를 지운다.
  - store로 옮긴 상태의 🤝 주석을 지운다.
- 바꾸지 않을 것
  - 다른 화면(보관함, 장소 상세 화면, 폴더, 공유 상세)을 store로 옮기는 것
  - 사용자가 보는 동작. 다른 화면 자동 갱신처럼 동작이 달라지는 것은 따로 뺀다
  - 지도 검색(`searchSavedPlaces`): 저장 장소 목록이 아니라 검색 결과다

## 계획
- [ ] 1. 현황 파악: MapScreen이 저장 장소를 언제 불러오고(첫 진입 · 탭 활성 · 공유 완료 · 북마크 변경 · 비회원), 어디에 쓰는지. store가 무엇을 주고 언제 다시 받는지와 비교해 동작이 같은지
- [ ] 2. MapScreen이 store를 읽게 바꾸고 상태 3개 · 신호 · 콜백 지우기
- [ ] 3. 🤝 주석 정리
- [ ] 4. 렌더 수 · 핵심 지표 재고 PR 올리기(base `refactor/#830`, #830 머지 뒤 `refactor/#756`으로 바꿈)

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
```
- 기준값(`45f7289`): 저장 장소 상태 10개(1파일), 다시 받기 신호 3개(1파일), 바뀜 콜백 4개(2파일), 직접 불러오는 곳 10개(8파일)
- 아래 세 줄은 #805 계획 파일의 지표를 이어받았다

## 결정 기록
<!-- YYYY-MM-DD · 결정 · 이유. 중요한 선택을 할 때마다 한 줄씩 -->
- 2026-12-29 · 기준 커밋은 #830의 마지막 커밋 `45f7289`로 한다 · 이슈 #831에 적은 대로. #805 계획 파일은 `bcc36dd`를 기준으로 적었지만, 그 사이 #830이 지도 구조를 바꿔 이번 작업의 효과만 보려면 #830 끝에서 재야 한다
- 2026-12-29 · `refactor/#830`에서 따고 PR base도 `refactor/#830`으로 연다 · #830 결정 기록대로. #830이 `refactor/#756`에 머지되면 `refactor/#756`을 merge해 base를 바꾼다(squash 머지라 rebase하면 #830 커밋이 다시 들어옴)
