---
branch: refactor/#758
base: 7b91a29d
started: 2026-12-08
owner: goodsmell
log:
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 보관함 화면에 기준 1(화면을 어디서 나누나)을 적용해 영역별 Section으로 나눈다

자세한 비포/애프터는 `docs/refactor-cycles/1-보관함.md`, 기준은 `AGENTS.md` "컴포넌트를 나누는 기준"을 따른다. 이슈 #758, 상위 #756.

## 문제
- `saved-box/index.tsx` 한 파일(2,413줄)에 장소 목록(A), 게시물 목록(B), 링크 공유 진행(C, 약 800줄), 검색(D), 편집(E), 레이아웃(F)이 다 있다. 무엇을 고치든 파일 전체를 봐야 하고, 상태 선언과 그걸 쓰는 effect가 수백 줄 떨어져 있다.
- 폴링 결과, 검색어 입력, 편집 선택 하나가 바뀌어도 화면 전체가 다시 그려진다. 읽지 않는 `_` 상태 4개는 setter만 불려 렌더링만 일으킨다.
- 편집 모드가 장소·게시물 두 벌이고(`isEditingPosts ? … : …` 4번), 그리드 아래 "불러오는 중/다시 시도" 문구가 영역마다 반복된다.

## 범위
- 바꿀 것: `src/pages/saved-box/` (`index.tsx` → `SavedBoxScreen.tsx`, `components/`에 Section·표시 컴포넌트 추가), 진입 import를 바꾸는 `App.tsx`
- 바꾸지 않을 것
  - 동작과 분석 이벤트. 안 쓰는 상태 삭제는 동작이 그대로일 때만 한다.
  - 상태를 훅·store로 옮기는 세부 설계와 C 영역 store 이중 쓰기 → 기준 2(12/11)
  - 공통 컴포넌트로 빼기, 이름·폴더 정리 → 기준 3(12/15)
  - 비포/애프터에서 찾은 버그 2개(삭제 에러 재시도가 늘 장소 삭제를 부름, 폴링 effect가 안 쓰는 `error`에 의존) → 별도 PR

## 계획
- [x] 1. `index.tsx` → `SavedBoxScreen.tsx` 이름 변경 (import만 수정)
- [x] 2. 읽지 않는 상태 5개 삭제: `_` 상태 4개와 `showSaveSuccess` (동작 그대로인지 확인)
- [ ] 3. `RecentSharesSection` 분리: C 상태·effect 전부와 링크 입력 다이얼로그. Screen에는 `onCompleted`, `markDeletedFromLibrary`만 연다
- [ ] 4. 표시 컴포넌트 분리: `LibraryBar`, `EditActionBar`, `GridStatusText`
- [ ] 5. `LibrarySection` 분리: A·B·E 상태와 검색 결과. 편집 상태는 `{ isEditing, selectedIds }` 한 벌로
- [ ] 6. Screen 정리: 배치, 콜백 중계, 뒤로가기, 당겨서 새로고침, `// 기준 2` 주석
- [ ] 7. 테스트·렌더 수 확인 후 PR (`refactor/#756`으로)

## 비교 기준
- 기준 커밋: `7b91a29d`
- 렌더 수 시나리오: 보관함 (`savedBoxRenderCount`, `savedPlacesIdleRenderCount`)
- 실기기 기준값 (고치기 전에 잰 값): 구조 분리가 목표라 따로 재지 않는다. report가 측정을 권하면 그때 정한다.

| 항목 | 값 | 기기·방법 |
|---|---|---|

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
안 읽는 상태 | const \[_ | src/pages/saved-box
편집 두 벌 분기 | isEditingPosts \? | src/pages/saved-box
그리드 아래 다시 시도 문구 | 다시 시도하기 | src/pages/saved-box
```

지금 값: 안 읽는 상태 4개, 편집 두 벌 분기 4개, 다시 시도 문구 3개 (모두 `index.tsx` 1파일). 화면 파일 줄 수와 파일 수는 report 기본 출력으로 본다.

## 결정 기록
- 2026-12-08 · 브랜치를 `origin/refactor/#756`에서 `refactor/#758`로 다시 만듦 · 사이클 PR은 통합 브랜치 #756으로 모으고, 예전 #758은 #761로 이미 머지됨
- 2026-12-08 · 실기기 기준값은 재지 않음 · 목표가 성능이 아니라 구조 분리이고, 렌더 수는 테스트 시나리오로 비교 가능
- 2026-12-08 · 렌더 수 테스트(`savedBoxRenderCount`)를 고치고 기준 커밋을 `544c3bda` → `7b91a29d`로 옮김 · #761에서 폴더·컴포넌트 이름과 검색창 구조가 바뀐 뒤 테스트가 옛 경로를 가리켜 기준 커밋에서 렌더 수를 잴 수 없었음. 1단계는 이름만 바꿔 렌더 수에 영향이 없음
- 2026-12-08 · 안 읽는 상태와 함께 공유 응답 30초 대기 타이머도 지움 · 그 타이머가 하던 일이 안 읽는 setter 두 개 호출뿐이라 화면에 영향이 없음
- 2026-12-08 · 2단계에서 `showSaveSuccess`까지 5개를 지움 · `showSaveSuccess`는 1.8초 뒤 자기 값을 false로 되돌리는 effect만 읽고 화면에 쓰이지 않음. `_`로 시작하지 않아 핵심 지표에는 잡히지 않음
