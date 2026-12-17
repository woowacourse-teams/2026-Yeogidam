import React from 'react';
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';

type ErrorBannerProps = {
  message: string;
  /** 메시지를 몇 줄까지 보여 줄지입니다. */
  numberOfLines: number;
  /** 넘기면 오른쪽에 "재시도"를 보여 주고, 누르면 불립니다. */
  onRetry?: () => void;
  style?: StyleProp<ViewStyle>;
};

/** 목록 위에 붙는 한 줄짜리 오류 안내입니다. */
export function ErrorBanner({
  message,
  numberOfLines,
  onRetry,
  style,
}: ErrorBannerProps) {
  return (
    <View style={[styles.banner, style]}>
      <Text
        numberOfLines={numberOfLines}
        variant="body2"
        color={colors.status.danger}
        style={styles.message}
      >
        {message}
      </Text>
      {onRetry ? (
        <Pressable onPress={onRetry}>
          <Text variant="label" color={colors.primary[600]}>
            재시도
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: colors.bg.highlight,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  message: {
    flex: 1,
  },
});
