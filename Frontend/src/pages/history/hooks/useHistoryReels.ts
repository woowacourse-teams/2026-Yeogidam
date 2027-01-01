import {useCallback, useEffect, useRef, useState} from 'react';
import {usePostHog} from 'posthog-react-native';

import {trackHistoryViewed} from '../../../analytics/placeExtractionEvents';
import {getHistoryReels} from '../../../entities/content/history-api';
import {
  subscribeRecentShares,
  type RecentSharesSnapshot,
  type RecentSharesSubscription,
} from '../../../entities/content/recent-shares-poller';
import type {HistoryCursor, HistoryReel} from '../../../entities/content/types';
import {useIsGuest} from '../../../lib/auth/session';
import {setLastSeenHistorySnapshot} from '../../../lib/history-notification-storage';
import {getSharedSaveState, setSharedSaveState} from '../../../lib/reel-save-state';
import {appendNextPage, mergeFirstPage, putAcceptedReel} from '../historyReel';

/** 처리 중 항목의 상태도 앱 공용 목록 폴링 하나로 갱신한다(단건 폴링 없음). */
const LIST_POLL_INTERVAL_MS = 3000;

/** 첫 페이지를 받는다. 구독 중이면 앱 공용 폴러로 받아 배지 등 다른 구독자와 결과를 나눈다. */
function fetchFirstPage(subscription: RecentSharesSubscription | null) {
  return subscription ? subscription.refresh() : getHistoryReels();
}

type UseHistoryReelsOptions = {
  /** 히스토리가 보이는 동안에만 폴링한다. */
  isActive: boolean;
};

/** 히스토리 응답(GET /api/v1/shares)을 받는다. 첫 페이지는 3초마다 다시 받고, 다음 페이지는 이어 붙인다. 비회원은 받지 않는다. */
export function useHistoryReels({isActive}: UseHistoryReelsOptions) {
  const posthog = usePostHog();
  const isGuest = useIsGuest();
  const [reels, setReels] = useState<HistoryReel[]>([]);
  const [cursor, setCursor] = useState<HistoryCursor | null>(null);
  const [loading, setLoading] = useState(!isGuest);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [error, setError] = useState(false);
  const historyViewedRef = useRef(false);
  // 상태값은 다음 렌더까지 바뀌지 않으므로 같은 커서의 더 보기가 겹치지 않게 ref로 막는다.
  const loadingMoreRef = useRef(false);
  // 첫 페이지 다음까지 읽었으면 커서는 더 보기만 갱신한다.
  const hasLoadedMoreRef = useRef(false);
  const sharesSubscriptionRef = useRef<RecentSharesSubscription | null>(null);
  // 폴링 실패 시 이미 보이는 목록을 지우지 않도록 목록이 있는지 기억한다.
  const hasReelsRef = useRef(false);
  hasReelsRef.current = reels.length > 0;

  const showErrorIfEmpty = useCallback(() => {
    if (!hasReelsRef.current) setError(true);
  }, []);

  /** 첫 페이지 결과를 반영한다. 폴링(replace=false)은 더 보기로 불러온 이전 항목을 유지한다. */
  const applyFirstPage = useCallback(async (
    result: RecentSharesSnapshot,
    replace: boolean,
  ) => {
    // This screen is visible while refreshing, so the newest status is
    // already seen by the user and must not create a badge on exit.
    if (result.reels[0]) {
      await setLastSeenHistorySnapshot({
        id: result.reels[0].id,
        status: result.reels[0].processing_status,
      });
    }
    setError(false);
    setReels(current => (replace ? result.reels : mergeFirstPage(current, result.reels)));
    const sharedState = getSharedSaveState();
    if (
      sharedState?.source === 'url_input' &&
      (sharedState.status === 'COMPLETED' || sharedState.status === 'FAILED') &&
      result.reels.some(item => item.id === sharedState.reel.id)
    ) {
      setSharedSaveState(null);
    }
    // 폴링은 첫 페이지만 읽은 목록의 커서만 갱신한다. 더 보기로 이어 읽은 뒤에는
    // 커서가 마지막으로 읽은 페이지를 가리키고, 끝까지 읽어 null이면 그대로 둔다.
    if (replace || !hasLoadedMoreRef.current) setCursor(result.nextCursor);
  }, []);

  /** 처음부터 받는다. 불러오는 중 문구와 오류 화면을 보여 주고, 처음 받은 결과를 `history_viewed`로 남긴다. */
  const loadFirstPage = useCallback(async () => {
    const trackViewedOnce = (state: 'list' | 'empty' | 'error') => {
      if (historyViewedRef.current) return;
      historyViewedRef.current = true;
      requestAnimationFrame(() => trackHistoryViewed(posthog, state));
    };

    setLoadMoreFailed(false);
    hasLoadedMoreRef.current = false;
    setLoading(true);
    setError(false);
    try {
      const result = await fetchFirstPage(sharesSubscriptionRef.current);
      await applyFirstPage(result, true);
      trackViewedOnce(result.reels.length ? 'list' : 'empty');
    } catch {
      setError(true);
      trackViewedOnce('error');
    } finally {
      setLoading(false);
    }
  }, [applyFirstPage, posthog]);

  // loadFirstPage가 이 구독으로 첫 페이지를 읽으므로 아래 첫 불러오기 effect보다 먼저 돌아야 한다.
  useEffect(() => {
    if (!isActive || isGuest) return;
    const subscription = subscribeRecentShares({
      intervalMs: LIST_POLL_INTERVAL_MS,
      onResult: result => {
        applyFirstPage(result, false).catch(() => undefined);
      },
      onError: showErrorIfEmpty,
    });
    sharesSubscriptionRef.current = subscription;
    // 방문한 탭은 마운트 상태를 유지하므로 다시 열 때 목록을 바로 새로 읽습니다.
    subscription.refresh().catch(() => undefined);

    return () => {
      subscription.unsubscribe();
      sharesSubscriptionRef.current = null;
    };
  }, [applyFirstPage, isActive, isGuest, showErrorIfEmpty]);

  useEffect(() => {
    if (!isGuest) loadFirstPage();
  }, [isGuest, loadFirstPage]);

  /** 보이는 카드를 그대로 둔 채 첫 페이지를 다시 받는다. 받지 못하면 다음 폴링에 맡긴다. */
  const refresh = async () => {
    setError(false);
    try {
      const subscription = sharesSubscriptionRef.current;
      const result = await fetchFirstPage(subscription);
      // 구독 중이면 폴링 구독의 onResult가 반영한다.
      if (!subscription) await applyFirstPage(result, false);
    } catch {
      showErrorIfEmpty();
    }
  };

  /** 다음 페이지를 받아 이어 붙인다. 받지 못하면 카드 아래에 다시 불러오기 버튼을 보여 준다. */
  const loadNextPage = async (nextCursor: HistoryCursor) => {
    if (loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadMoreFailed(false);
    setLoadingMore(true);
    setError(false);
    try {
      const result = await getHistoryReels(nextCursor);
      setReels(current => appendNextPage(current, result.reels));
      hasLoadedMoreRef.current = true;
      setCursor(result.nextCursor);
    } catch {
      setLoadMoreFailed(true);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  /** 바닥에 닿으면 다음 페이지를 받는다. 다음 페이지가 없거나 받는 중이면 받지 않고 false를 돌려준다. */
  const loadMore = () => {
    if (!cursor || loadingMoreRef.current) return false;
    loadNextPage(cursor);
    return true;
  };

  /** 받지 못한 다음 페이지를 다시 받는다. 그사이 폴링으로 커서가 없어졌으면 처음부터 받는다. */
  const retryLoadMore = () => {
    if (cursor) loadNextPage(cursor);
    else loadFirstPage();
  };

  return {
    reels,
    loading,
    error,
    loadingMore,
    loadMoreFailed,
    hasMore: Boolean(cursor),
    reload: loadFirstPage,
    loadMore,
    retryLoadMore,
    refresh,
    /** 재시도로 접수된 공유를 서버 응답보다 먼저 보여 준다. */
    addAcceptedReel: (accepted: HistoryReel) =>
      setReels(current => putAcceptedReel(current, accepted)),
    markReported: (reelId: string) =>
      setReels(current =>
        current.map(item => (item.id === reelId ? {...item, reported: true} : item)),
      ),
  };
}
