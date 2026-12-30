import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Svg, { Circle } from 'react-native-svg';

import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';
import type { HistoryReel } from '../entities/content/types';
import { getPlaceholderGradient } from '../pages/saved-box/components/libraryTheme';

export const RING_SIZE = 56;
const RING_WIDTH = 2;
const RING_GAP = 3;
const THUMBNAIL_SIZE = RING_SIZE - RING_WIDTH * 2 - RING_GAP * 2;

const RING_COLORS = {
  track: colors.primary[100],
  progress: colors.status.success.ring,
  pendingFill: colors.bg.toggle,
  done: colors.status.success.ring,
  doneMarker: colors.status.success.marker,
  failed: colors.status.fail.ring,
  labelProcessing: colors.primary[600],
  labelDone: colors.status.success.marker,
} as const;

export type ShareStatus = 'processing' | 'pending' | 'done' | 'failed';

/** 공유의 처리 상태에 맞는 링 모양을 정합니다. */
export function toShareStatus(status: HistoryReel['processing_status']): ShareStatus {
  switch (status) {
    case 'COMPLETED':
      return 'done';
    case 'FAILED':
      return 'failed';
    case 'PROCESSING':
      return 'processing';
    default:
      return 'pending';
  }
}

function ShareThumbnail({ reel, index }: { reel: HistoryReel; index: number }) {
  const source = reel.local_thumbnail_source
    ? reel.local_thumbnail_source
    : reel.instagram_thumbnail_url
    ? { uri: reel.instagram_thumbnail_url }
    : null;

  return source ? (
    <Image source={source} style={styles.thumbnail} />
  ) : (
    <LinearGradient
      colors={getPlaceholderGradient(index)}
      end={{ x: 1, y: 1 }}
      start={{ x: 0, y: 0 }}
      style={styles.thumbnail}
    />
  );
}

const PROGRESS_RADIUS = (RING_SIZE - RING_WIDTH) / 2;
const PROGRESS_CIRCUMFERENCE = 2 * Math.PI * PROGRESS_RADIUS;

/** 분석 중인 공유의 링: 연한 바탕 링 위로 호가 한 바퀴씩 돕니다. */
function ProgressRing() {
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        isInteraction: false,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [rotation]);

  const rotate = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const center = RING_SIZE / 2;

  return (
    <View pointerEvents="none" style={styles.progressWrap}>
      <Svg height={RING_SIZE} width={RING_SIZE}>
        <Circle
          cx={center}
          cy={center}
          fill="none"
          r={PROGRESS_RADIUS}
          stroke={RING_COLORS.track}
          strokeWidth={RING_WIDTH}
        />
      </Svg>
      <Animated.View style={[styles.progressArc, { transform: [{ rotate }] }]}>
        <Svg height={RING_SIZE} width={RING_SIZE}>
          <Circle
            cx={center}
            cy={center}
            fill="none"
            originX={center}
            originY={center}
            r={PROGRESS_RADIUS}
            rotation={-90}
            stroke={RING_COLORS.progress}
            strokeDasharray={`${
              PROGRESS_CIRCUMFERENCE * 0.28
            } ${PROGRESS_CIRCUMFERENCE}`}
            strokeLinecap="round"
            strokeWidth={RING_WIDTH}
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

type ShareStatusRingProps = {
  status: ShareStatus;
  reel: HistoryReel;
  index: number;
  extractedCount?: number;
  /** 링 아래에 보여 줄 상태 문구입니다. 없으면 링만 보여 줍니다. */
  label?: string;
};

export default function ShareStatusRing({
  label,
  ...ringProps
}: ShareStatusRingProps) {
  if (!label) {
    return <Ring {...ringProps} />;
  }

  const { status } = ringProps;

  return (
    <View style={styles.labeled}>
      <Ring {...ringProps} />
      <Text
        numberOfLines={1}
        variant={
          status === 'processing' || status === 'done'
            ? 'caption1Strong'
            : 'caption1'
        }
        color={
          status === 'processing'
            ? RING_COLORS.labelProcessing
            : status === 'done'
            ? RING_COLORS.labelDone
            : colors.text.tertiary
        }
      >
        {label}
      </Text>
    </View>
  );
}

function Ring({
  status,
  reel,
  index,
  extractedCount,
}: Omit<ShareStatusRingProps, 'label'>) {
  if (status === 'pending') {
    return (
      <View style={[styles.ring, styles.pendingRing]}>
        <View style={styles.pendingFill} />
      </View>
    );
  }

  if (status === 'processing') {
    return (
      <View style={styles.ringBox}>
        <ProgressRing />
        <View style={styles.thumbnailHolder}>
          <ShareThumbnail index={index} reel={reel} />
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.ring,
        {
          borderColor:
            status === 'done' ? RING_COLORS.done : RING_COLORS.failed,
        },
      ]}
    >
      <View style={styles.thumbnailHolder}>
        <ShareThumbnail index={index} reel={reel} />
      </View>
      {status === 'done' && extractedCount !== undefined ? (
        <View style={styles.countMarker}>
          <Text variant="caption2" color={colors.text.inverse}>
            {extractedCount}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  labeled: {
    alignItems: 'center',
    gap: 8,
  },
  ringBox: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: RING_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnailHolder: {
    width: THUMBNAIL_SIZE,
    height: THUMBNAIL_SIZE,
    borderRadius: THUMBNAIL_SIZE / 2,
    overflow: 'hidden',
  },
  thumbnail: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  progressWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: RING_SIZE,
    height: RING_SIZE,
  },
  progressArc: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: RING_SIZE,
    height: RING_SIZE,
  },
  pendingRing: {
    borderStyle: 'dashed',
    borderColor: RING_COLORS.track,
  },
  pendingFill: {
    width: THUMBNAIL_SIZE,
    height: THUMBNAIL_SIZE,
    borderRadius: THUMBNAIL_SIZE / 2,
    backgroundColor: RING_COLORS.pendingFill,
  },
  // 완료된 공유에서 저장된 장소 수를 보여 주는 숫자 마커입니다.
  countMarker: {
    position: 'absolute',
    right: -8,
    bottom: -4,
    minWidth: 24,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.bg.screen,
    backgroundColor: RING_COLORS.doneMarker,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
