import { showAlert } from '../../../lib/app-alert';
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { AppModal } from '../../../components/AppModal';
import { useScreenAnalytics } from '../../../analytics/uiEvents';
import { getNextFolderColor } from '../../../entities/folder/color';
import { MAX_FOLDER_COUNT } from '../../../lib/usePlaceFolders';
import type { FolderListItem } from './FolderList';
import { FolderNameDialog } from './FolderNameDialog';

// 장소 상세의 폴더 버튼에서 여는 시트입니다. 한 장소를 여러 폴더에 중복해서 담을 수 있고,
// onCreateFolder를 넘기면 시트 안에서 새 폴더를 만들 수 있습니다.
export function PlaceFolderAssignPicker({
  visible,
  placeName,
  folders,
  selectedFolderIds,
  onSave,
  onCancel,
  onCreateFolder,
}: {
  visible: boolean;
  placeName: string;
  folders: FolderListItem[];
  selectedFolderIds: string[];
  onSave: (folderIds: string[]) => void;
  onCancel: () => void;
  // 새 폴더를 만들고 그 id를 돌려줍니다. 만든 폴더는 바로 체크됩니다. 실패하면 null이고 입력 창이 열려 있습니다.
  onCreateFolder?: (name: string, color: string) => Promise<string | null>;
}) {
  const { button } = useScreenAnalytics('folder_panel');
  const [selected, setSelected] = useState<string[]>(selectedFolderIds);
  const [isCreating, setIsCreating] = useState(false);
  // 시트가 열릴 때만 체크 상태를 맞춥니다. 시트 안에서 폴더를 만들면 부모가 다시 그려지며
  // selectedFolderIds가 새 배열로 들어오는데, 그때 사용자가 고른 체크가 지워지면 안 됩니다.
  const wasVisible = useRef(false);
  useEffect(() => {
    if (visible && !wasVisible.current) setSelected(selectedFolderIds);
    wasVisible.current = visible;
  }, [selectedFolderIds, visible]);

  const startCreating = () => {
    button('picker_create_folder');
    if (folders.length >= MAX_FOLDER_COUNT) {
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
      onRequestClose={onCancel}
    >
      <SafeAreaProvider>
        <SafeAreaView edges={['top']} style={styles.pickerContainer}>
          <View style={styles.pickerHeader}>
            <Pressable hitSlop={8} onPress={onCancel}>
              <Text style={styles.dialogCancel}>취소</Text>
            </Pressable>
            <Text style={styles.dialogTitle}>폴더 선택</Text>
            <Pressable hitSlop={8} onPress={() => onSave(selected)}>
              <Text style={styles.dialogConfirm}>저장</Text>
            </Pressable>
          </View>
          <Text numberOfLines={2} style={styles.assignPlaceName}>
            '{placeName}'을(를) 담을 폴더를 선택하세요.
          </Text>
          <FlatList
            data={folders}
            keyExtractor={folder => folder.id}
            ListFooterComponent={
              onCreateFolder ? (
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
              ) : null
            }
            ListEmptyComponent={
              onCreateFolder ? null : (
                <Text style={styles.hint}>
                  지도의 폴더 탭에서 폴더를 먼저 만들어 주세요.
                </Text>
              )
            }
            renderItem={({ item }) => {
              const checked = selected.includes(item.id);
              return (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  onPress={() => toggle(item.id)}
                  style={[styles.row, styles.assignRow]}
                >
                  <View
                    style={[
                      styles.assignCheckbox,
                      checked && styles.assignCheckboxChecked,
                    ]}
                  >
                    {checked ? (
                      <MaterialIcons color="#ffffff" name="check" size={18} />
                    ) : null}
                  </View>
                  <View
                    style={[
                      styles.assignRowDot,
                      { backgroundColor: item.color },
                    ]}
                  />
                  <Text
                    numberOfLines={1}
                    style={[styles.rowName, styles.assignName]}
                  >
                    {item.name}
                  </Text>
                  <Text style={styles.assignCount}>장소 {item.count}개</Text>
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </SafeAreaProvider>
      {onCreateFolder ? (
        <FolderNameDialog
          visible={isCreating}
          title="새 폴더"
          initialColor={getNextFolderColor(folders)}
          existingNames={folders.map(folder => folder.name)}
          confirmLabel="만들기"
          onSubmit={async (name, color) => {
            const folderId = await onCreateFolder(name, color);
            if (!folderId) return;
            setSelected(current => [...current, folderId]);
            setIsCreating(false);
          }}
          onCancel={() => setIsCreating(false)}
        />
      ) : null}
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
  assignCheckboxChecked: {
    borderColor: '#8FA2FF',
    backgroundColor: '#8FA2FF',
  },
  assignRowDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  assignName: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
  },
  assignCount: {
    fontSize: 14,
    color: '#8A8FA8',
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
  rowName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  hint: {
    textAlign: 'center',
    marginTop: 24,
    fontSize: 14,
    color: '#8A8FA8',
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
