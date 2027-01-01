import {useEffect, useRef, useState} from 'react';
import {usePostHog} from 'posthog-react-native';
import {v4 as uuidv4} from 'uuid';

import {
  toExtractionFailureType,
  trackExtractionRequestFinished,
  trackExtractionRequestStarted,
} from '../../../analytics/placeExtractionEvents';
import {normalizeReelError} from '../../../entities/content/errors';
import {retryHistoryReelExtraction} from '../../../entities/content/history-api';
import type {HistoryReel} from '../../../entities/content/types';
import {showAlert} from '../../../lib/app-alert';
import {setLastSeenHistorySnapshot} from '../../../lib/history-notification-storage';

/**
 * 서버가 재시도를 받지 않는 같은 분석 버전 실패(MEDIA400_016)를 처리 중으로 보여 주는 시간.
 * 이 시간이 지나면 서버 상태(실패)로 돌아와 다시 시도한 뒤 또 실패한 것처럼 보인다.
 */
const SILENT_RETRY_PROCESSING_MS = 6000;

/** 같은 분석 버전이라 서버가 재시도를 받지 않았다는 오류 코드. 사용자에게는 알리지 않는다. */
const RETRY_NOT_ELIGIBLE_ERROR_CODE = 'MEDIA400_016';

type UseHistoryRetryOptions = {
  /** 재시도를 보낸 뒤 실패 상세를 닫는다. 보내지 못했으면 부르지 않는다. */
  onCloseDetail: () => void;
  /** 접수된 공유를 서버 응답보다 먼저 보여 준다. */
  addAcceptedReel: (accepted: HistoryReel) => void;
  /** 히스토리 응답의 첫 페이지를 다시 받는다. */
  refresh: () => Promise<void>;
};

/** 실패한 공유의 장소 추출을 다시 요청한다. */
export function useHistoryRetry({
  onCloseDetail,
  addAcceptedReel,
  refresh,
}: UseHistoryRetryOptions) {
  const posthog = usePostHog();
  // 같은 분석 버전이라 서버가 재시도를 받지 않은 공유. 정해진 시간 동안 처리 중으로 그린다.
  const [silentRetryIds, setSilentRetryIds] = useState<ReadonlySet<string>>(() => new Set());
  const silentRetryTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = silentRetryTimersRef.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);

  const showAsProcessing = (reelId: string) => {
    const timers = silentRetryTimersRef.current;
    const previous = timers.get(reelId);
    if (previous) clearTimeout(previous);
    setSilentRetryIds(current => new Set(current).add(reelId));
    timers.set(reelId, setTimeout(() => {
      timers.delete(reelId);
      setSilentRetryIds(current => {
        const next = new Set(current);
        next.delete(reelId);
        return next;
      });
    }, SILENT_RETRY_PROCESSING_MS));
  };

  /**
   * 재시도도 새 공유와 같은 길을 탄다. 접수에 성공하면 목록으로 돌아가 바로 한 번 읽고,
   * 이후 상태는 목록 폴링이 갱신한다. 실패하면 실패 상세에 머문 채 안내한다.
   */
  const retry = async (reel: HistoryReel) => {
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
        onCloseDetail();
        showAsProcessing(reel.id);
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

    onCloseDetail();
    // 같은 게시물을 다시 처리하므로 접수된 공유는 실패 카드의 내용으로 바로 보여 준다.
    // 생성 시각 등 서버 값은 이어지는 목록 조회가 같은 ID로 덮어쓴다.
    if (!response.reused) {
      addAcceptedReel({
        ...reel,
        id: response.reelId,
        processing_status: response.status,
        failure_reason: null,
        created_at: new Date().toISOString(),
      });
    }
    await refresh();
  };

  return {silentRetryIds, retry};
}
