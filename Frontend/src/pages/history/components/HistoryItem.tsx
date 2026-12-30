import React, {useEffect, useRef} from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

import ShareStatusRing, {toShareStatus} from '../../../components/ShareStatusRing';
import type {HistoryReel} from '../../../entities/content/types';
import {getHistoryTitle, isHistoryMetadataPending} from '../historyReel';

/**
 * 히스토리 목록의 카드 한 장. 썸네일은 보관함의 최근 공유 줄과 같은 링으로 그린다.
 * 처리 중이면 상태 배지를 깜빡이고, 썸네일이나 제목이 아직 없으면 글자 자리에 스켈레톤을 그린다.
 */
export function HistoryItem({
  reel,
  index,
  placeCount,
  onPress,
  onLayout,
}: {
  reel: HistoryReel;
  /** 썸네일이 없을 때 링 안에 채울 색을 고른다. */
  index: number;
  /** 완료된 공유에서 찾은 장소 수. 아직 읽지 못했으면 없다. */
  placeCount?: number;
  onPress?: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const completed = reel.processing_status === 'COMPLETED';
  const processing =
    reel.processing_status === 'PENDING' ||
    reel.processing_status === 'PROCESSING';
  const title = getHistoryTitle(reel);
  const showSkeleton = isHistoryMetadataPending(reel);
  const label = completed ? '성공' : processing ? '처리중' : '실패';
  // 링의 숫자만 읽으면 무엇의 수인지 알 수 없어, 숫자가 있으면 읽을 문구를 따로 정한다.
  const accessibilityLabel = showSkeleton
    ? '새 히스토리를 불러오는 중'
    : completed && placeCount !== undefined
    ? `${label}, ${placeCount === 0 ? '찾은 장소 없음' : `장소 ${placeCount}곳 찾음`}, ${title}`
    : undefined;
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    if (!processing) {
      pulse.stopAnimation();
      pulse.setValue(1);
      return;
    }

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [processing, pulse]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={showSkeleton ? undefined : onPress}
      onLayout={onLayout}
      style={styles.item}
    >
      <ShareStatusRing
        index={index}
        reel={reel}
        extractedCount={placeCount}
        status={toShareStatus(reel.processing_status)}
      />
      <View style={styles.itemText}>
        {showSkeleton ? (
          <>
            <View style={[styles.skeletonBadge, styles.skeletonBlock]} />
            <View style={[styles.skeletonTitle, styles.skeletonBlock]} />
          </>
        ) : (
          <>
            <Animated.View
              key={processing ? 'processing-badge' : 'static-badge'}
              // eslint-disable-next-line react-native/no-inline-styles
              style={{opacity: processing ? pulse : 1}}
            >
            <View
              style={[
                styles.badge,
                completed
                  ? styles.successBadge
                  : processing
                  ? styles.processingBadge
                  : styles.failureBadge,
              ]}
            >
              <Text
                variant="caption2"
                color={
                  completed
                    ? colors.status.success.marker
                    : processing
                    ? colors.text.tertiary
                    : colors.status.danger
                }
              >
                {label}
              </Text>
            </View>
            </Animated.View>
            <Text numberOfLines={1} variant="body1Strong">
              {title}
            </Text>
          </>
        )}
      </View>
      {!showSkeleton && !processing ? (
        <Text variant="title1" style={styles.chevron}>›</Text>
      ) : processing ? (
        <Text
          accessibilityElementsHidden
          variant="title1"
          style={[styles.chevron, styles.hiddenChevron]}
        >
          ›
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: {
    height: 94,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.default,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
  },
  skeletonBlock: { backgroundColor: colors.bg.toggle },
  skeletonBadge: { width: 34, height: 19, borderRadius: 10 },
  skeletonTitle: { width: '72%', height: 16, borderRadius: 5 },
  itemText: { height: 73, flex: 1, justifyContent: 'center', gap: 4 },
  badge: {
    height: 19,
    width: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  failureBadge: { borderColor: colors.status.danger },
  successBadge: { borderColor: colors.status.success.marker },
  processingBadge: { borderColor: colors.text.tertiary },
  chevron: { marginRight: 5 },
  hiddenChevron: { opacity: 0 },
});
