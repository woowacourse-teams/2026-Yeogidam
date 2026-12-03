# 여기담 디자인 시스템

UI 코드를 쓰거나 고칠 때 따르는 규칙입니다. 토큰의 **값과 단계**는 [tokens.ts](./tokens.ts)에, **역할(언제 무엇을 쓰는지)**은 이 문서에만 적습니다.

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
2. **토큰은 hex가 아니라 역할로 찾습니다.** 아래 [토큰 고르는 순서](#토큰-고르는-순서)를 따릅니다. 대비 등 다른 이유로 토큰을 피하고 싶어도 임의로 기존 값을 남기지 말고 PR에 적어 사람이 정하게 합니다.
3. **지하철 노선색 같은 도메인 데이터는 토큰이 아닙니다.** 해당 도메인 코드에 둡니다.
4. **간격·radius 토큰은 아직 없습니다.** Figma에 정의되기 전까지는 기존 화면 값을 따르고, 임의로 토큰을 만들지 않습니다.

## 토큰 고르는 순서

1. **역할을 보고 비슷한 색을 찾습니다.** 아래 표에서 그 역할의 토큰을 찾고, 기존 hex와 달라도 그 토큰을 씁니다.
2. **없다면 백로그에 남깁니다.** 기존 값을 남기지 않고 가장 가까운 토큰으로 바꾼 뒤, [BACKLOG.md](./BACKLOG.md)의 "역할 토큰이 없어 대체한 값"에 적습니다. 그 역할의 토큰을 새로 만들지는 사람이 정합니다.

hex가 우연히 같아도 역할이 다른 토큰은 쓰지 않습니다. 예를 들어 성공 링은 값이 같아도 `primary[500]`이 아니라 `status.success.ring`을 씁니다.

| 기존 값                   | 역할                    | 토큰               |
| ------------------------- | ----------------------- | ------------------ |
| `#ffffff`                 | 카드·다이얼로그 흰 바탕 | `bg.screen`        |
| `#7c2d2d`                 | 오류 글자               | `status.danger`    |
| `#1F2238`, `#000000` 버튼 | 주 버튼                 | [버튼](#버튼) 규칙 |

## 색

| 용도                                               | 토큰                              |
| -------------------------------------------------- | --------------------------------- |
| 제목·장소 이름·선택된 탭                           | `text.primary`                    |
| 설명 문장·안내문구·모달 본문                       | `text.secondary`                  |
| 아이디·날짜·주소·선택 안 된 탭                     | `text.tertiary`                   |
| placeholder·비활성 글자                            | `text.placeholder`                |
| 진한 배경 위 글자                                  | `text.inverse`                    |
| 흰 바탕 전체 (화면·카드·시트·다이얼로그·검색창·칩) | `bg.screen` (`#FFFFFF` 쓰지 않음) |
| 연보라 강조 카드 배경                              | `bg.highlight`                    |
| 보기 전환 토글 바탕                                | `bg.toggle`                       |
| 입력창·소셜 버튼 테두리                            | `border.default`                  |
| 구분선·진한 테두리                                 | `border.strong`                   |
| 모달 딤                                            | `overlay.dim`                     |
| 오류 글자·아이콘·오류 배너                         | `status.danger`                   |
| 최근 공유 성공 링 / 마커·글씨                      | `status.success.ring` / `.marker` |
| 최근 공유 실패 링 / 마커                           | `status.fail.ring` / `.marker`    |
| 주 버튼 바탕, 보조 버튼 테두리                     | `primary[300]`                    |
| 흰 배경 위 보라 글자·아이콘                        | `primary[600]` 이상               |
| 폴더·지도 핀 색                                    | `folder.*`                        |

- **Primary 500(`#8FA2FF`)은 브랜드 기준색이지만 글자색으로 쓰지 않습니다.** 흰 배경 대비가 2.39입니다. 흰 배경 위 글자·아이콘은 `primary[600]` 이상을 씁니다(대비 4.5 이상).
- 글자색은 `text.primary` / `secondary` / `tertiary` 3단계가 기본입니다. 더 진한 검정(`#121212` 등)은 `text.primary`로 합칩니다.
- `status.success`·`status.fail`은 최근 공유 결과 표시 전용입니다.

## 버튼

원본: Figma `Button` (node `60076:9214`). 남색·검정 버튼은 쓰지 않습니다.

| 종류      | 바탕           | 테두리             | 글자                          |
| --------- | -------------- | ------------------ | ----------------------------- |
| 주 버튼   | `primary[300]` | 없음               | `body1Strong`, `text.primary` |
| 보조 버튼 | `bg.screen`    | 1px `primary[300]` | `body1Strong`, `text.primary` |

- 높이 50, radius 14가 기본입니다. (간격·radius 토큰이 생기기 전까지 숫자로 둡니다.)
- 주 버튼 바탕이 연한 색이라 글자는 `text.inverse`(흰색)가 아니라 `text.primary`입니다.

## 타이포그래피

| 토큰             | 크기/줄높이·굵기 | 용도                                    |
| ---------------- | ---------------- | --------------------------------------- |
| `title1`         | 28/38·700        | 온보딩·큰 화면 제목                     |
| `title2`         | 24/32·700        | 화면 제목                               |
| `title3`         | 20/28·600        | 섹션 제목·모달 제목                     |
| `headline`       | 18/26·600        | 카드 제목·장소 이름                     |
| `body1`          | 16/24·400        | 본문 기본                               |
| `body1Strong`    | 16/24·600        | 강조 본문·주 버튼                       |
| `body2`          | 14/20·400        | 보조 본문·목록 설명                     |
| `body2Strong`    | 14/20·600        | 강조 보조 본문·게시물 카드 제목         |
| `label`          | 14/20·500        | 칩·보조 버튼·탭                         |
| `caption1`       | 12/16·400        | 거리·날짜 등 메타 정보                  |
| `caption1Strong` | 12/16·600        | 강조 메타 정보·최근 공유 진행·완료 라벨 |
| `caption2`       | 11/14·500        | 하단 탭 라벨·배지 **전용**              |
| `caption2Strong` | 11/14·600        | 강조 하단 탭 라벨·배지                  |

- 본문은 16(`body1`)입니다. 한글은 같은 크기에서 라틴 글자보다 빽빽해 보여서 본문을 16 아래로 내리지 않습니다.
- 정보를 담은 문장은 최소 12(`caption1`)입니다. 11(`caption2`)은 탭 라벨·배지처럼 짧은 단어에만 씁니다.
- 굵기는 네 단계만 씁니다: `regular`(400) 본문·캡션, `medium`(500) 라벨·탭, `semibold`(600) 소제목·강조, `bold`(700) 큰 제목.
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
- ✓·‹·× 같은 기호 글리프도 예외 없이 typography 토큰을 씁니다.
- `TextInput`은 `...typography.body2`처럼 토큰을 펼쳐 씁니다.

## 새 디자인으로 바꾸기

기존 화면의 값에 맞추지 않습니다. 화면·컴포넌트를 새 디자인으로 다시 만들 때는 처음부터 토큰만 씁니다.

- `src` 전체에 lint 규칙이 걸려 있습니다. hex·rgba·색 이름, 글자 크기·줄높이·굵기·자간 숫자를 쓰면 경고가 납니다(`tokens.ts` 제외).
- Claude Code로 파일을 고치면 훅이 그 파일의 경고를 돌려줍니다. 고친 파일에 남은 경고는 모두 토큰으로 옮깁니다.
- 모든 화면을 바꾸면 `.eslintrc.js`의 `DESIGN_RULE_SEVERITY`를 `'error'`로 바꿔 CI에서도 막습니다.
