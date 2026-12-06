---
name: refactor-log
description: 머지된(또는 열린) 리팩토링 PR을 PR 번호로 받아 수치와 함께 docs/refactor-log에 기록한다. "리팩토링 기록해줘", "PR 760 기록 남겨줘", "/refactor-log 760", "포트폴리오용으로 정리해줘", "기록 안 쓴 리팩토링 PR 뭐 있어?"에 사용한다.
---

# 리팩토링 기록

리팩토링 PR을 나중에 이력서·포트폴리오·면접에 쓸 수 있는 기록으로 남긴다.

기록은 PR마다 바로 쓰지 않고, 필요할 때 PR 번호로 몰아서 쓴다. 숫자는 스크립트가 git에서 언제든 다시 잴 수 있기 때문이다. 다시 만들 수 없는 "왜"와 실기기 수치는 PR 본문에 남아 있고, PR 코멘트가 비어 있으면 알린다.

## 원칙

- **숫자는 직접 세지 않는다.** 모든 수치는 `refactor-metrics` 스크립트 출력에서만 가져온다. 실기기 수치(ms, FPS)는 PR 본문 "실기기 측정" 표에 사람이 적은 값만 그대로 옮긴다. 어디에도 없는 숫자는 쓰지 않는다.
- **"왜"가 핵심이다.** 무엇을 바꿨는지는 diff에 이미 있다. 기록에는 무엇이 불편했는지, 어떤 선택지를 비교했는지, 왜 이걸 골랐는지, 무엇을 포기했는지를 쓴다. PR 본문의 "문제"·"결정"·"비교한 선택지"·"포기한 것" 칸이 1차 근거다.
- 근거를 모르면 지어내지 않는다. 확인되지 않는 동기는 `> TODO(작성자): ...`로 비워 둔다. 로컬에서는 사용자에게 한 번에 묻는다.
- 수치는 이야기와 연결될 때만 쓴다. 표를 통째로 옮기지 말고 이 작업과 관련된 행만 골라 "그래서 무엇이 좋아졌나"를 한 문장씩 붙인다. 나빠진 수치는 숨기지 않고 이유를 적는다.
- 문체는 `~다` 체, 군더더기 없이.

## 절차

`Frontend`에서 실행한다. 저장소 조회는 `gh`를 쓴다.

**PR 번호가 없으면** 기록할 후보를 보여 주고 고르게 한다.
- `gh pr list --base fe-dev --state merged --search "refactor in:title" --limit 30 --json number,title,mergedAt`
- `grep -l "^pr: <번호>$" docs/refactor-log/*.md`로 이미 기록한 PR은 빼고, 번호·제목·머지일을 보여 준다.

**PR 번호 N이 있으면**
1. PR 정보를 모은다.
   - `gh pr view N --json number,title,body,url,state,mergedAt,mergeCommit,headRefName,commits`
   - 본문을 임시 파일(`$TMPDIR/pr-N.md`)에 쓴다. 핵심 지표 블록과 "문제"·"결정"·"실기기 측정"이 여기 있다.
   - `git fetch -q origin fe-dev "pull/N/head:refs/remotes/pr/N"`로 PR 커밋을 가져온다. 브랜치가 지워졌어도 GitHub는 이 ref를 남겨 둔다.
2. 수치를 잰다. M은 머지 커밋(`mergeCommit.oid`)이다.
   - 머지된 PR: `node scripts/refactor-metrics.mjs diff --base M^1 --head M --render --probes $TMPDIR/pr-N.md` — 머지 직전 fe-dev 대비 머지 결과 (수십 초)
   - 열린 PR: `--base origin/fe-dev --head pr/N`
   - `node scripts/refactor-metrics.mjs history --base M^1 --head pr/N` — PR 안 커밋별 추이 (열린 PR은 `--base origin/fe-dev`)
   - `node scripts/refactor-metrics.mjs churn --before M^1` — 리팩토링 직전 변경 파급 기준선. 범위가 한 화면이면 `--path src/pages/<화면>`도 함께
   - `node scripts/refactor-metrics.mjs churn --after M` — 머지 뒤 쌓인 기능·버그 PR로 잰 사후 효과. 5개 미만이면 "아직 표본 부족"으로만 적는다
   - PR 코멘트·리뷰에서 결정 이유가 보이면 참고한다: `gh pr view N --comments`
3. `docs/refactor-log/YYYY-MM-DD-pr<N>-<주제-kebab>.md`를 만든다(날짜는 머지일). 같은 PR의 기록이 있으면 그 파일을 갱신한다.
4. 파일 경로와 `TODO(작성자)`로 남긴 빈칸을 알린다. 커밋은 사용자가 원할 때만 한다(`docs: 리팩토링 기록 추가`).

## 문서 형식

```markdown
---
pr: <PR 번호>
url: <PR 주소>
branch: <PR 브랜치 이름>
base: <M^1 short sha>
merge: <머지 커밋 short sha, 열린 PR이면 이 줄 생략>
date: <머지일 YYYY-MM-DD>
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
`> TODO(작성자): 실기기 측정 권장 — <시나리오>: <잴 것>` 으로 남긴다. 머지 전·후 커밋을 각각 빌드해야 다시 잴 수 있으니, 대표 사례일 때만 권한다.>

### 코드 구조
<코드 구조 표에서 이 작업과 관련된 행만>

## 변경 파급
<churn 기준선: "머지 직전 기능·버그 PR 30개는 평균 N개 파일, 화면 2곳 이상 동시 수정 M%">
<churn --after 결과: 머지 뒤 PR 수가 충분하면 같은 지표를 나란히 비교한다. 부족하면 "머지 후 PR N개, 표본 부족"이라 적고 나중에 다시 실행하면 갱신된다고 남긴다>

## 커밋별 흐름
<metrics:history 표에서 의미 있는 변화가 있던 커밋만>

## 남은 일과 트레이드오프
<포기한 것, 다음에 할 것>

## 한 줄 요약 (이력서용)
<동사로 끝나는 한 문장, 수치 하나 포함. 예: "로그아웃 정리를 세션 구독으로 모아 화면 7곳의 isGuest prop 전달을 없앴다">
```
