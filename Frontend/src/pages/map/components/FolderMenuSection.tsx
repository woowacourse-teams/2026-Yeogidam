import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import { usePostHog } from 'posthog-react-native';

import {
  trackActionFinished,
  useScreenAnalytics,
} from '../../../analytics/uiEvents';
import { AppModal } from '../../../components/AppModal';
import { showAlert } from '../../../lib/app-alert';
import { usePlaceFolders } from '../../../lib/usePlaceFolders';
import type { FolderListItem } from '../../../lib/usePlaceFolders';
import { FolderNameDialog } from './FolderNameDialog';

// 폴더 하나의 메뉴(이름·색 바꾸기, 삭제)를 맡습니다.
// 폴더 상세의 ⋯, 폴더 목록 행 길게 누르기에서 여는 메뉴 시트를 그리고,
// 수정 창과 삭제 확인을 열어 서버 요청까지 처리합니다.
export function FolderMenuSection({
  folder,
  onClose,
  onDeleted,
}: {
  // 메뉴를 열 폴더입니다. null이면 메뉴가 닫혀 있습니다.
  folder: FolderListItem | null;
  onClose: () => void;
  // 지운 폴더가 열려 있었다면 부모가 닫을 수 있게 알립니다.
  onDeleted?: (folderId: string) => void;
}) {
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('map');
  // 시트 안 버튼·시트 열림은 옛 시트 컴포넌트 때 이름(folder_panel) 그대로 남깁니다.
  const panelAnalytics = useScreenAnalytics('folder_panel');
  // 여는 Section과 함께 붙었다 떨어지므로 서버에서 새로 받지 않고 받아 둔 폴더만 읽습니다.
  const { folders, updateFolder, deleteFolder } = usePlaceFolders(true, {
    refresh: false,
  });
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);
  const isOpen = folder !== null;
  const { modal: panelModal } = panelAnalytics;
  useEffect(() => {
    if (isOpen) panelModal('folder_action_sheet');
  }, [isOpen, panelModal]);
  const renamingFolder = folders.find(
    candidate => candidate.id === renamingFolderId,
  );

  const handleSubmitRename = async (name: string, color: string) => {
    // 변경을 연달아 누르면 같은 요청이 두 번 가므로 응답 전에는 막습니다.
    if (isSubmittingRef.current || !renamingFolderId) return;
    isSubmittingRef.current = true;
    try {
      const succeeded = await updateFolder(renamingFolderId, name, color);
      trackActionFinished(
        posthog,
        'folder_rename',
        succeeded ? 'success' : 'failure',
        { screen_name: 'map' },
      );
      // 실패하면 안내를 띄우고 입력 창을 열어 둬 이름을 고쳐 다시 시도할 수 있게 합니다.
      if (succeeded) setRenamingFolderId(null);
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const confirmDelete = (folderId: string) => {
    const target = folders.find(candidate => candidate.id === folderId);
    if (!target) return;

    analytics.modal('folder_delete_confirm');
    showAlert(
      `'${target.name}' 폴더를 삭제할까요?`,
      '폴더만 삭제되고 저장한 장소는 그대로 남아요.',
      [
        {
          text: '취소',
          style: 'cancel',
          onPress: () => analytics.button('folder_delete_cancel'),
        },
        {
          text: '삭제',
          style: 'destructive',
          onPress: () => {
            analytics.button('folder_delete_confirm');
            deleteFolder(folderId).then(deleted => {
              trackActionFinished(
                posthog,
                'folder_delete',
                deleted ? 'success' : 'failure',
                { screen_name: 'map' },
              );
              if (deleted) onDeleted?.(folderId);
            });
          },
        },
      ],
    );
  };

  return (
    <>
      <AppModal
        animationType="none"
        transparent
        visible={isOpen}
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
                panelAnalytics.button('action_sheet_edit');
                if (folder) setRenamingFolderId(folder.id);
                onClose();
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
                panelAnalytics.button('action_sheet_delete');
                const folderId = folder?.id;
                onClose();
                if (folderId) confirmDelete(folderId);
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
      <FolderNameDialog
        visible={renamingFolderId !== null}
        title="폴더 수정"
        confirmLabel="변경"
        initialColor={renamingFolder?.color}
        initialName={renamingFolder?.name}
        existingNames={folders
          .filter(candidate => candidate.id !== renamingFolderId)
          .map(candidate => candidate.name)}
        onSubmit={handleSubmitRename}
        onCancel={() => setRenamingFolderId(null)}
      />
    </>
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
