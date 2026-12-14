---
prs: 786
branch: refactor/#763
base: 7a20c43f
head: 688f9a50
date: 2026-12-14
---

# 릴스 상세 화면을 Section 4개와 표시 컴포넌트 2개로 나눠 장소를 불러오는 동안 Screen 렌더를 4번에서 1번으로 줄였다

기준 1("컴포넌트를 나누는 기준", `AGENTS.md`)을 릴스 상세에 적용한 작업이다. 이슈 #763, 상위 #756. PR은 통합 브랜치 `refactor/#756`으로 올렸다. 이 문서는 머지 전 PR 커밋(`688f9a50`)으로 쟀다.

## 문제
- `ReelDetailScreen.tsx` 한 파일(LOC 1,083)에 아래가 모두 있었다. 무엇을 고치든 파일 전체를 봐야 했다.
  - 게시물 이미지
  - 접힌 캡션, 펼친 캡션
  - 상단 바
  - 장소 시트(불러오기·북마크·제보)
  - 시트 끌기 제스처
  - 스타일
- Screen이 상태 11개와 API import 3개(장소 조회·북마크·제보)를 가졌다. 장소 목록, 북마크 중인 장소, 제보 상태는 시트만 쓰는 상태였다.
- 그래서 장소를 불러오거나 북마크하면 이미지·캡션까지 Screen 전체가 다시 그려졌다.

## 선택지와 결정

나누는 경계는 기준 1의 역할 표로 정했다.

| 역할 | 컴포넌트 | 가진 것 |
|---|---|---|
| Screen | `ReelDetailScreen` | 시트 위치 `sheetTop`과 끌기 제스처, 캡션 열림·시트 펼침, 캡션 애니메이션, 토스트 `notice`, 원본 확인창 |
| Section | `ReelMediaSection` | 배경·게시물 이미지·그늘, 이미지 비율 `postImageRatio` |
| Section | `ReelPlacesSection` | 장소 불러오기·구독·북마크, 시트 제목 줄, 스크린 리더일 때 목록 높이 |
| Section | `ReelReportSection` | 제보 상태 2개와 effect, 확인창, 제보 API |
| Section | `ReelCollapsedCaptionSection` | 작성자·접힌 캡션, 말줄임 `captionPreview` |
| 표시 컴포넌트 | `ReelTopBar`, `ReelCaptionOverlay` | 없음 |

경계를 그으면서 고른 것은 다섯 가지다.

| 정할 것 | 고른 것 | 고르지 않은 것 | 이유 |
|---|---|---|---|
| 북마크 토스트 | Screen이 `notice`를 갖고, 장소 Section이 `onNotice`로 알림 | Section이 기존 `useCopyToast().showCopyToast`를 직접 부르기 | `CopyToastProvider`가 Context 값을 렌더마다 새 객체로 넘긴다. 직접 부르면 토스트가 뜨고 질 때 Section과 장소 행 10개가 다시 그려진다. 고치려면 범위 밖 `place-detail/components/CopyToast.tsx`를 건드려야 한다 |
| 캡션 포커스 ref 2개와 캡션 스크롤 위치 | Screen에 두고 props로 넘김 | 캡션 컴포넌트가 effect로 포커스 옮기기 | `toggleCaption`과 끌기 제스처가 Screen에 있다. 제스처는 한 번만 만들고 ref로 최신 값을 읽는다. 옮기면 새 로직이 되고 VoiceOver 확인이 더 필요하다 |
| 제보 영역 | 늘 마운트하고 `visible`로 숨김 | 장소를 다 불러왔을 때만 마운트 | 장소를 다시 불러오는 동안 언마운트되면 "제보 완료"가 "제보하기"로 돌아갈 수 있다. 기준 커밋에서는 이 상태가 Screen에 있어 유지됐다 |
| Section의 분석 이벤트 | Screen이 `analytics.button`·`analytics.modal`을 props로 넘김 | Section에서 `useScreenAnalytics('reel_detail')` 부르기 | 렌더 수 테스트가 이 호출 수로 Screen 렌더를 센다. Section에서 같은 이름으로 부르면 렌더가 늘지 않아도 수가 늘어난다. 히스토리(#785)와 같은 방식이다 |
| 상단 바 | 표시 컴포넌트에 `onPressBack`·`onPressOriginal`만 넘김 | 확인창과 분석을 상단 바에 넣기 | 상단 바는 상태가 없다. 분석 호출도 Screen 한 곳에 남는다 |

결정:
- 토스트는 처음에 Section이 직접 부르는 안을 추천했다. 점검에서 Provider 값 문제를 발견해 `onNotice`로 바꿨다.
  - 같은 점검에서 렌더 수 테스트의 북마크 장면도 고쳤다. 원래는 누른 뒤 300ms만 재서, 토스트가 뜨고 질 때의 렌더가 잡히지 않았다. 토스트가 사라지는 1,800ms 뒤까지 재도록 늘렸다.
  - 기준 커밋 값도 다시 쟀다. 북마크 장면의 커밋 수가 3에서 4가 됐다.
- `ReelMediaSection`과 `ReelCollapsedCaptionSection`은 Section으로 뒀다(사용자 결정).
  - 둘 다 가진 상태가 자기 측정값 하나뿐이라 #785 `HistoryItem`과 같은 경계 사례다.
  - `HistoryItem`은 목록에서 반복되는 한 줄이라 표시 컴포넌트로 뒀다. 이 둘은 화면의 한 영역(이미지·접힌 캡션)을 맡는다.
  - 기준 2에서 "자기 UI 상태" 규칙 문장을 정할 때 함께 본다.
- `React.memo`는 넣지 않았다. 기준 1은 구조만 나눈다.
- 여러 컴포넌트가 함께 쓰는 상수와 순수 함수는 `reelDetailLayout.ts`로 옮겼다.
  - `App.tsx`와 테스트가 import하는 함수 4개는 Screen에서 다시 export한다. 그래서 import 경로가 그대로다.
  - `components/` 파일이 Screen을 import하는 거꾸로 된 방향도 생기지 않았다.

## 결과

### 핵심 지표

| 지표 | 정규식 · 범위 | 이전 | 이후 |
|---|---|---:|---:|
| Screen의 useState | `useState[(<]` · `src/pages/reel-detail/ReelDetailScreen.tsx` | 11 | 4 |
| Screen의 API import | `entities/[a-z]+/[a-z-]*api.` · `src/pages/reel-detail/ReelDetailScreen.tsx` | 3 | 0 |
| Screen의 useEffect (기록할 때 고른 지표) | `useEffect\(` · `src/pages/reel-detail/ReelDetailScreen.tsx` | 5 | 2 |
| Screen의 LOC (기록할 때 고른 지표) | `[^\n]*\S[^\n]*` · `src/pages/reel-detail/ReelDetailScreen.tsx` | 1,083 | 366 |

- **Screen의 useState**
  - 줄어든 7개 중 5개는 장소 시트를 나눈 3단계에서 줄었다(10 → 5). 장소 목록, 북마크 중, 제보 상태 2개, 시트 제목 높이가 장소·제보 Section으로 갔다.
  - 나머지 2개는 2단계의 `postImageRatio`(11 → 10)와 4단계의 `captionPreview`(5 → 4)다.
  - 남은 4개 중 셋은 여러 영역이 함께 쓴다. 캡션 열림, 시트 펼침, 토스트 `notice`다.
  - 나머지 하나는 펼친 캡션을 닫히는 애니메이션 동안 남겨 두는 `isCaptionRendered`다.
- **Screen의 API import**: 장소 조회·북마크·제보 API가 모두 Section으로 갔다. Screen은 데이터를 부르지 않고 배치와 제스처만 맡는다.
- **Screen의 LOC**: 3분의 1 아래로 줄었다. 단계별 줄어든 양은 "흐름"에 있다.

### 렌더 수

장소 10곳 기준, `reelDetailRenderCount`로 쟀다.

| 장면 | Screen 렌더 | 커밋 | 장소 행 렌더 |
|---|---|---|---|
| 화면을 열고 장소를 불러오는 동안 | 4 → 1 | 4 → 4 | 10 → 10 |
| 북마크 1번(토스트가 사라질 때까지) | 2 → 1 | 4 → 4 | 20 → 20 |
| 다른 화면의 북마크 변경 1번 | 1 → 0 | 1 → 1 | 10 → 10 |

- 장소 상태가 Section으로 가서, 불러오기·북마크 결과가 Section만 다시 그린다.
- 북마크에 남은 Screen 렌더 1번은 토스트 `notice` 때문이다.
- 커밋 수는 그대로다. Screen 대신 Section이 그려질 뿐 커밋은 같은 횟수로 일어난다.
- 캡션 펼치고 접기(Screen 4·행 40), 시트 펼치고 접기(Screen 2·행 20)는 바뀌지 않았다. 둘 다 Screen의 배치 상태가 바뀌는 장면이고, memo가 없어 자식이 모두 다시 그려진다.
- 이 테스트는 코드를 고치기 전에 추가했다(`04ef3e74`).
  - 측정 스크립트는 "이후 코드에서 렌더 수 테스트가 실패했다"고 알렸다.
  - 원인은 `savedBoxRenderCount`가 옛 `saved-places` 경로를 import하는 것이다. 기준 커밋에서도 실패하고, #773이 머지되면 사라진다.

기준 커밋에서 커밋 수가 Screen 렌더보다 많은 이유는 두 가지다.
- 시트는 누를 때마다 `Animated.spring`에서 커밋이 하나씩 나온다. spring을 바로 끝나게 바꿔 커밋이 4 → 2가 되는 것으로 확인했다.
- 북마크는 토스트를 띄우고 지우는 `CopyToastProvider`의 커밋이 더해진다. 이건 코드로 추론한 것이고 따로 재지 않았다.

### 실기기 측정
> TODO(작성자): 실기기 측정 권장 — 릴스 상세. 재야 할 것은 두 가지다. 찾은 장소 10곳 이상인 게시물에서 북마크를 누른 뒤의 커밋 시간(React DevTools Profiler), 시트를 끌어올리고 내릴 때·캡션을 펼치고 접을 때의 JS FPS·드롭 프레임(Perf Monitor)이다. 구조 분리가 목표라 기준 커밋 값을 재지 않아 전후 비교를 할 수 없다. 기준 2에서 memo나 상태 위치를 바꿀 때 그 전후로 재는 것이 의미 있다.

### 코드 구조

| 지표 | 이전 | 이후 |
|---|---:|---:|
| `ReelDetailScreen.tsx` LOC | 1,083 | 366 |
| 앱 소스 파일 수 | 160 | 167 |
| 파일당 평균 LOC | 180 | 175 |
| 300줄 이상 파일 | 14 | 15 ⚠️ |
| 앱 코드 LOC (빈 줄 제외) | 28,868 | 29,177 |
| 테스트 케이스 | 470 | 475 |

- 300줄 이상 파일이 하나 늘었다. 새로 생긴 `ReelPlacesSection`(LOC 302)이다. 불러오기·구독·북마크가 모두 장소 영역만의 로직이고 제보는 이미 나눴다. 그래서 기준 1 안에서는 더 나눌 경계가 없었다. `ReelDetailScreen.tsx`는 그대로 300줄을 넘지만 1,083에서 366으로 줄었다.
- 앱 코드 LOC가 309 늘었다. 지운 로직은 없고, 새 파일 7개마다 import와 props 타입이 생겼다.

## 변경 파급
- **리팩토링 직전 기준선**: `src/pages/reel-detail`를 건드린 fe-dev 기능·버그 PR 14개
  - PR당 앱 코드 파일 평균 12개(중앙값 9.5)를 고쳤다.
  - 79%가 화면 2곳 이상을 함께 고쳤다.
- **머지 뒤 효과**: PR 머지 후 측정한다(`churn --after <머지 커밋>`).

## 흐름

| 커밋 | 무엇을 | Screen LOC | Screen의 useState | Screen의 API import | 300줄+ |
|---|---|---:|---:|---:|---:|
| `7a20c43f` | 기준 | 1,083 | 11 | 3 | 14 |
| `04ef3e74` | 렌더 수 테스트 추가 | 1,083 | 11 | 3 | 14 |
| `c72d6b62` | 공용 상수·순수 함수를 `reelDetailLayout.ts`로 | 982 | 11 | 3 | 14 |
| `358e3120` | `ReelMediaSection`·`ReelTopBar` | 842 | 10 | 3 | 14 |
| `9ed24e0e` | `ReelPlacesSection`·`ReelReportSection` | 527 | 5 | 0 | 15 |
| `fb08b547` | `ReelCollapsedCaptionSection`·`ReelCaptionOverlay` | 359 | 4 | 0 | 15 |
| `688f9a50` | 함께 쓰는 값 8곳에 🤝 주석 | 366 | 4 | 0 | 15 |

2·3·4단계는 iOS 실기기에서 동작을 확인한 뒤 커밋했다.
- 3단계 확인 때 이 브랜치 worktree에서 띄운 Metro가 앱에 번들을 보낸 것을 로그로 확인했다. 이 번들에는 2단계 변경(이미지·상단 바)도 들어 있었다.
- 4단계는 같은 Metro가 떠 있는 채로 확인했고, 로그를 다시 보지는 않았다.

> TODO(작성자): 2단계 확인 때 Metro를 어느 폴더에서 띄웠는지 적는다.
- 2단계: 릴스·짧은 사진 배치, 그늘, 이전 버튼, 원본 확인창
- 3단계
  - 장소 불러오기, 북마크와 토스트
  - 장소 상세에서 북마크를 바꾸고 돌아온 뒤 아이콘
  - 제보 확인창과 "제보 완료"
  - 시트 탭·끌기, VoiceOver "찾은 장소 N곳"
- 4단계
  - 말줄임, 캡션 펼치고 접기
  - 아래로 당겨 닫기, 캡션 펼친 채 시트 올리기
  - VoiceOver 포커스 이동

1단계와 5단계는 동작이 바뀌지 않아 확인하지 않았다.

## 남은 일과 트레이드오프
- **장소 행 렌더**: 캡션을 펼치고 접을 때 40번, 시트를 펼치고 접을 때 20번 그대로다. 기준 2에서 두 가지를 본다.
  - `ReelPlacesSection`에 `React.memo`를 넣는다.
  - `CopyToastProvider`의 Context 값을 고정한다. 그러면 Section이 토스트를 직접 띄울 수 있다.
- **Screen의 useRef 14개**: 그대로다. 시트 끌기 제스처의 ref와 캡션 포커스 ref가 Screen에 남았다. 제스처를 옮기는 것은 기준 2 범위다.
- **넘기기만 하는 props 2개**: `ReelPlacesSection`의 `onReported`·`trackModal`은 `ReelReportSection`으로 넘기기만 한다.
  - 나머지 props는 Section 안에서 쓰여서, 규칙 5("props 대부분이 지나가기만 할 때")에는 걸리지 않는다고 봤다.
  - #785 실패 상세와 같은 사례라, 규칙 5를 볼 때 함께 본다.
- **`ReelPlacesSection`의 300줄 신호**: 불러오기·북마크를 훅으로 빼는 것은 새 훅을 만들지 않기로 한 이번 사이클 밖이라 기준 2에서 본다.
- **앱에서 닿지 않는 분기**: 썸네일이 없을 때의 그라데이션 배경이다. 썸네일 없는 게시물은 없다(사용자 확인). 동작을 바꾸지 않으려고 그대로 옮겼고, 지울지는 기준 3에서 본다.
- **잘못 붙은 주석**: `shouldDismissCaptionOnDragEnd` 설명이 `getCollapsedCaptionPreview` 위에 붙어 있다. 기준 커밋 그대로 옮겼고, 기준 3 정리 때 고친다.

## 한 줄 요약 (이력서용)
LOC 1,083의 릴스 상세 화면을 역할 기준으로 Section 4개와 표시 컴포넌트 2개로 나눴다. 장소 상태를 Section으로 옮겨 장소를 불러오는 동안 Screen 렌더를 4번에서 1번으로 줄였다.
