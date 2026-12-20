import React, {useState} from 'react';
import {Image, Pressable, StyleSheet, View} from 'react-native';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import {SavedPlacesGuideNotice} from './SavedPlacesGuideNotice';

type SavedPlacesEmptyStateProps = {
  onLogin?: () => void;
  onOpenGuide?: () => void;
};

/**
 * 비회원의 빈 보관함입니다. 로그인하고 담아 보라고 안내합니다.
 * 회원은 비어 있어도 검색 헤더, 최근 공유 줄, 토글이 있는 보관함 모양에 탭별 빈 안내를 봅니다.
 */
export function SavedPlacesEmptyState({
  onLogin,
  onOpenGuide,
}: SavedPlacesEmptyStateProps) {
  const [guideTopOffset, setGuideTopOffset] = useState<number | null>(null);

  const positionGuideAfter = (
    event: {nativeEvent: {layout: {y: number; height: number}}},
    gap: number,
  ) => {
    setGuideTopOffset(event.nativeEvent.layout.y + event.nativeEvent.layout.height + gap);
  };

  return (
    <View style={styles.content}>
      <Image
        source={require('../../../assets/illustrations/dami-empty-box-small-cropped.png')}
        style={styles.image}
      />
      <Text variant="title3">아직 저장된 장소가 없어요</Text>
      <Text
        testID="saved-places-empty-description"
        variant="body2"
        color={colors.text.secondary}
        style={styles.description}>
        로그인하고 마음에 드는 장소를{'\n'}
        나만의 보관함에 담아보세요.
      </Text>
      <Pressable
        accessibilityLabel="보관함 로그인"
        accessibilityRole="button"
        onPress={onLogin}
        onLayout={event => positionGuideAfter(event, 12)}
        style={({pressed}) => [
          styles.loginButton,
          pressed && styles.loginButtonPressed,
        ]}>
        <Text variant="body1Strong">
          로그인하기
        </Text>
      </Pressable>
      {guideTopOffset !== null && onOpenGuide ? (
        <SavedPlacesGuideNotice
          topOffset={guideTopOffset}
          onOpenGuide={onOpenGuide}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 72,
    paddingHorizontal: 24,
    position: 'relative',
    transform: [{translateY: -20}],
  },
  image: {
    width: 250,
    height: 183,
    transform: [{translateX: -16}],
    marginBottom: 24,
  },
  description: {
    textAlign: 'center',
    marginTop: 8,
  },
  loginButton: {
    width: '100%',
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.primary[300],
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  loginButtonPressed: {
    opacity: 0.82,
  },
});
