import React from 'react';
import {Image, Pressable, StyleSheet, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {MaterialIcons} from '@react-native-vector-icons/material-icons/static';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

type ReelTopBarProps = {
  onPressBack: () => void;
  /** 없으면 원본 버튼을 그리지 않습니다. */
  onPressOriginal?: () => void;
};

/** 이미지 위에 떠 있는 이전 버튼과 원본 게시물 버튼입니다. */
export function ReelTopBar({onPressBack, onPressOriginal}: ReelTopBarProps) {
  const {top: topInset} = useSafeAreaInsets();

  return (
    <View
      // 버튼 사이 빈 곳의 터치는 뒤에 그려진 펼친 캡션으로 넘깁니다. 여기서부터 아래로 끌어도 캡션이 닫힙니다.
      pointerEvents="box-none"
      style={[styles.topBar, {top: topInset + 4}]}>
      <Pressable
        accessibilityLabel="이전 화면으로 돌아가기"
        accessibilityRole="button"
        onPress={onPressBack}
        style={styles.backButton}>
        <MaterialIcons color={colors.text.primary} name="chevron-left" size={28} />
      </Pressable>
      <View style={styles.topBarActions}>
        {onPressOriginal ? (
          <Pressable
            accessibilityLabel="원본 게시물 보기"
            accessibilityRole="button"
            onPress={onPressOriginal}
            style={styles.originalButton}>
            <Image
              source={require('../../../assets/icons/instagram-logo.png')}
              style={styles.originalIcon}
            />
            <Text variant="label">원본</Text>
            <MaterialIcons color={colors.text.primary} name="north-east" size={13} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.screen,
  },
  originalButton: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: colors.bg.screen,
  },
  originalIcon: {
    width: 16,
    height: 16,
    borderRadius: 4,
  },
});
