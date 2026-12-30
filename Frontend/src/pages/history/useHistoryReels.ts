import {useCallback, useEffect, useRef, useState} from 'react';
import {usePostHog} from 'posthog-react-native';

import {trackHistoryViewed} from '../../analytics/placeExtractionEvents';
import {getHistoryReels} from '../../entities/content/history-api';
import {
  subscribeRecentShares,
  type RecentSharesSnapshot,
  type RecentSharesSubscription,
} from '../../entities/content/recent-shares-poller';
import type {HistoryCursor, HistoryReel} from '../../entities/content/types';
import {setLastSeenHistorySnapshot} from '../../lib/history-notification-storage';
import {getSharedSaveState, setSharedSaveState} from '../../lib/reel-save-state';
import {appendNextPage, mergeFirstPage, putAcceptedReel} from './historyReel';

/** 처리 중 항목의 상태도 앱 공용 목록 폴링 하나로 갱신한다(단건 폴링 없음). */
const LIST_POLL_INTERVAL_MS = 3000;

type UseHistoryReelsOptions = {
  /** 히스토리가 보이는 동안에만 폴링한다. */
  isActive: boolean;
  /** 비회원이면 서버에서 받지 않고 이 값을 그대로 보여 준다. */
  guestReels?: HistoryReel[];
};

/** 히스토리 응답(GET /api/v1/shares)을 받는다. 첫 페이지는 3초마다 다시 받고, 다음 페이지는 이어 붙인다. */
export function useHistoryReels({isActive, guestReels}: UseHistoryReelsOptions) {
  const posthog = usePostHog();
  const [reels, setReels] = useState<HistoryReel[]>(guestReels ?? []);
  const [cursor, setCursor] = useState<HistoryCursor | null>(null);
  const [loading, setLoading] = useState(guestReels === undefined);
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

  const load = useCallback(async (nextCursor?: HistoryCursor | null, silent = false) => {
    if (guestReels !== undefined) {
      setReels(guestReels);
      setCursor(null);
      setError(false);
      setLoading(false);
      setLoadingMore(false);
      return;
    }
    if (nextCursor) {
      if (loadingMoreRef.current) return;
      loadingMoreRef.current = true;
      setLoadMoreFailed(false);
      setLoadingMore(true);
    } else if (!silent) {
      setLoadMoreFailed(false);
      hasLoadedMoreRef.current = false;
      setLoading(true);
    }
    setError(false);
    try {
      if (nextCursor) {
        const result = await getHistoryReels(nextCursor);
        setReels(current => appendNextPage(current, result.reels));
        hasLoadedMoreRef.current = true;
        setCursor(result.nextCursor);
        return;
      }

      // 첫 페이지는 앱 공용 폴러로 읽어 배지 등 다른 구독자와 결과를 나눈다.
      // 폴링 결과는 구독 콜백이 반영하므로 여기서는 처음 불러올 때만 목록을 바꾼다.
      const subscription = sharesSubscriptionRef.current;
      const result = await (subscription ? subscription.refresh() : getHistoryReels());
      if (!silent || !subscription) await applyFirstPage(result, !silent);
      if (!silent && !historyViewedRef.current) {
        historyViewedRef.current = true;
        requestAnimationFrame(() => trackHistoryViewed(posthog, result.reels.length ? 'list' : 'empty'));
      }
    } catch {
      // 처음 불러올 때만 오류 화면을 보인다. 이전 기록 불러오기 실패는 목록 아래에서,
      // 폴링과 재시도 뒤 다시 읽기 실패는 목록을 유지한 채 다음 폴링에 맡긴다.
      if (nextCursor) setLoadMoreFailed(true);
      else if (silent) showErrorIfEmpty();
      else setError(true);
      if (!nextCursor && !silent && !historyViewedRef.current) {
        historyViewedRef.current = true;
        requestAnimationFrame(() => trackHistoryViewed(posthog, 'error'));
      }
    } finally {
      if (nextCursor) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      } else {
        setLoading(false);
      }
    }
  }, [applyFirstPage, guestReels, posthog, showErrorIfEmpty]);

  // load가 이 구독으로 첫 페이지를 읽으므로 아래 첫 불러오기 effect보다 먼저 돌아야 한다.
  useEffect(() => {
    if (!isActive || guestReels !== undefined) return;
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
  }, [applyFirstPage, guestReels, isActive, showErrorIfEmpty]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  /** 다음 페이지를 받는다. 다음 페이지가 없거나 받는 중이면 받지 않고 false를 돌려준다. */
  const loadMore = () => {
    if (!cursor || loadingMoreRef.current) return false;
    load(cursor).catch(() => undefined);
    return true;
  };

  /** 받지 못한 다음 페이지를 다시 받는다. 그사이 폴링으로 커서가 없어졌으면 처음부터 받는다. */
  const retryLoadMore = () => {
    load(cursor).catch(() => undefined);
  };

  return {
    reels,
    loading,
    error,
    loadingMore,
    loadMoreFailed,
    hasMore: Boolean(cursor),
    /** 처음부터 다시 받는다. */
    reload: () => load(),
    loadMore,
    retryLoadMore,
    /** 불러오는 중 문구 없이 첫 페이지를 다시 받는다. */
    refresh: () => load(undefined, true),
    /** 재시도로 접수된 공유를 서버 응답보다 먼저 보여 준다. */
    addAcceptedReel: (accepted: HistoryReel) =>
      setReels(current => putAcceptedReel(current, accepted)),
    markReported: (reelId: string) =>
      setReels(current =>
        current.map(item => (item.id === reelId ? {...item, reported: true} : item)),
      ),
  };
}
