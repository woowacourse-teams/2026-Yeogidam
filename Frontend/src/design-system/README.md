# 여기담 디자인 시스템

UI 코드를 쓰거나 고칠 때 따르는 규칙입니다. 토큰 **값**은 [tokens.ts](./tokens.ts)에만 있습니다. 이 문서는 **언제 무엇을 쓰는지**만 다룹니다.

- 원본: Figma「화면 명세\_여기담」> `여기담 Design System` (node `60061:9208`)
- 키 경로는 Figma 변수 이름과 1:1입니다. `text/secondary` → `colors.text.secondary`, `bg/screen` → `colors.bg.screen`

```ts
import { colors, typography } from '@design-system/tokens';

const styles = StyleSheet.create({
  title: { ...typography.title3, color: colors.text.primary },
});
```

## 공통 규칙

1. **색·타이포를 직접 쓰지 않습니다.** 새 코드나 수정하는 코드에서 hex·rgba 값, `fontSize`·`lineHeight`·`fontWeight` 숫자를 직접 쓰지 말고 토큰을 씁니다.
2. **맞는 토큰이 없으면 새 값을 만들지 않습니다.** 가장 가까운 토큰을 쓰고 PR에 남깁니다.
3. **지하철 노선색 같은 도메인 데이터는 토큰이 아닙니다.** 해당 도메인 코드에 둡니다.
4. **간격·radius 토큰은 아직 없습니다.** Figma에 정의되기 전까지는 기존 화면 값을 따르고, 임의로 토큰을 만들지 않습니다.

## 색

| 용도                           | 토큰                               |
| ------------------------------ | ---------------------------------- |
| 제목·장소 이름·선택된 탭       | `text.primary`                     |
| 설명 문장·안내문구·모달 본문   | `text.secondary`                   |
| 아이디·날짜·주소·선택 안 된 탭 | `text.tertiary`                    |
| placeholder·비활성 글자        | `text.placeholder`                 |
| 진한 배경 위 글자              | `text.inverse`                     |
| 화면 전체 배경                 | `bg.screen`                        |
| 연보라 강조 카드 배경          | `bg.highlight`                     |
| 보기 전환 토글 바탕            | `bg.toggle`                        |
| 입력창·버튼 테두리 / 구분선    | `border.default` / `border.strong` |
| 모달 딤                        | `overlay.dim`                      |
| 오류                           | `status.danger`                    |
| 폴더·핀 색                     | `folder.*`                         |

- **Primary 500(`#8FA2FF`)은 브랜드 기준색이지만 글자색으로 쓰지 않습니다.** 흰 배경 대비가 2.39입니다. 흰 배경 위 글자·아이콘은 `primary[600]` 이상을 씁니다(대비 4.5 이상).
- 글자색은 `text.primary` / `secondary` / `tertiary` 3단계가 기본입니다. 더 진한 검정(`#121212` 등)은 `text.primary`로 합칩니다.
- `status.success`·`status.fail`은 최근 공유 결과 표시 전용입니다.

## 타이포그래피

| 토큰          | 크기/줄높이·굵기 | 용도                       |
| ------------- | ---------------- | -------------------------- |
| `title1`      | 28/38·700        | 온보딩·큰 화면 제목        |
| `title2`      | 24/32·700        | 화면 제목                  |
| `title3`      | 20/28·600        | 섹션 제목·모달 제목        |
| `headline`    | 18/26·600        | 카드 제목·장소 이름        |
| `body1`       | 16/24·400        | 본문 기본                  |
| `body1Strong` | 16/24·600        | 강조 본문·주 버튼          |
| `body2`       | 14/20·400        | 보조 본문·목록 설명        |
| `label`       | 14/20·500        | 칩·보조 버튼·탭            |
| `caption1`    | 12/16·400        | 거리·날짜 등 메타 정보     |
| `caption2`    | 11/14·500        | 하단 탭 라벨·배지 **전용** |

- 본문은 16(`body1`)입니다. 한글은 같은 크기에서 라틴 글자보다 빽빽해 보여서 본문을 16 아래로 내리지 않습니다.
- 정보를 담은 문장은 최소 12(`caption1`)입니다. 11(`caption2`)은 탭 라벨·배지처럼 짧은 단어에만 씁니다.
- 굵기는 400 / 500 / 600 / 700 네 단계만 씁니다(`fontWeight.*`).
- 토큰은 크기가 아니라 역할로 고릅니다. "16px이 필요해서"가 아니라 "본문이라서 `body1`"입니다.
- `allowFontScaling`은 끄지 않습니다. 레이아웃이 깨지는 곳에만 `maxFontSizeMultiplier`를 둡니다.

### Text 컴포넌트

글자는 react-native의 `Text` 대신 [Text](./Text.tsx)를 씁니다.

```tsx
import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';

<Text variant="title3">아직 저장된 장소가 없어요</Text>
<Text variant="body2" color={colors.text.secondary} style={styles.description}>
  안내 문구
</Text>
```

- `variant`의 기본값은 `body1`, `color`의 기본값은 `text.primary`입니다.
- `style`에는 정렬·여백 같은 배치 값만 넣습니다. 크기·줄높이는 넣지 않습니다.
- 선택된 탭처럼 같은 역할 안에서 굵기만 바꿔야 할 때는 `style`에 `fontWeight.*` 토큰을 넣습니다.
- ✓·× 같은 기호 글리프는 글자가 아니라 아이콘이라 예외입니다.
- `TextInput`은 `...typography.body2`처럼 토큰을 펼쳐 씁니다.

## 새 디자인으로 바꾸기

기존 화면의 값에 맞추지 않습니다. 화면·컴포넌트를 새 디자인으로 다시 만들 때는 처음부터 토큰만 씁니다.

- `src` 전체에 lint 규칙이 걸려 있습니다. hex·rgba·색 이름, 글자 크기·줄높이·굵기·자간 숫자를 쓰면 경고가 납니다(`tokens.ts` 제외).
- Claude Code로 파일을 고치면 훅이 그 파일의 경고를 돌려줍니다. 고친 파일에 남은 경고는 모두 토큰으로 옮깁니다.
- 모든 화면을 바꾸면 `.eslintrc.js`의 `DESIGN_RULE_SEVERITY`를 `'error'`로 바꿔 CI에서도 막습니다.
