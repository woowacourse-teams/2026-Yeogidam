import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';

type GridStatusTextProps = {
  isLoading: boolean;
  /** 불러오는 동안 보여 줄 문구입니다. */
  loadingText: string;
  /** 오류 문구입니다. 없으면 null입니다. */
  error: string | null;
  /** 오류 문구를 눌렀을 때 다시 불러옵니다. */
  onRetry: () => void;
};

/** 그리드 아래에 붙는 불러오는 중·오류 문구입니다. 오류 문구를 누르면 다시 불러옵니다. 둘 다 아니면 아무것도 그리지 않습니다. */
export function GridStatusText({
  isLoading,
  loadingText,
  error,
  onRetry,
}: GridStatusTextProps) {
  if (isLoading) {
    return (
      <Text variant="body2" color={colors.text.tertiary} style={styles.text}>
        {loadingText}
      </Text>
    );
  }
  if (error) {
    return (
      <Pressable onPress={onRetry}>
        <Text variant="body2" color={colors.text.tertiary} style={styles.text}>
          {error} 다시 시도하기
        </Text>
      </Pressable>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  text: {
    textAlign: 'center',
    marginTop: 80,
  },
});
