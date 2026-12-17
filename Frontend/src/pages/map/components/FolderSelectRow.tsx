import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';

// 폴더 선택 시트의 한 줄입니다. 누르면 체크를 켜고 끕니다.
export function FolderSelectRow({
  name,
  color,
  count,
  checked,
  onPress,
}: {
  name: string;
  color: string;
  count: number;
  checked: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={[styles.row, styles.assignRow]}
    >
      <View
        style={[styles.assignCheckbox, checked && styles.assignCheckboxChecked]}
      >
        {checked ? (
          <MaterialIcons color="#ffffff" name="check" size={18} />
        ) : null}
      </View>
      <View style={[styles.assignRowDot, { backgroundColor: color }]} />
      <Text numberOfLines={1} style={[styles.rowName, styles.assignName]}>
        {name}
      </Text>
      <Text style={styles.assignCount}>장소 {count}개</Text>
    </Pressable>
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
  rowName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a2e',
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
});
