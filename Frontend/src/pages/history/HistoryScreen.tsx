import { showAlert } from '../../lib/app-alert';
import {SwipeBackStack} from '../../components/navigation/SwipeBackStack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {BackHandler, Platform} from 'react-native';
import {usePostHog} from 'posthog-react-native';
import {useScreenAnalytics} from '../../analytics/uiEvents';
import {v4 as uuidv4} from 'uuid';
import {
  toExtractionFailureType,
  trackExtractionRequestFinished,
  trackExtractionRequestStarted,
  trackHistoryViewed,
} from '../../analytics/placeExtractionEvents';
import {
  getHistoryReels,
  retryHistoryReelExtraction,
} from '../../entities/content/history-api';
import {normalizeReelError} from '../../entities/content/errors';
import {
  subscribeRecentShares,
  type RecentSharesSnapshot,
  type RecentSharesSubscription,
} from '../../entities/content/recent-shares-poller';
import type {
  HistoryCursor,
  HistoryReel,
  HistoryReelDetail,
} from '../../entities/content/types';
import {setLastSeenHistorySnapshot} from '../../lib/history-notification-storage';
import {getSharedSaveState, setSharedSaveState} from '../../lib/reel-save-state';
import {HistoryFailureDetailSection} from './components/HistoryFailureDetailSection';
import {
  HistoryListSection,
  type HistoryScrollOnReturn,
} from './components/HistoryListSection';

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

/** 처리 중 항목의 상태도 앱 공용 목록 폴링 하나로 갱신한다(단건 폴링 없음). */
const LIST_POLL_INTERVAL_MS = 3000;

/**
 * 서버가 재시도를 받지 않는 같은 분석 버전 실패(MEDIA400_016)를 처리 중으로 보여 주는 시간.
 * 이 시간이 지나면 서버 상태(실패)로 돌아와 다시 시도한 뒤 또 실패한 것처럼 보인다.
 */
const SILENT_RETRY_PROCESSING_MS = 6000;

/** 같은 분석 버전이라 서버가 재시도를 받지 않았다는 오류 코드. 사용자에게는 알리지 않는다. */
const RETRY_NOT_ELIGIBLE_ERROR_CODE = 'MEDIA400_016';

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
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('history');
  // 아래 ref 3개와 불러오기 상태(cursor, loading, loadingMore, loadMoreFailed, error)는 목록만 그리지만,
  // 첫 페이지·더 보기·폴링·재시도 함수가 바꾸므로 그 함수들과 함께 Screen에 둔다. 불러오기 로직은 기준 2에서 다시 본다.
  const historyViewedRef = useRef(false);
  // 상태값은 다음 렌더까지 바뀌지 않으므로 같은 커서의 더 보기가 겹치지 않게 ref로 막는다.
  const loadingMoreRef = useRef(false);
  // 첫 페이지 다음까지 읽었으면 커서는 더 보기만 갱신한다.
  const hasLoadedMoreRef = useRef(false);
  // 🤝 서버에서 받은 공유 목록. 목록 영역이 그리고, 실패 상세의 재시도(새 공유 끼우기)와 제보(제보함 표시)가 바꿉니다.
  const [reels, setReels] = useState<HistoryReel[]>(guestReels ?? []);
  const [cursor, setCursor] = useState<HistoryCursor | null>(null);
  const [loading, setLoading] = useState(guestReels === undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [error, setError] = useState(false);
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
  // 🤝 같은 분석 버전이라 서버가 재시도를 받지 않은 항목. 실패 상세의 재시도가 넣고, 목록 영역이 잠시 처리 중으로 그립니다.
  const [silentRetryIds, setSilentRetryIds] = useState<ReadonlySet<string>>(() => new Set());
  const silentRetryTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = silentRetryTimersRef.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);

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

  // 폴링 실패 시 이미 보이는 목록을 지우지 않도록 목록이 있는지 기억한다.
  const hasReelsRef = useRef(false);
  hasReelsRef.current = reels.length > 0;

  const showErrorIfEmpty = useCallback(() => {
    if (!hasReelsRef.current) setError(true);
  }, []);

  const sharesSubscriptionRef = useRef<RecentSharesSubscription | null>(null);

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
    setReels(current => {
      if (replace) return result.reels;
      const refreshedIds = new Set(result.reels.map(item => item.id));
      return [
        ...result.reels,
        ...current.filter(item => !refreshedIds.has(item.id)),
      ];
    });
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
        setReels(current => {
          // 폴링으로 첫 페이지 경계가 밀리면 이미 가진 항목이 다음 페이지에 다시 올 수 있다.
          const currentIds = new Set(current.map(item => item.id));
          return [...current, ...result.reels.filter(item => !currentIds.has(item.id))];
        });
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
      // 폴링·재시도 뒤 다시 읽기 실패는 목록을 유지한 채 다음 폴링에 맡긴다.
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

  /**
   * 재시도도 새 공유와 같은 길을 탄다. 접수에 성공하면 목록으로 돌아가 바로 한 번 읽고,
   * 이후 상태는 목록 폴링이 갱신한다. 실패하면 실패 상세에 머문 채 안내한다.
   */
  const retryHistoryReel = useCallback(async (reel: HistoryReel) => {
    const requestId = uuidv4();
    trackExtractionRequestStarted(posthog, {
      requestId,
      source: 'history_retry',
    });
    let response: Awaited<ReturnType<typeof retryHistoryReelExtraction>>;
    try {
      // 서버 재시도 API는 같은 게시물로 새 공유를 만들고(이미 추출 중이면 그 공유를) 돌려준다.
      response = await retryHistoryReelExtraction(reel.id);
    } catch (retryError) {
      const normalized = normalizeReelError(retryError);
      trackExtractionRequestFinished(posthog, {
        requestId,
        source: 'history_retry',
        outcome: 'request_failed',
        failureType: toExtractionFailureType(normalized),
        responseStatus: normalized.status,
      });
      // 같은 분석 버전이면 서버는 400 + errorCode 'MEDIA400_016'("현재 분석 버전에서는 재시도가
      // 불가능합니다.")으로 재시도를 받지 않는다. 사용자가 알 필요 없는 내부 사정이라 문구 없이
      // 목록으로 돌아가 잠시 처리 중으로 보여 준다. 다른 실패는 아래에서 그대로 안내한다.
      if (normalized.errorCode === RETRY_NOT_ELIGIBLE_ERROR_CODE) {
        setScrollOnReturn('reset');
        setSelectedFailure(false);
        setSelectedReel(null);
        onInitialFailureExit?.();
        const timers = silentRetryTimersRef.current;
        const previous = timers.get(reel.id);
        if (previous) clearTimeout(previous);
        setSilentRetryIds(current => new Set(current).add(reel.id));
        timers.set(reel.id, setTimeout(() => {
          timers.delete(reel.id);
          setSilentRetryIds(current => {
            const next = new Set(current);
            next.delete(reel.id);
            return next;
          });
        }, SILENT_RETRY_PROCESSING_MS));
        return;
      }
      // 그 밖의 MEDIA400_xxx(재시도 불가 등)는 서버 문구를 그대로 보여준다.
      showAlert(
        '다시 시도하지 못했어요',
        normalized.errorCode?.startsWith('MEDIA')
          ? normalized.message
          : '잠시 후 다시 시도해주세요.',
      );
      return;
    }
    // 2xx 응답이면 응답 안의 추출 상태가 FAILED여도 응답 수신으로 기록한다.
    trackExtractionRequestFinished(posthog, {
      requestId,
      source: 'history_retry',
      outcome: 'response_received',
      contentId: response.reelId,
    });

    // 이 화면에서 바로 보게 되므로 대기함으로 돌아갈 때 안 읽은 히스토리로 표시하지 않는다.
    await setLastSeenHistorySnapshot({
      id: response.reelId,
      status: response.status,
    }).catch(() => undefined);

    // 새 항목이 맨 위에 생기므로 실패 항목의 스크롤 위치로 되돌리지 않는다.
    setScrollOnReturn('reset');
    setSelectedFailure(false);
    setSelectedReel(null);
    onInitialFailureExit?.();
    // 같은 게시물을 다시 처리하므로 접수된 공유는 실패 카드의 내용으로 바로 보여 준다.
    // 생성 시각 등 서버 값은 이어지는 목록 조회가 같은 ID로 덮어쓴다.
    if (!response.reused) {
      const acceptedReel: HistoryReel = {
        ...reel,
        id: response.reelId,
        processing_status: response.status,
        failure_reason: null,
        created_at: new Date().toISOString(),
      };
      setReels(current =>
        current.some(item => item.id === acceptedReel.id)
          ? current.map(item => (item.id === acceptedReel.id ? acceptedReel : item))
          : [acceptedReel, ...current],
      );
    }
    await load(undefined, true);
  }, [load, onInitialFailureExit, posthog]);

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
          setReels(current => current.map(item => item.id === reelId ? {...item, reported: true} : item));
        }}
        onRetry={async () => {
          if (guestReels !== undefined) {
            onRequireLogin?.();
            return;
          }
          await retryHistoryReel(selectedReel as HistoryReel);
        }}
      />
  ) : null;

  const loadMore = () => {
    if (!cursor || loadingMoreRef.current) return;
    analytics.gesture('load_more');
    load(cursor).catch(() => undefined);
  };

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
      hasMore={Boolean(cursor)}
      isGuest={guestReels !== undefined}
      onPressBack={() => {
        analytics.button('back');
        onBack?.();
      }}
      getItemPress={getItemPress}
      onReachBottom={loadMore}
      onRetryLoad={() => {
        analytics.button('retry_load');
        load();
      }}
      onRetryLoadMore={() => {
        analytics.button('retry_load_more');
        load(cursor).catch(() => undefined);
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
