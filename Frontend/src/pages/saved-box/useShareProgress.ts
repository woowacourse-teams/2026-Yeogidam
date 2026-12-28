import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePostHog } from 'posthog-react-native';
import { v4 as uuidv4 } from 'uuid';

import { trackActionFinished } from '../../analytics/uiEvents';
import {
  getReelProcessingStatus,
  normalizeInstagramContentUrl,
  saveContent,
} from '../../entities/content/api';
import { normalizeReelError } from '../../entities/content/errors';
import { getHistoryReelPlaceCount } from '../../entities/content/history-api';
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
import { announce } from '../../lib/accessibility';
import {
  getSharedSaveState,
  setSharedSaveState,
  subscribeSharedSaveState,
} from '../../lib/reel-save-state';
import { clearShareResult } from '../../lib/share-intent';
import type { SaveLinkResult } from './components/LinkDialogSection';
import {
  getShareCompletedMessage,
  SHARE_FAILED_MESSAGE,
  SHARE_PROCESSING_MESSAGE,
  SHARE_STILL_PROCESSING_MESSAGE,
} from './shareStatusMessages';

const REEL_POLL_INTERVAL_MS = 3000;
const REEL_POLL_TIMEOUT_MS = 90_000;
const REEL_POLL_FAILURE_LIMIT = 3;
// 공용 폴러는 구독자 중 가장 짧은 주기를 따릅니다. 최근 공유 행은 하단 탭 바(5초)나
// 링크 처리 폴링(3초)이 읽은 결과를 받아 쓰면 되므로, 자체 주기는 길게 잡아 요청을 늘리지 않습니다.
const RECENT_SHARES_INTERVAL_MS = 60_000;
// 공유 시트에서 앱으로 돌아온 직후 VoiceOver가 화면을 다 읽을 때까지 기다리는 시간입니다.
const SHARE_PROCESSING_ANNOUNCE_DELAY_MS = 1000;
// 장소 찾기가 이만큼 지나도 끝나지 않으면 멈춘 게 아니라고 한 번 알립니다.
const SHARE_STILL_PROCESSING_ANNOUNCE_MS = 10_000;

// 폴링은 대부분 같은 목록을 돌려줍니다. 내용이 같으면 이전 배열을 그대로 써서 보관함 전체를 다시 그리지 않습니다.
function isSameHistoryReels(current: HistoryReel[], next: HistoryReel[]) {
  return (
    current.length === next.length &&
    current.every((reel, index) => {
      const nextReel = next[index] as Record<string, unknown>;
      const keys = Object.keys(reel);
      return (
        keys.length === Object.keys(nextReel).length &&
        keys.every(key => (reel as Record<string, unknown>)[key] === nextReel[key])
      );
    })
  );
}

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
  const reelPollStartedAtRef = useRef<number | null>(null);
  const reelPollFailureCountRef = useRef(0);
  // 같은 공유의 결과를 폴링마다 다시 읽지 않도록 안내한 공유 ID를 기억합니다.
  const announcedResultIdsRef = useRef(new Set<string>());
  const announcedProcessingKeysRef = useRef(new Set<string>());
  const remindedProcessingIdsRef = useRef(new Set<string>());
  // 이 화면에서 장소 찾기를 시작한 공유입니다. 상태 확인 폴링이 90초 뒤 멈춰도
  // 최근 공유 목록에서 끝난 것을 보고 결과를 안내합니다.
  const watchedReelIdsRef = useRef(new Set<string>());
  const shareAnnounceTimersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = shareAnnounceTimersRef.current;
    return () => timers.forEach(clearTimeout);
  }, []);
  // 진행 상태가 링 색으로만 보이므로, 장소 찾기가 끝나거나 실패하면 스크린 리더로도 알립니다.
  const announceExtractionResult = useCallback(
    async (reelId: string, status: 'COMPLETED' | 'FAILED') => {
      if (announcedResultIdsRef.current.has(reelId)) return;
      announcedResultIdsRef.current.add(reelId);
      if (status === 'FAILED') {
        announce(SHARE_FAILED_MESSAGE);
        return;
      }
      let placeCount: number | null = null;
      try {
        placeCount = await getHistoryReelPlaceCount(reelId);
      } catch {
        // 장소 수를 못 읽어도 끝났다는 사실은 알립니다.
      }
      announce(getShareCompletedMessage(placeCount));
    },
    [],
  );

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
        let currentStatus: ReelProcessingStatus | null;
        try {
          currentStatus = await getReelProcessingStatus(state.reel.id);
        } catch (statusError) {
          throw normalizeReelError(statusError);
        }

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

      const hasRealReelId = !state.reel.id.startsWith('share-');
      const isShareInProgress =
        state.status === 'PENDING' || state.status === 'PROCESSING';
      // 공유 시트에서 보낸 링크는 이 화면에서 시작한 동작이 아니라 포커스는 그대로 두고 읽어만 줍니다.
      const announceShareProcessing = () => {
        if (state.source !== 'instagram_share') return;
        const key = state.shareResultId ?? state.url;
        if (announcedProcessingKeysRef.current.has(key)) return;
        announcedProcessingKeysRef.current.add(key);
        // 공유 시트에서 앱으로 막 돌아온 때라 VoiceOver가 화면을 읽는 중이에요. 바로 안내하면 버려지므로
        // 잠시 기다렸다가 읽던 내용 뒤에 이어 읽게 합니다.
        const timer = setTimeout(() => {
          shareAnnounceTimersRef.current.delete(timer);
          announce(SHARE_PROCESSING_MESSAGE, {queue: true});
        }, SHARE_PROCESSING_ANNOUNCE_DELAY_MS);
        shareAnnounceTimersRef.current.add(timer);
      };
      if (isShareInProgress && !hasRealReelId) {
        // Share Extension이 현재 requestId/URL로 API 응답을 기다리는 실제 상태입니다.
        // reelId가 오기 전에는 상태 API를 호출하지 않고 응답 대기 카드만 표시합니다.
        setProcessingReelId(null);
        setProcessingReel(state.reel);
        announceShareProcessing();
        return;
      }

      const verificationKey = `${state.reel.id}:${state.reel.created_at}`;
      if (
        state.source === 'instagram_share' &&
        (state.status === 'PENDING' || state.status === 'PROCESSING') &&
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

      setProcessingReelId(
        (state.status === 'PROCESSING' || state.status === 'PENDING') &&
          hasRealReelId
          ? state.reel.id
          : null,
      );
      setProcessingReel(state.reel);
      if (isShareInProgress && hasRealReelId) {
        watchedReelIdsRef.current.add(state.reel.id);
        announceShareProcessing();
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

    applySharedState(getSharedSaveState());
    const unsubscribe = subscribeSharedSaveState(applySharedState);
    return () => {
      isActive = false;
      unsubscribe();
    };
  }, [isGuest]);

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
      reel: {
        id: `manual-${Date.now()}`,
        processing_status: 'PROCESSING',
        failure_reason: null,
        instagram_thumbnail_url: null,
        created_at: new Date().toISOString(),
      },
    });
    try {
      const response = await saveContent(value, 'url_input', uuidv4());
      // REEL-01의 200 FAILED 결과는 reused 값과 관계없이 재시도 UI를 표시합니다.
      setSharedSaveState({
        url: normalizedUrl,
        status: response.status,
        source: 'url_input',
        reused: response.reused,
        reel: {
          id: response.reelId,
          processing_status: response.status,
          failure_reason: response.failureReason ?? null,
          instagram_thumbnail_url: null,
          created_at: new Date().toISOString(),
        },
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
        announcedResultIdsRef.current.add(response.reelId);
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
        reel: {
          id: `manual-failed-${Date.now()}`,
          processing_status: 'FAILED',
          failure_reason: normalizedError.errorCode,
          instagram_thumbnail_url: null,
          created_at: new Date().toISOString(),
        },
      });
      return {
        status: 'failed',
        message: normalizedError.message,
        requiresLogin: normalizedError.errorCode === 'AUTH401_001',
      };
    }
  };

  useEffect(() => {
    if (!processingReelId) {
      reelPollStartedAtRef.current = null;
      reelPollFailureCountRef.current = 0;
      return;
    }

    if (processingReel?.processing_status === 'FAILED') {
      reelPollStartedAtRef.current = null;
      reelPollFailureCountRef.current = 0;
      return;
    }

    let isActive = true;
    const persistedStartedAt = Date.parse(processingReel?.created_at ?? '');
    reelPollStartedAtRef.current ??= Number.isFinite(persistedStartedAt)
      ? Math.min(persistedStartedAt, Date.now())
      : Date.now();
    const poll = async (recentReels: Promise<HistoryReel[]>) => {
      if (!isActive) return;
      if (
        Date.now() - (reelPollStartedAtRef.current ?? Date.now()) >=
        REEL_POLL_TIMEOUT_MS
      ) {
        if (isActive) {
          setProcessingReelId(null);
        }
        return;
      }
      try {
        let nextStatus: ReelProcessingStatus | null;
        try {
          // 서버에 단건 상태 조회 API가 없어 공유 목록 첫 페이지에서 찾습니다.
          const reel = (await recentReels).find(
            item => item.id === processingReelId,
          );
          nextStatus = reel
            ? {
                id: reel.id,
                processing_status: reel.processing_status,
                failure_reason: reel.failure_reason,
                instagram_thumbnail_url: reel.instagram_thumbnail_url,
                created_at: reel.created_at,
              }
            : null;
        } catch (statusError) {
          throw normalizeReelError(statusError);
        }

        if (isActive && !nextStatus) {
          if (__DEV__) {
            console.warn('[InstagramShare][status-response]', {
              reelId: processingReelId,
              result: null,
            });
          }
          reelPollFailureCountRef.current += 1;
          if (reelPollFailureCountRef.current >= REEL_POLL_FAILURE_LIMIT) {
            setProcessingReelId(null);
          }
          return;
        }

        if (isActive && nextStatus) {
          reelPollFailureCountRef.current = 0;
          setProcessingReel(nextStatus);
          if (__DEV__) {
            console.info('[InstagramShare][status-response]', {
              reelId: nextStatus.id,
              status: nextStatus.processing_status,
              failureReason: nextStatus.failure_reason,
            });
          }
          const sharedState = getSharedSaveState();
          if (sharedState?.reel.id === nextStatus.id) {
            setSharedSaveState({
              ...sharedState,
              status: nextStatus.processing_status,
              reel: nextStatus,
            });
          }
          if (
            nextStatus.processing_status === 'COMPLETED' ||
            nextStatus.processing_status === 'FAILED'
          ) {
            announceExtractionResult(
              nextStatus.id,
              nextStatus.processing_status,
            ).catch(() => undefined);
          }
          if (nextStatus.processing_status === 'COMPLETED') {
            setProcessingReelId(null);
          }
        }
      } catch (pollError) {
        if (isActive) {
          reelPollFailureCountRef.current += 1;
          const normalizedError = normalizeReelError(pollError);
          if (__DEV__) {
            console.warn('[InstagramShare][status-error]', {
              reelId: processingReelId,
              errorCode: normalizedError.errorCode ?? null,
              message: normalizedError.message,
              attempt: reelPollFailureCountRef.current,
            });
          }
          if (normalizedError.errorCode === 'AUTH401_001') {
            setProcessingReelId(null);
            onRequireLogin?.();
          } else if (normalizedError.errorCode === 'AUTH403_001') {
            setProcessingReelId(null);
          } else if (
            !normalizedError.retryable ||
            reelPollFailureCountRef.current >= REEL_POLL_FAILURE_LIMIT
          ) {
            setProcessingReelId(null);
          }
        }
      }
    };

    // 앱 전체가 같이 쓰는 공유 목록 폴러를 3초 주기로 구독합니다.
    const subscription = subscribeRecentShares({
      intervalMs: REEL_POLL_INTERVAL_MS,
      onResult: ({ reels }) => {
        poll(Promise.resolve(reels)).catch(() => undefined);
      },
      onError: pollError => {
        poll(Promise.reject(pollError)).catch(() => undefined);
      },
    });
    return () => {
      isActive = false;
      subscription.unsubscribe();
    };
  }, [
    announceExtractionResult,
    onRequireLogin,
    processingReel?.created_at,
    processingReel?.id,
    processingReel?.processing_status,
    processingReelId,
  ]);

  const processingStatus = processingReel?.processing_status;
  useEffect(() => {
    if (
      !processingReelId ||
      (processingStatus !== 'PENDING' && processingStatus !== 'PROCESSING') ||
      remindedProcessingIdsRef.current.has(processingReelId)
    ) {
      return;
    }
    // 진행 중에는 반복해 읽지 않고, 오래 걸릴 때만 한 번 알립니다. 끝나면 정리되어 읽지 않아요.
    const startedAt = reelPollStartedAtRef.current ?? Date.now();
    const timeoutId = setTimeout(() => {
      remindedProcessingIdsRef.current.add(processingReelId);
      announce(SHARE_STILL_PROCESSING_MESSAGE, {queue: true});
    }, Math.max(0, SHARE_STILL_PROCESSING_ANNOUNCE_MS - (Date.now() - startedAt)));
    return () => clearTimeout(timeoutId);
  }, [processingReelId, processingStatus]);

  useEffect(() => {
    if (isGuest) {
      setSharedReels([]);
      return;
    }
    const subscription = subscribeRecentShares({
      intervalMs: RECENT_SHARES_INTERVAL_MS,
      onResult: ({ reels }) => {
        setSharedReels(current => (isSameHistoryReels(current, reels) ? current : reels));
        reels.forEach(reel => {
          if (
            watchedReelIdsRef.current.has(reel.id) &&
            (reel.processing_status === 'COMPLETED' || reel.processing_status === 'FAILED')
          ) {
            watchedReelIdsRef.current.delete(reel.id);
            announceExtractionResult(reel.id, reel.processing_status).catch(() => undefined);
          }
        });
      },
    });
    return () => subscription.unsubscribe();
  }, [announceExtractionResult, isGuest]);

  // 방금 저장한 릴스는 서버 목록에 잡히기 전에도 "최근 공유" 줄에 보여 줍니다.
  // 서버가 접수한 실패 항목은 보여 주되, 요청 자체가 실패한 임시 카드는 숨깁니다.
  // 공유 확장의 실패 결과는 기기에 남아 앱을 켤 때 복원되므로 서버 목록에 있을 때만 보여 줍니다.
  const recentRowReels = useMemo(() => {
    if (
      !processingReel ||
      (processingReel.processing_status === 'FAILED' &&
        (processingReel.id.startsWith('manual-failed-') ||
          getSharedSaveState()?.source !== 'url_input')) ||
      sharedReels.some(reel => reel.id === processingReel.id)
    ) {
      return sharedReels;
    }
    const pendingReel: HistoryReel = {
      id: processingReel.id,
      instagram_url: null,
      instagram_title: null,
      instagram_description: null,
      instagram_author_username: null,
      instagram_thumbnail_url: processingReel.instagram_thumbnail_url,
      processing_status: processingReel.processing_status,
      failure_reason: null,
      save_mode: null,
      created_at: processingReel.created_at,
    };
    return [pendingReel, ...sharedReels];
  }, [processingReel, sharedReels]);

  return { sharedReels, recentRowReels, saveLink };
}
