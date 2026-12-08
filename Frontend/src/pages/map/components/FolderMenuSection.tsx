import React, { useRef, useState } from 'react';
import { usePostHog } from 'posthog-react-native';

import {
  trackActionFinished,
  useScreenAnalytics,
} from '../../../analytics/uiEvents';
import { showAlert } from '../../../lib/app-alert';
import { usePlaceFolders } from '../../../lib/usePlaceFolders';
import type { FolderListItem } from './FolderListSection';
import { FolderMenuSheet } from './FolderMenuSheet';
import { FolderNameDialog } from './FolderNameDialog';

// 폴더 하나의 메뉴(이름·색 바꾸기, 삭제)를 맡습니다.
// 메뉴 시트, 수정 창, 삭제 확인을 모두 여기서 열고, 서버 요청까지 처리합니다.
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
  // 여는 Section과 함께 붙었다 떨어지므로 서버에서 새로 받지 않고 받아 둔 폴더만 읽습니다.
  const { folders, updateFolder, deleteFolder } = usePlaceFolders(true, {
    refresh: false,
  });
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);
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
      <FolderMenuSheet
        folder={folder}
        onEdit={() => {
          if (folder) setRenamingFolderId(folder.id);
          onClose();
        }}
        onDelete={() => {
          const folderId = folder?.id;
          onClose();
          if (folderId) confirmDelete(folderId);
        }}
        onClose={onClose}
      />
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
