---
branch: refactor/#763
base: 7a20c43f
started: 2026-12-14
owner: goodsmell
log: written
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 릴스 상세 화면에 기준 1(화면을 어디서 나누나)을 적용해 이미지·캡션·장소 시트를 Section과 표시 컴포넌트로 나눈다

기준은 `AGENTS.md` "컴포넌트를 나누는 기준"을 따른다. 이슈 #763, 상위 #756.

## 문제
- `src/pages/reel-detail/ReelDetailScreen.tsx` 한 파일(LOC 1,083)에 게시물 이미지, 접힌 캡션, 펼친 캡션, 상단 바, 장소 시트(불러오기·북마크·제보), 시트 끌기 제스처, 스타일이 모두 있다. 무엇을 고치든 파일 전체를 봐야 한다.
- Screen이 상태 11개를 갖는다. 그중 장소 목록·북마크 중·토스트·제보 상태처럼 시트만 쓰는 상태와 API import 3개(장소 조회·북마크·제보)가 Screen에 있다.
- 그래서 북마크를 한 번 누르면 이미지·캡션까지 Screen 전체가 다시 그려진다.

## 범위
- 바꿀 것: `src/pages/reel-detail/` (`components/`에 Section·표시 컴포넌트 추가, 여러 컴포넌트가 함께 쓰는 상수·순수 함수를 `reelDetailLayout.ts`로)
- 바꾸지 않을 것
  - 동작과 분석 이벤트 이름
  - 시트 끌기 제스처(`panResponder`)와 그 ref, 시트 위치 `sheetTop`, 캡션 열림·시트 펼침 상태 → Screen에 남김
  - 렌더 최적화(`React.memo` 등) → 기준 2
  - 이름·폴더 정리, 공통 컴포넌트로 빼기 → 기준 3
  - `ReelDetailScreen`과 export 함수 4개의 이름·경로(`App.tsx`와 테스트가 import). 함수는 `reelDetailLayout.ts`로 옮기고 Screen에서 다시 export

## 계획
- [x] 0. 렌더 수 테스트 추가(`__tests__/reelDetailRenderCount.test.tsx`, 코드를 고치기 전)
- [x] 1. 공용 상수·순수 함수를 `reelDetailLayout.ts`로 옮김. Screen은 함수 4개를 다시 export. 코드 동작은 그대로
- [x] 2. `ReelMediaSection`(배경·게시물 이미지·그늘, `postImageRatio` 상태)과 표시 컴포넌트 `ReelTopBar`(뒤로·원본 버튼. props는 `onPressBack`·`onPressOriginal`만, 원본 확인창 `openOriginal`은 Screen에 남김)
- [x] 3. `ReelPlacesSection`(시트 손잡이·제목 줄, 장소 불러오기·구독·북마크, 상태 문구)과 그 안의 `ReelReportSection`(제보 상태 2개와 effect, 확인창, 제보 API). 시트 위치(`Animated.View`)와 펼침 상태, 토스트 `notice`는 Screen에 남김(`onNotice` 콜백). `ReelReportSection`은 장소를 다시 불러오는 동안에도 제보 상태가 남도록 늘 마운트하고, 보일지는 `visible` prop으로 안에서 정함
- [x] 4. `ReelCollapsedCaptionSection`(작성자·접힌 캡션, 말줄임 `captionPreview` 상태)과 표시 컴포넌트 `ReelCaptionOverlay`(펼친 캡션·접기 버튼). 포커스 ref 2개와 `captionScrollYRef`는 Screen에 두고 props로 넘김
- [x] 5. Screen 정리: 두 영역 이상이 같이 쓰는 상태에 `// 🤝 무엇. 누가 쓰는지`. 코드는 바꾸지 않음
- [x] 6. 테스트(`--runInBand`)·report·실기기 확인 후 PR (`refactor/#756`으로). 실기기 확인은 2·3·4단계 커밋 전

## 비교 기준
- 기준 커밋: `7a20c43f`
- 렌더 수 시나리오: 릴스 상세 (`reelDetailRenderCount`, 코드를 고치기 전에 추가). 기준 커밋 값(장소 10곳):
  - 화면을 열고 장소를 불러오는 동안 커밋 4·Screen 렌더 4·장소 행 렌더 10
  - 북마크 1번(토스트가 사라질 때까지) 중 커밋 4·Screen 렌더 2·행 렌더 20
  - 다른 화면의 북마크 변경 1번 중 커밋 1·Screen 렌더 1·행 렌더 10
  - 캡션 펼치고 접기 1번 중 커밋 5·Screen 렌더 4·행 렌더 40
  - 시트 펼치고 접기 1번 중 커밋 4·Screen 렌더 2·행 렌더 20
- 예상: 북마크 때 Screen 렌더 2 → 1(토스트 `notice`가 Screen에 남음), 다른 화면의 북마크 변경 때 1 → 0. 캡션·시트 때 장소 행 렌더(40·20)는 memo 없이는 그대로
- 실기기 기준값 (고치기 전에 잰 값): 구조 분리가 목표라 따로 재지 않는다. report가 측정을 권하면 그때 정한다.

| 항목 | 값 | 기기·방법 |
|---|---|---|

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
Screen의 useState | useState[(<] | src/pages/reel-detail/ReelDetailScreen.tsx
Screen의 API import | entities/[a-z]+/[a-z-]*api. | src/pages/reel-detail/ReelDetailScreen.tsx
```

지금 값(기준 커밋): Screen의 useState 11개, Screen의 API import 3개(`history-api`, `saved-media-api`, `info/api`). 정규식이라 주석에 같은 문구를 쓰면 함께 세어진다. 화면 파일 줄 수와 파일 수는 report 기본 출력으로 본다.

## 결정 기록
- 2026-12-14 · 브랜치를 `origin/refactor/#756`(`7a20c43f`)에서 `refactor/#763`으로 만들고 기준 커밋도 `7a20c43f`로 둠(사용자 동의) · 사이클 PR은 통합 브랜치 #756으로 모음. `ReelDetailScreen.tsx`는 #756 쪽이 fe-dev보다 최신(#761 등)
- 2026-12-14 · 렌더 수 시나리오 "릴스 상세"를 코드를 고치기 전에 추가함(사용자 동의) · 시트 상태를 Section으로 옮기면 북마크 때 Screen 렌더가 줄 것으로 보여, 고치기 전 값을 남겨 둠. 고친 뒤에는 이전 값을 잴 수 없음
- 2026-12-14 · 렌더 수 테스트는 릴스 상세 컴포넌트를 경로로 import하지 않고 함수 호출 수로 셈(Screen 렌더 = `useScreenAnalytics('reel_detail')` 호출, 장소 행 렌더 = 공용 `PlaceListRow` 호출) · 측정 스크립트가 지금 테스트를 기준 커밋 코드에 덮어써 돌림. 그래서 Section에서는 `useScreenAnalytics('reel_detail')`를 부르지 않고 분석 함수(`trackButton`·`trackModal`)를 props로 받음(히스토리 #785와 같은 방식)
- 2026-12-14 · 커밋 수가 Screen 렌더 수보다 많은 것: 시트는 누를 때마다 `Animated.spring`에서 커밋 1개(spring을 바로 끝나게 바꿔 4 → 2로 확인), 북마크는 토스트를 띄우고 지우는 `CopyToastProvider` 커밋 2개(코드로 추론, 따로 재지 않음) · 나눈 뒤 값을 읽을 때 구분하려고 적어 둠
- 2026-12-14 · 북마크 시나리오는 토스트가 사라지는 1,800ms 뒤까지 잼(커밋 3 → 4) · 장소 Section이 토스트 Context를 읽게 되면 토스트가 뜨고 질 때 행이 다시 그려지는데, 300ms만 재면 이 렌더가 숨음
- 2026-12-14 · 토스트 `notice`는 Screen에 남기고 장소 Section이 `onNotice` 콜백으로 알림(어드바이저 점검 뒤 추천 변경) · 원래 추천은 Section이 기존 `useCopyToast().showCopyToast`를 직접 부르는 안. `CopyToastProvider`가 Context 값을 렌더마다 새 객체로 넘겨, 토스트가 뜨고 질 때 Section과 장소 행 10개가 다시 그려짐. 고치려면 범위 밖인 `place-detail/components/CopyToast.tsx`를 건드려야 함. 직접 호출과 Provider 값 고정은 기준 2 후보
- 2026-12-14 · `React.memo`는 넣지 않음, 기준 2 후보 · 기준 1은 구조만 나눔(#785와 같음). 캡션·시트 때 행 렌더는 그대로
- 2026-12-14 · 캡션 포커스 ref 2개와 `captionScrollYRef`는 Screen에 둠 · `toggleCaption`과 `panResponder`(한 번만 만들고 ref로 최신 값을 읽음)가 Screen에 있어 옮기면 새 로직이 됨. React 19라 함수 컴포넌트에 ref를 prop으로 넘길 수 있지만, 이름은 `collapsedCaptionRef`·`fullCaptionRef`로 드러냄
- 2026-12-14 · `ReelMediaSection`(`postImageRatio`)과 `ReelCollapsedCaptionSection`(`captionPreview`)은 가진 상태가 자기 측정값 하나뿐인 경계 사례 · #785 `HistoryItem`과 반대로 Section으로 둠(사용자 결정). 화면의 한 영역(이미지·접힌 캡션)을 맡고 규칙 4(반복) 대상이 아니라서. 기준 2에서 "자기 UI 상태" 규칙 문장과 함께 봄
- 2026-12-14 · 기준 커밋에서도 `savedBoxRenderCount` 테스트 1개 묶음이 실패함(옛 `saved-places` 경로 import) · 이 브랜치 변경과 무관. #773이 머지되면 사라짐
- 2026-12-14 · 1단계에서는 두 컴포넌트 이상이 쓸 상수 8개(비율 2개, 시트 모서리, 접힌 캡션 줄 수, 막 색, 말줄임 폭, 캡션 좌우 여백, 접기 줄 높이)와 export 함수 4개, Screen 제스처가 쓰는 캡션 닫기 거리·속도만 `reelDetailLayout.ts`로 옮김 · 한 컴포넌트만 쓰는 상수(이미지 비율, 말줄임 글자, 포커스 지연)는 그 컴포넌트를 나누는 단계에서 함께 옮김. 함수 위에 잘못 붙어 있던 주석(`shouldDismissCaptionOnDragEnd` 설명이 `getCollapsedCaptionPreview` 위에 있음)은 기준 커밋 그대로 옮김
- 2026-12-14 · 2단계는 iOS 실기기에서 이미지 배치·그늘·이전 버튼·원본 확인창을 확인한 뒤 커밋함 · 썸네일이 없을 때의 그라데이션 배경은 그대로 옮김. 사용자 확인으로 썸네일이 없는 게시물은 없어 앱에서 닿지 않는 분기. 기준 1은 동작을 바꾸지 않으므로 지울지는 기준 3에서 봄
- 2026-12-14 · 3단계는 iOS 실기기에서 장소 불러오기·북마크와 토스트·장소 상세 다녀온 뒤 아이콘·제보·시트 펼치기·VoiceOver를 확인한 뒤 커밋함 · 렌더 수: 장소 불러오는 동안 Screen 렌더 4 → 1, 북마크 1번 중 2 → 1, 다른 화면의 북마크 변경 중 1 → 0. 커밋 수와 장소 행 렌더는 그대로(memo 없음). 핵심 지표: Screen의 useState 11 → 5, Screen의 API import 3 → 0
- 2026-12-14 · `useIsGuest`는 장소 Section으로 옮김 · 비회원 여부는 북마크 버튼과 제보 영역(장소 시트)만 씀
- 2026-12-14 · `ReelPlacesSection`이 300줄 신호를 넘음(report의 300줄 이상 파일 14 → 15) · 불러오기·구독·북마크가 모두 장소 영역만의 로직이고 제보는 이미 나눴음. 기준 1 안에서는 더 나눌 경계가 없어, 불러오기·북마크를 훅으로 빼는 것은 기준 2 때 봄
- 2026-12-14 · 4단계는 iOS 실기기에서 말줄임·캡션 펼치기·접기·아래로 당겨 닫기·시트와 함께 움직임·VoiceOver 포커스를 확인한 뒤 커밋함 · 접힌 캡션의 `Animated.View`(시트 윗선 위치·투명도·숨김)도 Section으로 옮기고, 위치와 투명도 값은 `sheetTop`·`captionProgress`에서 Screen이 계산해 넘김. 공유 날짜는 펼친 캡션만 써서 `formatSharedDate`와 함께 `ReelCaptionOverlay`로 옮김. 작성자·캡션 글은 두 캡션 컴포넌트가 함께 써서 Screen에서 만듦. 렌더 수는 3단계와 같음. Screen의 useState 5 → 4
- 2026-12-14 · 두 컴포넌트 이상이 같이 쓰는 Screen 값 8곳(`isCaptionOpen`, `isSheetExpanded`, `notice`, 작성자·캡션 글, 포커스 ref 2개, `sheetTop`, `captionProgress`, `captionScrollYRef`)에 `// 🤝 무엇. 누가 쓰는지` 주석을 닮 · 히스토리(#785)·보관함(#773)과 형식을 맞춤. 펼친 캡션만 쓰는 `isCaptionRendered`는 Screen의 애니메이션 effect가 바꿔서 Screen에 남고 🤝가 아님. 주석만 바뀌어 실기기 확인은 하지 않음
- 2026-12-14 · PR #786(`refactor/#763` → `refactor/#756`, 리뷰어 boboyoii)을 올림 · 계획 1~5단계 커밋 7개. 🤝 주석 8개는 report 기준
