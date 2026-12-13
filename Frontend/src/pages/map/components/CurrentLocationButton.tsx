import React from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import {
  CATEGORY_CHIPS_HEIGHT,
  CATEGORY_CHIPS_TOP_GAP,
} from '../../../components/CategoryFilterChips';
import {
  SEARCH_BAR_HEIGHT,
  SEARCH_BAR_TOP_GAP,
} from '../../../components/SearchBar';
import { COLLAPSED_SHEET_HEIGHT, LIST_TOP_GAP } from './MapSheetStackSection';

type CurrentLocationButtonProps = {
  // 시트 위쪽 위치입니다. 버튼이 시트를 따라 움직이고, 이 값으로 흐려집니다.
  translateY: Animated.Value | number;
  // 시트가 접혔을 때 버튼이 놓일 바닥 위치입니다.
  bottom: number;
  topInset: number;
  // 시트를 끝까지 펼치면 버튼을 누를 수 없습니다.
  disabled: boolean;
  onPress: () => void;
};

export function CurrentLocationButton({
  translateY,
  bottom,
  topInset,
  disabled,
  onPress,
}: CurrentLocationButtonProps) {
  // 목록·상세 시트는 카테고리 칩 아래에서 멈추므로, 현재 위치 버튼도 그 위치에서
  // 사라지도록 페이드 시작점을 맞춥니다.
  const fadeStart =
    topInset +
    SEARCH_BAR_TOP_GAP +
    SEARCH_BAR_HEIGHT +
    CATEGORY_CHIPS_TOP_GAP +
    CATEGORY_CHIPS_HEIGHT +
    LIST_TOP_GAP;
  const opacity =
    typeof translateY === 'number'
      ? Math.min(
          1,
          Math.max(0, (translateY - fadeStart) / COLLAPSED_SHEET_HEIGHT),
        )
      : translateY.interpolate({
          inputRange: [fadeStart, fadeStart + COLLAPSED_SHEET_HEIGHT],
          outputRange: [0, 1],
          extrapolate: 'clamp',
        });
  return (
    <Animated.View
      pointerEvents={disabled ? 'none' : 'auto'}
      style={[
        styles.container,
        { bottom, opacity, transform: [{ translateY }] },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="내 위치로 이동"
        hitSlop={8}
        onPress={onPress}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <View style={styles.icon}>
          <View style={styles.verticalLine} />
          <View style={styles.horizontalLine} />
          <View style={styles.ring}>
            <View style={styles.dot} />
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    right: 18,
    width: 44,
    height: 44,
    zIndex: 10,
    elevation: 10,
  },
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 8,
    elevation: 10,
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.96 }],
  },
  icon: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verticalLine: {
    position: 'absolute',
    width: 2,
    height: 24,
    borderRadius: 1,
    backgroundColor: '#202124',
  },
  horizontalLine: {
    position: 'absolute',
    width: 24,
    height: 2,
    borderRadius: 1,
    backgroundColor: '#202124',
  },
  ring: {
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#202124',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#202124',
  },
});
