import React, {useEffect, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

import {
  BOTTOM_NAVIGATION_BAR_HEIGHT,
  getBottomNavigationBarOffset,
} from '../../../components/BottomNavigationBar';
import type {HistoryReel} from '../../../entities/content/types';
import {useIsGuest} from '../../../lib/auth/session';
import {subscribeSharedSaveState} from '../../../lib/reel-save-state';
import {getDisplayReels, groupReelsByDate, toPendingShare} from '../historyReel';
import {useHistoryCardImpressions} from '../useHistoryCardImpressions';
import {useHistoryPlaceCounts} from '../useHistoryPlaceCounts';
import {useHistoryScrollRestore, type HistoryScrollOnReturn} from '../useHistoryScrollRestore';
import {HistoryEmptyState} from './HistoryEmptyState';
import {HistoryHeader} from './HistoryHeader';
import {HistoryItem} from './HistoryItem';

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
  onPressBack: () => void;
  /** 카드를 누르면 공유 상태에 따라 Screen이 갈 곳을 정한다. 눌리지 않는 카드는 undefined. */
  getItemPress: (reel: HistoryReel) => (() => void) | undefined;
  onReachBottom: () => void;
  onRetryLoad: () => void;
  onRetryLoadMore: () => void;
  onPressLogin: () => void;
};

/**
 * 히스토리 목록 영역. 방금 보낸 공유를 맨 앞에 끼우고 날짜로 묶어 그린다.
 * 스크롤 복원, 카드 노출 분석, 장소 수 조회는 훅이 맡는다. 데이터를 불러오는 일과 분석 이벤트는 Screen이 콜백으로 맡는다.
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
  onPressBack,
  getItemPress,
  onReachBottom,
  onRetryLoad,
  onRetryLoadMore,
  onPressLogin,
}: HistoryListSectionProps) {
  const isGuest = useIsGuest();
  const {bottom: bottomInset} = useSafeAreaInsets();
  // 하단 네비게이션이 목록 위에 겹쳐 있으므로 마지막 카드가 가려지지 않게 그만큼 띄운다.
  const listBottomPadding =
    BOTTOM_NAVIGATION_BAR_HEIGHT + getBottomNavigationBarOffset(bottomInset) + 40;
  // 방금 저장을 요청해 아직 서버 목록에 없는 공유. 요청 직후부터 처리 중 스켈레톤으로 보여 줍니다.
  const [pendingShare, setPendingShare] = useState<HistoryReel | null>(null);

  useEffect(() => {
    if (isGuest) return undefined;
    // 보관함에서 링크를 저장하거나 공유 확장으로 보낸 요청이 진행 중이면 목록 맨 앞에 끼워 넣습니다.
    return subscribeSharedSaveState(state => {
      setPendingShare(toPendingShare(state, Date.now()));
    });
  }, [isGuest]);

  // 노출 계산이 scrollOffsetRef를 읽으므로, 상세가 닫힐 때 이 값을 정하는 스크롤 복원 훅을 먼저 부른다.
  const {scrollViewRef, scrollOffsetRef} = useHistoryScrollRestore({
    detailOpen,
    scrollOnReturn,
    loading,
    reelCount: reels.length,
  });
  const {placeCounts, requestPlaceCount} = useHistoryPlaceCounts();
  const {evaluateVisibleCards, setViewportHeight, setGroupOffset, setCardLayout} =
    useHistoryCardImpressions({
      reels,
      isActive,
      detailOpen,
      scrollOffsetRef,
      onCompletedCardSeen: requestPlaceCount,
    });

  const displayReels = getDisplayReels(reels, silentRetryIds, pendingShare);

  return (
    <View style={styles.container}>
      <HistoryHeader
        backLabel="이전 화면으로 돌아가기"
        onPressBack={onPressBack}
      />
      <ScrollView
        ref={scrollViewRef}
        onLayout={event => setViewportHeight(event.nativeEvent.layout.height)}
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
          Object.entries(groupReelsByDate(displayReels)).map(([date, dateReels]) => (
            <View key={date} style={styles.group} onLayout={event => setGroupOffset(date, event.nativeEvent.layout.y)}>
              <Text variant="body1Strong" color={colors.text.secondary} style={styles.date}>{date}</Text>
              {dateReels.map((reel, index) => (
                <HistoryItem
                  key={reel.id}
                  reel={reel}
                  index={index}
                  placeCount={placeCounts[reel.id]}
                  onLayout={({nativeEvent: {layout}}) =>
                    setCardLayout(reel.id, {group: date, y: layout.y, height: layout.height})
                  }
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
