#!/usr/bin/env bash
# PostToolUse(Write|Edit): 편집한 소스 파일(src·__tests__)에 ESLint를 돌리고,
# 오류와 디자인 규칙 경고가 있으면 exit 2로 Claude에게 돌려준다.
set -u
file=$(jq -r '.tool_input.file_path // .tool_response.filePath // empty')
[ -z "$file" ] && exit 0

# Claude Code를 Frontend 폴더에서 실행한다고 보고, 그 폴더를 기준으로 삼는다.
frontend="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"

case "$file" in
  "$frontend"/src/*|"$frontend"/__tests__/*) ;;
  *) exit 0 ;;
esac
case "$file" in
  *.ts|*.tsx|*.js|*.jsx) ;;
  *) exit 0 ;;
esac
[ -f "$file" ] || exit 0

cd "$frontend" || exit 0
# 오류 전체 + 디자인 규칙(no-restricted-syntax) 경고만 돌려준다. 다른 경고는 무시한다.
lint_output=$(npx --no-install eslint -f json "$file" 2>&1)
lint_status=$?
if ! printf '%s' "$lint_output" | jq -e 'type == "array"' >/dev/null 2>&1; then
  echo "$file 의 ESLint 실행 결과를 읽지 못했습니다." >&2
  printf '%s\n' "$lint_output" | head -40 >&2
  exit 2
fi
problems=$(printf '%s' "$lint_output" | jq -r '
  .[0].messages[]
  | select(.severity == 2 or .ruleId == "no-restricted-syntax")
  | "\(.line):\(.column) \(.message)"')
if [ -z "$problems" ]; then
  if [ "$lint_status" -ne 0 ]; then
    echo "$file 의 ESLint 실행이 실패했습니다 (종료 코드: $lint_status)." >&2
    exit 2
  fi
  exit 0
fi

count=$(printf '%s\n' "$problems" | wc -l | tr -d ' ')
{
  echo "$file 에 lint 문제가 ${count}건 있습니다. 모두 고친 뒤 계속하세요."
  printf '%s\n' "$problems" | head -40
  [ "$count" -gt 40 ] && echo "... 외 $((count - 40))건 (npx eslint \"$file\" 로 전체 확인)"
} >&2
exit 2
