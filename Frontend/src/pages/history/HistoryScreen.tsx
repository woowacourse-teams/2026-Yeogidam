import React, {useCallback, useEffect, useState} from 'react';
import {BackHandler, Platform} from 'react-native';

import {useScreenAnalytics} from '../../analytics/uiEvents';
import {SwipeBackStack} from '../../components/navigation/SwipeBackStack';
import type {HistoryReel, HistoryReelDetail} from '../../entities/content/types';
import {showAlert} from '../../lib/app-alert';
import {HistoryFailureDetailSection} from './components/HistoryFailureDetailSection';
import {HistoryListSection} from './components/HistoryListSection';
import {useHistoryReels} from './useHistoryReels';
import {useHistoryRetry} from './useHistoryRetry';
import type {HistoryScrollOnReturn} from './useHistoryScrollRestore';

type HistoryScreenProps = {
  isActive?: boolean;
  onBack: () => void;
  initialFailureReel?: HistoryReel | null;
  onInitialFailureExit?: () => void;
  onNestedBackStateChange?: (canGoBack: boolean) => void;
  guestReels?: HistoryReel[];
  guestDetails?: Record<string, HistoryReelDetail>;
  onRequireLogin?: () => void;
  /** 성공한 공유와 처리 중인 공유를 누르면 게시물 상세·진행 화면을 엽니다. 없으면 눌리지 않습니다. */
  onOpenReel?: (reel: HistoryReel) => void;
};

export function HistoryScreen({
  isActive = true,
  onBack,
  initialFailureReel,
  onInitialFailureExit,
  onNestedBackStateChange,
  guestReels,
  guestDetails,
  onRequireLogin,
  onOpenReel,
}: HistoryScreenProps) {
  const analytics = useScreenAnalytics('history');
  // 🤝 실패 상세가 열렸는지(배치 상태). 목록 영역은 열린 동안 카드 노출을 세지 않고, 실패 상세·안드로이드 뒤로 버튼·밀어서 닫기가 함께 씁니다.
  const [selectedFailure, setSelectedFailure] = useState(!!initialFailureReel);
  // 🤝 열린 실패 상세의 공유. 목록 영역의 카드 누름이 정하고, 실패 상세가 그리며, 제보하면 제보함으로 바뀝니다.
  const [selectedReel, setSelectedReel] = useState<HistoryReel | null>(initialFailureReel ?? null);
  // 🤝 상세를 닫고 목록으로 돌아올 때의 스크롤 위치. 상세 뒤로가기·재시도가 정하고 목록 영역이 읽습니다.
  const [scrollOnReturn, setScrollOnReturn] = useState<HistoryScrollOnReturn>('restore');
  useEffect(() => {
    if (!initialFailureReel) return;
    setSelectedReel(initialFailureReel);
    setSelectedFailure(true);
  }, [initialFailureReel]);

  const handleDetailBack = useCallback(() => {
    if (initialFailureReel) {
      onBack();
    }
    setScrollOnReturn('restore');
    setSelectedFailure(false);
    setSelectedReel(null);
  }, [initialFailureReel, onBack]);

  useEffect(() => {
    const canGoBack = isActive && selectedFailure;
    onNestedBackStateChange?.(canGoBack);
    if (Platform.OS !== 'android' || !canGoBack) {
      return () => onNestedBackStateChange?.(false);
    }

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        analytics.gesture('hardware_back', {handled: true});
        handleDetailBack();
        return true;
      },
    );

    return () => {
      subscription.remove();
      onNestedBackStateChange?.(false);
    };
  }, [
    analytics,
    handleDetailBack,
    isActive,
    onNestedBackStateChange,
    selectedFailure,
  ]);

  const {
    reels,
    loading,
    error,
    loadingMore,
    loadMoreFailed,
    hasMore,
    reload,
    loadMore,
    retryLoadMore,
    refresh,
    addAcceptedReel,
    markReported,
  } = useHistoryReels({isActive, guestReels});

  const {silentRetryIds, retry} = useHistoryRetry({
    onCloseDetail: () => {
      // 새 항목이 맨 위에 생기므로 실패 항목의 스크롤 위치로 되돌리지 않는다.
      setScrollOnReturn('reset');
      setSelectedFailure(false);
      setSelectedReel(null);
      onInitialFailureExit?.();
    },
    addAcceptedReel,
    refresh,
  });

  const selectedGuestDetail = guestReels === undefined
    ? undefined
    : guestDetails?.[selectedReel?.id ?? ''] ?? null;

  const detailContent = selectedFailure ? (
      <HistoryFailureDetailSection
        onBack={handleDetailBack}
        backLabel={initialFailureReel ? '보관함으로 돌아가기' : undefined}
        reel={selectedReel as HistoryReel}
        guestDetail={selectedGuestDetail}
        onRequireLogin={onRequireLogin}
        onReported={reelId => {
          setSelectedReel(current => current?.id === reelId ? {...current, reported: true} : current);
          markReported(reelId);
        }}
        onRetry={async () => {
          if (guestReels !== undefined) {
            onRequireLogin?.();
            return;
          }
          await retry(selectedReel as HistoryReel);
        }}
      />
  ) : null;

  const getItemPress = (reel: HistoryReel) =>
    reel.deleted_from_library
      ? () => showAlert('보관함에서 삭제한 게시물이에요.')
      : reel.processing_status === 'COMPLETED' && onOpenReel
      ? () => {
          analytics.button('open_item', {status: 'completed'});
          onOpenReel(reel);
        }
      : reel.processing_status === 'FAILED'
      ? () => {
          analytics.button('open_item', {status: 'failed'});
          setSelectedReel(reel);
          setSelectedFailure(true);
        }
      : onOpenReel
      ? () => {
          // 처리 중·대기 중인 공유는 진행 화면으로 넘어간다.
          analytics.button('open_item', {status: 'processing'});
          onOpenReel(reel);
        }
      : undefined;

  const listContent = (
    <HistoryListSection
      isActive={isActive}
      detailOpen={selectedFailure}
      scrollOnReturn={scrollOnReturn}
      reels={reels}
      silentRetryIds={silentRetryIds}
      loading={loading}
      error={error}
      loadingMore={loadingMore}
      loadMoreFailed={loadMoreFailed}
      hasMore={hasMore}
      isGuest={guestReels !== undefined}
      onPressBack={() => {
        analytics.button('back');
        onBack?.();
      }}
      getItemPress={getItemPress}
      onReachBottom={() => {
        if (loadMore()) analytics.gesture('load_more');
      }}
      onRetryLoad={() => {
        analytics.button('retry_load');
        reload();
      }}
      onRetryLoadMore={() => {
        analytics.button('retry_load_more');
        retryLoadMore();
      }}
      onPressLogin={() => {
        analytics.button('empty_login');
        onRequireLogin?.();
      }}
    />
  );
  return (
    <SwipeBackStack
      activeKey={detailContent ? 'detail' : 'list'}
      backKey={detailContent ? 'list' : null}
      onBack={handleDetailBack}
      enabled={isActive}
      screens={[
        {key: 'list', content: listContent},
        ...(detailContent ? [{key: 'detail', content: detailContent}] : []),
      ]}
    />
  );
}
