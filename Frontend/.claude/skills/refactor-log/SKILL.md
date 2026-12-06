---
name: refactor-log
description: 리팩토링을 수치와 함께 docs/refactor-log에 기록한다. PR 전 지금 브랜치, PR 하나, 여러 PR 묶음 모두 된다. "리팩토링 기록해줘", "이 작업 기록 남겨줘", "PR 727 정리해줘", "/refactor-log 756 758", "내 보관함 리팩토링 정리해줘", "지난달 리팩토링 포트폴리오용으로 정리해줘", "기록 안 쓴 리팩토링 PR 뭐 있어?"에 사용한다. 기록 없이 효과만 보고 싶다는 요청("효과 확인해줘")에는 쓰지 않고 `npm run metrics:full`을 돌려 대화로 알린다.
---

# 리팩토링 기록

리팩토링을 나중에 이력서·포트폴리오·면접에 쓸 수 있는 기록으로 남긴다.

기록은 원할 때 쓴다. 작업 직후 PR 전에 써도 되고, PR을 머지한 뒤 몰아서 써도 된다. 숫자는 스크립트가 git에서 언제든 다시 잴 수 있기 때문이다. 다시 만들 수 없는 것은 "왜"와 실기기 수치뿐이다.

## 원칙

- **숫자는 직접 세지 않는다.** 모든 수치는 `refactor-metrics` 스크립트 출력에서만 가져온다. 실기기 수치(ms, FPS)는 PR 본문 "실기기 측정" 표나 대화에서 사용자가 말한 값만 그대로 옮긴다. 어디에도 없는 숫자는 쓰지 않는다.
- **커밋된 코드만 잰다.** 커밋되지 않은 코드로 잰 숫자는 아무도 다시 확인할 수 없다.
- **"왜"가 핵심이다.** 무엇을 바꿨는지는 diff에 이미 있다. 기록에는 무엇이 불편했는지, 어떤 선택지를 비교했는지, 왜 이걸 골랐는지, 무엇을 포기했는지를 쓴다. 근거는 리팩토링 계획 파일(문제·범위·결정 기록·실기기 기준값), PR 본문의 "문제"·"결정"·"비교한 선택지"·"포기한 것", PR 리뷰, 그리고 이 대화다. 계획 파일이 있으면 그것이 1차 근거다.
- 근거를 모르면 지어내지 않는다. 확인되지 않는 동기는 사용자에게 한 번에 묻고, 답이 없으면 `> TODO(작성자): ...`로 비워 둔다.
- 수치는 이야기와 연결될 때만 쓴다. 표를 통째로 옮기지 말고 이 작업과 관련된 행만 골라 "그래서 무엇이 좋아졌나"를 한 문장씩 붙인다. **나빠진 수치는 숨기지 않고 이유를 적는다.** 어떤 작업을 기록할지는 골라도 되지만, 한 작업 안에서 좋은 숫자만 고르지 않는다.
- 문체는 `~다` 체, 군더더기 없이.

## 무엇을 기록할지 정하기

`Frontend`에서 실행한다. 저장소 조회는 `gh`를 쓴다. 요청에 따라 아래 넷 중 하나로 정한다.

| 요청 | 방식 |
|---|---|
| PR 번호 하나 ("PR 727 정리해줘") | A. PR 하나 |
| PR 번호 여러 개 ("756 758 761 묶어서") | B. PR 묶음 |
| "이 작업 기록해줘"처럼 지금 브랜치를 가리키고, 그 브랜치에 PR이 없음 | C. PR 전 브랜치 |
| 번호 없이 주제·작성자·기간 ("내 보관함 리팩토링", "지난달"), 또는 아무 조건 없음 | 후보를 찾아 보여 주고 고르게 한 뒤 A 또는 B |

지금 브랜치에 PR이 있는지는 `gh pr view --json number,state` 로 확인한다. 있으면 A로 간다.

**후보 찾기**
- 기본: `gh pr list --base fe-dev --state merged --search "refactor in:title" --limit 50 --json number,title,author,mergedAt,headRefName,files`
- "내" → `--author @me`. 다른 사람 이름이면 `--author <GitHub 아이디>`
- 기간 → `--search "refactor in:title merged:>=YYYY-MM-DD"` (상대 날짜는 오늘 기준으로 바꾼다)
- 주제("보관함", "지도") → 제목에 그 말이 있거나, `files`에 관련 경로(보관함: `src/pages/saved-box`·`saved-places`, 지도: `src/pages/map`)가 있는 PR만 남긴다
- 이미 기록한 PR은 뺀다: `grep -lE "^prs?:.*\b<번호>\b" docs/refactor-log/*.md`
- 같은 작업으로 보이는 PR은 묶음으로 제안한다: 이슈 번호가 같거나 이어지는 브랜치, 같은 경로를 연달아 고친 PR
- 번호·제목·작성자·머지일과 묶음 제안을 보여 주고 고르게 한다. 후보가 하나뿐이면 바로 진행한다.

## A. PR 하나 (번호 N)

1. PR 정보를 모은다.
   - `gh pr view N --json number,title,body,url,state,mergedAt,mergeCommit,headRefName,commits`
   - 본문을 임시 파일(`$TMPDIR/pr-N.md`)에 쓴다.
   - `git fetch -q origin fe-dev "pull/N/head:refs/remotes/pr/N"`로 PR 커밋을 가져온다. 브랜치가 지워졌어도 GitHub는 이 ref를 남겨 둔다.
   - 리뷰에서 결정 이유가 보이면 참고한다: `gh pr view N --comments`
   - 리팩토링 계획 파일을 찾는다: `git grep -l -F "branch: <headRefName>" pr/N -- docs/refactor-log/active` (머지 뒤에는 `M`에서도 찾을 수 있다). 있으면 `git show pr/N:Frontend/<파일>`로 읽어 문제·범위·결정 기록·실기기 기준값을 가져오고, 그 `refactor-metrics` 블록을 `--probes`로 함께 넘긴다. 계획의 `base`가 M^1보다 앞이면(브랜치 위에 쌓은 리팩토링) 전체 효과는 `--base <base>`로도 재서 함께 적는다.
2. 핵심 지표를 정한다 (아래 "핵심 지표 제안").
3. 수치를 잰다. M은 머지 커밋(`mergeCommit.oid`)이다. 열린 PR이면 M^1 자리에 `origin/fe-dev`, M 자리에 `pr/N`을 쓴다.
   - `node scripts/refactor-metrics.mjs diff --base M^1 --head M --render --probes $TMPDIR/pr-N.md [--probe ...]` — 머지 직전 fe-dev 대비 머지 결과 (수십 초)
   - `node scripts/refactor-metrics.mjs history --base M^1 --head pr/N [--probe ...]` — PR 안 커밋별 추이
   - `node scripts/refactor-metrics.mjs churn --before M^1` — 리팩토링 직전 변경 파급 기준선. 범위가 한 화면이면 `--path src/pages/<화면>`도 함께
   - `node scripts/refactor-metrics.mjs churn --after M` — 머지 뒤 쌓인 기능·버그 PR로 잰 사후 효과 (머지된 PR만)
4. 문서를 쓴다. 같은 브랜치로 C에서 쓴 문서가 있으면(frontmatter `branch:`) 새로 만들지 않고 그 문서에 PR 번호와 새 수치를 채워 갱신한다. 없으면 `docs/refactor-log/<머지일>-pr<N>-<주제-kebab>.md`.

## B. PR 묶음 (번호 N1 … Nk)

여러 PR에 걸친 작업 하나를 문서 하나로 쓴다.

1. PR마다 A-1을 한다. 머지된 PR만 묶는다(열린 PR이 섞여 있으면 빼고 알린다). 머지 순서로 정렬한다. 첫 PR의 머지 커밋을 M1, 마지막을 Mk라 한다.
2. 핵심 지표를 정한다. 묶음 전체에 같은 지표를 쓴다.
3. 수치를 잰다.
   - 전체: `diff --base M1^1 --head Mk --render --probes <각 본문> [--probe ...]`
   - PR별: PR마다 `diff --base Mi^1 --head Mi --probes ... [--probe ...]`. 렌더 수는 전체에서 바뀐 시나리오가 있을 때만 `--render`로 다시 잰다. 남의 PR이 섞이지 않은 순수한 효과다.
   - 단계별: `history --points M1^1,M1,…,Mk [--probe ...]`
   - 변경 파급: `churn --before M1^1`, `churn --after Mk`
   - 끼어든 PR: `git log --first-parent --format='%h %s' M1^1..Mk -- $(git diff --name-only --relative M1^1 Mk -- src | sed 's|/[^/]*$||' | sort -u)`에서 묶음 PR을 뺀 목록(같은 폴더를 고친 다른 PR). 전체 수치에는 이 PR들의 변경도 섞여 있다고 문서에 적는다.
4. `docs/refactor-log/<마지막 머지일>-pr<N1>-pr<Nk>-<주제-kebab>.md`. 묶음 PR 중 하나로 이미 쓴 문서가 있으면 묶음 문서로 합칠지 사용자에게 묻는다.

## C. PR 전 브랜치

0. `node scripts/refactor-metrics.mjs plan`으로 계획 파일을 확인한다. 있으면 그 기준 커밋·핵심 지표·결정 기록을 쓴다 (아래 `--base origin/fe-dev` 대신 계획의 `base`).
1. 커밋되지 않은 변경이 있으면(`git status --porcelain -- src __tests__ App.tsx test-utils`) "먼저 커밋할까요?"라고 묻는다. 커밋하지 않겠다고 하면 기록하지 않고 `npm run metrics:full` 결과만 대화로 알린다.
2. `git fetch -q origin fe-dev`로 기준을 최신으로 맞춘다.
3. 핵심 지표를 정한다.
4. 수치를 잰다.
   - `diff --base origin/fe-dev --head HEAD --render [--probe ...]`
   - `history --base origin/fe-dev --head HEAD [--probe ...]`
   - `churn` — 지금까지의 변경 파급 기준선
5. "왜"는 이 대화에서 가져온다. 대화에 없으면 문제·결정·비교한 선택지를 한 번에 묻는다. 실기기 수치도 잰 게 있는지 묻는다.
6. `docs/refactor-log/<오늘>-<주제-kebab>.md`를 만든다. frontmatter에 `branch`와 잰 커밋(`measured: <short sha>`)을 적는다. PR이 생긴 뒤 같은 브랜치로 A를 하면 이 문서가 갱신된다고 알린다.

## 핵심 지표 제안

PR 본문의 `refactor-metrics` 블록에 사람이 적은 지표가 있으면 그것을 먼저 쓴다. 없거나 부족하면 diff를 읽고 이 작업의 의도를 보여 줄 패턴을 1~3개 제안해 `--probe '이름|정규식|경로'`로 함께 잰다.

- 흩어진 것을 모았다 → 그 호출이 있는 **파일 수**가 줄었는지 (`clearOnLogout\(` · `src`)
- 반복을 없앴다 → 그 패턴의 **개수**가 줄었는지 (`isGuest=` · `src/pages`)
- 경계를 세웠다 → 금지된 방향의 import·호출이 줄었는지 (`AsyncStorage\.` · `src/pages`)

규칙:
- 패턴은 실제 diff에서 지워지거나 추가된 줄에 있는 것만 고른다. diff에 없는 패턴으로 효과를 만들지 않는다.
- 제안한 지표는 문서에 "기록할 때 고른 지표"로 표시하고 정규식과 범위를 그대로 적는다. 같은 커밋에서 다시 재면 같은 값이 나온다.
- 숫자가 기대와 반대로 나왔거나 다른 지표가 나빠졌으면 그대로 적는다.

## 마치며

파일 경로, 고른 핵심 지표, `TODO(작성자)`로 남긴 빈칸을 알린다. 머지된 PR을 기록했고 그 PR의 계획 파일이 fe-dev에 남아 있으면, 기록 문서에 내용이 옮겨졌으니 같은 docs 커밋에서 지워도 된다고 알린다. 커밋은 사용자가 원할 때만 한다(`docs: 리팩토링 기록 추가`).

## 문서 형식

```markdown
---
prs: <PR 번호들, 쉼표로. C이면 이 줄 생략>
branch: <브랜치 이름. 묶음이면 생략>
base: <기준 커밋 short sha: A는 M^1, B는 M1^1, C는 분기점>
head: <비교 커밋 short sha: A는 M, B는 Mk, C는 잰 커밋>
date: <머지일 또는 기록일 YYYY-MM-DD>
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
<"이번 작업의 핵심 지표" 표. 각 행 아래 한 문장으로 의미를 붙인다. 기록할 때 고른 지표는 그렇다고 표시한다>

### 렌더 수
<렌더 수 표에서 값이 바뀐 시나리오만. 바뀐 게 없으면 "변화 없음(회귀 없음)" 한 줄>

### 실기기 측정
<PR 본문이나 대화에 값이 있을 때만, 측정 방법과 함께 그대로.
"📱 측정 권장"에 "측정 권장"·"측정 고려"가 있는데 값이 없으면, 지어내지 말고
`> TODO(작성자): 실기기 측정 권장 — <시나리오>: <잴 것>` 으로 남긴다. 머지 전·후 커밋을 각각 빌드해야 다시 잴 수 있으니, 대표 사례일 때만 권한다.>

### 코드 구조
<코드 구조 표에서 이 작업과 관련된 행만>

### PR별 효과 (묶음일 때만)
<PR마다 한 줄: 무엇을 했고 어떤 지표가 얼마나 바뀌었나. 끼어든 다른 PR 목록과 "전체 수치에는 이 변경도 섞여 있다">

## 변경 파급
<churn 기준선: "리팩토링 직전 기능·버그 PR 30개는 평균 N개 파일, 화면 2곳 이상 동시 수정 M%">
<churn --after 결과: 머지 뒤 PR이 10개 이상이면 같은 지표를 나란히 비교한다. 적으면 "머지 후 PR N개, 표본 부족"이라 적고 나중에 다시 실행하면 갱신된다고 남긴다. C이면 "PR 머지 후 측정"이라고만 적는다>

## 흐름
<history 표에서 의미 있는 변화가 있던 커밋(묶음이면 PR 머지 시점)만>

## 남은 일과 트레이드오프
<포기한 것, 나빠진 수치와 그 이유, 다음에 할 것>

## 한 줄 요약 (이력서용)
<동사로 끝나는 한 문장, 수치 하나 포함. 예: "로그아웃 정리를 세션 구독으로 모아 화면 7곳의 isGuest prop 전달을 없앴다">
```
