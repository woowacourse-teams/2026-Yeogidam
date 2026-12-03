import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@design-system/Text';
import { colors, fontWeight } from '@design-system/tokens';

export const DEFAULT_PLACE_TABS = ['게시물', '정보', '블로그'] as const;

export type PlaceTab = (typeof DEFAULT_PLACE_TABS)[number];

/** 게시물 상세에서 연 장소 상세용 순서입니다. 게시물 ↔ 장소를 끝없이 오가지 않도록 게시물 탭을 맨 뒤로 둡니다. */
export const POSTS_LAST_PLACE_TABS: readonly PlaceTab[] = ['블로그', '정보', '게시물'];

type PlaceTabsProps = {
  activeTab: PlaceTab;
  onTabPress: (tab: PlaceTab) => void;
  tabs?: readonly PlaceTab[];
};

export function PlaceTabs({
  activeTab,
  onTabPress,
  tabs = DEFAULT_PLACE_TABS,
}: PlaceTabsProps) {
  const indicatorPosition = useRef(new Animated.Value(0)).current;
  const [tabWidth, setTabWidth] = useState(0);

  useEffect(() => {
    Animated.timing(indicatorPosition, {
      toValue: tabs.indexOf(activeTab),
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [activeTab, indicatorPosition, tabs]);

  return (
    <View
      accessibilityRole="tablist"
      style={styles.container}
      onLayout={event => {
        const { width } = event.nativeEvent.layout;

        setTabWidth(width / tabs.length);
      }}
    >
      {tabs.map(tab => (
        <Pressable
          key={tab}
          style={styles.tabItem}
          onPress={() => onTabPress(tab)}
          // 두 번 탭을 화면 위치의 터치로 바꾸지 않고 바로 처리합니다.
          onAccessibilityTap={() => onTabPress(tab)}
          // "게시물 탭, 선택됨" / "정보 탭" 순서로 읽습니다. iOS의 선택 상태(selected)는 "선택됨"을 이름보다
          // 먼저 읽어서, 선택 여부는 값(value)으로 전달합니다.
          accessibilityLabel={`${tab} 탭`}
          accessibilityValue={tab === activeTab ? { text: '선택됨' } : undefined}
        >
          <Text
            variant="label"
            color={
              tab === activeTab ? colors.text.primary : colors.text.tertiary
            }
            style={tab === activeTab && styles.activeTab}
          >
            {tab}
          </Text>
        </Pressable>
      ))}
      {tabWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activeIndicator,
            {
              width: tabWidth,
              transform: [
                {
                  translateX: indicatorPosition.interpolate({
                    inputRange: tabs.map((_, index) => index),
                    outputRange: tabs.map((_, index) => index * tabWidth),
                  }),
                },
              ],
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 56,
    backgroundColor: colors.bg.screen,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderBottomWidth: 1,
    borderBottomColor: colors.border.default,
    zIndex: 1,
  },
  tabItem: {
    height: '100%',
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  // 선택된 탭만 굵게 보여 줍니다.
  activeTab: {
    fontWeight: fontWeight.bold,
  },
  activeIndicator: {
    position: 'absolute',
    left: 0,
    bottom: -1,
    height: 2,
    backgroundColor: colors.text.primary,
  },
});
