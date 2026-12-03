import React from 'react';
import {
  StyleSheet,
  Text as RNText,
  type TextProps as RNTextProps,
} from 'react-native';

import { colors, typography, type TypographyVariant } from './tokens';

export type TextProps = RNTextProps & {
  /** 역할 기준 타이포 토큰. 기본값은 본문(`body1`). */
  variant?: TypographyVariant;
  /** 글자색. `colors` 토큰 값을 넘긴다. 기본값은 `colors.text.primary`. */
  color?: string;
  /** 스크린 리더 포커스 이동 등에 쓰는 react-native Text ref. React 19라 props로 그대로 전달된다. */
  ref?: React.Ref<RNText>;
};

/**
 * 디자인 시스템 타이포 토큰을 적용한 Text.
 * 크기·줄높이·굵기·자간은 `variant`로만 정하고, `style`에는 정렬·여백 같은 배치 값만 넣는다.
 */
export function Text({
  variant = 'body1',
  color = colors.text.primary,
  style,
  ...props
}: TextProps) {
  return (
    <RNText
      {...props}
      style={[styles.base, typography[variant], { color }, style]}
    />
  );
}

const styles = StyleSheet.create({
  // Android 기본 폰트 여백을 없애 iOS와 같은 줄높이로 맞춘다.
  base: { includeFontPadding: false },
});
