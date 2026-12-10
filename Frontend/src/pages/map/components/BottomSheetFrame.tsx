import React from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderHandlers,
} from 'react-native';
import { colors } from '@design-system/tokens';

/** 손잡이 영역 높이입니다. 접힌 시트에서는 이 높이만큼 손잡이가 보입니다. */
export const COLLAPSED_HANDLE_HEIGHT = 44;

type BottomSheetFrameProps = {
  height: number;
  /** 화면 아래에서 시트 바닥까지 띄울 거리입니다. 목록은 하단 탭 높이, 상세는 0입니다. */
  bottom: number;
  translateY: Animated.Value | number;
  /** 손잡이를 끌 때 쓰는 제스처입니다. 끌기 상태는 시트를 쓰는 쪽이 갖습니다. */
  handlePanHandlers: GestureResponderHandlers;
  onPressHandle: () => void;
  children: React.ReactNode;
};

// 지도 시트의 둥근 카드와 손잡이를 그립니다. 높이·위치·끌기는 받아서 그리기만 합니다.
export function BottomSheetFrame({
  height,
  bottom,
  translateY,
  handlePanHandlers,
  onPressHandle,
  children,
}: BottomSheetFrameProps) {
  return (
    <Animated.View
      style={[styles.sheet, { height, bottom, transform: [{ translateY }] }]}
    >
      <View {...handlePanHandlers}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="검색 결과 펼치기"
          onPress={onPressHandle}
          style={styles.handleArea}
        >
          <View style={styles.pill} />
        </Pressable>
      </View>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bg.screen,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
    shadowColor: colors.text.primary,
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  pill: {
    alignSelf: 'center',
    width: 97,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.text.primary,
    opacity: 0.15,
    marginBottom: 7,
  },
  handleArea: {
    paddingTop: 14,
    paddingHorizontal: 14,
    paddingBottom: 2,
    minHeight: COLLAPSED_HANDLE_HEIGHT,
  },
});
