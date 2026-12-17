---
branch: refactor/#796
base: ec9c3a1
started: 2026-12-17
owner: boyeon
log:
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 지도 화면에 기준 1 보완 내용을 반영한다 (#796)

## 문제

12/16 회의에서 기준 1을 보완했다(#794).

- 표시 컴포넌트 범위: 기능적인 상태가 아니라 보여지는 것에 대한 상태를 가진 것도 표시 컴포넌트다(UI 컴포넌트를 넓힌 것).
- props를 넘기는 기준: 지나가기만 하는 props는 신호다. 받아서 쓰거나 분기하면 지나가는 게 아니고, 한 단계는 괜찮고, 받는 props의 절반이 넘게 지나가면 다시 본다. 그래도 나누면 이유를 한 줄 적는다.

지도(#764~#766, #783)는 예전 기준으로 판단한 곳이 있다.

- 시트 안 페이지(`renderListPage`·`renderDetailPage`)를 컴포넌트로 나누지 않았다. "그대로 컴포넌트로 바꾸면 시트 상태를 전부 props로 넘겨 기준 1-5에 걸린다"(`refactor-764.md` 133줄). #783에서 포도가 `snapIndex`·`preview`는 페이지가 직접 쓰니 전부 지나가는 건 아니라고 물었다.
- 지도 위 요소를 `MapOverlay`로 묶지 않았다. "검색창·칩에 줄 값 7개쯤을 받아 넘기기만 해 기준 1-5에 걸린다"(`refactor-764.md` 222줄).
- "Section은 영역인가, 상태 있는 영역인가"가 열린 질문으로 남아 있다(`refactor-764.md` 137줄). `SavedPlaceList`(페이드인 effect)는 예전 순서 2번("effect가 있으면 Section")과 맞지 않았다.

## 범위

- 바꿀 것: `src/pages/map/`
- 바꾸지 않을 것
  - 동작. 시트 높이, 뒤로 스와이프, 미리보기, 핀 선택, 스크린 리더, 분석 이벤트는 그대로
  - 뒤로가기 정리(검색바를 같이 밀지, `state-back`을 없앨지): 동작이 바뀌는 일이라 따로
  - 훅으로 책임 나누기, 끌기를 페이지별 `BottomSheet`로 옮기기: 이번 보완 범위가 아님
  - 보관함과 같이 쓰는 코드(`PlaceDetailContent` 등)

## 계획

- [x] 0. 기준값 잡기 (이 파일)
- [ ] 1. 표시 컴포넌트 기준으로 지도 컴포넌트 이름 확인하기. 예상: 바뀔 것 없음
  - 표시: `SavedPlaceList`(페이드인), `FolderNameDialog`(입력 중 이름·색), `BottomSheetFrame`·`BottomSheetList`·`MapView` 등
  - Section: `FolderDetailSection`(메뉴 열림), `FolderListSection`·`FolderMenuSection`·`FolderSelectSection`(폴더 데이터·API)
  - 137줄 열린 질문의 결론을 결정 기록에 남긴다
- [ ] 2. 시트 안 페이지 render 함수의 props 세기: `renderListPage`·`renderDetailPage`가 컴포넌트가 되면 받을 값을 하나씩 "직접 씀 / 분기에 씀 / 한 단계 지나감 / 두 단계 이상 지나감"으로 나누고, 절반이 넘게 지나가는지 본다
- [ ] 3. 2의 결과에 따라 페이지를 컴포넌트로 나누거나, 나누지 않는 이유를 남긴다. 나누면 역할(Section/표시)과 이름도 이때 정한다
- [ ] 4. `MapOverlay`를 안 나눈 판단이 새 기준으로도 맞는지 확인하고 결정 기록을 고친다
- 단계마다: `npm test -- map PlaceInfo placeDetailData usePlaceBookmark folder savedPlaceFolderIds` + `1-지도.md` 8절 수동 확인. 페이지를 나누면(3) 뒤로 스와이프 미리보기로 두 번 그려지는 곳이라 `mapPageSwipe`·렌더 수 테스트와 실기기 뒤로 스와이프·시트 끌기를 꼭 본다

## 비교 기준
- 기준 커밋: `ec9c3a1` (`refactor/#756`, #786까지)
- 렌더 수 시나리오: 지도 검색 입력(`mapSearchRenderCount`, `src/pages/map/` 전체가 범위). 3단계에서 렌더 수가 바뀌는지 본다
- 실기기 기준값 (고치기 전에 잰 값): 구조 정리가 목표라 재지 않는다. 3단계에서 비서가 측정을 권하면 그때 판단한다

| 항목 | 값 | 기기·방법 |
|---|---|---|

## 핵심 지표
```refactor-metrics
시트 안 페이지 render 함수 | const render\w*Page = | src/pages/map/components
MapSheetStackSection 상태 수 | useState[<(] | src/pages/map/components/MapSheetStackSection.tsx
바텀시트 props 수 | (?<=type \w*Sheet(Stack\w*)?Props = \{[^}]*)\n  \w+\??: | src/pages/map/components
```

기준값: 페이지 render 함수 2개, `MapSheetStackSection` 상태 12개, 바텀시트 props 34개.

## 결정 기록
- 2026-12-17 · `refactor/#796`을 최신 `origin/refactor/#756`(`ec9c3a1`)에서 딴다. 이슈는 #768 아래 하위 이슈로 두되 PR은 `#756`으로 바로 올린다 · `refactor/#768`은 #783으로 스쿼시 머지돼 거기서 이어 하면 이미 들어간 커밋이 다시 딸려 온다. 기준 1 보완(#794)도 스쿼시 머지될 예정이라 그 위에서 따지 않고, 머지되면 `#756`을 받아 온다
