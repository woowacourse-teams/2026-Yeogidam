import React, {useCallback, useEffect, useState} from 'react';
import {BackHandler, Platform} from 'react-native';

import {useScreenAnalytics} from '../../analytics/uiEvents';
import {SwipeBackStack} from '../../components/navigation/SwipeBackStack';
import type {HistoryReel} from '../../entities/content/types';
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
  onRequireLogin,
  onOpenReel,
}: HistoryScreenProps) {
  const analytics = useScreenAnalytics('history');
  // 🤝 열린 실패 상세의 공유. 없으면 상세가 닫혀 있습니다. 목록 영역의 카드 누름이 정하고, 실패 상세, 안드로이드 뒤로 버튼, 밀어서 닫기, 카드 노출 계산이 함께 씁니다.
  const [selectedReel, setSelectedReel] = useState<HistoryReel | null>(initialFailureReel ?? null);
  // 🤝 상세를 닫고 목록으로 돌아올 때의 스크롤 위치. 상세 뒤로가기·재시도가 정하고 목록 영역이 읽습니다.
  const [scrollOnReturn, setScrollOnReturn] = useState<HistoryScrollOnReturn>('restore');
  useEffect(() => {
    if (initialFailureReel) setSelectedReel(initialFailureReel);
  }, [initialFailureReel]);

  const detailOpen = selectedReel !== null;

  const handleDetailBack = useCallback(() => {
    if (initialFailureReel) {
      onBack();
    }
    setScrollOnReturn('restore');
    setSelectedReel(null);
  }, [initialFailureReel, onBack]);

  useEffect(() => {
    const canGoBack = isActive && detailOpen;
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
    detailOpen,
    handleDetailBack,
    isActive,
    onNestedBackStateChange,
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
  } = useHistoryReels({isActive});

  const {silentRetryIds, retry} = useHistoryRetry({
    onCloseDetail: () => {
      // 새 항목이 맨 위에 생기므로 실패 항목의 스크롤 위치로 되돌리지 않는다.
      setScrollOnReturn('reset');
      setSelectedReel(null);
      onInitialFailureExit?.();
    },
    addAcceptedReel,
    refresh,
  });

  const detailContent = selectedReel ? (
    <HistoryFailureDetailSection
      onBack={handleDetailBack}
      backLabel={initialFailureReel ? '보관함으로 돌아가기' : undefined}
      reel={selectedReel}
      onReported={markReported}
      onRetry={() => retry(selectedReel)}
    />
  ) : null;

  const getItemPress = (reel: HistoryReel) => {
    if (reel.deleted_from_library) {
      return () => showAlert('보관함에서 삭제한 게시물이에요.');
    }
    if (reel.processing_status === 'FAILED') {
      return () => {
        analytics.button('open_item', {status: 'failed'});
        setSelectedReel(reel);
      };
    }
    if (!onOpenReel) return undefined;
    return () => {
      // 성공한 공유는 게시물 상세로, 처리 중이거나 대기 중인 공유는 진행 화면으로 넘어간다.
      analytics.button('open_item', {
        status: reel.processing_status === 'COMPLETED' ? 'completed' : 'processing',
      });
      onOpenReel(reel);
    };
  };

  const listContent = (
    <HistoryListSection
      isActive={isActive}
      detailOpen={detailOpen}
      scrollOnReturn={scrollOnReturn}
      reels={reels}
      silentRetryIds={silentRetryIds}
      loading={loading}
      error={error}
      loadingMore={loadingMore}
      loadMoreFailed={loadMoreFailed}
      hasMore={hasMore}
      onPressBack={() => {
        analytics.button('back');
        onBack();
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
      activeKey={detailOpen ? 'detail' : 'list'}
      backKey={detailOpen ? 'list' : null}
      onBack={handleDetailBack}
      enabled={isActive}
      screens={[
        {key: 'list', content: listContent},
        ...(detailContent ? [{key: 'detail', content: detailContent}] : []),
      ]}
    />
  );
}
