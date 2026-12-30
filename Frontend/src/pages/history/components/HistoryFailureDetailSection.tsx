import React, {useEffect, useState} from 'react';
import {Image, Linking, Platform, Pressable, StyleSheet, View} from 'react-native';
import {usePostHog} from 'posthog-react-native';
import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

import {useScreenAnalytics} from '../../../analytics/uiEvents';
import {trackHistoryContentDetailViewed} from '../../../analytics/placeExtractionEvents';
import InstagramIcon from '../../../assets/icons/social/instagram-color.svg';
import {
  BOTTOM_NAVIGATION_BAR_HEIGHT,
  getBottomNavigationBarOffset,
} from '../../../components/BottomNavigationBar';
import type {HistoryReel} from '../../../entities/content/types';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {getFailureDetailScale, thumbnail} from '../historyReel';
import {HistoryFailureActionsSection} from './HistoryFailureActionsSection';
import {HistoryHeader} from './HistoryHeader';

/** 서버가 저장하는 실패 이유(ExtractionFailureReason)마다 보여 줄 문구. */
function getHistoryFailureMessage(reason: string | null) {
  switch (reason) {
    case 'CONTENT_UNAVAILABLE':
      return '원본 릴스를 불러오지 못했어요.';
    case 'PLACE_NOT_EXTRACTED':
      return '릴스에서 장소 정보를 찾지 못했어요.';
    case 'PLACE_NOT_MATCHED':
      return '지도에서 장소를 찾지 못했어요.';
    case 'PROCESSING_FAILED':
      return '장소 정보를 처리하지 못했어요.';
    case 'UNEXPECTED':
      return '알 수 없는 문제가 발생했어요.';
    default:
      return '장소 분석에 실패했어요. 잠시 후 다시 시도해주세요.';
  }
}

/** 히스토리 실패 상세. 실패 이유와 원본 릴스 링크를 보여 주고, 아래 버튼 영역에서 다시 시도·제보를 받는다. */
export function HistoryFailureDetailSection({
  onBack,
  backLabel = '히스토리 목록으로 돌아가기',
  reel,
  onRetry,
  onReported,
}: {
  onBack: () => void;
  backLabel?: string;
  reel: HistoryReel;
  onRetry: () => Promise<void>;
  onReported: (reelId: string) => void;
}) {
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('history_detail_failure');
  const {bottom: bottomInset} = useSafeAreaInsets();
  const detailBottomPadding =
    BOTTOM_NAVIGATION_BAR_HEIGHT +
    getBottomNavigationBarOffset(bottomInset) +
    (Platform.OS === 'android' ? 48 : 24);
  const [containerHeight, setContainerHeight] = useState(0);
  const compactScale = getFailureDetailScale(containerHeight, detailBottomPadding);
  useEffect(() => {
    trackHistoryContentDetailViewed(posthog, reel.id, 'failed');
  }, [posthog, reel.id]);
  const originalUrl = reel.instagram_url;

  return (
    <View
      onLayout={event => setContainerHeight(event.nativeEvent.layout.height)}
      style={styles.container}
    >
      <HistoryHeader
        backLabel={backLabel}
        onPressBack={() => {
          analytics.button('back');
          onBack();
        }}
      />
      <View
        style={[
          styles.failureContent,
          {paddingBottom: detailBottomPadding},
        ]}
      >
        <View style={[styles.failureHero, {marginTop: 44 * compactScale}]}>
          <Image
            source={{ uri: reel.instagram_thumbnail_url ?? thumbnail }}
            resizeMode="cover"
            style={[
              styles.detailThumbnail,
              {
                width: 180 * compactScale,
                height: 226 * compactScale,
              },
            ]}
          />
          <Text
            variant="title3"
            style={{marginTop: 24 * compactScale}}
          >
            장소 분석에 실패했어요ㅠ
          </Text>
          <Text
            variant="body2"
            color={colors.text.secondary}
            style={[styles.failureDescription, {marginTop: 6 * compactScale}]}
          >
            {getHistoryFailureMessage(reel.failure_reason)}
          </Text>
        </View>
        <Pressable
          disabled={!originalUrl}
          onPress={() => {
            if (originalUrl) {
              analytics.button('open_original');
              Linking.openURL(originalUrl).catch(() => undefined);
            }
          }}
          style={[
            styles.originalButton,
            !originalUrl && styles.disabledButton,
          ]}
        >
          <InstagramIcon width={28} height={27} />
          <Text variant="body1Strong" style={styles.originalText}>원본 릴스로 이동</Text>
          <Text variant="title1">›</Text>
        </Pressable>
        <HistoryFailureActionsSection
          reel={reel}
          compactScale={compactScale}
          onRetry={onRetry}
          onReported={onReported}
        />
      </View>
      <View style={styles.homeIndicator} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.screen },
  detailThumbnail: {
    borderRadius: 12,
  },
  originalButton: {
    height: 61,
    marginHorizontal: 22,
    marginTop: 49,
    borderWidth: 1,
    borderColor: colors.border.default,
    borderRadius: 20,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 50,
  },
  originalText: {
    flex: 1,
    textAlign: 'center',
  },
  failureContent: { flex: 1 },
  failureHero: { alignItems: 'center' },
  failureDescription: { textAlign: 'center' },
  disabledButton: { opacity: 0.45 },
  homeIndicator: {
    position: 'absolute',
    bottom: 8,
    alignSelf: 'center',
    width: 139,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.text.primary,
    opacity: 0.2,
  },
});
