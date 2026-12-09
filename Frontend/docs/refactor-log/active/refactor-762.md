---
branch: refactor/#762
base: 7a20c43f
started: 2026-12-10
owner: goodsmell
log:
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 히스토리 화면에 기준 1(화면을 어디서 나누나)을 적용해 목록·상세를 Section과 표시 컴포넌트로 나눈다

기준은 `AGENTS.md` "컴포넌트를 나누는 기준"을 따른다. 이슈 #762, 상위 #756.

## 문제
- `src/pages/history/HistoryScreen.tsx` 한 파일(1,443줄)에 목록 카드, 성공 상세, 실패 상세, 상세 조회 훅, 스타일이 모두 있다. 무엇을 고치든 파일 전체를 봐야 한다.
- `HistoryScreen`이 목록 불러오기·폴링·재시도 같은 데이터 로직과 함께 목록 영역만 쓰는 상태(카드 노출 분석 ref들, 스크롤 복원, 바닥에서 더 보기 요청)와 목록 JSX 전체를 갖고 있다.
- 헤더(뒤로 버튼 + "히스토리")가 목록·성공 상세·실패 상세에 3번, "원본 릴스로 이동" 버튼이 두 상세에 2번 반복된다.

## 범위
- 바꿀 것: `src/pages/history/` (`components/`에 Section·표시 컴포넌트 추가, 상세 조회 훅 파일 분리)
- 바꾸지 않을 것
  - 동작과 분석 이벤트
  - 목록 불러오기·폴링·더 보기, 재시도, 임시 항목(`pendingShare`) 구독, 조용한 재시도(`silentRetryIds`) 로직 → 기준 2(12/11)
  - 이름·폴더 정리, 공통 컴포넌트로 빼기 → 기준 3(12/15)
  - 하드코딩된 Figma 썸네일 대체 URL(`thumbnail`. 성공 상세용 `placeThumbnail`은 0단계에서 함께 지움) → 별도 PR
  - `HistoryScreen` export 이름과 경로(`App.tsx`, 테스트 3개가 import)

## 계획
- [x] 0. 앱에서 열리지 않는 성공 상세(`HistorySuccessDetail`)와 그 상태(`selectedSuccess`)·스타일·`placeThumbnail` 삭제
- [ ] 1. 표시 컴포넌트 분리: `HistoryItem`을 `components/HistoryItem.tsx`로 옮김(코드 그대로), `HistoryHeader`(헤더 2곳 → 컴포넌트 1개, props `backLabel`·`onPressBack`). 카드와 Screen·실패 상세가 함께 쓰는 대체 썸네일 상수와 제목 함수(`getHistoryTitle`·`hasResolvedHistoryTitle`)는 `pages/history/historyReel.ts`로. 커밋 1개
- [ ] 2. 실패 상세를 `components/HistoryFailureDetailSection.tsx`로 옮기며 역할에 맞게 이름 변경. `useHistoryReelDetail`은 이제 실패 상세만 써서 같은 파일로 함께 옮김
- [ ] 3. `HistoryListSection` 분리: 목록 ScrollView, 카드 노출 분석 ref·effect, 날짜 묶기, 스크롤 복원, 바닥 더 보기 요청. 빈 화면 안내는 `HistoryEmptyState` 표시 컴포넌트로. 재시도 뒤 맨 위·상세에서 돌아올 때 원래 자리로 가는 스크롤 신호를 Screen이 어떻게 알릴지는 이 단계에서 정함. Section에서 `useScreenAnalytics('history')`를 부르지 않음(렌더 수 테스트가 이 호출 수로 Screen 렌더를 세므로, 같은 이름으로 부르면 렌더가 늘지 않아도 수가 두 배가 됨)
- [ ] 4. Screen 정리: 남은 상태마다 쓰는 곳과 남은 이유를 주석으로, 두 영역 이상이 같이 쓰는 상태에 🤝. 코드는 바꾸지 않음
- [ ] 5. 테스트(`--runInBand`)·report·실기기 확인 후 PR (`refactor/#756`으로). 실기기 확인은 1·2·3단계 커밋 전(1단계는 목록·실패 상세 두 화면의 헤더를 바꿈)

## 비교 기준
- 기준 커밋: `7a20c43f`
- 렌더 수 시나리오: 히스토리 (`historyRenderCount`, 코드를 고치기 전에 추가). 기준 커밋 값: 같은 내용의 폴링 3번 중 커밋 3·카드 렌더 90(기록 30개), 실패 상세를 연 채 폴링 3번 중 상세 렌더 3·카드 렌더 90, 더 보기 1번 중 커밋 2(불러오는 중 1 + 결과 1)·카드 렌더 90, 스크롤 10번 중 커밋 0
- 실기기 기준값 (고치기 전에 잰 값): 구조 분리가 목표라 따로 재지 않는다. report가 측정을 권하면 그때 정한다.

| 항목 | 값 | 기기·방법 |
|---|---|---|

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
히스토리 헤더 | >히스토리</Text> | src/pages/history
원본 릴스 버튼 | 원본 릴스로 이동 | src/pages/history
Screen의 ref | useRef[(<] | src/pages/history/HistoryScreen.tsx
```

지금 값(기준 커밋): 히스토리 헤더 3개, 원본 릴스 버튼 2개, `HistoryScreen.tsx`의 `useRef` 17개(모두 `HistoryScreen.tsx` 1파일). ref 17개에는 같은 파일에 있는 `HistoryItem`의 1개와 `useHistoryReelDetail`의 1개가 들어 있어, 1·2단계에서 파일을 옮기는 것만으로도 줄어든다. 0단계에서 성공 상세를 지워 헤더는 3 → 2, 원본 릴스 버튼은 2 → 1이 되므로, 1단계의 표시 컴포넌트 효과는 헤더 2 → 1로 본다(원본 릴스 버튼 감소는 삭제 효과). Screen 자체의 감소는 3단계 값으로 본다. 정규식이라 주석에 같은 문구를 쓰면 함께 세어진다. 화면 파일 줄 수와 파일 수는 report 기본 출력으로 본다.

## 결정 기록
- 2026-12-10 · 브랜치를 `origin/refactor/#756`(`7a20c43f`)에서 `refactor/#762`로 만들고 기준 커밋도 `7a20c43f`로 둠 · 사이클 PR은 통합 브랜치 #756으로 모음. `src/pages/history`는 #756과 #758이 같고, #758에만 있는 `AGENTS.md` 차이는 🤝 문구 2줄이라 #773 머지 뒤 들어옴
- 2026-12-10 · 렌더 수 시나리오 "히스토리"(`__tests__/historyRenderCount.test.tsx`)를 코드를 고치기 전에 추가함 · 기준 1로는 3초 폴링마다 카드가 모두 다시 그려지는 것이 바뀌지 않을 것으로 보지만(`reels`가 Screen에 남음), 나눈 뒤 렌더가 늘지 않았음을 보이고 기준 2에서 폴링 로직을 옮길 때 기준값으로 쓰려고. 고치기 전 값은 나중에 잴 수 없음
- 2026-12-10 · 렌더 수 테스트는 히스토리 컴포넌트를 경로로 import하지 않고 함수 호출 수로 셈(카드 렌더 = `normalizeReelTitle` 호출, Screen·실패 상세 렌더 = 자기 화면 이름의 `useScreenAnalytics` 호출) · `HistoryItem`은 export되지 않고, 측정 스크립트가 지금 테스트를 기준 커밋 코드에 덮어써 돌려서 파일을 옮기면 경로 import가 깨짐. 처리 중 카드는 Screen도 `normalizeReelTitle`을 불러 수가 섞이므로 측정 데이터는 완료·실패 상태만 씀. 단계 중 카드나 상세가 이 함수를 부르는 횟수가 바뀌면 테스트 주석과 함께 고침
- 2026-12-10 · 목록 Section(`HistoryListSection`)은 규칙 5에 걸리지 않는다고 봄 · 노출 분석 ref와 스크롤 복원·더 보기 요청은 목록만 쓰고, Screen에서 받는 값(목록, 로딩·오류 상태, 콜백)은 Section 안에서 쓰여 아래로 지나가기만 하지 않음. 보관함 `LibrarySection`과 다른 점
- 2026-12-10 · 렌더 수 테스트 두 곳을 고침: 더 보기 응답을 300ms 늦춰 "불러오는 중" 커밋과 결과 커밋이 따로 잡히게 함(커밋 1 → 2), 실패 상세는 연 뒤 폴링 한 번을 흘려보낸 뒤부터 셈(커밋 4 → 3) · 바로 돌아오는 가짜 응답은 실제 앱과 달리 두 커밋이 하나로 합쳐졌고, 실패 상세의 커밋 1개는 Screen·상세·카드 어느 것도 다시 그리지 않는, 상세로 넘어가는 전환에서 생긴 커밋이었음. 측정 스크립트가 지금 테스트를 기준 커밋에 덮어써 재므로 기준값도 같이 바뀜
- 2026-12-10 · 렌더 수 테스트에 처리 중 카드는 넣지 않음. 기준 2에서 폴링을 손볼 때 "처리 중 카드 하나가 완료로 바뀌는 폴링" 장면을 추가함 · 기준 1에서 볼 것(나눈 뒤 렌더가 늘었나)은 완료·실패 카드만으로 드러나고, 처리 중 카드만의 배지 깜빡임은 `useNativeDriver`라 React 렌더가 없음. 처리 중 카드는 카드 안에서 `normalizeReelTitle`을 2번, Screen도 썸네일 여부에 따라 0~1번 더 불러 지금 세는 방법으로는 수가 섞임. 바뀐 카드만 다시 그리게 고칠 때(예: 카드 memo) 의미가 생김. 측정 스크립트가 지금 테스트를 기준 커밋에 덮어써 재므로 나중에 추가해도 `7a20c43f` 값을 잴 수 있음. 단, 그때 세는 방법도 기준 커밋 코드에서 성립해야 함(`HistoryScreen`만 import, 컴포넌트는 props로 찾기, 새 파일 경로 import 금지)
- 2026-12-10 · 0단계로 성공 상세(`HistorySuccessDetail`)를 지움 · 앱은 히스토리에 늘 `onOpenReel`을 넘겨 성공한 공유를 누르면 게시물 상세로 가므로 이 화면은 열리지 않음(사용자 확인: 더 이상 쓰지 않음). 지우면 원본 릴스 버튼은 한 곳만 남아 반복이 아니게 되고, 발견한 장소 카드도 사라지며, `useHistoryReelDetail`도 실패 상세만 써서 1·2단계에서 정할 것(`OriginalReelButton`, `HistoryPlaceCard`, 훅 위치)이 없어짐. `onOpenReel`은 선택 prop으로 두고, 없으면 성공한 공유는 눌리지 않게 함(처리 중 공유와 같은 방식). 필수로 바꾸면 이 prop을 넘기지 않는 테스트를 모두 고쳐야 함. 상세 선택 상태는 `selectedSuccess`가 사라져 `selectedFailure`와 `selectedReel` 2개만 남음
- 2026-12-10 · 1단계에서 카드가 옮겨 가며 함께 필요한 대체 썸네일 상수와 제목 함수 2개는 `pages/history/historyReel.ts`(상수와 순수 함수만)에 둠 · 카드·Screen·실패 상세가 함께 써서 어느 한 컴포넌트 파일에 두면 다른 쪽이 그 파일에서 가져와야 하고, `components/` 파일이 `HistoryScreen.tsx`에서 가져오는 거꾸로 된 import도 피함. 훅이 아니라 이번 사이클 규칙에 맞음. 파일 이름은 기준 3에서 다시 봄
