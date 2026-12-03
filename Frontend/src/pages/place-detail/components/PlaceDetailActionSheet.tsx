import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {MaterialIcons} from '@react-native-vector-icons/material-icons/static';
import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import {AppModal} from '../../../components/AppModal';
import type {SavedPlacesApiError} from '../../../entities/info/types';

type PlaceDetailActionSheetProps = {
  visible: boolean;
  onClose: () => void;
  onDelete: () => void;
  /** 지정하면 삭제 위에 폴더 담기/수정 버튼을 보여줍니다. */
  onEditFolders?: () => void;
  editFoldersLabel?: string;
  isDeleting?: boolean;
  deleteError?: SavedPlacesApiError | null;
};

export function PlaceDetailActionSheet({
  visible,
  onClose,
  onDelete,
  onEditFolders,
  editFoldersLabel = '폴더에 담기',
  isDeleting = false,
  deleteError = null,
}: PlaceDetailActionSheetProps) {
  return (
    <AppModal
      animationType="none"
      transparent
      visible={visible}
      onRequestClose={onClose}>
      <Pressable onPress={onClose} style={styles.backdrop}>
        <Pressable
          onPress={event => event.stopPropagation()}
          style={styles.sheet}>
          <View style={styles.handle} />
          {onEditFolders ? (
            <Pressable
              accessibilityLabel={editFoldersLabel}
              accessibilityRole="button"
              onPress={onEditFolders}
              style={({pressed}) => [
                styles.deleteButton,
                pressed && styles.deleteButtonPressed,
              ]}>
              <MaterialIcons color={colors.text.primary} name="folder-open" size={21} />
              <Text variant="body1Strong">{editFoldersLabel}</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityLabel="장소 북마크 해제하기"
            accessibilityRole="button"
            disabled={isDeleting}
            onPress={onDelete}
            style={({pressed}) => [
              styles.deleteButton,
              isDeleting && styles.deleteButtonDisabled,
              pressed && styles.deleteButtonPressed,
            ]}>
            <MaterialIcons color={colors.primary[600]} name="bookmark" size={21} />
            <Text variant="body1Strong">
              {isDeleting ? '해제 중...' : '북마크 해제'}
            </Text>
          </Pressable>
          {deleteError ? (
            <View style={styles.errorArea}>
              <Text
                variant="body2"
                color={colors.status.danger}
                style={styles.errorText}>
                {deleteError.message}
              </Text>
              {deleteError.retryable ? (
                <Pressable onPress={onDelete}>
                  <Text variant="label">재시도</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.overlay.dim,
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.bg.screen,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 34,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border.strong,
  },
  deleteButton: {
    height: 54,
    marginTop: 20,
    borderRadius: 16,
    // 보조 버튼: 흰 바탕 + primary 300 테두리
    borderWidth: 1,
    borderColor: colors.primary[300],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 8,
    backgroundColor: colors.bg.screen,
    paddingHorizontal: 18,
  },
  deleteButtonPressed: {
    opacity: 0.72,
  },
  deleteButtonDisabled: {
    opacity: 0.5,
  },
  errorArea: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  errorText: {
    flex: 1,
  },
});
