import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';

import { useScreenAnalytics } from '../../../analytics/uiEvents';

// 폴더에서 나가는 동작은 상단 검색창의 뒤로가기가 맡으므로 시트에는 두지 않습니다.
export function FolderDetailHeader({
  name,
  color,
  count,
  onMore,
}: {
  name: string;
  color: string;
  count: number;
  onMore: () => void;
}) {
  const { button } = useScreenAnalytics('folder_panel');

  return (
    <View style={styles.detailHeader}>
      <View style={styles.detailTitleWrap}>
        <View style={[styles.colorDot, { backgroundColor: color }]} />
        <Text numberOfLines={1} style={styles.detailTitle}>
          {name}
        </Text>
        <Text style={styles.detailCount}>{count}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="폴더 더보기"
        hitSlop={8}
        onPress={() => {
          button('folder_more');
          onMore();
        }}
        style={styles.iconButton}
      >
        <MaterialIcons color="#4A4F66" name="more-horiz" size={24} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 30,
    // 아래 장소 목록(paddingHorizontal 13)과 왼쪽 라인을 맞춥니다.
    // 왼쪽 가장자리는 스와이프 뒤로가기 영역이지만 제목은 누르는 요소가 아니라 겹쳐도 됩니다.
    paddingHorizontal: 17,
    marginBottom: 8,
  },
  iconButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  detailTitle: {
    flexShrink: 1,
    fontSize: 18,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  detailCount: {
    fontSize: 14,
    fontWeight: '600',
    color: '#8FA2FF',
  },
});
