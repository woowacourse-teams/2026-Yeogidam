---
branch: refactor/#799
base: bcc36dd5
started: 2026-12-20
owner: goodsmell
log:
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# 릴스 상세 화면을 기준 1 보완(12/16)으로 다시 보고 맞춘다

## 문제
12/16 회의에서 기준 1을 보완했다(#794, #795). 릴스 상세는 12/14 옛 기준으로 나눴다(#786).
- `ReelMediaSection`(이미지 비율)과 `ReelCollapsedCaptionSection`(말줄임 글)은 가진 상태가 자기 측정값 하나뿐인데 Section 이름이다. #786에서 "기준을 정할 때 함께 본다"고 미뤄 둔 것이다.
- 펼친 캡션을 닫히는 애니메이션 동안 남겨 두는 `isCaptionRendered`는 펼친 캡션만 쓰는 보여지는 상태인데 Screen에 있다.
- 새로 생긴 "props를 넘기는 기준"으로 `ReelPlacesSection` → `ReelReportSection` 사이를 세어 본 적이 없다.

## 범위
- `src/pages/reel-detail/` (Screen과 components)
- 동작은 바꾸지 않는다. 데이터 로직 위치(기준 2)와 `ReelPlacesSection` 300줄 넘는 문제는 다루지 않는다.

## 계획
- [x] 1. `ReelMediaSection` → `ReelPostImage`, `ReelCollapsedCaptionSection` → `ReelCollapsedCaption`으로 이름 바꾸기(로직 변경 없음)
- [ ] 2. `isCaptionRendered`를 `ReelCaptionOverlay` 안으로 내리기(`captionProgress`는 접힌 캡션 투명도와 같이 쓰니 Screen에 둠)
- [ ] 3. `ReelPlacesSection`, `ReelReportSection`이 Section으로 맞는지 확인하기
- [ ] 4. `ReelPlacesSection`이 `ReelReportSection`으로 넘기는 props를 이름으로 세기
- [ ] 5. Screen에 남은 상태와 ref를 쓰는 곳마다 확인해 남길 이유 적기
- [ ] 6. 실기기에서 캡션 펼치고 접기, 시트 끌기, 스크린 리더 포커스 이동 확인

## 비교 기준
- 기준 커밋: `bcc36dd5`
- 렌더 수 시나리오: `reelDetailRenderCount`(캡션 펼치고 접기 장면이 `isCaptionRendered` 위치와 관련 있음)
- 실기기 기준값 (고치기 전에 잰 값):

| 항목 | 값 | 기기·방법 |
|---|---|---|

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
```refactor-metrics
Screen의 useState | useState[(<] | src/pages/reel-detail/ReelDetailScreen.tsx
이름이 Section인 컴포넌트 | export function \w+Section\b | src/pages/reel-detail/components
```

## 결정 기록
<!-- YYYY-MM-DD · 결정 · 이유. 중요한 선택을 할 때마다 한 줄씩 -->
- 2026-12-20 · 새 이름은 `ReelPostImage`, `ReelCollapsedCaption` · 사용자 결정. 뒤의 Section만 뺀 `ReelMedia`보다 이미지 영역을 그리는 일이 이름에 드러남
- 2026-12-20 · `ReelMediaSection` → `ReelPostImage`, `ReelCollapsedCaptionSection` → `ReelCollapsedCaption`으로 이름만 바꿈 · 둘이 가진 상태는 불러온 이미지 비율(`postImageRatio`)과 줄바꿈을 재서 만든 말줄임 글(`captionPreview`) 하나씩이고, 둘 다 보여지는 것에 대한 상태임. API 호출과 effect가 없어 새 기준에서 표시 컴포넌트. 로직은 바꾸지 않고 파일 이름, 컴포넌트 이름, props 타입 이름과 Screen import만 바꿈
