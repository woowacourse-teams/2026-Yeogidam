---
name: refactor-log
description: 현재 브랜치의 리팩토링을 수치와 함께 docs/refactor-log에 기록한다. "리팩토링 기록해줘", "작업 기록 남겨줘", "/refactor-log", 리팩토링 PR을 올리기 직전, 또는 리뷰 반영 후 "Refactor log" CI가 실패했을 때 사용한다.
---

# 리팩토링 기록

이 브랜치에서 한 리팩토링을 나중에 이력서·포트폴리오·면접에 쓸 수 있는 기록으로 남긴다.

기록 문서는 리팩토링 PR 안에 코드와 함께 들어간다. 제목이 `refactor`로 시작하는 PR은 `.github/workflows/frontend-refactor-log.yml`이 검사해서, 새 기록 문서가 없거나 문서를 잰 뒤 코드가 바뀌었으면 CI를 실패시킨다. 그래서 PR을 올리기 직전에 쓰고, 리뷰를 반영해 코드를 고쳤으면 다시 실행해 문서를 갱신한다.

## 원칙

- **숫자는 직접 세지 않는다.** 모든 수치는 `refactor-metrics` 스크립트 출력에서만 가져온다. 실기기 수치(ms, FPS)는 PR 본문 "실기기 측정" 표에 사람이 적은 값만 그대로 옮긴다. 어디에도 없는 숫자는 쓰지 않는다.
- **"왜"가 핵심이다.** 무엇을 바꿨는지는 diff에 이미 있다. 기록에는 무엇이 불편했는지, 어떤 선택지를 비교했는지, 왜 이걸 골랐는지, 무엇을 포기했는지를 쓴다. PR 본문의 "문제"·"결정"·"비교한 선택지"·"포기한 것" 칸이 1차 근거다.
- 근거를 모르면 지어내지 않는다. 확인되지 않는 동기는 `> TODO(작성자): ...`로 비워 둔다. 로컬에서는 사용자에게 한 번에 묻는다.
- 수치는 이야기와 연결될 때만 쓴다. 표를 통째로 옮기지 말고 이 작업과 관련된 행만 골라 "그래서 무엇이 좋아졌나"를 한 문장씩 붙인다. 나빠진 수치는 숨기지 않고 이유를 적는다.
- 문체는 `~다` 체, 군더더기 없이.

## 절차

0. 코드 변경을 먼저 커밋한다. `git status --porcelain -- src __tests__ App.tsx test-utils`가 비어 있지 않으면 멈추고 사용자에게 커밋을 요청한다. CI는 커밋된 코드의 변경 지문으로 문서를 확인한다.
   그다음 `git fetch -q origin fe-dev`로 기준 브랜치를 최신으로 맞춘다. 오래된 `origin/fe-dev`로 지문을 만들면 CI와 값이 달라진다.
1. `Frontend`에서 근거를 모은다. `--head HEAD`를 붙여 작업 트리가 아니라 커밋을 잰다.
   - PR 본문 초안이 있으면 그 파일을, 없으면 사용자에게 핵심 지표(`이름 | 정규식 | 경로`)를 물어 `--probe`로 넘긴다.
   - `npm run metrics:full -- --head HEAD --probes <PR 본문 파일>` — 핵심 지표·렌더 수·코드 구조 전후 비교 (수십 초)
   - `npm run metrics:history` — 커밋별 추이
   - `npm run metrics:churn` — 지금까지의 변경 파급 기준선. 작업 범위가 한 화면이면 `-- --path src/pages/<화면>`도 함께
   - `git log --format='%h %s%n%b' origin/fe-dev..HEAD`, `git diff --stat $(git merge-base origin/fe-dev HEAD)`
2. 이 대화에서 내린 결정과 그 이유가 있으면 함께 쓴다.
3. `Frontend/docs/refactor-log/YYYY-MM-DD-<주제-kebab>.md`를 만든다. 같은 브랜치의 기록이 이미 있으면 새 파일 대신 그 파일을 갱신한다(frontmatter `branch:`로 찾는다). frontmatter `measured-at`에는 1번에서 잰 커밋 `git rev-parse --short HEAD`를, `code-fingerprint`에는 `node scripts/refactor-metrics.mjs fingerprint --head HEAD` 출력을 그대로 적는다. 갱신할 때는 수치와 두 값을 함께 바꾼다.
4. 파일 경로와 `TODO(작성자)`로 남긴 빈칸을 사용자에게 알리고, 문서만 따로 커밋하라고 안내한다(예: `docs: 리팩토링 기록 추가`). 문서만 바꾼 커밋은 검사를 깨지 않는다.
5. 커밋한 뒤 `node scripts/refactor-metrics.mjs check-log`로 CI와 같은 검사를 돌릴 수 있다고 알린다. 검사는 커밋된 문서만 본다.

## 문서 형식

```markdown
---
branch: <브랜치 이름>
pr: <PR 번호, 아직 없으면 이 줄 생략>
base: <분기점 커밋 short sha>
measured-at: <수치를 잰 커밋 short sha, 참고용>
code-fingerprint: <`refactor-metrics.mjs fingerprint --head HEAD` 출력. CI가 지금 코드 변경의 지문과 같은지 검사한다>
date: YYYY-MM-DD
---

# <한 줄 제목: 무엇을 어떻게 바꿨나>

## 문제
<리팩토링 전 무엇이 불편했나. "로그아웃 정리 코드가 N개 화면에 흩어져 있어 새 저장소를 추가할 때마다 빠뜨렸다" 수준으로 구체적으로>

## 선택지와 결정
| 선택지 | 장점 | 단점 |
|---|---|---|
결정: <무엇을 골랐고 왜>

## 결과
### 핵심 지표
<metrics 출력의 "이번 작업의 핵심 지표" 표. 각 행 아래 한 문장으로 의미를 붙인다. 없으면 이 절 생략>

### 렌더 수
<렌더 수 표에서 값이 바뀐 시나리오만. 바뀐 게 없으면 "변화 없음(회귀 없음)" 한 줄>

### 실기기 측정
<PR 본문 "실기기 측정" 표에 값이 있을 때만, 측정 방법과 함께 그대로.
metrics 출력의 "📱 측정 권장"에 "측정 권장"·"측정 고려"가 있는데 PR 본문에 값이 없으면, 지어내지 말고
`> TODO(작성자): 실기기 측정 권장 — <시나리오>: <잴 것>` 으로 남긴다. 이력서에 가장 강한 숫자가 될 수 있는 칸이다.>

### 코드 구조
<코드 구조 표에서 이 작업과 관련된 행만>

## 변경 파급
<churn 기준선: "머지 직전 기능·버그 PR 30개는 평균 N개 파일, 화면 2곳 이상 동시 수정 M%">
사후 측정: 이 리팩토링 이후 PR이 쌓이면 `npm run metrics:churn -- --after <머지 커밋 sha>`로 같은 지표를 재서 이 절에 추가한다.

## 커밋별 흐름
<metrics:history 표에서 의미 있는 변화가 있던 커밋만>

## 남은 일과 트레이드오프
<포기한 것, 다음에 할 것>

## 한 줄 요약 (이력서용)
<동사로 끝나는 한 문장, 수치 하나 포함. 예: "로그아웃 정리를 세션 구독으로 모아 화면 7곳의 isGuest prop 전달을 없앴다">
```
