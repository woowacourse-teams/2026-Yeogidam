import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';

import { FolderListRow } from './FolderListRow';

export type FolderListItem = {
  id: string;
  name: string;
  color: string;
  count: number;
};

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
        <FolderListRow
          key={folder.id}
          name={folder.name}
          color={folder.color}
          count={folder.count}
          onPress={() => onOpenFolder(folder.id)}
          onLongPress={() => onLongPressFolder(folder.id)}
        />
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
  hint: {
    textAlign: 'center',
    marginTop: 24,
    fontSize: 14,
    color: '#8A8FA8',
  },
});
