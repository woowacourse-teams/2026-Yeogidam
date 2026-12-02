/**
 * 디자인 시스템 규칙의 심각도.
 * 기존 화면을 새 디자인으로 옮기는 동안은 warn으로 두어 CI를 막지 않습니다.
 * Claude Code 훅(.claude/hooks/lint-on-edit.sh)은 이 경고도 돌려주므로 에이전트에게는 지금부터 강제됩니다.
 * 전환이 끝나면 'error'로 바꿉니다.
 */
const DESIGN_RULE_SEVERITY = 'warn';

const DESIGN_TOKEN_MESSAGE =
  '@design-system/tokens의 토큰을 쓰세요. 규칙: src/design-system/README.md';

module.exports = {
  root: true,
  extends: '@react-native',
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: 'react-native',
            importNames: ['Modal'],
            message:
              'components/AppModal을 사용하세요. 뒤로가기 제스처 처리와 입력 모달의 키보드 회피(avoidKeyboard)를 함께 맞춥니다.',
          },
        ],
      },
    ],
  },
  overrides: [
    {
      // 테스트는 렌더된 Modal을 찾기 위해 import합니다.
      files: ['src/components/AppModal.tsx', '__tests__/**'],
      rules: { 'no-restricted-imports': 'off' },
    },
    {
      files: ['src/**'],
      // 토큰 값을 정의하는 곳이라 제외합니다.
      excludedFiles: ['src/design-system/tokens.ts'],
      rules: {
        'no-restricted-syntax': [
          DESIGN_RULE_SEVERITY,
          {
            selector:
              'Literal[value=/^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]',
            message: `hex 색을 직접 쓰지 마세요. ${DESIGN_TOKEN_MESSAGE}`,
          },
          {
            selector: 'Literal[value=/^(?:rgb|hsl)a?\\(/]',
            message: `rgb·rgba 색을 직접 쓰지 마세요. ${DESIGN_TOKEN_MESSAGE}`,
          },
          {
            selector:
              "Property[key.name=/[cC]olor$/][value.value=/^[a-zA-Z]+$/][value.value!='transparent']",
            message: `색 이름을 직접 쓰지 마세요. ${DESIGN_TOKEN_MESSAGE}`,
          },
          {
            selector:
              "Property[key.name=/^(?:fontSize|lineHeight|fontWeight|letterSpacing)$/][value.type='Literal']",
            message: `글자 크기·줄높이·굵기·자간 숫자를 직접 쓰지 마세요. typography 토큰을 펼쳐 쓰세요(...typography.body1). ${DESIGN_TOKEN_MESSAGE}`,
          },
        ],
      },
    },
  ],
};
