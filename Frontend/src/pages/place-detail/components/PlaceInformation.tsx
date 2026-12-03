import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';

import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';
import { useScreenAnalytics } from '../../../analytics/uiEvents';
import type { PlaceDetailApiError } from '../usePlaceDetailData';
import { PostState } from './PlacePostGrid';
import { PlaceTabEmptyState } from './PlaceTabEmptyState';

const MENU_PREVIEW_COUNT = 3;

export type PlaceWeeklyHours = {
  day: string;
  hours: string;
  isToday?: boolean;
  isClosed?: boolean;
};

export type PlaceMenuItem = {
  name: string;
  price: string;
};

type PlaceInformationProps = {
  weeklyHours?: PlaceWeeklyHours[];
  menuPriceRange?: string;
  menuItems?: PlaceMenuItem[];
  isLoading?: boolean;
  error?: PlaceDetailApiError | null;
  onRetry?: () => void;
  /** 메뉴를 펼치거나 접은 뒤 호출합니다. 정보 탭 안에서 메뉴 섹션의 y 위치를 넘깁니다. */
  onMenuToggled?: (menuTop: number) => void;
};

export function PlaceInformation({
  weeklyHours = [],
  menuPriceRange,
  menuItems = [],
  isLoading = false,
  error = null,
  onRetry,
  onMenuToggled,
}: PlaceInformationProps) {
  const { button } = useScreenAnalytics();
  const [isMenuExpanded, setIsMenuExpanded] = useState(false);
  // 늘어난 높이가 스크롤 범위에 반영된 뒤에 올려야 끝에서 잘리지 않아, 레이아웃 완료 시점까지 기다립니다.
  const isMenuToggledRef = useRef(false);
  const visibleMenuItems = isMenuExpanded
    ? menuItems
    : menuItems.slice(0, MENU_PREVIEW_COUNT);
  const hasWeeklyHours = weeklyHours.length > 0;
  const hasMenu = menuItems.length > 0;

  if (isLoading) {
    return <PostState message="장소 정보를 불러오는 중이에요." />;
  }

  if (error) {
    return (
      <PostState
        message={error.message}
        onRetry={error.retryable ? onRetry : undefined}
        retryEventName="retry_place_info"
      />
    );
  }

  if (!hasWeeklyHours && !hasMenu) {
    return <PlaceTabEmptyState message="아직 등록된 정보가 없어요" />;
  }

  return (
    <View style={styles.container}>
      {hasWeeklyHours ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text variant="title3">영업시간</Text>
          </View>
          <View style={styles.weeklyHours}>
            {weeklyHours.map(({ day, hours, isToday, isClosed }) => (
              <View key={day} style={styles.dayRow}>
                <Text
                  variant={isToday ? 'body2Strong' : 'body2'}
                  color={isToday ? colors.text.primary : colors.text.secondary}
                >
                  {isToday ? `${day}  오늘` : day}
                </Text>
                <Text
                  variant={isToday ? 'body2Strong' : 'body2'}
                  color={
                    isClosed
                      ? colors.status.danger
                      : isToday
                      ? colors.text.primary
                      : colors.text.secondary
                  }
                  style={styles.hoursText}
                >
                  {hours}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {hasWeeklyHours && hasMenu ? <View style={styles.sectionDivider} /> : null}

      {hasMenu ? (
        <View
          style={styles.section}
          onLayout={event => {
            if (!isMenuToggledRef.current) return;
            isMenuToggledRef.current = false;
            onMenuToggled?.(event.nativeEvent.layout.y);
          }}
        >
          <View style={styles.sectionHeader}>
            <Text variant="title3">메뉴</Text>
          </View>
          {menuPriceRange ? (
            <Text variant="caption1" color={colors.text.tertiary}>
              {menuPriceRange}
            </Text>
          ) : null}
          <View style={styles.menuList}>
            {visibleMenuItems.map((item, index) => (
              <View
                key={`${item.name}-${index}`}
                style={[
                  styles.menuItem,
                  index < visibleMenuItems.length - 1 && styles.menuItemDivider,
                ]}
              >
                <Text>{item.name}</Text>
                <Text variant="body2Strong">{item.price}</Text>
              </View>
            ))}
          </View>
          {menuItems.length > MENU_PREVIEW_COUNT ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isMenuExpanded ? '메뉴 접기' : '메뉴 펼치기'}
              accessibilityState={{ expanded: isMenuExpanded }}
              hitSlop={10}
              onPress={() => {
                button('toggle_menu');
                isMenuToggledRef.current = true;
                setIsMenuExpanded(expanded => !expanded);
              }}
              style={({ pressed }) => [
                styles.moreButton,
                pressed && styles.pressed,
              ]}
            >
              <MaterialIcons
                color={colors.text.primary}
                name={isMenuExpanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
                size={24}
              />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.bg.screen,
  },
  section: {
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 20,
    gap: 8,
  },
  sectionHeader: {
    paddingBottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  weeklyHours: {
    paddingTop: 8,
    gap: 12,
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hoursText: {
    textAlign: 'right',
  },
  sectionDivider: {
    height: 8,
    backgroundColor: colors.bg.highlight,
  },
  menuList: {
    paddingTop: 4,
  },
  menuItem: {
    paddingVertical: 12,
    gap: 2,
  },
  menuItemDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border.default,
  },
  moreButton: {
    alignSelf: 'center',
  },
  pressed: {
    opacity: 0.55,
  },
});
