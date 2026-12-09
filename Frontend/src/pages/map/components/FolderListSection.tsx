import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import { usePostHog } from 'posthog-react-native';

import {
  trackActionFinished,
  useScreenAnalytics,
} from '../../../analytics/uiEvents';
import { getNextFolderColor } from '../../../entities/folder/color';
import { showAlert } from '../../../lib/app-alert';
import {
  MAX_FOLDER_COUNT,
  usePlaceFolders,
} from '../../../lib/usePlaceFolders';
import { FolderListRow } from './FolderListRow';
import { FolderMenuSection } from './FolderMenuSection';
import { FolderNameDialog } from './FolderNameDialog';
import type { RenderBottomSheetList } from './BottomSheetList';

export type FolderListItem = {
  id: string;
  name: string;
  color: string;
  count: number;
};

// 목록 아래 여백입니다. 장소 목록처럼 시트가 정한 여백을 쓰지 않고 전부터 쓰던 값을 지킵니다.
// 시트 여백에 맡기려면 이 상수와 bottomPadding을 지우면 됩니다. (계획 #765 "기준 3 후보")
const BOTTOM_PADDING = 320;

// 폴더 탭의 폴더 목록을 맡습니다.
// 폴더를 그리고, 새 폴더 만들기와 길게 눌러 여는 폴더 메뉴까지 여기서 처리합니다.
export function FolderListSection({
  placeCountByFolderId,
  onOpenFolder,
  renderList,
}: {
  // 폴더마다 지도에 보이는(좌표 있는) 저장 장소 수입니다.
  placeCountByFolderId: Record<string, number>;
  onOpenFolder: (folderId: string) => void;
  // 시트가 건네는 목록 틀입니다. 시트 상태(스크롤·여백)는 시트가 채워 두어, 여기서는 데이터와 줄 모양만 줍니다.
  renderList: RenderBottomSheetList;
}) {
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('map');
  // 목록은 탭을 오갈 때마다 다시 붙으므로 서버에서 새로 받지 않고 받아 둔 폴더만 읽습니다.
  const { folders, createFolder } = usePlaceFolders(true, { refresh: false });
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  // 🤝 FolderListRow(길게 눌러 폴더 고름) · FolderMenuSection(고른 폴더로 메뉴 띄움)
  // — 메뉴는 행마다 따로 뜨지 않고 목록 전체에 하나만 뜬다. 어느 행이 눌렸는지와 메뉴를 함께 아는 곳은
  //   행들과 메뉴를 같이 그리는 이 Section뿐이라 여기에 둔다. (전에는 MapScreen의 folderActionId였다)
  const [menuFolderId, setMenuFolderId] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);
  const items: FolderListItem[] = folders.map(folder => ({
    id: folder.id,
    name: folder.name,
    color: folder.color,
    count: placeCountByFolderId[folder.id] ?? 0,
  }));

  const handleCreateFolder = () => {
    analytics.button('create_folder');
    if (folders.length >= MAX_FOLDER_COUNT) {
      analytics.modal('folder_limit_reached');
      showAlert(`폴더는 최대 ${MAX_FOLDER_COUNT}개까지 만들 수 있어요.`);
      return;
    }
    setIsCreateDialogOpen(true);
  };

  const handleSubmitNewFolder = async (name: string, color: string) => {
    // 만들기를 연달아 누르면 두 번째 요청이 이름 중복(409)이 되므로 응답 전에는 막습니다.
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    try {
      const succeeded = (await createFolder(name, color)) !== null;
      trackActionFinished(
        posthog,
        'folder_create',
        succeeded ? 'success' : 'failure',
        { screen_name: 'map' },
      );
      // 실패하면 안내를 띄우고 입력 창을 열어 둬 이름을 고쳐 다시 시도할 수 있게 합니다.
      if (succeeded) setIsCreateDialogOpen(false);
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const showFolderMenu = (folderId: string) => {
    if (folders.some(candidate => candidate.id === folderId)) {
      analytics.button('folder_actions');
      setMenuFolderId(folderId);
    }
  };

  return (
    <>
      {renderList({
        data: items,
        keyExtractor: folder => folder.id,
        bottomPadding: BOTTOM_PADDING,
        renderItem: ({ item: folder }) => (
          <FolderListRow
            name={folder.name}
            color={folder.color}
            count={folder.count}
            onPress={() => onOpenFolder(folder.id)}
            onLongPress={() => showFolderMenu(folder.id)}
          />
        ),
        ListFooterComponent: (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={handleCreateFolder}
              style={styles.row}
            >
              <View style={[styles.thumb, styles.createThumb]}>
                <MaterialIcons
                  color="#8FA2FF"
                  name="create-new-folder"
                  size={26}
                />
              </View>
              <Text style={styles.createText}>새 폴더 만들기</Text>
            </Pressable>
            {folders.length === 0 ? (
              <Text style={styles.hint}>
                폴더를 만들어 장소를 나만의 기준으로 모아보세요.
              </Text>
            ) : null}
          </>
        ),
      })}
      <FolderNameDialog
        visible={isCreateDialogOpen}
        title="새 폴더"
        confirmLabel="만들기"
        initialColor={getNextFolderColor(folders)}
        initialName=""
        existingNames={folders.map(folder => folder.name)}
        onSubmit={handleSubmitNewFolder}
        onCancel={() => setIsCreateDialogOpen(false)}
      />
      <FolderMenuSection
        folder={items.find(folder => folder.id === menuFolderId) ?? null}
        onClose={() => setMenuFolderId(null)}
      />
    </>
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
