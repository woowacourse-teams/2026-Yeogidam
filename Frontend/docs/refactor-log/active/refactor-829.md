---
branch: refactor/#829
base: 2cfa6334
started: 2026-12-28
owner: goodsmell
log: written
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 보관함 화면에 기준 2(상태와 로직을 두는 곳)를 적용해 저장 장소와 게시물을 `savedLibraryStore`에서 읽고, 공유 진행, 편집과 삭제, 최근 검색어를 훅으로 뺀다

기준은 `AGENTS.md` "상태와 로직을 두는 곳"(12/18 합의, #806)을 따른다. 이슈 #829, 상위 #758. 기준 1 기록(#773, #797)에서 "기준 2에서 본다"고 넘긴 항목이 출발점이다.

## 문제
- `SavedBoxScreen`(빈 줄을 빼고 1822줄)에 화면 배치와 저장 장소, 게시물 불러오기, 공유 진행 추적, 삭제, 검색 기록 저장이 함께 있다. 상태 22개, `useRef` 20개, effect 16개다.
- #808에서 만든 `savedLibraryStore`를 읽는 화면이 아직 없다. 보관함은 `getSavedPlaces()`와 `getSavedMedia()`를 직접 부르고, 공유가 완료되면 저장 장소를 5번, 게시물을 최대 5번 다시 받는다.
- 저장 장소를 화면의 상태, 모듈 변수 `cachedSavedPlaces`, 기기 캐시 `savedLibraryCache` 세 곳에 따로 둔다. 한 곳에서 지워도 다른 곳에는 남는다.

## 기준 2에 대어 본 결과

순수 함수 → 훅 → 컴포넌트에 둠 순서로 판단했다. 훅을 부르는 자리는 "어디서 부르나" 1~3번을 따른다.

### SavedBoxScreen

| 대상 | 판단 | 이유 |
|---|---|---|
| 저장 장소: `places`, `error`, `isLoading`, `fetchSavedPlaces`, `cachedSavedPlaces`, `hasLoadedPlacesRef` | store의 `useSavedPlaces`로 읽음(어디서 부르나 3번) | 지도, 폴더, 릴스 상세도 같은 장소를 쓴다 |
| 게시물: `postReels`, `postCursor`, `isLoadingPosts`, `postError`, `loadPostPage` | store의 `useSavedPosts`로 읽음(3번) | 화면을 다시 만들어도 남아야 한다 |
| 앱을 켤 때 읽는 기기 캐시: `startupCache`, `hasPostsFromCacheRef` | store가 앱을 켤 때 넣음 | 화면이 따로 들고 있으면, 서버 응답이 오기 전에 지운 장소가 화면에 남는다 |
| 공유 완료 뒤 여러 번 다시 받기: `completedRefreshIds`, `COMPLETED_SAVE_REFRESH_DELAYS_MS` | 지움 | store가 폴러를 구독해 새 완료를 보면 한 번 받는다 |
| 공유 진행 추적: `processingReelId`, `processingReel`, `sharedReels`, 3초 폴링, 스크린 리더 안내, `saveLink` | 훅 `useShareProgress`로 빼고 Screen에서 부름(2번) | 서버 호출이 있고 상태 3개와 ref 8개가 엮여 있다. `saveLink` 안에서만 쓰던 `saveRequestIdRef`를 없앴다. 3초 폴링은 없애고 최근 공유 구독(5초)이 받은 결과로 상태를 확인한다. 스크린 리더 안내는 `useShareAnnouncements`로 빼서 남은 ref가 없다. 최근 공유 줄과 "보관함이 비었는지" 판단이 결과를 같이 쓴다 |
| 편집: `isEditing`, `selectedIds` | 훅 `useSavedBoxEdit`로 빼고 Screen에서 부름(2번) | 토글의 편집 버튼, 그리드, 아래쪽 버튼, 뒤로가기가 같이 쓴다 |
| 삭제: `isDeleting`, `deleteError`, 장소와 게시물 삭제 함수, 삭제 확인창 | 훅 `useSavedBoxDelete`로 빼고 Screen에서 부름(2번) | 서버 호출이 있다. 아래쪽 버튼과 삭제 오류 배너가 같이 쓴다. 확인을 받은 항목을 기억해 두어야 다시 시도할 때 같은 항목을 지울 수 있어, 확인창도 훅에 둔다 |
| 최근 검색어: `recentSearches`, `isRecentSearchesHydrated`와 effect 2개 | 훅 `useRecentSearches`로 빼고 Screen에서 부름(2번) | 상태와 effect 네 개가 엮여 있다. 헤더의 검색과 최근 검색어 누르기가 함께 부르는 `submitSearch`가 검색어를 더한다 |
| 빈 결과 안내 고르기 `emptyResult` | 순수 함수 | 상태 없이 계산만 한다. 54줄이고 값 14개를 본다 |
| 방금 저장한 공유를 최근 공유 앞에 끼우기 `recentRowReels`, 같은 공유 목록인지 보는 `isSameHistoryReels` | 순수 함수. `useShareProgress`가 부름 | 상태 없이 계산만 한다 |
| `ReelProcessingStatus` 객체 만들기(6곳) | 순수 함수 | 같은 다섯 칸을 여섯 번 적었다 |
| 저장 장소와 게시물을 언제 받을지, 받지 못한 것을 배너로 띄울지, 시작 성능 기록 | 훅 `useSavedBoxItems`로 빼고 Screen에서 부름(2번) | 서버 호출이 있고 effect 4개, 상태 1개, ref 2개가 엮여 있다. 그리드, 검색, 빈 결과 안내, 배너, 화면 조회 분석이 결과를 같이 쓴다 |
| `libraryView`, `isSearchOpen`, `selectedCategory`, 당겨서 새로고침 표시, 뒤로가기로 무엇을 닫을지 | Screen에 둠 | 배치 상태다 |
| `AUTH401_001`이 나면 로그인 화면으로 보내기 | 훅이 받은 `onAuthenticationRequired`를 부름 | store에는 화면 이동이 없다 |

### 다른 컴포넌트

| 대상 | 판단 | 이유 |
|---|---|---|
| `RecentSharesSection`의 장소 수 | 그대로 둠 | 이미 훅 `useExtractedPlaceCounts`로 있고 그 영역에서 부른다(1번) |
| `LinkDialogSection`의 입력 글자, 오류, 저장 중 | 그대로 둠 | 서버 호출은 받은 `onSaveLink`가 한다. 이 영역만 쓰는 상태 3개다 |
| `useSavedLibrarySearch` | 자리는 그대로 두고 `useMemo`와 `useCallback`, 돌려주는 값을 정리함 | 이미 훅이고 Screen에서 부른다 |
| 나머지 표시 컴포넌트 | 그대로 둠 | 보여지는 것에 대한 상태뿐이고 서버 호출이 없다. 안에 있는 계산은 이미 순수 함수이거나(`reduceBarScroll`, `getPostTitle`) 한 번만 쓰는 한 줄에서 세 줄이다. 릴스 상세(#827)에서도 이 정도는 그대로 뒀다 |

## 범위
- 바꿀 것
  - `src/entities/info/savedLibraryStore.ts`, `src/entities/info/savedLibraryCache.ts`, `src/entities/content/recent-shares-poller.ts`
  - `src/pages/saved-box/SavedBoxScreen.tsx`, 같은 폴더에 순수 함수 파일, `hooks/`에 훅 파일 추가
- 바꾸지 않을 것
  - 분석 이벤트 이름, 그리고 #829 "고려 사항"과 결정 기록에 적은 것을 뺀 나머지 동작
  - 장소 상세와 지도의 북마크(`usePlaceBookmark`), 릴스 상세의 장소 저장(`saveMediaPlace`)이 store를 거치지 않는 것 → 각 화면에 기준 2를 적용할 때
  - `React.memo`와 `useCallback`을 새로 넣기 → 넣는 조건이 아직 "정하지 않은 것"이다
  - Library를 Saved-box로 바꾸는 이름 정리 → 기준 3

## 계획
- [x] 1. 응답이 버려지는 두 경우(#832 승인 댓글)를 보는 테스트를 먼저 만든 뒤, `savedLibraryStore`가 응답을 넣는 규칙 바꾸기
- [x] 2. `savedLibraryStore`에 게시물 삭제, 시간 초과 확인, 다시 시도 더하기. 폴러에 `markRecentSharesDeleted` 더하기
- [x] 3. 기기 캐시를 store에 넣고 보관함을 store에 연결하기
- [x] 4. `useRecentSearches`, `useShareProgress`, `useSavedBoxEdit`로 빼기. 옮긴 상태의 🤝 주석 지우기
- [x] 5. `emptyResult`, `recentRowReels`, `ReelProcessingStatus` 만들기를 순수 함수로 빼고 테스트하기
- [x] 6. 전체 jest, `npx tsc --noEmit`, eslint, report
- [x] 7. 시뮬레이터에서 바뀐 동작 확인
- [x] 8. PR 올리기(`refactor/#756`으로)

## 비교 기준
- 기준 커밋: `2cfa6334` (`refactor/#756`, #832 머지 직후)
- 렌더 수 시나리오: 보관함(`savedBoxRenderCount`)
- 실기기 측정값(2026-12-30): iPhone 15(iOS 27.2.1), 저장 장소 126곳. 이미 깔린 개발 빌드에 운영 모드(`dev=false`)로 묶은 JS를 불러와, 커밋마다 3번씩 순서를 바꿔 가며 쟀다. 편집 선택부터는 React가 그리는 데 쓴 시간(`actualDuration`)의 중앙값이다

| 동작 | 기준 `2cfa6334` | `useMemo` 지우기 전 `4b056d85` | 끝난 뒤 `e35d47af` |
|---|---|---|---|
| 스크롤 11.6초 동안 JS가 50ms 넘게 멈춘 횟수 (3번 실행) | 2번, 2번, 2번 | 0번, 0번, 0번 | 0번, 0번, 0번 |
| 스크롤 중 JS가 놓친 프레임 (3번 실행) | 7개, 7개, 7개 | 0개, 1개, 1개 | 1개, 1개, 1개 |
| 스크롤 12초 동안 화면이 놓친 프레임 (3번 실행) | 2개, 1개, 3개 | 2개, 2개, 1개 | 0개, 3개, 0개 |
| 스크롤 중 가장 길게 멈춘 시간 | 72ms | 28ms | 35ms |
| 스크롤 중 JS FPS | 59.6 | 60.1 | 60.1 |
| 편집 선택 1번 | 78.4ms | 77.6ms | 79.3ms |
| 칩 "전체" 1번 | 124.6ms | 125.0ms | 125.8ms |
| 편집 취소 1번 | 118.1ms | 120.5ms | 122.7ms |
| 링크 1글자 입력 | 8.5ms | 9.6ms | 9.5ms |

- 50ms 넘게 멈춘 것은 스크롤이 아니라, 기준 코드가 완료된 공유를 본 뒤 저장 장소와 게시물을 5번 되풀이해 받던 것(`COMPLETED_SAVE_REFRESH_DELAYS_MS`)이 스크롤과 겹친 것이다. 시뮬레이터에서 기준 코드의 되풀이만 끄면 사라졌다
- 그리는 시간의 차이는 5ms 안이고, 같은 커밋에서도 실행마다 이만큼 달라지는 항목이 있다. 빨라졌거나 느려졌다고 보지 않는다. 칩 "카페", 편집 시작, 링크 창 열기는 같은 커밋에서도 크게 달라(예: 칩 "카페" 35~68ms) 표에서 뺐다
- 화면이 놓친 프레임은 Xcode의 Hitches로 따로 쟀고 세 커밋에 차이가 없다. 끊긴 14번이 모두 기록을 시작한 뒤 10.9초, 15.9초, 20.9초쯤이라 앱보다 측정 도구의 5초 주기 때문으로 보인다
- 한계: 코드로 스크롤했다(손가락 스크롤은 재지 않음). 네이티브가 개발 빌드라 절대값은 스토어 앱과 다르다

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
Screen의 useState | useState[(<] | src/pages/saved-box/SavedBoxScreen.tsx
Screen의 useRef | useRef[(<] | src/pages/saved-box/SavedBoxScreen.tsx
Screen의 useEffect | useEffect\( | src/pages/saved-box/SavedBoxScreen.tsx
Screen의 API import | entities/[a-z]+/[a-z-]*api. | src/pages/saved-box/SavedBoxScreen.tsx
Screen의 LOC | [^\n]*\S[^\n]* | src/pages/saved-box/SavedBoxScreen.tsx
```

지금 값(기준 커밋): useState 22개, useRef 20개, useEffect 16개, API import 5개, 빈 줄을 뺀 줄 수 1822줄.

끝난 뒤 값: useState 4개, useRef 4개, useEffect 1개, API import 0개, 빈 줄을 뺀 줄 수 537줄. `useShareProgress.ts`는 빈 줄을 뺀 284줄이고, 300줄을 넘는 파일 수는 늘지 않았다.

## 확인 결과 (2026-12-28)

- 자동: jest 파일 85개의 테스트 721개 통과, `npx tsc --noEmit` 오류 0개, eslint 오류 0개
- 릴스 상세 `refactor/#827`(`dfc535a2`)과 합친 코드(2026-12-30, props와 훅을 정리한 뒤): 충돌이 없고, jest 파일 86개의 테스트 756개 통과, `npx tsc --noEmit` 오류 0개
- 시뮬레이터: iPhone 17 Pro 개발 빌드에서, 저장 장소가 126곳인 계정으로 기준 커밋과 이 브랜치의 요청 수를 비교했다. 링크 저장과 삭제는 가짜 응답으로 확인해 서버에는 보내지 않았다
- 장소 탭 안내(2026-12-30, 시뮬레이터): 저장 장소 응답만 늦추거나 실패시켜, 받는 중 문구, 받지 못했을 때의 배너, 재시도한 뒤 장소 126곳이 나오는 것을 확인했다

| 동작 | `GET /api/v1/saved-places` | `GET /api/v1/saved-media` |
|---|---|---|
| 보관함 탭을 다시 누름 | 6번 → 2번 | 2번 → 2번 |
| 내 정보에 갔다가 돌아옴 | 1번 → 1번 | 1번 → 0번 |
| 새로 저장한 링크의 장소 추출이 끝남 | 5번 → 1번 | 1번 → 1번 |

- 2026-12-30에 props와 훅을 정리한 뒤 다시 확인한 것: 게시물 삭제가 실패한 뒤 하나를 더 고르고 재시도를 누르면 처음 확인한 게시물만 다시 지운다. 저장 장소를 받지 못한 배너와 삭제 오류 배너가 헤더 아래에 차례로 놓인다. 게시물 상세에 다녀오면 보던 자리 그대로이고, 보관함 탭을 다시 누르면 맨 위에서 시작한다. 최근 검색어로 검색된다
- 시뮬레이터에서 확인하지 않은 것: 공유 시트로 보낸 공유(jest로만 확인), 비회원 보관함, VoiceOver, Android(뒤로가기는 jest로 확인)

## 기준 3 후보

보관함에 기준 2를 적용하며 찾았지만 지금은 고치지 않은 것이다.

- Android 뒤로가기: `HistoryScreen.tsx`와 `MapScreen.tsx`에도 `useNestedBack`과 같은 effect가 있다. 함께 쓰려면 분석에 남기는 화면 이름을 받게 하고 공통 폴더로 옮긴다
- `App.tsx`가 히스토리를 탭으로 다루는 것: #573에서 하단 탭에서 빠지고 보관함의 "전체보기"로 들어가게 됐는데 `MainScreen`과 `MAIN_TAB_KEYS`에는 남아 있다. 탭에서 빼고 약관(`myPageOverlay`)처럼 보관함 위에 여는 화면으로 바꾼다. 다시 열 때 보던 위치를 지킬지, 페이드로 열지는 그때 정한다. 값을 읽는 곳이 없는 `historyReturnScreenRef`도 함께 지운다. `SavedBoxScreen`의 `onOpenHistory`는 남는다
- 화면 훅의 자리: 보관함, 릴스 상세(#827), 히스토리(#828)는 각 화면 폴더의 `hooks/`에 둔다(2027-01-01에 릴스 상세와 히스토리도 옮김, 포도 결정). 장소 상세의 훅 2개(`usePlaceBookmark`, `usePlaceDetailData`)는 아직 Screen 옆에 있다. 두부도 좋다고 하면 `AGENTS.md`에 적고 장소 상세도 옮긴다
- 삭제 확인창의 자리: 보관함은 훅 `useSavedBoxDelete`에, 릴스 상세(#827)는 Screen에 있다
- 장소 상세와 지도의 북마크(`usePlaceBookmark`): store를 거치지 않고 서버에 저장하고 지운다. 시간 초과(`CLIENT000_002`) 뒤 확인하는 코드도 `deleteSavedPlacesInStore`와 따로 있다
- 완료된 공유의 장소 수: 하단 탭 바의 분석 이벤트, `RecentSharesSection`의 `useExtractedPlaceCounts`, `useShareProgress`의 스크린 리더 안내가 `getHistoryReelPlaceCount`를 각각 부른다. 공유 하나가 완료되면 같은 요청이 세 번 나간다(기준 커밋에서도 같다)
- 임시 공유 ID 검사: `shareProgress.ts`의 `isTemporaryShareId`와 `HistoryListSection.tsx`가 같은 접두어(`manual-`, `share-`)를 따로 검사한다
- 스크린 리더가 꺼져 있을 때의 장소 수 요청: `useShareAnnouncements`가 결과 문구를 만들려고 `getHistoryReelPlaceCount`를 늘 부른다. 꺼져 있으면 부르지 않아도 된다
- Library라는 이름: `savedLibraryStore`, `savedLibraryCache`, `useSavedLibrarySearch`, `SavedLibraryView`, `libraryView`를 Saved-box로 바꿀지 본다
- 지도 작업(#831)과 겹치는 것: 두 PR이 모두 올라간 뒤 store와 폴러에 비슷한 함수가 있는지 본다

## 결정 기록
- 2026-12-28 · 다른 화면에서 보관함으로 돌아올 때 게시물은 필요할 때만 받음(포도 결정) · 매번 첫 페이지를 받으면 내려 본 게시물이 50개로 줄어든다. 받지 못했거나 마지막 요청이 실패했으면 받는다. 화면이 새로 만들어질 때(앱을 켤 때, 보관함 탭을 다시 누를 때)는 항상 받아 #584를 지킨다. 저장 장소는 지금처럼 보일 때마다 받는다
- 2026-12-28 · 저장 장소를 받지 못했다는 배너는 보관함을 보는 동안 실패한 것만 띄움(포도 결정) · store는 가려져 있을 때도 실패를 `error`에 남긴다. 그대로 띄우면 돌아올 때 배너가 생겨 화면이 밀린다. 한 번도 받지 못했으면 오류를 보여 준다
- 2026-12-28 · 게시물을 지우면 지운 것만 뺌(포도 결정) · 첫 페이지를 다시 받으면 100개에서 1개를 지워도 50개가 남는다. 다음 페이지가 있으면 이어서 받는다. 서버가 함께 지운 장소를 알려 주지 않아(204) 저장 장소는 다시 받는다
- 2026-12-28 · 기기 캐시를 store에 넣음(포도 결정) · 화면이 들고 있으면 서버 응답 전에 지운 장소가 화면에 남는다. 임시 복사본에서 두 방법을 돌려 확인했다. 지도를 연결하면(#831) 지도에도 캐시의 장소가 먼저 보인다
- 2026-12-28 · 지운 게시물 표시는 폴러에서 함(포도 결정) · `useSavedBoxEdit`와 `useShareProgress`가 서로 몰라도 된다. 지우기 전에 나간 공유 목록 응답이 늦게 와도 표시가 남는다
- 2026-12-28 · store와 폴러, 보관함을 PR 하나로 올림. 두부와 미리 맞추지 않고, 겹치는 것은 기준 3에서 봄(포도 결정) · 두부도 이미 작업하고 있다. store와 폴러 커밋을 앞에 모아 둔다
- 2026-12-28 · store가 마지막 요청의 응답만 넣던 것을, 이미 넣은 응답보다 나중에 보낸 요청이면 넣게 바꿈 · #832를 승인하면서 두부가 같이 보자고 한 두 경우를 테스트로 재현했다. 첫 조회의 응답이 첫 폴링 결과보다 늦을 때, 그리고 응답(4초)이 폴링(3초)보다 느린데 새 완료가 이어질 때 응답이 와도 저장 장소와 게시물이 `null`로 남았다. 삭제하거나 다음 페이지를 받을 때는 그 전에 보낸 요청의 응답을 버린다. 버리지 않으면 지운 장소가 돌아오거나 중간 게시물이 빠진다
- 2026-12-28 · 공유 완료와 삭제 뒤에는 `refreshSavedPlaces({force: true})`로 새로 보냄 · 받는 중인 요청이나 앱을 켤 때 미리 보낸 요청은 그 일이 일어나기 전의 목록을 돌려준다. 삭제가 받는 중인 요청을 버리게 되면 한 번 더 받는다. 버리기만 하면 처음 받던 중에는 불러오는 중으로 남고, 새로 완료된 공유의 장소를 받던 중에는 그 장소가 들어오지 않는다
- 2026-12-28 · 지운 게시물을 기기 캐시의 첫 페이지에서도 뺌(`removeCachedSavedPosts`) · 지운 뒤 첫 페이지를 다시 받지 않게 되어, 빼지 않으면 다음에 앱을 켤 때 지운 게시물이 보인다
- 2026-12-28 · 게시물 다시 시도는 실패한 요청을 그대로 다시 보냄(`retrySavedPosts`) · 지금은 다음 페이지가 있으면 늘 다음 페이지를 받는다. 첫 페이지를 다시 받다 실패했을 때 이렇게 하면 오류 문구는 사라지는데 새 게시물은 들어오지 않는다
- 2026-12-28 · 공유가 완료되면 저장 장소와 게시물을 한 번만 다시 받음(`completedRefreshIds`, `COMPLETED_SAVE_REFRESH_DELAYS_MS` 지움) · 서버가 장소 저장과 완료 표시를 한 트랜잭션으로 쓴다. 추출이 끝날 때는 `MediaExtractionResultWriter.recordSuccess`, 이미 추출된 링크를 저장할 때는 `ShareService.createShare`다. 읽기용 DB를 따로 두지도 않는다. 완료를 본 뒤에 보낸 요청의 응답에는 새 장소와 게시물이 이미 들어 있다. 추출이 끝나 완료된 공유는 store가 폴러를 보고 받고, 공유 시트의 결과와 이미 완료된 링크는 폴링을 기다리지 않고 화면이 받는다
- 2026-12-28 · store가 스스로 다시 받은 것(공유 완료, 게시물 삭제 뒤)이 `AUTH401_001`로 실패하면 로그인 화면을 바로 열지 않음 · store에는 화면 이동이 없다. 바로 앞의 요청이 같은 토큰으로 성공한 뒤라 거의 생기지 않는다. 배너로 알리고, 다시 시도하거나 보관함으로 돌아오면 로그인 화면이 열린다
- 2026-12-28 · 받아 둔 게시물이 없으면 첫 요청을 보내기 전부터 불러오는 중으로 봄 · 화면이 처음 그려질 때는 아직 요청을 보내지 않았다. 그때 빈 보관함 안내가 잠깐 보이지 않게 한다
- 2026-12-28 · `SavedBoxScreen`의 `places`는 그대로 둠 · App이 넘기지 않아 지금은 테스트만 쓴다. 지울지는 기준 3에서 본다
- 2026-12-28 · 공유 진행은 훅 하나(`useShareProgress`)로 둠 · 링크 저장, 3초 폴링, 스크린 리더 안내, 최근 공유 줄이 `processingReel`과 이미 안내한 공유 ID를 같이 쓴다. 나누면 훅끼리 이 값들을 주고받아야 한다
- 2026-12-28 · `saveLink`에서 `setProcessingReelId`, `setProcessingReel`, `handleSaveResponse`, `saveRequestIdRef`를 뺌 · `setSharedSaveState`를 부르면 구독하는 `applySharedState`가 `processingReel`에 같은 값을 넣는다. `processingReelId`는 응답이 `FAILED`일 때만 달라진다(이전에는 공유 ID, 지금은 `null`). 이 값을 보는 effect 두 개는 `FAILED`면 바로 끝나므로 보이는 동작은 같다. 요청 ID는 요청마다 새로 만들고, 다시 읽는 곳이 없었다
- 2026-12-28 · `useSavedBoxEdit`가 `useSavedLibrarySearch`의 결과를 받음 · 지운 항목을 검색 결과에서도 빼고, 검색 결과에서 고른 게시물의 주소를 찾아야 한다. 검색 훅은 편집을 몰라도 된다
- 2026-12-28 · 편집을 시작하고 끝내는 여섯 곳을 `changeEditing` 하나로 모음 · 모두 편집 여부를 바꾸고, 고른 항목을 비우고, `onEditModeChange`를 부르는 같은 세 줄이었다
- 2026-12-28 · `getEmptyResult`는 훅의 결과 대신 개수와 여부(검색 중인지, 아직 다 받지 못했는지)만 받음 · 상태를 만들지 않고 테스트할 수 있다. 바꾸기 전 계산과 입력 41,472가지를 비교해 결과가 모두 같았다
- 2026-12-28 · `useShareProgress`가 쓰는 계산은 `shareProgress.ts`에 모음 · `ReelProcessingStatus`를 만들던 여섯 곳 가운데 두 곳은 `handleSaveResponse`와 함께 없어졌다. 나머지는 `createProcessingReel`(3곳)과 `toProcessingReel`(1곳)이 만든다
- 2026-12-28 · 보관함 스크롤 위치를 몇 번째 화면에서 잰 값인지(`refreshCount`)와 함께 저장하고, 탭을 다시 눌러 새로 만든 화면은 맨 위에서 시작하게 함(`App.tsx`) · 위치를 0으로 돌리던 줄은 #584에 있다가 #573에서 빠졌다. 지금까지는 새 화면의 게시물이 비어 있어 위치를 되돌려도 맨 위에 머물렀는데, store가 게시물을 들고 있게 되면서 보던 자리로 돌아갔다. 그 줄만 되살리면 스크롤이 움직이는 중에 눌렀을 때 새 화면을 그리기 전에 이전 화면의 `onScroll`이 한 번 더 와서 0을 덮어쓴다(시뮬레이터 기록: 2914에서 누름, 0으로 돌림, 2953이 옴)
- 2026-12-29 · `useSavedBoxEdit`의 인자를 8개에서 4개로 줄임(포도 결정) · `places`와 `posts`는 지울 때 ID와 주소를 찾는 데만 써서, 그때 store에서 읽는다. `isGuest`와 `onDeleteGuestPlaces`는 비회원 장소를 지우는 코드만 썼는데, App이 `onDeleteGuestPlaces`를 넘기지 않고 비회원의 장소는 늘 비어 있어 실행될 일이 없었다. 그 코드와 `SavedBoxScreen`의 `onDeleteGuestPlaces`, 테스트 하나를 지웠다
- 2026-12-29 · `useShareProgress`에서 두 번 하던 일과 실행될 일이 없는 코드를 지움(포도 요청) · 3초 폴링이 직접 부르던 완료 안내와 `processingReel` 바꾸기는 최근 공유 구독과 `applySharedState`가 이미 한다. 구독하면서 바로 한 번 받는데 그 앞에서 `applySharedState`를 또 불렀다. `processingReelId`가 있으면 상태는 늘 진행 중이라 `FAILED` 검사는 실행되지 않았다. 공유 상태의 `reused`는 읽는 곳이 없었다
- 2026-12-29 · 링크 저장의 응답을 기다리는 동안 폴링하지 않음 · 서버에 없는 `manual-` ID를 3초마다 찾았다. 못 찾은 횟수가 응답 뒤에도 이어져, 응답이 6초 넘게 걸리면 상태 확인이 일찍 멈출 수 있었다. 90초 제한과 10초 안내는 요청한 때가 아니라 응답이 온 때부터 잰다
- 2026-12-29 · 12-28에 `useShareProgress`를 나누지 않은 이유는 지금 코드와 맞지 않음 · `saveLink`는 `processingReel`을 읽지 않고, 3초 폴링은 안내를 부르지 않는다. 나눌지 다시 정한다
- 2026-12-29 · 3초 상태 확인과 10초 안내를 훅 `useShareStatusPolling`으로 뺌(포도 결정) · 주고받는 값이 `reelId`, `createdAt`, `onStop`, `onRequireLogin` 4개뿐이다. 나머지 스크린 리더 안내는 공유 시트 처리, 링크 저장, 최근 공유 구독 세 곳에서 불려 `useShareProgress`에 둔다
- 2026-12-29 · 장소 찾기가 10초를 넘으면 스크린 리더로 "아직 장소를 찾고 있어요."를 읽던 안내를 지움(포도 결정) · #708에서 넣은 안내다. 시작과 결과 안내, 최근 공유의 "최근 공유, 장소 찾는 중" 문구로 상태를 알 수 있다. `useShareStatusPolling`은 3초 상태 확인만 한다
- 2026-12-29 · 스크린 리더 안내를 훅 `useShareAnnouncements`로 뺌(포도 결정) · 앞에서는 안내를 부르는 곳이 세 곳이라 `useShareProgress`에 두기로 했다. 남은 ref 4개가 모두 안내에만 쓰여, 빼면 `useShareProgress`에 ref와 타이머가 남지 않는다. 읽는 문구와 시점은 그대로다
- 2026-12-29 · 결과를 이미 안내한 공유를 기억하던 `announcedResultIdsRef`를 지움 · `watchedReelIdsRef`가 안내한 공유를 바로 빼서 같은 일을 한다. 같은 ID가 다시 진행 중이 되면 두 번째 결과를 읽게 되는 차이가 있지만, 백엔드 `createShare`가 저장할 때마다 새 공유를 만들어 그런 경우가 없다(`be-release` `d00f2dc1`에서 확인)
- 2026-12-30 · `useShareStatusPolling`을 없애고 최근 공유 구독이 받은 결과로 공유 상태를 바꿈(포도 결정) · 같은 응답을 두 구독이 받고 있었고, 최근 공유 줄은 이 훅의 결과를 쓰지 않았다. 90초 제한과 3번 실패 제한은 3초 폴링만 멈췄고, 하단 탭 바와 보관함 store의 5초 요청은 그 뒤에도 계속됐다. 토큰 갱신이 401로 거절되면 `spring-session`의 `SIGNED_OUT`이 첫 화면으로 보낸다. 확인 간격이 3초에서 5초로 늘고, 90초를 넘겨 끝난 공유도 공유 결과를 지운다. 새 토큰으로 다시 보낸 요청까지 401이면 로그인 화면을 바로 열지 않는다
- 2026-12-30 · `useSavedLibrarySearch`의 `useMemo` 1개와 `useCallback` 9개를 지우고 `clear`의 `useCallback`만 남김(포도 결정) · 보관함과 공통 컴포넌트에 `memo`로 감싼 것이 없고, 이 훅의 결과에 의존하는 effect는 `SavedBoxScreen`의 뒤로가기 effect 하나이며 `clear`만 쓴다. `clear`까지 풀면 검색 중에 effect 실행과 App 렌더가 되풀이되는 것을 테스트로 확인했다. 이 훅의 결과에 의존해 효과가 없어진 `useCallback` 6개(`handleRefresh`, `submitSearch`, 삭제 함수와 삭제 확인 함수 각 2개)와, 의존성 배열을 줄이려고 두었던 ref 2개도 지웠다. `memo`와 `useCallback`을 넣는 조건은 `AGENTS.md`에서 아직 정하지 않았고, 여기서는 비교하는 곳이 있을 때만 썼다
- 2026-12-30 · `useSavedLibrarySearch`가 돌려주는 값 15개를 `query`, `search`, `clear`, `places`, `posts` 5개로 묶고 `reelCursor`를 뺌(포도 결정) · 장소와 게시물이 결과, 불러오는 중, 오류, 다시 시도, 지운 항목 빼기를 똑같이 갖고 있어 같은 이름(`items`, `isLoading`, `error`, `retry`, `remove`)으로 맞췄다. `reelCursor`는 테스트만 읽었다. 상태는 나누거나 합치지 않았다
- 2026-12-30 · `useSavedBoxEdit`의 `useCallback` 5개 가운데 `changeEditing`과 `toggleEditing`만 남김(포도 결정) · 검색 훅과 같은 기준이다. 뒤로가기 effect가 `toggleEditing`에, `toggleEditing`이 `changeEditing`에 의존한다. `toggleEditing`을 풀면 편집 중에 effect 실행과 App 렌더가 되풀이되는 것을 테스트로 확인했다. `finishEditing`에 의존하던 `SavedBoxScreen`의 `handleChangeLibraryView`도 일반 함수로 바꿨다. 돌려주는 값 10개는 모두 Screen이 쓰고 겹치는 값이 없어 그대로 둔다
- 2026-12-30 · `SavedBoxScreen`의 props를 13개에서 9개로 줄임(포도 결정) · `onRequireLogin`은 `onAuthenticationRequired`와 같은 `requestLogin`을 받아 하나로 합쳤다. `places`는 12-28에 기준 3에서 보기로 했는데 앞당겨 지웠다. 테스트는 `getSavedPlaces`의 가짜 응답으로 장소를 넣는다. 비회원에게 장소가 있는 경우는 앱에서 생기지 않아 그 테스트도 지웠다. `initialScrollOffset`과 `onScrollOffsetChange`는 상세에 다녀올 때 위치를 되돌리려고 #160에서 넣었는데, 지금은 상세가 위에 떠도 보관함이 사라지지 않는다. 12-28에 `App.tsx`에 더한 `refreshCount`도 함께 지웠다. 로그인 화면에 갔다가 로그인하지 않고 돌아오면 맨 위에서 시작한다
- 2026-12-30 · `useSavedBoxEdit`에서 삭제를 `useSavedBoxDelete`로 나누고 삭제 확인창도 옮김(포도 결정) · 고르기와 지우기 두 가지 일을 하면서 값 10개를 돌려주고 있었다. 이제 6개와 4개다. 장소와 게시물에 따로 있던 확인창과 삭제 함수는 하나로 합치고, 문구와 분석 이벤트 이름만 탭별로 둔다. 확인창은 #827처럼 Screen에 두기로 했던 것을 바꿨다
- 2026-12-30 · 삭제 오류의 "재시도"가 확인을 받은 항목만 다시 지우게 함(포도 결정) · 별도 PR로 고치려던 버그(#758)다. 게시물 삭제가 실패하면 장소 삭제를 불러 아무 일도 일어나지 않았다. 지우지 못한 탭과 ID를 오류와 함께 기억한다. 전에는 실패한 뒤 장소를 더 고르고 재시도를 누르면 확인을 받지 않은 장소까지 지웠다. 재시도로 다 지우면 처음 지울 때처럼 편집을 끝내므로, 실패한 뒤 새로 고른 항목은 지우지 않고 선택만 풀린다
- 2026-12-30 · 저장 장소와 게시물을 받는 코드를 훅 `useSavedBoxItems`로 뺌(포도 결정) · 12-28에는 오류 배너를 띄울지와 시작 성능 기록을 Screen에 두기로 했다. 둘 다 받는 코드가 부르는 것이라 함께 옮겼다. effect는 화면이 그려진 뒤에 실행되므로 성능을 재는 때는 그대로다. 돌려주는 `places`와 `posts`의 칸 이름을 `useSavedLibrarySearch`와 맞춰서, 검색 중인지에 따라 나누던 다시 시도와 다음 페이지 받기를 한 번만 적는다. 당겨서 새로고침 표시는 검색도 함께 다시 하므로 Screen에 둔다
- 2026-12-30 · 뒤로가기 effect를 훅 `useNestedBack`으로 빼고 두 개로 나눔(포도 결정) · App에 알리기와 Android 버튼 구독이 effect 하나에 있어서, 닫는 함수가 바뀔 때마다 App에 다시 알렸다. 이제 닫을 것이 있는지가 바뀔 때만 알린다. 닫는 함수는 ref로 읽는다. 그래서 반복을 막으려고 남겨 두었던 `clear`, `changeEditing`, `toggleEditing`의 `useCallback`과, 비교하는 곳이 없던 `SavedBoxScreen`의 6개와 `saveRecentSearch`의 1개도 지웠다. Android 뒤로가기 테스트가 없어서 옮기기 전에 만들어 전후 모두 통과하는 것을 봤다. 히스토리와 지도는 이번에 고치지 않는다
- 2026-12-30 · 오류 배너 2개를 표시 컴포넌트 `SavedBoxErrorBanners`로 뺌(포도 결정) · 다시 시도할 수 있는 오류인지에 따라 재시도를 보여 줄지 고르고, 헤더 높이만큼 내리는 여백도 여기서 준다. 보관함 모양이 아닐 때(불러오는 중, 오류 화면, 로그인 안내)는 고를 항목이 없어 삭제 오류가 생기지 않으므로 배너를 그리지 않는다
- 2026-12-30 · `SavedBoxScreen`의 props 9개를 모두 필수로 바꾸고, `onOpenReel`이나 `onOpenFailedReel`이 없으면 히스토리를 열던 코드를 지움(포도 결정) · `App.tsx`가 9개를 모두 넘겨 앱에서는 실행되지 않는 코드였다. 하나를 빠뜨리면 타입 검사가 알려 준다. 테스트는 `test-utils/savedBoxScreenProps.ts`의 기본값을 쓰고, 렌더 수 테스트를 기준 커밋에서 돌릴 때 이 파일도 복사하도록 `refactor-metrics.mjs`에 더했다
- 2026-12-30 · 보관함 훅 8개를 `pages/saved-box/hooks/`로 옮김(포도 결정) · 폴더에 파일 12개가 나란히 있었고 8개가 훅이라 Screen과 순수 함수가 눈에 띄지 않았다. 순수 함수는 3개뿐이라 그대로 둔다
- 2026-12-30 · 비회원이 기기 안에서 장소를 찾던 `filterPlacesByKeyword`와 `useSavedLibrarySearch`의 `places`를 지움(포도 결정) · 기준 3에서 보기로 했는데 앞당겼다. 비회원의 장소는 늘 비어 있고, 비회원이 검색해도 로그인 안내가 그대로 나온다
- 2026-12-30 · 보관함 컴포넌트에서 쓰이지 않는 `submitLabel`, `isEditing !== undefined` 검사, `EditActionBar` 안의 `key`를 지우고, 앱에서 늘 넘기는 콜백을 필수로 바꿈(포도 결정) · `PlaceGrid`의 선택 props는 온보딩(`PlacePreviewDemo`)이 생략하고 쓰므로 그대로 둔다
- 2026-12-30 · `RecentSharesSection`의 `useCallback` 2개와 `filteredPlaces`, `recentRowReels`, `storedPlaces`의 `useMemo`를 지움(포도 결정) · 값이 같은지 비교하는 `memo` 컴포넌트나 effect가 없어 렌더를 줄이지 않는다. 계산 시간은 재지 않았다
- 2026-12-30 · store의 `COMPLETED_REFRESH_DELAYS_MS`와 정해진 간격으로 되풀이하는 코드를 지움(포도 결정) · 값이 `[0]` 하나라 한 번만 실행됐다. 다시 받는 횟수와 시점은 그대로다
- 2026-12-30 · 완료된 공유의 장소 수를 읽는 `useExtractedPlaceCounts`를 `hooks/`로, `getPlaceholderGradient`를 이 함수만 쓰는 `ShareStatusRing.tsx`로 옮김 · 보관함 훅을 한 폴더에 모으고, 공통 컴포넌트가 보관함 폴더를 불러오지 않게 한다
- 2026-12-30 · `useNestedBack`은 기준 2의 훅 조건(서버 호출, 두 곳 이상, 상태와 effect 네 개 이상)에 맞지 않지만 그대로 둠 · 히스토리와 지도에 같은 effect가 있어 기준 3에서 함께 쓸 예정이다
- 2026-12-30 · 게시물은 받았는데 저장 장소를 받는 중이거나 받지 못했을 때, 장소 탭에 "아직 저장한 장소가 없어요"가 나오던 오류를 고침(포도 결정) · 받는 중이면 "장소를 불러오고 있어요."를 보여 주고, 받지 못했으면 헤더 아래 배너로만 알린다. 한 번 받아서 비어 있는 것을 확인했으면 다시 받지 못해도 빈 안내를 그대로 둔다
- 2026-12-30 · 실기기 성능을 재기로 바꿈(포도 요청) · 처음에는 구조 정리가 목표라 재지 않기로 했다. `useMemo` 3개를 지운 앞뒤로 편집 선택이 77.6ms와 79.3ms라 되돌리지 않는다
