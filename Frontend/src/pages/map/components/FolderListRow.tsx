import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import Svg, { Path, Rect } from 'react-native-svg';

// 폴더 대표 이미지입니다. 배경과 폴더 아이콘을 폴더 색으로 칠합니다.
function FolderThumbnail({ color }: { color: string }) {
  return (
    <Svg width={56} height={56} viewBox="0 0 56 56" fill="none">
      <Rect width={56} height={56} rx={14} fill={color} fillOpacity={0.3} />
      <Path
        d="M25.6663 18.666H18.6663C17.383 18.666 16.3447 19.716 16.3447 20.9993L16.333 34.9993C16.333 36.2827 17.383 37.3327 18.6663 37.3327H37.333C38.6163 37.3327 39.6663 36.2827 39.6663 34.9993V23.3327C39.6663 22.0493 38.6163 20.9993 37.333 20.9993H27.9997L25.6663 18.666Z"
        fill={color}
      />
    </Svg>
  );
}

// 폴더 목록의 한 줄입니다. 누르면 폴더를 열고, 길게 누르면 편집 시트를 엽니다.
export function FolderListRow({
  name,
  color,
  count,
  onPress,
  onLongPress,
}: {
  name: string;
  color: string;
  count: number;
  onPress: () => void;
  onLongPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name} 폴더, 장소 ${count}개`}
      onPress={onPress}
      onLongPress={onLongPress}
      style={styles.row}
    >
      <FolderThumbnail color={color} />
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={styles.rowName}>
          {name}
        </Text>
        <Text style={styles.rowCount}>장소 {count}개</Text>
      </View>
      <MaterialIcons color="#B8BFE8" name="chevron-right" size={24} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  rowCount: {
    fontSize: 13,
    color: '#8A8FA8',
  },
});
