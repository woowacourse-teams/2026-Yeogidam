import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import Svg, { Path, Rect } from 'react-native-svg';

export type FolderListItem = {
  id: string;
  name: string;
  color: string;
  count: number;
};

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

export function FolderList({
  folders,
  bottomPadding,
  onOpenFolder,
  onLongPressFolder,
  onCreateFolder,
}: {
  folders: FolderListItem[];
  bottomPadding: number;
  onOpenFolder: (folderId: string) => void;
  onLongPressFolder: (folderId: string) => void;
  onCreateFolder: () => void;
}) {
  return (
    <ScrollView
      style={styles.listScroll}
      contentContainerStyle={{ paddingBottom: bottomPadding }}
      showsVerticalScrollIndicator={false}
    >
      {folders.map(folder => (
        <Pressable
          key={folder.id}
          accessibilityRole="button"
          accessibilityLabel={`${folder.name} 폴더, 장소 ${folder.count}개`}
          onPress={() => onOpenFolder(folder.id)}
          onLongPress={() => onLongPressFolder(folder.id)}
          style={styles.row}
        >
          <FolderThumbnail color={folder.color} />
          <View style={styles.rowText}>
            <View style={styles.rowNameLine}>
              <Text
                numberOfLines={1}
                style={[styles.rowName, styles.rowNameText]}
              >
                {folder.name}
              </Text>
            </View>
            <Text style={styles.rowCount}>장소 {folder.count}개</Text>
          </View>
          <MaterialIcons color="#B8BFE8" name="chevron-right" size={24} />
        </Pressable>
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={onCreateFolder}
        style={styles.row}
      >
        <View style={[styles.thumb, styles.createThumb]}>
          <MaterialIcons color="#8FA2FF" name="create-new-folder" size={26} />
        </View>
        <Text style={styles.createText}>새 폴더 만들기</Text>
      </Pressable>
      {folders.length === 0 ? (
        <Text style={styles.hint}>
          폴더를 만들어 장소를 나만의 기준으로 모아보세요.
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  listScroll: {
    flex: 1,
    minHeight: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 14,
  },
  createThumb: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#B8BFE8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  createText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#8FA2FF',
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowNameText: {
    flexShrink: 1,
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
  hint: {
    textAlign: 'center',
    marginTop: 24,
    fontSize: 14,
    color: '#8A8FA8',
  },
});
