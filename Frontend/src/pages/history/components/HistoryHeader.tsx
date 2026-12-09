import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

type HistoryHeaderProps = {
  /** 뒤로 버튼의 접근성 이름. 들어온 곳에 따라 바뀐다. */
  backLabel: string;
  onPressBack: () => void;
};

/** 히스토리 목록·실패 상세 위의 헤더: 뒤로 버튼과 "히스토리" 제목. */
export function HistoryHeader({backLabel, onPressBack}: HistoryHeaderProps) {
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={backLabel}
        hitSlop={12}
        onPress={onPressBack}
        style={styles.backButton}
      >
        <Text variant="title1" color={colors.text.secondary}>‹</Text>
      </Pressable>
      <Text variant="title2" style={styles.headerTitle}>히스토리</Text>
      <View style={styles.headerSpacer} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 84,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    marginLeft: 17,
  },
  headerSpacer: { flex: 1 },
});
