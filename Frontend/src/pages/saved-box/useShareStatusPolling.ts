import { useEffect, useRef } from 'react';

import { normalizeReelError } from '../../entities/content/errors';
import { subscribeRecentShares } from '../../entities/content/recent-shares-poller';
import type { HistoryReel } from '../../entities/content/types';
import { announce } from '../../lib/accessibility';
import {
  getSharedSaveState,
  setSharedSaveState,
} from '../../lib/reel-save-state';
import { toProcessingReel } from './shareProgress';
import { SHARE_STILL_PROCESSING_MESSAGE } from './shareStatusMessages';

const REEL_POLL_INTERVAL_MS = 3000;
const REEL_POLL_TIMEOUT_MS = 90_000;
const REEL_POLL_FAILURE_LIMIT = 3;
// 장소 찾기가 이만큼 지나도 끝나지 않으면 멈춘 게 아니라고 한 번 알립니다.
const SHARE_STILL_PROCESSING_ANNOUNCE_MS = 10_000;

type UseShareStatusPollingOptions = {
  /** 장소를 찾는 중인 공유입니다. null이면 확인하지 않습니다. */
  reelId: string | null;
  /** 그 공유를 만든 시각입니다. 확인을 시작할 때의 값부터 90초 제한과 10초 안내를 잽니다. */
  createdAt: string | undefined;
  /** 90초가 지났거나 더 확인할 수 없으면 부릅니다. 받은 쪽이 reelId를 null로 바꿉니다. */
  onStop: () => void;
  /** 로그인이 만료돼 확인하지 못하면 부릅니다. */
  onRequireLogin?: () => void;
};

/**
 * 장소를 찾는 중인 공유의 상태를 3초마다 확인해 공유 상태(setSharedSaveState)에 넣습니다.
 * 10초가 지나도 끝나지 않으면 아직 찾고 있다고 스크린 리더로 한 번 알립니다.
 */
export function useShareStatusPolling({
  reelId,
  createdAt,
  onStop,
  onRequireLogin,
}: UseShareStatusPollingOptions) {
  const startedAtRef = useRef<number | null>(null);
  const failureCountRef = useRef(0);
  const remindedReelIdsRef = useRef(new Set<string>());

  useEffect(() => {
    if (!reelId) {
      startedAtRef.current = null;
      failureCountRef.current = 0;
      return;
    }

    let isActive = true;
    const persistedStartedAt = Date.parse(createdAt ?? '');
    startedAtRef.current ??= Number.isFinite(persistedStartedAt)
      ? Math.min(persistedStartedAt, Date.now())
      : Date.now();
    const poll = async (recentReels: Promise<HistoryReel[]>) => {
      if (!isActive) return;
      if (
        Date.now() - (startedAtRef.current ?? Date.now()) >=
        REEL_POLL_TIMEOUT_MS
      ) {
        onStop();
        return;
      }
      try {
        // 서버에 단건 상태 조회 API가 없어 공유 목록 첫 페이지에서 찾습니다.
        const reel = (await recentReels).find(item => item.id === reelId);
        const nextStatus = reel ? toProcessingReel(reel) : null;

        if (isActive && !nextStatus) {
          if (__DEV__) {
            console.warn('[InstagramShare][status-response]', {
              reelId,
              result: null,
            });
          }
          failureCountRef.current += 1;
          if (failureCountRef.current >= REEL_POLL_FAILURE_LIMIT) {
            onStop();
          }
          return;
        }

        if (isActive && nextStatus) {
          failureCountRef.current = 0;
          if (__DEV__) {
            console.info('[InstagramShare][status-response]', {
              reelId: nextStatus.id,
              status: nextStatus.processing_status,
              failureReason: nextStatus.failure_reason,
            });
          }
          // 진행 카드를 바꾸고, 끝났으면 폴링을 멈추는 일은 useShareProgress가 공유 상태를 구독해서 합니다.
          const sharedState = getSharedSaveState();
          if (sharedState?.reel.id === nextStatus.id) {
            setSharedSaveState({
              ...sharedState,
              status: nextStatus.processing_status,
              reel: nextStatus,
            });
          }
        }
      } catch (pollError) {
        if (isActive) {
          failureCountRef.current += 1;
          const normalizedError = normalizeReelError(pollError);
          if (__DEV__) {
            console.warn('[InstagramShare][status-error]', {
              reelId,
              errorCode: normalizedError.errorCode ?? null,
              message: normalizedError.message,
              attempt: failureCountRef.current,
            });
          }
          if (normalizedError.errorCode === 'AUTH401_001') onRequireLogin?.();
          if (
            normalizedError.errorCode === 'AUTH401_001' ||
            normalizedError.errorCode === 'AUTH403_001' ||
            !normalizedError.retryable ||
            failureCountRef.current >= REEL_POLL_FAILURE_LIMIT
          ) {
            onStop();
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
  }, [createdAt, onRequireLogin, onStop, reelId]);

  useEffect(() => {
    if (!reelId || remindedReelIdsRef.current.has(reelId)) return;
    // 진행 중에는 반복해 읽지 않고, 오래 걸릴 때만 한 번 알립니다. 끝나면 정리되어 읽지 않아요.
    const startedAt = startedAtRef.current ?? Date.now();
    const timeoutId = setTimeout(() => {
      remindedReelIdsRef.current.add(reelId);
      announce(SHARE_STILL_PROCESSING_MESSAGE, {queue: true});
    }, Math.max(0, SHARE_STILL_PROCESSING_ANNOUNCE_MS - (Date.now() - startedAt)));
    return () => clearTimeout(timeoutId);
  }, [reelId]);
}
