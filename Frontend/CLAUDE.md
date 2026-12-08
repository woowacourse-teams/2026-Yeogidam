# Frontend

React Native 앱입니다.

@AGENTS.md

## UI 작업

화면·컴포넌트의 색, 글자 스타일을 쓰거나 고칠 때는 먼저 [src/design-system/README.md](src/design-system/README.md)를 읽고 그 규칙을 따릅니다. 어떤 역할에 어떤 토큰을 쓰는지는 README에만 있습니다. 토큰 값은 [src/design-system/tokens.ts](src/design-system/tokens.ts)에서 가져오고, hex 값이나 글자 크기 숫자를 직접 쓰지 않습니다.

## Claude Code에서

- 리팩토링 비서의 시작 절차는 `refactor-start` 스킬("리팩토링 시작하자", "리팩토링 비서 켜줘", `/refactor-start`)로, 기록 문서는 `refactor-log` 스킬("기록해줘", `/refactor-log`)로 실행합니다. 두 스킬 모두 위 AGENTS.md의 규칙을 따릅니다.
