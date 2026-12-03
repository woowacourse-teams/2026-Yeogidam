import React from 'react';
import {Pressable, StyleSheet} from 'react-native';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

type SettingListProps = {
  items: {
    label: string;
    onPress?: () => void;
  }[];
};

export function SettingList({items}: SettingListProps) {
  return (
    <>
      {items.map(item => (
        <Pressable
          key={item.label}
          accessibilityRole={item.onPress ? 'button' : undefined}
          disabled={!item.onPress}
          onPress={item.onPress}
          style={({pressed}) => [
            styles.row,
            item.onPress && pressed && styles.rowPressed,
          ]}>
          <Text>{item.label}</Text>
          <Text variant="title2" color={colors.text.placeholder}>
            ›
          </Text>
        </Pressable>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    height: 58,
    marginHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.default,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowPressed: {
    backgroundColor: colors.bg.highlight,
  },
});
