import React from 'react';
import {
  Keyboard,
  StyleSheet,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';

import {Text} from '@design-system/Text';
import {colors, typography} from '@design-system/tokens';

type AuthTextFieldProps = TextInputProps & {
  label: string;
  helperText?: string;
};

export function AuthTextField({
  label,
  helperText,
  style,
  ...props
}: AuthTextFieldProps) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.labelRow}>
        <Text variant="body2Strong">{label}</Text>
        {helperText ? (
          <Text variant="caption1" color={colors.text.tertiary}>
            {helperText}
          </Text>
        ) : null}
      </View>
      <TextInput
        // VoiceOver의 두 손가락 문지르기(Z) 제스처로 키보드를 내립니다. 빈 곳 탭은 스크린 리더에서 쓸 수 없어요.
        onAccessibilityEscape={Keyboard.dismiss}
        placeholderTextColor={colors.text.placeholder}
        style={[styles.input, style]}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  input: {
    height: 52,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border.default,
    backgroundColor: colors.bg.screen,
    paddingHorizontal: 16,
    ...typography.body1,
    color: colors.text.primary,
  },
});
