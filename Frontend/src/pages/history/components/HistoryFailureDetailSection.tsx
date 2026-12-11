import React, {useEffect, useRef, useState} from 'react';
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
import {getHistoryReelDetail} from '../../../entities/content/history-api';
import type {HistoryReel, HistoryReelDetail} from '../../../entities/content/types';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {thumbnail} from '../historyReel';
import {HistoryFailureActionsSection} from './HistoryFailureActionsSection';
import {HistoryHeader} from './HistoryHeader';

function getFailureCode(reason: string | null) {
  return reason?.split(' | ', 1)[0]?.trim() || null;
}

function getHistoryFailureMessage(reason: string | null) {
  switch (getFailureCode(reason)) {
    case 'CLIENT000_001':
      return '인터넷 연결이 불안정해요.';
    case 'CLIENT000_002':
      return '응답이 늦어져 분석하지 못했어요.';
    case 'AUTH401_001':
      return '로그인이 필요해요.';
    case 'AUTH401_002':
      return '로그인이 만료됐어요.';
    case 'AUTH403_001':
      return '분석할 권한이 없어요.';
    case 'IG_CAPTION_NOT_FOUND':
      return '릴스 내용을 읽지 못했어요.';
    case 'GEMINI_PLACE_NOT_FOUND':
      return '캡션에서 장소를 찾지 못했어요.';
    case 'KAKAO_PLACE_NOT_FOUND':
      return '지도에서 일치하는 장소를 찾지 못했어요.';
    case 'PLACE_NOT_FOUND':
      return '장소를 찾지 못했어요.';
    // Spring 서버 ExtractionFailureReason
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
    case 'DATA500_001':
    case 'COMMON500_001':
      return '서버에서 분석을 처리하지 못했어요.';
    default:
      return '장소 분석에 실패했어요. 잠시 후 다시 시도해주세요.';
  }
}

function useHistoryReelDetail(
  reel: HistoryReel,
  guestDetail?: HistoryReelDetail | null,
) {
  const [detail, setDetail] = useState<HistoryReelDetail | null>(guestDetail ?? null);
  const [loading, setLoading] = useState(guestDetail === undefined);
  const [error, setError] = useState(false);
  // 폴링이 같은 항목을 새 객체로 바꿔도 다시 조회하지 않도록 ID가 바뀔 때만 읽는다.
  const reelRef = useRef(reel);
  reelRef.current = reel;

  useEffect(() => {
    if (guestDetail !== undefined) {
      setDetail(guestDetail);
      setLoading(false);
      setError(false);
      return;
    }
    setLoading(true);
    setError(false);
    getHistoryReelDetail(reelRef.current)
      .then(setDetail)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [guestDetail, reel.id]);

  return { detail, loading, error };
}

/** 히스토리 실패 상세. 실패 이유와 원본 릴스 링크를 보여 주고, 아래 버튼 영역에서 다시 시도·제보를 받는다. */
export function HistoryFailureDetailSection({
  onBack,
  backLabel = '히스토리 목록으로 돌아가기',
  reel,
  onRetry,
  guestDetail,
  onRequireLogin,
  onReported,
}: {
  onBack: () => void;
  backLabel?: string;
  reel: HistoryReel;
  onRetry: () => Promise<void>;
  guestDetail?: HistoryReelDetail | null;
  onRequireLogin?: () => void;
  onReported?: (reelId: string) => void;
}) {
  const posthog = usePostHog();
  const {button, modal} = useScreenAnalytics('history_detail_failure');
  const {bottom: bottomInset} = useSafeAreaInsets();
  const detailBottomPadding =
    BOTTOM_NAVIGATION_BAR_HEIGHT +
    getBottomNavigationBarOffset(bottomInset) +
    (Platform.OS === 'android' ? 48 : 24);
  const [containerHeight, setContainerHeight] = useState(0);
  const availableBodyHeight = Math.max(
    0,
    containerHeight - 84 - detailBottomPadding,
  );
  const compactScale =
    containerHeight === 0
      ? 1
      : Math.max(0.5, Math.min(1, (availableBodyHeight - 187) / 337));
  useEffect(() => {
    trackHistoryContentDetailViewed(posthog, reel.id, 'failed');
  }, [posthog, reel.id]);
  const { detail } = useHistoryReelDetail(reel, guestDetail);
  const displayReel = detail ?? reel;
  const originalUrl = displayReel.instagram_url;

  return (
    <View
      onLayout={event => setContainerHeight(event.nativeEvent.layout.height)}
      style={styles.container}
    >
      <HistoryHeader
        backLabel={backLabel}
        onPressBack={() => {
          button('back');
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
            source={{ uri: displayReel.instagram_thumbnail_url ?? thumbnail }}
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
            style={[styles.detailTitle, {marginTop: 24 * compactScale}]}
          >
            장소 분석에 실패했어요ㅠ
          </Text>
          <Text
            variant="body2"
            color={colors.text.secondary}
            style={[styles.failureDescription, {marginTop: 6 * compactScale}]}
          >
            {getHistoryFailureMessage(displayReel.failure_reason)}
          </Text>
        </View>
        <Pressable
          disabled={!originalUrl}
          onPress={() => {
            if (originalUrl) {
              button('open_original');
              Linking.openURL(originalUrl).catch(() => undefined);
            }
          }}
          style={[
            styles.originalButton,
            styles.failureOriginalButton,
            !originalUrl && styles.disabledButton,
          ]}
        >
          <InstagramIcon width={28} height={27} />
          <Text variant="body1Strong" style={styles.originalText}>원본 릴스로 이동</Text>
          <Text variant="title1">›</Text>
        </Pressable>
        <HistoryFailureActionsSection
          reel={reel}
          isGuest={guestDetail !== undefined}
          canRetry={Boolean(originalUrl)}
          compactScale={compactScale}
          onRetry={onRetry}
          onRequireLogin={onRequireLogin}
          onReported={onReported}
          trackButton={button}
          trackModal={modal}
        />
      </View>
      <View style={styles.homeIndicator} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.screen },
  detailThumbnail: {
    width: 180,
    height: 226,
    borderRadius: 12,
  },
  detailTitle: {
    marginTop: 24,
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
  failureOriginalButton: { marginTop: 49 },
  failureDescription: {
    textAlign: 'center',
    marginTop: 6,
  },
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
