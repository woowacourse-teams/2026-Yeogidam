import { showAlert } from '../../../lib/app-alert';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { AppModal } from '../../../components/AppModal';
import { usePostHog } from 'posthog-react-native';
import {
  trackActionFinished,
  useScreenAnalytics,
} from '../../../analytics/uiEvents';
import { getNextFolderColor } from '../../../entities/folder/color';
import type { Place } from '../../../entities/place/types';
import { MAX_FOLDER_COUNT, usePlaceFolders } from '../../../lib/usePlaceFolders';
import { FolderSelectRow } from './FolderSelectRow';
import { FolderNameDialog } from './FolderNameDialog';

const NO_FOLDER_IDS: string[] = [];

// 장소 상세의 폴더 버튼에서 여는 시트입니다. 한 장소를 여러 폴더에 중복해서 담을 수 있고,
// 시트 안에서 새 폴더를 만들 수 있습니다. 폴더 목록·담긴 폴더·저장·폴더 만들기·이벤트를 이 시트가 직접 합니다.
// 여는 화면(지도의 바텀시트, 장소 상세 화면)은 장소와 화면 이름만 넘깁니다. (#765 7단계)
export function FolderSelectSection({
  visible,
  place,
  screenName,
  onClose,
}: {
  visible: boolean;
  place: Place | null;
  // 이벤트의 screen_name입니다. 같은 시트를 지도와 장소 상세 중 어디서 열었는지 가립니다.
  screenName: string;
  onClose: () => void;
}) {
  const posthog = usePostHog();
  const { button } = useScreenAnalytics('folder_panel');
  const screenAnalytics = useScreenAnalytics(screenName);
  // 이 시트는 비회원에게 그리지 않으므로 늘 켭니다. 목록은 여는 화면이 이미 받아 두어 다시 요청하지 않습니다.
  const { folders, getPlaceFolderIds, setPlaceFolderIds, createFolder } =
    usePlaceFolders(true, { refresh: false });
  // 개수는 폴더에 담긴 장소 수로 셉니다. (#765 7단계 결정: 지도와 장소 상세가 같은 기준으로 센다)
  const folderListItems = useMemo(
    () =>
      folders.map(folder => ({
        id: folder.id,
        name: folder.name,
        color: folder.color,
        count: folder.savedPlaceIds.length,
      })),
    [folders],
  );
  const selectedFolderIds = place ? getPlaceFolderIds(place) : NO_FOLDER_IDS;
  const [selected, setSelected] = useState<string[]>(selectedFolderIds);
  const [isCreating, setIsCreating] = useState(false);
  // 시트가 열릴 때만 체크 상태를 맞춥니다. 시트 안에서 폴더를 만들면 폴더 목록이 다시 그려지며
  // selectedFolderIds가 새 배열로 들어오는데, 그때 사용자가 고른 체크가 지워지면 안 됩니다.
  const wasVisible = useRef(false);
  useEffect(() => {
    if (visible && !wasVisible.current) {
      screenAnalytics.modal('folder_picker');
      setSelected(selectedFolderIds);
    }
    wasVisible.current = visible;
  }, [screenAnalytics, selectedFolderIds, visible]);

  const save = () => {
    screenAnalytics.button('folder_picker_save', {
      folder_count: selected.length,
    });
    if (place) {
      const folderCount = selected.length;
      setPlaceFolderIds(place, selected).then(saved =>
        trackActionFinished(
          posthog,
          'place_folder_assign',
          saved ? 'success' : 'failure',
          { screen_name: screenName, folder_count: folderCount },
        ),
      );
    }
    onClose();
  };

  const cancel = () => {
    screenAnalytics.button('folder_picker_cancel');
    onClose();
  };

  const startCreating = () => {
    button('picker_create_folder');
    if (folderListItems.length >= MAX_FOLDER_COUNT) {
      showAlert(`폴더는 최대 ${MAX_FOLDER_COUNT}개까지 만들 수 있어요.`);
      return;
    }
    setIsCreating(true);
  };

  const toggle = (folderId: string) => {
    button('picker_toggle_folder');
    setSelected(current =>
      current.includes(folderId)
        ? current.filter(id => id !== folderId)
        : [...current, folderId],
    );
  };

  return (
    <AppModal
      animationType="slide"
      presentationStyle="pageSheet"
      visible={visible}
      onRequestClose={cancel}
    >
      <SafeAreaProvider>
        <SafeAreaView edges={['top']} style={styles.pickerContainer}>
          <View style={styles.pickerHeader}>
            <Pressable hitSlop={8} onPress={cancel}>
              <Text style={styles.dialogCancel}>취소</Text>
            </Pressable>
            <Text style={styles.dialogTitle}>폴더 선택</Text>
            <Pressable hitSlop={8} onPress={save}>
              <Text style={styles.dialogConfirm}>저장</Text>
            </Pressable>
          </View>
          <Text numberOfLines={2} style={styles.assignPlaceName}>
            '{place?.name ?? ''}'을(를) 담을 폴더를 선택하세요.
          </Text>
          <FlatList
            data={folderListItems}
            keyExtractor={folder => folder.id}
            ListFooterComponent={
                // 폴더 목록의 새 폴더 만들기(점선 상자 + 파란 글씨)를 이 시트의 행 크기에 맞춘 모양입니다.
                <Pressable
                  accessibilityRole="button"
                  onPress={startCreating}
                  style={[styles.row, styles.assignRow]}
                >
                  <View style={[styles.assignCheckbox, styles.createThumb]}>
                    <MaterialIcons color="#8FA2FF" name="add" size={18} />
                  </View>
                  <Text style={[styles.createText, styles.assignName]}>
                    새 폴더 만들기
                  </Text>
                </Pressable>
            }
            renderItem={({ item }) => (
              <FolderSelectRow
                name={item.name}
                color={item.color}
                count={item.count}
                checked={selected.includes(item.id)}
                onPress={() => toggle(item.id)}
              />
            )}
          />
        </SafeAreaView>
      </SafeAreaProvider>
      <FolderNameDialog
        visible={isCreating}
        title="새 폴더"
        initialColor={getNextFolderColor(folderListItems)}
        existingNames={folderListItems.map(folder => folder.name)}
        confirmLabel="만들기"
        onSubmit={async (name, color) => {
          screenAnalytics.button('folder_create');
          // 만든 폴더는 바로 체크됩니다. 실패하면 null이고 입력 창이 열려 있습니다.
          const created = await createFolder(name, color);
          if (!created) return;
          setSelected(current => [...current, created.id]);
          setIsCreating(false);
        }}
        onCancel={() => setIsCreating(false)}
      />
    </AppModal>
  );
}

const styles = StyleSheet.create({
  assignPlaceName: {
    paddingHorizontal: 24,
    paddingBottom: 8,
    fontSize: 14,
    color: '#8A8FA8',
  },
  assignRow: {
    gap: 12,
    paddingVertical: 14,
  },
  assignCheckbox: {
    width: 26,
    height: 26,
    marginRight: 2,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#C9CEE8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  assignName: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 24,
    paddingVertical: 10,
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
  dialogTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  dialogCancel: {
    fontSize: 16,
    color: '#8A8FA8',
  },
  dialogConfirm: {
    fontSize: 16,
    fontWeight: '700',
    color: '#8FA2FF',
  },
  pickerContainer: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 18,
  },
});
