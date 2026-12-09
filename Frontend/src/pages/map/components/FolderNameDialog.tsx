import React, { useEffect, useState } from 'react';
import {
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';

import { AppModal } from '../../../components/AppModal';
import { useScreenAnalytics } from '../../../analytics/uiEvents';
import {
  FOLDER_COLORS,
  getFolderColorName,
} from '../../../entities/folder/color';
import { MAX_FOLDER_NAME_LENGTH } from '../../../lib/usePlaceFolders';

export function FolderNameDialog({
  visible,
  title,
  initialName = '',
  initialColor = FOLDER_COLORS[0],
  existingNames = [],
  confirmLabel,
  onSubmit,
  onCancel,
}: {
  visible: boolean;
  title: string;
  initialName?: string;
  initialColor?: string;
  // 이름이 겹치면 안 되는 다른 폴더들의 이름입니다.
  existingNames?: string[];
  confirmLabel: string;
  onSubmit: (name: string, color: string) => void;
  onCancel: () => void;
}) {
  const { button, modal } = useScreenAnalytics('folder_panel');
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(initialColor);
  useEffect(() => {
    if (visible) modal('folder_name_dialog');
  }, [modal, visible]);
  useEffect(() => {
    if (visible) {
      setName(initialName);
      setColor(initialColor);
    }
  }, [initialColor, initialName, visible]);
  const trimmedName = name.trim();
  // 저장 직후 닫히는 동안에는 방금 저장한 이름이 목록에 들어와 중복으로 보이므로 검사하지 않습니다.
  const isDuplicate =
    visible &&
    existingNames.some(existingName => existingName.trim() === trimmedName);
  const canSubmit = trimmedName.length > 0 && !isDuplicate;

  const handleBackdropPress = () => {
    if (Keyboard.isVisible()) {
      Keyboard.dismiss();
      return;
    }
    onCancel();
  };

  return (
    <AppModal
      avoidKeyboard
      backdropColor="rgba(0,0,0,0.4)"
      transparent
      animationType="fade"
      visible={visible}
      onRequestClose={onCancel}
    >
      <View style={styles.backdrop}>
        <Pressable
          accessible={false}
          onPress={handleBackdropPress}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.dialog}>
          <Text style={styles.dialogTitle}>{title}</Text>
          <View style={styles.inputField}>
            <TextInput
              // VoiceOver의 두 손가락 문지르기(Z) 제스처로 키보드를 내립니다. 빈 곳 탭은 스크린 리더에서 쓸 수 없어요.
              onAccessibilityEscape={Keyboard.dismiss}
              autoFocus
              maxLength={MAX_FOLDER_NAME_LENGTH}
              onChangeText={setName}
              onSubmitEditing={() => canSubmit && onSubmit(name, color)}
              placeholder="폴더 이름"
              placeholderTextColor="#A0A5BD"
              returnKeyType="done"
              style={[styles.input, isDuplicate && styles.inputError]}
              value={name}
            />
            {isDuplicate ? (
              <Text
                accessibilityLiveRegion="polite"
                style={styles.inputErrorText}
              >
                이미 같은 이름의 폴더가 있어요.
              </Text>
            ) : null}
          </View>
          <View accessibilityRole="radiogroup" style={styles.colorRow}>
            {FOLDER_COLORS.map(candidate => {
              const selected = candidate === color;
              return (
                <Pressable
                  key={candidate}
                  accessibilityRole="radio"
                  // 색상 코드 대신 색 이름을 읽고, '선택됨'은 이름 뒤에 읽도록 checked로 전달합니다.
                  accessibilityLabel={`폴더 색상 ${getFolderColorName(
                    candidate,
                  )}`}
                  accessibilityState={{ checked: selected || undefined }}
                  hitSlop={4}
                  onPress={() => {
                    button('select_color');
                    setColor(candidate);
                  }}
                  style={[
                    styles.colorSwatch,
                    { backgroundColor: candidate },
                    selected && styles.colorSwatchSelected,
                  ]}
                >
                  {selected ? (
                    <MaterialIcons color="#ffffff" name="check" size={16} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          <View style={styles.dialogActions}>
            <Pressable
              onPress={() => {
                button('name_dialog_cancel');
                onCancel();
              }}
              style={styles.dialogButton}
            >
              <Text style={styles.dialogCancel}>취소</Text>
            </Pressable>
            <Pressable
              disabled={!canSubmit}
              onPress={() => {
                button('name_dialog_submit');
                onSubmit(name, color);
              }}
              style={styles.dialogButton}
            >
              <Text
                style={[styles.dialogConfirm, !canSubmit && styles.disabled]}
              >
                {confirmLabel}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  dialog: {
    width: '100%',
    borderRadius: 20,
    backgroundColor: '#ffffff',
    padding: 20,
    gap: 16,
  },
  dialogTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  inputField: {
    gap: 6,
  },
  input: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: 14,
    backgroundColor: '#F4F5FB',
    fontSize: 16,
    color: '#1a1a2e',
  },
  inputError: {
    borderColor: '#E5484D',
  },
  inputErrorText: {
    paddingHorizontal: 4,
    fontSize: 13,
    color: '#E5484D',
  },
  colorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  colorSwatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchSelected: {
    borderWidth: 2,
    borderColor: '#1a1a2e33',
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  dialogButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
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
  disabled: {
    opacity: 0.4,
  },
});
