# Frontend Claude Code 하네스

Claude Code는 `Frontend` 디렉터리에서 시작합니다. 그래야 이 폴더의
`.claude/settings.json`이 프론트엔드 세션에 적용됩니다.
저장소 루트나 `Backend`에서 시작한 세션에는 이 설정을 적용하지 않습니다.

## 팀과 공유할 파일

- `settings.json`: 편집 후 ESLint 훅 등록
- `hooks/lint-on-edit.sh`: 편집한 `src`·`__tests__` 파일의 ESLint 오류와 디자인 규칙 경고 보고

이 파일들은 비밀값이나 개인별 경로를 포함하지 않아 팀 규칙으로 합의한 뒤 커밋해 공유할 수 있습니다.
개인 권한·실험 설정은 `settings.local.json`에 두고 커밋하지 않습니다.

현재 훅은 **편집한 파일 전체**를 검사합니다. 기존 디자인 규칙 경고가 많은 파일을
수정하면 이전 경고까지 모두 보고하므로, 팀 적용 전 이 동작에 대한 합의가 필요합니다.

설정이 로드됐는지는 Claude Code에서 `/status`의 Setting sources를 확인합니다.
훅은 `settings.json`에 등록되어 있으며, `Write` 또는 `Edit` 후에 실행됩니다.
