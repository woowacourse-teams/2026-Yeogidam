import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { PostCard } from '../../../components/PostCard';
import type {
  PlaceReel,
  PlaceReelsApiError,
} from '../../../entities/info/types';
import { normalizeReelTitle } from '../../../entities/content/title';
import { useScreenAnalytics } from '../../../analytics/uiEvents';
import {
  LIBRARY_GRID_GAP,
  LIBRARY_GUTTER,
} from '../../saved-places/components/libraryTheme';
import { PlaceTabEmptyState } from './PlaceTabEmptyState';
import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';

type PlacePostGridProps = {
  reels: PlaceReel[];
  error?: PlaceReelsApiError | null;
  isLoading?: boolean;
  onRetry?: () => void;
  /** 지정하면 게시물을 눌렀을 때 인스타그램 대신 앱 안의 게시물 상세로 이동합니다. */
  onOpenReel?: (reel: PlaceReel) => void;
};

export function PlacePostGrid({
  reels,
  error,
  isLoading = false,
  onRetry,
  onOpenReel,
}: PlacePostGridProps) {
  const [gridWidth, setGridWidth] = useState(0);

  if (isLoading) {
    return <PostState message="릴스를 불러오는 중이에요." />;
  }

  if (error) {
    return (
      <PostState
        message={error.message}
        onRetry={error.retryable ? onRetry : undefined}
      />
    );
  }

  if (reels.length === 0) {
    return <PlaceTabEmptyState message="아직 관련 릴스가 없어요" />;
  }

  const columnWidth = (gridWidth - LIBRARY_GUTTER * 2 - LIBRARY_GRID_GAP) / 2;

  const columns = [
    reels.filter((_, index) => index % 2 === 0),
    reels.filter((_, index) => index % 2 === 1),
  ];

  return (
    <View
      style={styles.grid}
      onLayout={event => setGridWidth(event.nativeEvent.layout.width)}
    >
      {columnWidth > 0
        ? columns.map((column, columnIndex) => (
            <View
              key={columnIndex}
              style={[styles.column, { width: columnWidth }]}
            >
              {column.map(reel => (
                <PlaceReelCard
                  key={reel.id}
                  reel={reel}
                  imageWidth={columnWidth}
                  onOpenReel={onOpenReel}
                />
              ))}
            </View>
          ))
        : null}
    </View>
  );
}

function PlaceReelCard({
  reel,
  imageWidth,
  onOpenReel,
}: {
  reel: PlaceReel;
  imageWidth: number;
  onOpenReel?: (reel: PlaceReel) => void;
}) {
  const { button } = useScreenAnalytics();

  return (
    <PostCard
      thumbnailUrl={reel.instagramThumbnailUrl}
      authorUsername={reel.instagramAuthorUsername}
      title={normalizeReelTitle(reel.instagramDescription, null)}
      imageWidth={imageWidth}
      onPress={() => {
        if (onOpenReel) {
          button('open_reel_detail');
          onOpenReel(reel);
        } else if (reel.instagramUrl) {
          button('open_instagram_post');
          Linking.openURL(reel.instagramUrl);
        }
      }}
      disabled={!onOpenReel && !reel.instagramUrl}
      accessibilityRole={
        onOpenReel ? 'button' : reel.instagramUrl ? 'link' : undefined
      }
      accessibilityLabel={
        onOpenReel
          ? '게시물 상세 열기'
          : reel.instagramUrl
          ? 'Instagram 릴스 열기'
          : undefined
      }
    />
  );
}

export function PostState({
  message,
  onRetry,
  retryEventName = 'retry_posts',
}: {
  message: string;
  onRetry?: () => void;
  retryEventName?: string;
}) {
  const { button } = useScreenAnalytics();

  return (
    <View style={styles.state}>
      <Text
        variant="body2"
        color={colors.text.secondary}
        style={styles.stateMessage}
      >
        {message}
      </Text>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            button(retryEventName);
            onRetry();
          }}
          style={styles.retryButton}
        >
          <Text variant="body1Strong">다시 시도</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    paddingHorizontal: LIBRARY_GUTTER,
    paddingTop: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  column: {
    flexShrink: 0,
  },
  card: {
    width: '100%',
    marginBottom: 22,
  },
  pressed: { opacity: 0.78 },
  imageClip: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.bg.toggle,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  accountRow: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  account: {
    flex: 1,
  },
  title: {
    marginTop: 1,
  },
  state: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 52,
  },
  stateMessage: { textAlign: 'center' },
  retryButton: {
    marginTop: 16,
    borderRadius: 20,
    backgroundColor: colors.primary[300],
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
});
