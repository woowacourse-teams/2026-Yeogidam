import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {MaterialIcons} from '@react-native-vector-icons/material-icons/static';
import Svg, {Path} from 'react-native-svg';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

function OpenBookIcon() {
  return (
    <Svg width={26} height={24} viewBox="0 0 28 26" fill="none">
      <Path
        d="M14 6.2C10.5 3.6 6.1 3.3 2.8 5.2v16.2c3.5-1.8 7.7-1.5 11.2 1.1m0-16.3C17.5 3.6 21.9 3.3 25.2 5.2v16.2c-3.5-1.8-7.7-1.5-11.2 1.1m0-16.3v16.3"
        stroke={colors.primary[600]}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

type SavedPlacesGuideNoticeProps = {
  /** 주면 이 높이에 겹쳐 띄우고, 없으면 놓인 자리에 그대로 그립니다. */
  topOffset?: number;
  onOpenGuide: () => void;
  style?: StyleProp<ViewStyle>;
};

export function SavedPlacesGuideNotice({
  topOffset,
  onOpenGuide,
  style,
}: SavedPlacesGuideNoticeProps) {
  return (
    <View
      testID="saved-places-guide-overlay"
      pointerEvents="box-none"
      style={[
        topOffset === undefined ? styles.inline : styles.overlay,
        topOffset === undefined ? null : {top: topOffset},
        style,
      ]}>
      <Pressable
        testID="saved-places-guide-card"
        accessibilityRole="button"
        accessibilityLabel="저장 방법 알아보기"
        onPress={onOpenGuide}
        style={({pressed}) => [styles.card, pressed && styles.pressed]}>
        <View style={styles.content}>
          <OpenBookIcon />
          <Text numberOfLines={1} variant="label" style={styles.label}>
            저장 방법 알아보기
          </Text>
        </View>
        <MaterialIcons
          color={colors.text.tertiary}
          name="chevron-right"
          size={22}
          style={styles.chevron}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  inline: {
    alignSelf: 'stretch',
  },
  overlay: {
    position: 'absolute',
    left: 24,
    right: 24,
    zIndex: 7,
    elevation: 7,
  },
  card: {
    height: 48,
    borderWidth: 1,
    borderColor: colors.border.default,
    borderRadius: 14,
    backgroundColor: colors.bg.screen,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.text.primary,
    shadowOpacity: 0.035,
    shadowOffset: {width: 0, height: 2},
    shadowRadius: 5,
    elevation: 1,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    maxWidth: '100%',
    paddingHorizontal: 38,
  },
  label: {
    flexShrink: 1,
  },
  chevron: {
    position: 'absolute',
    right: 12,
  },
  pressed: {opacity: 0.65},
});
