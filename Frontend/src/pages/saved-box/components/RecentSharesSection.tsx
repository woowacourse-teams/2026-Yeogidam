import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';
import ShareStatusRing, {
  type ShareStatus,
} from '../../../components/ShareStatusRing';
import { getHistoryReelPlaceCount } from '../../../entities/content/history-api';
import type { HistoryReel } from '../../../entities/content/types';
import { useScreenAnalytics } from '../../../analytics/uiEvents';
import { focusAccessibility } from '../../../lib/accessibility';
import { getRecentShareAccessibilityLabel } from '../shareStatusMessages';
import { LinkDialogSection, type SaveLinkResult } from './LinkDialogSection';
import { LIBRARY_GUTTER } from './libraryTheme';

type RecentSharesSectionProps = {
  /** 공유한 릴스가 없으면 "+ 링크 추가"만 보여 줍니다. */
  reels: HistoryReel[];
  /** 오른쪽 위 "전체보기"를 눌렀을 때 히스토리 화면으로 이동합니다. */
  onPressViewAll: () => void;
  onPressReel?: (reel: HistoryReel) => void;
  /** 링크 입력창에서 저장을 누르면 부릅니다. 진행 카드와 공유 상태는 화면이 바꿉니다. */
  onSaveLink: (value: string) => Promise<SaveLinkResult>;
  onRequireLogin?: () => void;
};

// 입력창이 사라진 뒤에 포커스를 옮겨야 무시되지 않습니다. iOS는 입력창이 다 닫힌(onDismiss) 뒤에
// 요청하므로, VoiceOver가 아래 화면으로 돌아와 자리를 잡을 때까지만 잠깐 기다립니다.
// Android는 닫힘 시점을 알 수 없어 페이드가 끝날 만큼 기다립니다.
const FOCUS_AFTER_DIALOG_CLOSE_DELAY_MS = Platform.OS === 'ios' ? 300 : 500;

// 가장 최근에 추가한 릴스 4개와 링크 추가 버튼만 보여 줍니다(공유 목록은 최신순).
const MAX_RECENT_REELS = 4;
const RING_SIZE = 56;
const RING_WIDTH = 2;
const ITEM_WIDTH = 64;

const RING_COLORS = {
  add: colors.border.strong,
  addIcon: colors.primary[600],
} as const;

function toShareStatus(status: HistoryReel['processing_status']): ShareStatus {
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

/**
 * 공유 목록 응답에는 장소 수가 없어서, 완료된 공유마다 한 번만 장소 수를 읽어 캐시합니다.
 * 실패하면 다시 시도하지 않고 마커 없이 보여 줍니다(폴링마다 재요청하지 않기 위해).
 */
function useExtractedPlaceCounts(reels: HistoryReel[]) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const requestedIds = useRef(new Set<string>());
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    reels
      .filter(
        reel =>
          reel.processing_status === 'COMPLETED' &&
          !requestedIds.current.has(reel.id),
      )
      .forEach(reel => {
        requestedIds.current.add(reel.id);
        (async () => {
          try {
            const count = await getHistoryReelPlaceCount(reel.id);
            if (isMountedRef.current) {
              setCounts(current => ({ ...current, [reel.id]: count }));
            }
          } catch {
            // 개수를 못 읽어도 "완료"로 충분히 알 수 있습니다.
          }
        })();
      });
  }, [reels]);

  return counts;
}

function getShareStatusLabel(status: ShareStatus) {
  switch (status) {
    case 'processing':
      return '장소 찾는 중';
    case 'pending':
      return '대기 중';
    case 'done':
      return '완료';
    default:
      return '실패';
  }
}

/**
 * 보관함 맨 위 "최근 공유" 줄입니다. 맨 끝 "+ 링크 추가"로 여는 링크 입력창도 이 줄이 갖습니다.
 */
export function RecentSharesSection({
  reels,
  onPressViewAll,
  onPressReel,
  onSaveLink,
  onRequireLogin,
}: RecentSharesSectionProps) {
  const analytics = useScreenAnalytics('saved');
  const visibleReels = reels.slice(0, MAX_RECENT_REELS);
  const hasReels = visibleReels.length > 0;
  const counts = useExtractedPlaceCounts(visibleReels);
  const itemRefs = useRef(new Map<string, View>());
  const [isDialogVisible, setIsDialogVisible] = useState(false);
  // 링크를 저장하고 입력창이 닫히면 방금 추가한 공유로 스크린 리더 포커스를 옮깁니다.
  // 같은 공유를 다시 저장해도 옮기도록 요청마다 requestId를 바꿉니다.
  const [focusRequest, setFocusRequest] = useState<{
    reelId: string;
    requestId: number;
  } | null>(null);

  const openDialog = () => {
    analytics.button('add_link');
    analytics.modal('link_dialog');
    setIsDialogVisible(true);
  };
  const hideDialog = useCallback(() => setIsDialogVisible(false), []);
  const focusRecentShare = useCallback((reelId: string) => {
    setFocusRequest({ reelId, requestId: Date.now() });
  }, []);

  useEffect(() => {
    if (!focusRequest) return;
    // 포커스가 가면 썸네일 label("최근 공유, 장소 찾는 중")을 읽어 진행 상태를 알 수 있어요.
    return focusAccessibility(
      { current: itemRefs.current.get(focusRequest.reelId) ?? null },
      FOCUS_AFTER_DIALOG_CLOSE_DELAY_MS,
    );
  }, [focusRequest]);

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        {/*
          스크린 리더에서 머리말 단위로 건너뛰어 바로 올 수 있게 머리말로 표시하고,
          가로 목록 끝의 '링크 추가'까지 가지 않아도 위아래로 쓸어 바로 실행할 수 있게 동작을 붙입니다.
          iOS에서 Text에 붙인 동작은 VoiceOver에 전달되지 않아 View로 감쌉니다.
        */}
        <View
          accessible
          accessibilityActions={[
            { name: 'addLink', label: '링크 추가' },
            ...(hasReels ? [{ name: 'viewAll', label: '전체보기' }] : []),
          ]}
          accessibilityLabel="최근 공유"
          accessibilityRole="header"
          onAccessibilityAction={event => {
            if (event.nativeEvent.actionName === 'addLink') openDialog();
            if (event.nativeEvent.actionName === 'viewAll') onPressViewAll();
          }}
        >
          <Text variant="headline">최근 공유</Text>
        </View>
        {/* 공유한 것이 없으면 히스토리에도 볼 것이 없어 전체보기를 숨깁니다. */}
        {hasReels ? (
          <Pressable
            accessibilityLabel="최근 공유 전체보기"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onPressViewAll}
            style={({ pressed }) => [styles.viewAll, pressed && styles.pressed]}
          >
            <Text variant="label" color={colors.text.tertiary}>
              전체보기
            </Text>
            <MaterialIcons
              color={colors.text.tertiary}
              name="chevron-right"
              size={20}
            />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.row}>
        {visibleReels.map((reel, index) => {
          const status = toShareStatus(reel.processing_status);
          const extractedCount = counts[reel.id];
          const label = getShareStatusLabel(status);

          return (
            <Pressable
              key={reel.id}
              ref={node => {
                if (node) itemRefs.current.set(reel.id, node);
                else itemRefs.current.delete(reel.id);
              }}
              accessibilityLabel={getRecentShareAccessibilityLabel(
                reel.processing_status,
                extractedCount,
              )}
              accessibilityRole="button"
              onPress={() => onPressReel?.(reel)}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            >
              <ShareStatusRing
                index={index}
                reel={reel}
                extractedCount={extractedCount}
                status={status}
                label={label}
              />
            </Pressable>
          );
        })}
        <Pressable
          accessibilityLabel="링크 추가"
          accessibilityRole="button"
          onPress={openDialog}
          style={({ pressed }) => [styles.item, pressed && styles.pressed]}
        >
          <View style={[styles.ring, styles.addRing]}>
            <MaterialIcons color={RING_COLORS.addIcon} name="add" size={26} />
          </View>
          <Text
            numberOfLines={1}
            variant="caption1"
            color={colors.text.tertiary}
          >
            링크 추가
          </Text>
        </Pressable>
      </View>
      <LinkDialogSection
        visible={isDialogVisible}
        onHide={hideDialog}
        onSaveLink={onSaveLink}
        onFocusRecentShare={focusRecentShare}
        onRequireLogin={onRequireLogin}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: LIBRARY_GUTTER,
  },
  viewAll: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: LIBRARY_GUTTER,
  },
  item: {
    // 좁은 화면에서도 다섯 칸이 한 줄에 들어가도록 최대 너비까지만 쓰고 모자라면 줄어듭니다.
    flex: 1,
    maxWidth: ITEM_WIDTH,
    alignItems: 'center',
    gap: 8,
  },
  ring: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: RING_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addRing: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: RING_COLORS.add,
    backgroundColor: colors.bg.screen,
  },
  pressed: {
    opacity: 0.72,
  },
});
