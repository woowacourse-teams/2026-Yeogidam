import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {usePostHog} from 'posthog-react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

import {
  trackHistoryContentViewed,
  type HistoryVisibleState,
} from '../../../analytics/placeExtractionEvents';
import {
  BOTTOM_NAVIGATION_BAR_HEIGHT,
  getBottomNavigationBarOffset,
} from '../../../components/BottomNavigationBar';
import type {HistoryReel} from '../../../entities/content/types';
import {subscribeSharedSaveState} from '../../../lib/reel-save-state';
import {hasResolvedHistoryTitle} from '../historyReel';
import {HistoryEmptyState} from './HistoryEmptyState';
import {HistoryHeader} from './HistoryHeader';
import {HistoryItem} from './HistoryItem';

// 앱이 직접 만든 임시 항목(보낸 직후의 manual-·share- 항목)이 서버 목록에 끝내 안 잡히면
// 스켈레톤이 영원히 남지 않도록 이 시간이 지나면 숨깁니다.
const PENDING_SHARE_MAX_AGE_MS = 60_000;

/**
 * 상세를 닫고 목록으로 돌아올 때의 스크롤.
 * 'restore'는 상세를 열기 전 위치로 되돌리고, 'reset'은 저장해 둔 위치를 버리고 되돌리지 않는다.
 * 'reset'은 목록을 맨 위로 옮기지는 않는다(목록은 상세가 열린 동안에도 그려져 있어 스크롤이 그대로다).
 */
export type HistoryScrollOnReturn = 'restore' | 'reset';

function formatHistoryDate(createdAt: string) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return createdAt;
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
}

type HistoryListSectionProps = {
  isActive: boolean;
  /** 실패 상세가 목록 위에 열려 있으면 카드 노출을 세지 않는다. */
  detailOpen: boolean;
  /** 상세가 닫힐 때 원래 자리로 되돌릴지('restore'), 저장한 위치를 버릴지('reset'). */
  scrollOnReturn: HistoryScrollOnReturn;
  reels: HistoryReel[];
  /** 서버가 재시도를 받지 않아 잠시 처리 중으로 보여 줄 공유. */
  silentRetryIds: ReadonlySet<string>;
  loading: boolean;
  error: boolean;
  loadingMore: boolean;
  loadMoreFailed: boolean;
  hasMore: boolean;
  isGuest: boolean;
  onPressBack: () => void;
  /** 카드를 누르면 공유 상태에 따라 Screen이 갈 곳을 정한다. 눌리지 않는 카드는 undefined. */
  getItemPress: (reel: HistoryReel) => (() => void) | undefined;
  onReachBottom: () => void;
  onRetryLoad: () => void;
  onRetryLoadMore: () => void;
  onPressLogin: () => void;
};

/**
 * 히스토리 목록 영역. 스크롤 위치와 복원, 카드 노출 분석, 방금 보낸 공유를 맨 앞에 끼우기,
 * 날짜로 묶어 그리기를 맡는다. 데이터를 불러오는 일과 분석 이벤트는 Screen이 콜백으로 맡는다.
 */
export function HistoryListSection({
  isActive,
  detailOpen,
  scrollOnReturn,
  reels,
  silentRetryIds,
  loading,
  error,
  loadingMore,
  loadMoreFailed,
  hasMore,
  isGuest,
  onPressBack,
  getItemPress,
  onReachBottom,
  onRetryLoad,
  onRetryLoadMore,
  onPressLogin,
}: HistoryListSectionProps) {
  const posthog = usePostHog();
  const {bottom: bottomInset} = useSafeAreaInsets();
  // 하단 네비게이션이 목록 위에 겹쳐 있으므로 마지막 카드가 가려지지 않게 그만큼 띄운다.
  const listBottomPadding =
    BOTTOM_NAVIGATION_BAR_HEIGHT + getBottomNavigationBarOffset(bottomInset) + 40;
  const scrollViewRef = useRef<ScrollView>(null);
  const scrollOffsetRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const groupOffsetsRef = useRef(new Map<string, number>());
  const cardLayoutsRef = useRef(new Map<string, {group: string; y: number; height: number}>());
  const seenCardsRef = useRef(new Set<string>());
  const visibleTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const cardStatesRef = useRef(new Map<string, HistoryVisibleState>());
  const shouldRestoreScrollRef = useRef(false);
  const detailWasOpenRef = useRef(detailOpen);
  // 방금 저장을 요청해 아직 서버 목록에 없는 공유. 요청 직후부터 처리 중 스켈레톤으로 보여 줍니다.
  const [pendingShare, setPendingShare] = useState<HistoryReel | null>(null);

  useEffect(() => {
    if (isGuest) {
      setPendingShare(null);
      return undefined;
    }
    // 보관함에서 링크를 저장하거나 공유 확장으로 보낸 요청이 진행 중이면 목록 맨 앞에 끼워 넣습니다.
    return subscribeSharedSaveState(state => {
      const isTemporaryId =
        state?.reel.id.startsWith('manual-') ||
        state?.reel.id.startsWith('share-');
      const createdAt = state ? Date.parse(state.reel.created_at) : NaN;
      const isStale =
        isTemporaryId &&
        Number.isFinite(createdAt) &&
        Date.now() - createdAt > PENDING_SHARE_MAX_AGE_MS;
      if (
        !state ||
        isStale ||
        (state.status !== 'PENDING' && state.status !== 'PROCESSING' &&
          !(state.source === 'url_input' &&
            !isTemporaryId &&
            (state.status === 'COMPLETED' || state.status === 'FAILED')))
      ) {
        setPendingShare(null);
        return;
      }
      setPendingShare({
        id: state.reel.id,
        instagram_url: state.url,
        instagram_title: null,
        instagram_description: null,
        instagram_author_username: null,
        instagram_thumbnail_url: state.reel.instagram_thumbnail_url,
        processing_status: state.status,
        failure_reason: null,
        save_mode: null,
        created_at: state.reel.created_at,
      });
    });
  }, [isGuest]);

  // 상세가 닫히는 렌더에서 돌아올 스크롤 위치를 정한다. 아래 노출 계산·복원 effect보다 먼저 돌아야 한다.
  useEffect(() => {
    const closed = detailWasOpenRef.current && !detailOpen;
    detailWasOpenRef.current = detailOpen;
    if (!closed) return;
    if (scrollOnReturn === 'reset') {
      // 새 항목이 맨 위에 생기므로 실패 항목의 스크롤 위치로 되돌리지 않는다.
      scrollOffsetRef.current = 0;
      shouldRestoreScrollRef.current = false;
    } else {
      shouldRestoreScrollRef.current = true;
    }
  }, [detailOpen, scrollOnReturn]);

  cardStatesRef.current = new Map(reels.map(reel => {
    const processing = reel.processing_status === 'PENDING' || reel.processing_status === 'PROCESSING';
    const state: HistoryVisibleState =
      (processing && (!reel.instagram_thumbnail_url || !hasResolvedHistoryTitle(reel)))
      ? 'loading' : reel.processing_status === 'COMPLETED' ? 'success'
      : reel.processing_status === 'FAILED' ? 'failed' : 'processing';
    return [reel.id, state];
  }));

  const evaluateVisibleCards = useCallback(() => {
    if (!isActive || detailOpen) return;
    const top = scrollOffsetRef.current;
    const bottom = top + viewportHeightRef.current;
    for (const [contentId, layout] of cardLayoutsRef.current) {
      const state = cardStatesRef.current.get(contentId);
      const groupY = groupOffsetsRef.current.get(layout.group);
      if (!state || groupY === undefined || viewportHeightRef.current === 0) continue;
      const cardTop = groupY + layout.y;
      const overlap = Math.max(0, Math.min(cardTop + layout.height, bottom) - Math.max(cardTop, top));
      const key = `${contentId}.${state}`;
      if (overlap >= layout.height / 2 && !seenCardsRef.current.has(key)) {
        if (!visibleTimersRef.current.has(key)) {
          const timer = setTimeout(() => {
            visibleTimersRef.current.delete(key);
            const latest = cardLayoutsRef.current.get(contentId);
            const latestY = latest && groupOffsetsRef.current.get(latest.group);
            if (!latest || latestY === undefined || cardStatesRef.current.get(contentId) !== state) return;
            const visible = Math.max(0, Math.min(latestY + latest.y + latest.height,
              scrollOffsetRef.current + viewportHeightRef.current) - Math.max(latestY + latest.y, scrollOffsetRef.current));
            if (visible >= latest.height / 2 && !seenCardsRef.current.has(key)) {
              seenCardsRef.current.add(key);
              trackHistoryContentViewed(posthog, contentId, state);
            }
          }, 500);
          visibleTimersRef.current.set(key, timer);
        }
      } else {
        const timer = visibleTimersRef.current.get(key);
        if (timer) clearTimeout(timer);
        visibleTimersRef.current.delete(key);
      }
    }
  }, [detailOpen, isActive, posthog]);

  useEffect(() => {
    evaluateVisibleCards();
  }, [evaluateVisibleCards, reels]);

  useEffect(() => () => {
    visibleTimersRef.current.forEach(clearTimeout);
    visibleTimersRef.current.clear();
  }, []);

  useEffect(() => {
    if (!isActive || detailOpen) {
      visibleTimersRef.current.forEach(clearTimeout);
      visibleTimersRef.current.clear();
    }
  }, [detailOpen, isActive]);

  useEffect(() => {
    if (
      detailOpen ||
      loading ||
      !shouldRestoreScrollRef.current ||
      scrollOffsetRef.current <= 0
    ) {
      return;
    }

    const restoreScroll = requestAnimationFrame(() => {
      scrollViewRef.current?.scrollTo({
        y: scrollOffsetRef.current,
        animated: false,
      });
      shouldRestoreScrollRef.current = false;
    });

    return () => cancelAnimationFrame(restoreScroll);
  }, [loading, reels.length, detailOpen]);

  // 재시도를 받지 않은 항목은 정해진 시간 동안 처리 중 카드로 그린다(눌러도 상세로 가지 않는다).
  const displayedReels = silentRetryIds.size === 0
    ? reels
    : reels.map(item => (silentRetryIds.has(item.id)
      ? {...item, processing_status: 'PROCESSING' as const, failure_reason: null}
      : item));
  // 서버 목록에 같은 공유가 오면 임시 항목은 빠지고 서버 쪽 항목으로 대체됩니다.
  const displayReels =
    pendingShare && !displayedReels.some(reel => reel.id === pendingShare.id)
      ? [pendingShare, ...displayedReels]
      : displayedReels;
  const groupedReels = displayReels.reduce<Record<string, HistoryReel[]>>(
    (groups, reel) => {
      const date = formatHistoryDate(reel.created_at);
      groups[date] = groups[date] ? [...groups[date], reel] : [reel];
      return groups;
    },
    {},
  );

  return (
    <View style={styles.container}>
      <HistoryHeader
        backLabel="이전 화면으로 돌아가기"
        onPressBack={onPressBack}
      />
      <ScrollView
        ref={scrollViewRef}
        onLayout={event => {
          viewportHeightRef.current = event.nativeEvent.layout.height;
          evaluateVisibleCards();
        }}
        contentContainerStyle={[
          styles.content,
          {paddingBottom: listBottomPadding},
          !loading && displayReels.length === 0 && styles.emptyContent,
        ]}
        onScroll={({nativeEvent}) => {
          scrollOffsetRef.current = nativeEvent.contentOffset.y;
          evaluateVisibleCards();
          const reachedBottom =
            nativeEvent.layoutMeasurement.height + nativeEvent.contentOffset.y >=
            nativeEvent.contentSize.height - 80;
          // 실패했으면 스크롤마다 다시 요청하지 않고 다시 불러오기 버튼을 기다린다.
          if (reachedBottom && hasMore && !loadingMore && !loadMoreFailed) {
            onReachBottom();
          }
        }}
        scrollEventThrottle={200}
        showsVerticalScrollIndicator={false}
      >
        {loading && !pendingShare ? (
          <Text variant="body2" color={colors.text.tertiary} style={styles.stateText}>히스토리를 불러오는 중이에요.</Text>
        ) : error ? (
          <View style={styles.stateBody}>
            <Text variant="body2" color={colors.text.tertiary} style={styles.stateText}>히스토리를 불러오지 못했어요.</Text>
            <Pressable
              onPress={onRetryLoad}
              style={styles.retryButton}>
              <Text variant="body1Strong">다시 시도</Text>
            </Pressable>
          </View>
        ) : displayReels.length === 0 ? (
          <HistoryEmptyState isGuest={isGuest} onPressLogin={onPressLogin} />
        ) : (
          Object.entries(groupedReels).map(([date, dateReels]) => (
            <View key={date} style={styles.group} onLayout={event => {
              groupOffsetsRef.current.set(date, event.nativeEvent.layout.y);
              evaluateVisibleCards();
            }}>
              <Text variant="body1Strong" color={colors.text.secondary} style={styles.date}>{date}</Text>
              {dateReels.map(reel => (
                <HistoryItem
                  key={reel.id}
                  reel={reel}
                  onLayout={event => {
                    cardLayoutsRef.current.set(reel.id, {
                      group: date,
                      y: event.nativeEvent.layout.y,
                      height: event.nativeEvent.layout.height,
                    });
                    evaluateVisibleCards();
                  }}
                  onPress={getItemPress(reel)}
                />
              ))}
            </View>
          ))
        )}
        {loadingMore ? <Text variant="body2" color={colors.text.tertiary} style={styles.moreLoadingText}>이전 기록을 불러오는 중이에요.</Text> : null}
        {loadMoreFailed && !loadingMore ? (
          <View>
            <Text variant="body2" color={colors.text.tertiary} style={styles.moreLoadingText}>이전 기록을 불러오지 못했어요.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={onRetryLoadMore}
              style={styles.moreButton}
            >
              <Text variant="body1Strong">다시 불러오기</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
      <View style={styles.homeIndicator} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.screen },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
  emptyContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 0,
    paddingBottom: 112,
    paddingHorizontal: 24,
  },
  group: { marginBottom: 16 },
  stateBody: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 180,
  },
  stateText: { textAlign: 'center' },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: colors.primary[300],
  },
  moreButton: {
    alignItems: 'center',
    marginTop: 18,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: colors.bg.highlight,
  },
  moreLoadingText: {
    paddingVertical: 18,
    textAlign: 'center',
  },
  date: { marginBottom: 8 },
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
