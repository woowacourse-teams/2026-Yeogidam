import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';

import { AppModal } from '../../../components/AppModal';
import { useScreenAnalytics } from '../../../analytics/uiEvents';
import type { FolderListItem } from './FolderListSection';

// 폴더 상세의 ⋯, 폴더 목록 행 길게 누르기에서 여는 바텀 시트입니다.
export function FolderMenuSheet({
  folder,
  onEdit,
  onDelete,
  onClose,
}: {
  folder: FolderListItem | null;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { button, modal } = useScreenAnalytics('folder_panel');
  const isOpen = folder !== null;
  useEffect(() => {
    if (isOpen) modal('folder_action_sheet');
  }, [isOpen, modal]);

  return (
    <AppModal
      animationType="none"
      transparent
      visible={folder !== null}
      onRequestClose={onClose}
    >
      <Pressable onPress={onClose} style={styles.actionBackdrop}>
        <Pressable
          onPress={event => event.stopPropagation()}
          style={styles.actionSheet}
        >
          <View style={styles.actionHandle} />
          {folder ? (
            <View style={styles.actionInfo}>
              <View
                style={[styles.colorDot, { backgroundColor: folder.color }]}
              />
              <Text numberOfLines={1} style={styles.actionName}>
                {folder.name}
              </Text>
              <Text style={styles.actionCount}>장소 {folder.count}개</Text>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="이름·색상 변경"
            onPress={() => {
              button('action_sheet_edit');
              onEdit();
            }}
            style={styles.actionButton}
          >
            <MaterialIcons color="#000000" name="edit" size={21} />
            <Text style={styles.actionButtonText}>이름·색상 변경</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="폴더 삭제"
            onPress={() => {
              button('action_sheet_delete');
              onDelete();
            }}
            style={styles.actionButton}
          >
            <MaterialIcons color="#E5484D" name="delete-outline" size={21} />
            <Text style={[styles.actionButtonText, styles.actionDeleteText]}>
              폴더 삭제
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  actionBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.32)',
  },
  actionSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: '#ffffff',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 34,
  },
  actionHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#d9d9df',
  },
  actionInfo: {
    marginTop: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionName: {
    flexShrink: 1,
    fontSize: 17,
    fontWeight: '800',
    color: '#1a1a2e',
  },
  actionCount: {
    fontSize: 13,
    color: '#8a8fa8',
  },
  actionButton: {
    height: 54,
    marginTop: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#d9d9df',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ffffff',
    paddingHorizontal: 18,
  },
  actionButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#000000',
  },
  actionDeleteText: {
    color: '#E5484D',
  },
  colorDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
});
