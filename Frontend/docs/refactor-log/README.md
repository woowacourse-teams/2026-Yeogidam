# 리팩토링 기록 하네스: 우리가 할 일

이 폴더에는 리팩토링 PR이 머지될 때마다 자동으로 쓰인 기록 문서가 쌓인다.
하네스는 숫자를 재고 초안을 쓰는 일까지만 한다. 아래 할 일은 사람이 해야 하고, 특히 3번을 하지 않으면 면접에서 이 하네스를 성과로 설명할 수 없다.

구성 요소:

| 파일 | 하는 일 |
|---|---|
| [`scripts/refactor-metrics.mjs`](../../scripts/refactor-metrics.mjs) | 모든 측정 (코드 구조·핵심 지표·렌더 수·변경 파급·측정 권장) |
| [`__tests__/*RenderCount.test.tsx`](../../__tests__/) · [`test-utils/renderMetrics.ts`](../../test-utils/renderMetrics.ts) | 렌더 수 측정 시나리오 |
| [`.github/workflows/frontend-refactor-metrics.yml`](../../../.github/workflows/frontend-refactor-metrics.yml) | PR마다 전후 비교표를 코멘트로 남긴다 |
| [`.github/workflows/frontend-refactor-log.yml`](../../../.github/workflows/frontend-refactor-log.yml) | 머지되면 AI가 기록 문서를 써서 문서 PR을 연다 |
| [`.github/PULL_REQUEST_TEMPLATE/frontend-refactor.md`](../../../.github/PULL_REQUEST_TEMPLATE/frontend-refactor.md) | AI가 읽는 "왜"를 적는 PR 템플릿 |
| [`.claude/skills/refactor-log/SKILL.md`](../../.claude/skills/refactor-log/SKILL.md) | 기록 문서의 원칙과 형식 (로컬 `/refactor-log`, CI 공용) |
| [`CLAUDE.md`](../../CLAUDE.md) "작업을 마칠 때" | Claude가 작업 끝에 측정 권장을 알리게 하는 규칙 |

---

## 1. 처음 한 번: 설정과 동작 확인

- [ ] 하네스 파일만 골라 fe-dev 기준 새 브랜치에 커밋하고 PR을 연다 (보관함 작업 중인 변경과 섞지 않는다)
- [ ] 그 PR에 "📏 리팩토링 수치" 코멘트가 달리는지 확인한다 → PR 코멘트 워크플로 검증
- [ ] 저장소 Secrets에 `ANTHROPIC_API_KEY` 등록 (저장소 관리자)
- [ ] Settings → Actions → General → "Allow GitHub Actions to create and approve pull requests" 켜기
- [ ] 작은 리팩토링 PR(제목이 `refactor`로 시작)을 하나 머지해서 `refactor-log/pr-<번호>` 문서 PR이 열리는지 확인한다
  - 실패하면 Actions 로그를 본다. 인증 오류면 [Claude GitHub App](https://github.com/apps/claude) 설치, "기록 문서 밖의 파일이 바뀌었습니다" 오류면 액션이 남긴 파일을 워크플로 안전장치 예외에 추가한다
- [ ] fe-dev에 필수 체크가 걸려 있다면, 봇이 연 문서 PR에서 CI가 돌지 않아 머지가 막히지 않는지 확인한다

## 2. 리팩토링 PR마다

- [ ] PR은 템플릿을 지정해 연다: `gh pr create --base fe-dev --template frontend-refactor.md`
- [ ] "문제"와 "결정"은 반드시 채운다. AI는 여기 없는 동기를 지어내지 않으므로, 비어 있으면 기록도 비어 있다
- [ ] 이번 작업의 효과를 보여 줄 패턴이 있으면 `refactor-metrics` 블록에 `이름 | 정규식 | 경로`로 적는다
- [ ] PR 코멘트의 "📱 측정 권장"에 "측정 권장"이 뜨면 실기기에서 재고, 그 값을 "실기기 측정" 표에 적는다
- [ ] 머지 후 열리는 문서 PR에서 `TODO(작성자)`를 채우고 사실관계를 확인한 뒤 머지한다
- [ ] 리팩토링 뒤 기능 PR이 10개쯤 쌓이면 `npm run metrics:churn -- --after <머지 커밋>`으로 변경 파급을 다시 재서 그 기록 문서에 덧붙인다

## 3. 직접 이해하고 설명할 수 있어야 할 것 (면접 대비)

하네스는 AI와 함께 만들었다. 아래 질문에 코드를 보지 않고 답할 수 있을 때까지 해당 코드를 직접 읽는다. 괄호 안은 읽을 곳이다.

- [ ] **왜 숫자는 AI가 아니라 스크립트가 재는가?** 재현성. 같은 커밋에서 다시 재면 같은 값이 나와야 의심받을 때 증명할 수 있다. AI는 글만 쓰고, 숫자는 스크립트 출력에서만 옮긴다. (`SKILL.md` 원칙, 워크플로의 `Collect context` 단계)
- [ ] **과거 커밋은 어떻게 재는가? 왜 저장해 두지 않는가?** `git archive`로 그 커밋의 파일만 임시 폴더에 풀어서 잰다. 브랜치와 작업 트리를 건드리지 않고, 기록을 따로 저장하지 않아도 언제든 다시 만들 수 있다. (`withCommit`, `measureCommit`)
- [ ] **왜 실기기 대신 Jest 렌더 수인가? 한계는?** CI에는 기기가 없고, 실기기 수치는 잴 때마다 흔들린다. Jest의 렌더 수는 같은 코드면 항상 같은 값이라 PR마다 비교할 수 있다. 한계: 사용자가 느끼는 속도(ms, FPS)가 아니라 원인 지표다. 그래서 대표 사례는 실기기로 따로 잰다. (`measureRender`, `test-utils/renderMetrics.ts`)
- [ ] **React 커밋 수와 컴포넌트 렌더 수는 어떻게 다른가?** `<Profiler>`의 `onRender`는 트리에 커밋이 일어날 때마다 불린다. 행 렌더 수는 `jest.fn`으로 감싼 `PlaceListRow`가 호출된 횟수다. 커밋 1번에 행 150개가 그려질 수 있다. (`savedBoxRenderCount.test.tsx`)
- [ ] **렌더 테스트를 왜 이전 코드에 덮어써서 돌리는가? 언제 `-`가 나오는가?** 전후를 같은 시나리오로 비교하려고 지금 테스트를 이전 코드에 복사해 돌린다. 이전 코드에 테스트가 import하는 컴포넌트가 없으면(이름 변경 등) 실행되지 않아 `-`가 된다. (`measureRenderAtCommit`)
- [ ] **이 렌더 테스트는 왜 기대값을 고정하지 않는가?** 측정용이라서다. 숫자가 줄어도 테스트가 깨지면 안 된다. 회귀를 막는 기대값 검사는 `savedPlacesIdleRenderCount`, `mapSearchRenderCount`가 따로 맡는다.
- [ ] **"squash 머지라서 PR 단위로 변경 파급을 잴 수 있다"는 무슨 뜻인가?** fe-dev는 PR 하나를 커밋 하나로 합쳐 머지한다. 그래서 fe-dev의 first-parent 커밋 하나가 PR 하나이고, 그 커밋의 diff가 곧 그 PR이 건드린 파일이다. 일반 merge 커밋이었다면 PR 안의 커밋들을 따로 묶어야 한다. (`measureChurn`)
- [ ] **변경 파급 지표의 한계는?** 제목이 `feat`/`fix`로 시작하는 PR만 센다(제목 규칙에 의존). PR 크기가 제각각이라 평균이 흔들리고, 리팩토링 효과는 이후 PR이 쌓여야 보이는 지연 지표다. 중앙값과 "화면 2곳 이상 동시 수정 비율"을 함께 보는 이유다.
- [ ] **측정 권장(`advise`)은 어떻게 판단하고, 무엇을 놓치는가?** 바뀐 줄에서 `memo`·`FlatList`·`key=` 같은 단어가 실제로 늘거나 줄었는지 센다. 스타일만 고친 줄은 단어 수가 같아서 걸리지 않는다. 한계: 코드를 새 파일로 옮기기만 해도 잡히고, 시나리오가 지도 검색·보관함 두 개뿐이라 앱 시작 속도 같은 성능은 보지 못한다. (`advise`, `isRenderSensitive`, `PERF_SCENARIOS`)
- [ ] **핵심 지표(probe)의 한계는?** 정규식 문자열 매칭이라 주석이나 문자열 안의 단어도 센다. 의미가 아니라 흔적을 세는 것이다.
- [ ] **AI에게 왜 권한을 최소로 줬는가?** AI는 파일 읽기·쓰기만 하고 git·셸·GitHub 조작은 스크립트가 한다. 문서는 fe-dev에 바로 들어가지 않고 사람이 검토하는 PR로 올라온다. 기록 문서 밖의 파일이 바뀌면 PR을 만들지 않는다. (`frontend-refactor-log.yml`)
- [ ] **PR 본문을 왜 환경 변수로 넘기는가?** `${{ }}`로 셸 스크립트에 직접 넣으면 본문에 든 따옴표나 명령이 실행될 수 있다(스크립트 인젝션). 환경 변수로 받아 파일에 쓰면 데이터로만 다뤄진다.
- [ ] 이 구조를 처음부터 다시 만든다면 무엇을 바꿀지 한 가지 말할 수 있다

## 4. 포트폴리오·이력서로 옮길 때

- [ ] 기록 문서는 재료다. 포트폴리오 글은 본인 말로 다시 쓴다
- [ ] 대표 사례 1~2개는 실기기 수치(ms, FPS)까지 갖춘다. "그래서 사용자 체감은?"에 답할 수 있어야 한다
- [ ] 이력서 한 줄에는 사용자나 개발 속도에 닿는 숫자 하나만 넣는다. LOC·파일 수는 보조 자료다
- [ ] 나빠진 수치도 숨기지 않고 트레이드오프로 설명한다

이미 나온 출발점 (2026-12-04 측정, 장소 150곳·게시물 60개 기준):

- 보관함 링크 입력: 35글자 입력 중 장소 행 렌더 5,250회. 입력 상태가 화면 최상단에 있어 한 글자마다 목록 전체가 다시 그려진다
- 보관함 편집 선택: 장소 1개 선택에 행 150개가 다시 그려진다
- 보관함 목록: 장소 150행·게시물 60카드를 한꺼번에 그린다 (가상화 없음)
- 지도 관련 기능 PR: 평균 11.2개 파일 수정, 90%가 여러 화면을 함께 고쳤다

## 5. 알려진 한계와 나중에 할 일

- [ ] PR 템플릿이 기본값이 아니라 잊기 쉽다. 쓰지 않은 PR이 많으면 PR 코멘트에서 템플릿을 안내할지 정한다
- [ ] 렌더 수 시나리오가 지도 검색·보관함뿐이다. 장소 상세, 히스토리 등은 필요할 때 추가한다 (`RENDER_TESTS`, `PERF_SCENARIOS`)
- [ ] 앱 시작 속도는 이 하네스가 다루지 않는다. 시작 성능 리팩토링을 한다면 `src/lib/performance/startupTrace.ts` 측정과 연결한다
