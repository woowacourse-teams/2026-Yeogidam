import React from 'react';
import {Image, Pressable, StyleSheet, View} from 'react-native';
import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

type HistoryEmptyStateProps = {
  /** 비회원이면 로그인 안내 문구와 로그인 버튼을 보여 준다. */
  isGuest: boolean;
  onPressLogin: () => void;
};

/** 히스토리에 공유한 콘텐츠가 하나도 없을 때의 안내. */
export function HistoryEmptyState({isGuest, onPressLogin}: HistoryEmptyStateProps) {
  return (
    <View style={styles.emptyBody}>
      <Image
        source={require('../../../assets/illustrations/dami-empty-box-small-cropped.png')}
        style={styles.emptyCharacter}
      />
      <View style={styles.emptyText}>
        <Text variant="title3" style={styles.emptyTitle}>아직 공유된 콘텐츠가 없어요</Text>
        <Text variant="body2" color={colors.text.secondary} style={styles.emptyDescription}>
          {isGuest ? (
            <>로그인하고 공유한 콘텐츠의{'\n'}장소 추출 결과를 확인해보세요.</>
          ) : (
            <>인스타그램 릴스를 공유하고 장소 추출 결과를{'\n'}확인해보세요.</>
          )}
        </Text>
        {isGuest ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="히스토리 로그인"
            onPress={onPressLogin}
            style={({pressed}) => [
              styles.emptyLoginButton,
              pressed && styles.emptyLoginButtonPressed,
            ]}>
            <Text variant="body1Strong">로그인하기</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyBody: { alignItems: 'center', width: '100%' },
  emptyCharacter: {
    width: 250,
    height: 183,
    transform: [{translateX: -16}],
    marginBottom: 24,
  },
  emptyText: { alignItems: 'center', width: '100%' },
  emptyTitle: {
    textAlign: 'center',
  },
  emptyDescription: {
    textAlign: 'center',
    marginTop: 8,
  },
  emptyLoginButton: {
    width: '100%',
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.primary[300],
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  emptyLoginButtonPressed: { opacity: 0.82 },
});
