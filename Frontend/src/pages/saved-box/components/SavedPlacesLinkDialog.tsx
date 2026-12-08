import React from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { AppModal } from '../../../components/AppModal';
import { Text } from '@design-system/Text';
import { colors, typography } from '@design-system/tokens';

type SavedPlacesLinkDialogProps = {
  visible: boolean;
  value: string;
  onChangeValue: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
  /** 입력창이 완전히 닫힌 뒤 불립니다. iOS에서만 불러요. */
  onDismiss?: () => void;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  submitLabel?: string;
};

export function SavedPlacesLinkDialog({
  visible,
  value,
  onChangeValue,
  onClose,
  onSubmit,
  onDismiss,
  isSubmitting = false,
  errorMessage = null,
  submitLabel = '저장',
}: SavedPlacesLinkDialogProps) {
  const handleBackdropPress = () => {
    if (Keyboard.isVisible()) {
      Keyboard.dismiss();
      return;
    }
    onClose();
  };

  return (
    <AppModal
      avoidKeyboard
      backdropColor={colors.overlay.dim}
      animationType="fade"
      transparent
      visible={visible}
      onDismiss={onDismiss}
      onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessible={false} onPress={handleBackdropPress} style={StyleSheet.absoluteFill} />
        <View style={styles.dialog}>
          <Text variant="title3">링크 입력</Text>
          <View style={styles.inputWrapper}>
            <TextInput
              // VoiceOver의 두 손가락 문지르기(Z) 제스처로 키보드를 내립니다. 빈 곳 탭은 스크린 리더에서 쓸 수 없어요.
              onAccessibilityEscape={Keyboard.dismiss}
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={inputValue => onChangeValue(inputValue)}
              placeholder="URL을 붙여넣으세요"
              placeholderTextColor={colors.text.placeholder}
              style={styles.input}
              value={value}
            />
            <Pressable hitSlop={8} onPress={() => onChangeValue('')} style={styles.clearButton}>
              <Text color={colors.text.tertiary}>×</Text>
            </Pressable>
          </View>
          {errorMessage ? (
            <Text
              variant="caption1"
              color={colors.status.danger}
              style={styles.errorMessage}>
              {errorMessage}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Pressable disabled={isSubmitting} hitSlop={8} onPress={onClose} style={styles.cancelButton}>
              <Text variant="body1Strong">취소</Text>
            </Pressable>
            <Pressable disabled={isSubmitting} onPress={onSubmit} style={styles.confirmButton}>
              {isSubmitting ? (
                <ActivityIndicator color={colors.text.primary} />
              ) : (
                <Text variant="body1Strong">{submitLabel}</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  dialog: {
    borderRadius: 28,
    backgroundColor: colors.bg.screen,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 16,
  },
  inputWrapper: {
    marginTop: 16,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.screen,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 10,
  },
  input: {
    flex: 1,
    ...typography.body2,
    color: colors.text.primary,
    includeFontPadding: false,
    paddingVertical: 0,
  },
  errorMessage: {
    marginTop: 8,
  },
  clearButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.border.default,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  // 보조 버튼: 흰 바탕 + primary 300 테두리
  cancelButton: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.primary[300],
    backgroundColor: colors.bg.screen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 주 버튼: primary 300 바탕
  confirmButton: {
    flex: 1.45,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary[300],
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
});
