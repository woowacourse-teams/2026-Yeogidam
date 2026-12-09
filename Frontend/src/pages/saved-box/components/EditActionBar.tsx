import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { bottomNavigationBarContainerStyle } from '../../../components/BottomNavigationBar';
import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';

type EditActionBarProps = {
  /** 장소는 북마크 해제, 게시물은 삭제입니다. */
  kind: 'places' | 'posts';
  selectedCount: number;
  isDeleting: boolean;
  /** 아무것도 고르지 않았을 때 누르면 편집을 끝냅니다. */
  onCancel: () => void;
  /** 고른 것이 있을 때 누르면 삭제를 확인합니다. */
  onDelete: () => void;
  /** 하단 탭 바 자리에 맞춘 bottom 값입니다. */
  bottomOffset: number;
};

/** 편집 중 하단 탭 바 자리에 뜨는 버튼입니다. 고른 것이 없으면 "취소", 있으면 삭제(북마크 해제)와 개수를 보여 줍니다. */
export function EditActionBar({
  kind,
  selectedCount,
  isDeleting,
  onCancel,
  onDelete,
  bottomOffset,
}: EditActionBarProps) {
  const hasSelection = selectedCount > 0;
  // 몇 개를 고른 상태인지 버튼 이름에서 바로 알 수 있게 개수를 넣습니다.
  const accessibilityLabel =
    kind === 'posts'
      ? hasSelection
        ? `선택한 게시물 ${selectedCount}개 삭제하기`
        : '게시물 편집 취소'
      : hasSelection
      ? `선택한 장소 ${selectedCount}개 북마크 해제하기`
      : '보관함 편집 취소';
  const label = !hasSelection
    ? '취소'
    : kind === 'posts'
    ? isDeleting
      ? '삭제 중...'
      : '삭제하기'
    : isDeleting
    ? '해제 중...'
    : '북마크 해제';

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ busy: isDeleting, disabled: isDeleting }}
      disabled={isDeleting}
      onPress={hasSelection ? onDelete : onCancel}
      style={({ pressed }) => [
        bottomNavigationBarContainerStyle,
        styles.action,
        { bottom: bottomOffset },
        isDeleting && styles.actionDisabled,
        pressed && styles.actionPressed,
      ]}
    >
      <View key="saved-places-delete-action-content" style={styles.content}>
        <Text variant="body1Strong">{label}</Text>
        {hasSelection ? (
          <View style={styles.countBadge}>
            <Text variant="caption2">{selectedCount}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  action: {
    backgroundColor: colors.primary[300],
    justifyContent: 'center',
  },
  actionPressed: {
    opacity: 0.82,
  },
  actionDisabled: {
    opacity: 0.5,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.screen,
  },
});
