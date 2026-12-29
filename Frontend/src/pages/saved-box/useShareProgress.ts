import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePostHog } from 'posthog-react-native';
import { v4 as uuidv4 } from 'uuid';

import { trackActionFinished } from '../../analytics/uiEvents';
import {
  getReelProcessingStatus,
  normalizeInstagramContentUrl,
  saveContent,
} from '../../entities/content/api';
import { normalizeReelError } from '../../entities/content/errors';
import {
  getRecentSharesSnapshot,
  subscribeRecentShares,
} from '../../entities/content/recent-shares-poller';
import type {
  HistoryReel,
  ReelProcessingStatus,
} from '../../entities/content/types';
import {
  refreshSavedPlaces,
  refreshSavedPosts,
} from '../../entities/info/savedLibraryStore';
import {
  getSharedSaveState,
  setSharedSaveState,
  subscribeSharedSaveState,
} from '../../lib/reel-save-state';
import { clearShareResult } from '../../lib/share-intent';
import type { SaveLinkResult } from './components/LinkDialogSection';
import {
  createProcessingReel,
  getRecentRowReels,
  isSameHistoryReels,
  isTemporaryShareId,
} from './shareProgress';
import { useShareAnnouncements } from './useShareAnnouncements';
import { useShareStatusPolling } from './useShareStatusPolling';

// 공용 폴러는 구독자 중 가장 짧은 주기를 따릅니다. 최근 공유 행은 하단 탭 바(5초)나
// 링크 처리 폴링(3초)이 읽은 결과를 받아 쓰면 되므로, 자체 주기는 길게 잡아 요청을 늘리지 않습니다.
const RECENT_SHARES_INTERVAL_MS = 60_000;

/** 방금 완료된 공유의 장소와 게시물을 새로 받습니다. 저장 장소를 받았으면 true를 돌려줍니다. */
async function refreshCompletedShare() {
  const [placesResult] = await Promise.allSettled([
    refreshSavedPlaces({ force: true }),
    refreshSavedPosts({ force: true }),
  ]);
  return placesResult.status === 'fulfilled';
}

type UseShareProgressOptions = {
  isGuest: boolean;
  /** 로그인이 만료돼 처리 상태를 확인하지 못하면 부릅니다. */
  onRequireLogin?: () => void;
};

/**
 * 링크를 저장하고, 저장한 링크와 공유 시트로 보낸 공유의 장소 찾기가 끝날 때까지 상태를 확인해 스크린 리더로 알립니다.
 * 최근 공유 줄에 보여 줄 공유도 여기서 정합니다.
 */
export function useShareProgress({
  isGuest,
  onRequireLogin,
}: UseShareProgressOptions) {
  const posthog = usePostHog();
  // 탭을 다시 눌러 화면이 새로 마운트돼도 최근 공유 줄이 비지 않도록 폴러의 마지막 결과로 시작합니다.
  const [sharedReels, setSharedReels] = useState<HistoryReel[]>(
    () => (isGuest ? [] : getRecentSharesSnapshot()?.reels ?? []),
  );
  // 장소를 찾는 중인 공유입니다. processingReelId가 있는 동안 3초마다 상태를 확인하고, processingReel은 최근 공유 줄의 임시 카드에도 씁니다.
  const [processingReelId, setProcessingReelId] = useState<string | null>(null);
  const [processingReel, setProcessingReel] =
    useState<ReelProcessingStatus | null>(null);
  const { announceProcessing, watchResult, skipResult, announceResults } =
    useShareAnnouncements();

  useEffect(() => {
    if (isGuest) {
      return;
    }
    let isActive = true;
    const verifiedKeys = new Set<string>();
    const verificationInFlight = new Set<string>();

    const verifySharedReelBeforeShowing = async (
      state: NonNullable<ReturnType<typeof getSharedSaveState>>,
      verificationKey: string,
    ) => {
      verificationInFlight.add(verificationKey);
      try {
        // 토큰 갱신과 401 재시도는 Spring API 클라이언트가 처리합니다.
        const currentStatus = await getReelProcessingStatus(state.reel.id);

        if (!isActive) {
          return;
        }
        if (!currentStatus) {
          if (__DEV__) {
            console.warn('[InstagramShare][status-response]', {
              requestId: state.shareResultId ?? null,
              reelId: state.reel.id,
              result: null,
            });
          }
          setSharedSaveState(null);
          await clearShareResult(state.shareResultId);
          return;
        }

        verifiedKeys.add(verificationKey);
        verifiedKeys.add(`${currentStatus.id}:${currentStatus.created_at}`);
        if (__DEV__) {
          console.info('[InstagramShare][status-response]', {
            requestId: state.shareResultId ?? null,
            reelId: currentStatus.id,
            status: currentStatus.processing_status,
            failureReason: currentStatus.failure_reason,
          });
        }
        setSharedSaveState({
          ...state,
          status: currentStatus.processing_status,
          reel: currentStatus,
        });
      } catch (pollError) {
        const normalized = normalizeReelError(pollError);
        if (__DEV__) {
          console.warn('[InstagramShare][status-error]', {
            requestId: state.shareResultId ?? null,
            reelId: state.reel.id,
            errorCode: normalized.errorCode ?? null,
            message: normalized.message,
          });
        }
        // 앱 진입 시 상태를 확인하지 못한 경우 추측으로 카드를 표시하지 않습니다.
      } finally {
        verificationInFlight.delete(verificationKey);
      }
    };

    const refreshAfterExternalShare = async (requestId?: string) => {
      const hasPlaces = await refreshCompletedShare();
      // 받지 못했으면 남겨 두어, 다음에 앱을 켤 때 다시 확인합니다.
      if (hasPlaces && isActive) await clearShareResult(requestId);
    };

    const applySharedState = (state: ReturnType<typeof getSharedSaveState>) => {
      if (!state) {
        // 완료되어 소비했거나 새 공유 URL을 아직 찾지 못한 경우
        // 이전 요청의 진단 정보를 현재 요청처럼 남겨두지 않습니다.
        setProcessingReelId(null);
        setProcessingReel(null);
        return;
      }

      const isShareInProgress =
        state.status === 'PENDING' || state.status === 'PROCESSING';
      if (isShareInProgress && isTemporaryShareId(state.reel.id)) {
        // 링크 저장이나 Share Extension이 보낸 요청의 응답을 기다리는 상태입니다.
        // reelId가 오기 전에는 상태를 묻지 않고 응답 대기 카드만 표시합니다.
        setProcessingReelId(null);
        setProcessingReel(state.reel);
        announceProcessing(state);
        return;
      }

      const verificationKey = `${state.reel.id}:${state.reel.created_at}`;
      if (
        state.source === 'instagram_share' &&
        isShareInProgress &&
        !verifiedKeys.has(verificationKey)
      ) {
        setProcessingReelId(null);
        setProcessingReel(null);
        if (!verificationInFlight.has(verificationKey)) {
          verifySharedReelBeforeShowing(state, verificationKey).catch(
            () => undefined,
          );
        }
        return;
      }

      setProcessingReelId(isShareInProgress ? state.reel.id : null);
      setProcessingReel(state.reel);
      if (isShareInProgress) {
        watchResult(state.reel.id);
        announceProcessing(state);
      }
      if (state.status === 'COMPLETED') {
        if (state.source === 'instagram_share') {
          refreshAfterExternalShare(state.shareResultId).catch(() => undefined);
          setSharedSaveState(null);
        }
        // URL 입력으로 접수한 항목은 히스토리 목록에 나타날 때까지 유지합니다.
        // 즉시 완료 응답에서 상태를 지우면 목록 반영 전 잠시 카드가 사라집니다.
      }
    };

    // 구독하면 지금 상태도 바로 한 번 받습니다.
    const unsubscribe = subscribeSharedSaveState(applySharedState);
    return () => {
      isActive = false;
      unsubscribe();
    };
  }, [announceProcessing, isGuest, watchResult]);

  // 공유 상태(setSharedSaveState)만 바꾸면, 위에서 구독하는 applySharedState가 진행 카드와 상태 확인을 맞춥니다.
  // 입력창을 닫거나 오류를 보여 주는 일은 LinkDialogSection이 결과를 보고 합니다.
  const saveLink = async (value: string): Promise<SaveLinkResult> => {
    const normalizedUrl =
      normalizeInstagramContentUrl(value) ?? value.trim();
    // 새 링크 요청은 이전 릴스의 카드/폴링 상태를 이어받지 않습니다.
    setSharedSaveState({
      url: normalizedUrl,
      status: 'PROCESSING',
      source: 'url_input',
      reel: createProcessingReel({
        id: `manual-${Date.now()}`,
        status: 'PROCESSING',
      }),
    });
    try {
      const response = await saveContent(value, 'url_input', uuidv4());
      // REEL-01의 200 FAILED 결과는 reused 값과 관계없이 재시도 UI를 표시합니다.
      setSharedSaveState({
        url: normalizedUrl,
        status: response.status,
        source: 'url_input',
        reel: createProcessingReel({
          id: response.reelId,
          status: response.status,
          failureReason: response.failureReason,
        }),
      });
      trackActionFinished(posthog, 'link_save_request', 'success', {
        source: 'url_input',
        status: response.status,
        reused: response.reused ?? false,
      });
      if (response.status === 'COMPLETED') {
        // 이미 완료된 공유는 폴링을 기다리지 않고 바로 받습니다. 추출이 끝나 완료된 공유는 store가 폴러를 보고 받습니다.
        refreshCompletedShare().catch(() => undefined);
      }
      // 입력창이 닫힌 뒤 포커스가 갈 곳이 없으므로 방금 추가한 공유로 옮깁니다.
      // 썸네일 label이 진행 상태를 읽어 주므로 따로 안내하지 않습니다.
      if (response.status === 'COMPLETED' || response.status === 'FAILED') {
        skipResult(response.reelId);
      }
      return {status: 'saved', focusReelId: response.reelId};
      // v2 대기함 흐름 복원 시:
      // if (response.saveMode === 'REVIEW_QUEUE') onOpenInbox?.();
    } catch (submitError) {
      const normalizedError = normalizeReelError(submitError);
      trackActionFinished(posthog, 'link_save_request', 'failure', {
        source: 'url_input',
        failure_type: normalizedError.errorCode,
      });
      setSharedSaveState({
        url: normalizedUrl,
        status: 'FAILED',
        source: 'url_input',
        reel: createProcessingReel({
          id: `manual-failed-${Date.now()}`,
          status: 'FAILED',
          failureReason: normalizedError.errorCode,
        }),
      });
      return {
        status: 'failed',
        message: normalizedError.message,
        requiresLogin: normalizedError.errorCode === 'AUTH401_001',
      };
    }
  };

  const stopPolling = useCallback(() => setProcessingReelId(null), []);
  useShareStatusPolling({
    reelId: processingReelId,
    createdAt: processingReel?.created_at,
    onStop: stopPolling,
    onRequireLogin,
  });

  useEffect(() => {
    if (isGuest) {
      setSharedReels([]);
      return;
    }
    const subscription = subscribeRecentShares({
      intervalMs: RECENT_SHARES_INTERVAL_MS,
      onResult: ({ reels }) => {
        // 폴링은 대부분 같은 목록을 돌려줍니다. 내용이 같으면 이전 배열을 그대로 써서 보관함 전체를 다시 그리지 않습니다.
        setSharedReels(current => (isSameHistoryReels(current, reels) ? current : reels));
        announceResults(reels);
      },
    });
    return () => subscription.unsubscribe();
  }, [announceResults, isGuest]);

  const recentRowReels = useMemo(
    () =>
      getRecentRowReels({
        sharedReels,
        processingReel,
        saveSource: getSharedSaveState()?.source,
      }),
    [processingReel, sharedReels],
  );

  return { sharedReels, recentRowReels, saveLink };
}
