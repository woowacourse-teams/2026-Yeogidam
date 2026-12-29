import { useCallback, useEffect, useRef } from 'react';

import { getHistoryReelPlaceCount } from '../../entities/content/history-api';
import type { HistoryReel } from '../../entities/content/types';
import { announce } from '../../lib/accessibility';
import type { SharedSaveState } from '../../lib/reel-save-state';
import {
  getShareCompletedMessage,
  SHARE_FAILED_MESSAGE,
  SHARE_PROCESSING_MESSAGE,
} from './shareStatusMessages';

// 공유 시트에서 앱으로 돌아온 직후 VoiceOver가 화면을 다 읽을 때까지 기다리는 시간입니다.
const SHARE_PROCESSING_ANNOUNCE_DELAY_MS = 1000;

/**
 * 진행 상태가 링 색으로만 보이므로, 장소 찾기의 시작과 결과를 스크린 리더로 한 번씩 알립니다.
 * 돌려주는 함수는 다시 그려도 바뀌지 않아 effect에서 써도 구독을 다시 하지 않습니다.
 */
export function useShareAnnouncements() {
  const announcedProcessingKeysRef = useRef(new Set<string>());
  // 이 화면에서 장소 찾기를 본 공유입니다. 최근 공유 목록에서 끝난 것을 보면 결과를 안내합니다.
  // 상태 확인 폴링이 90초 뒤 멈춰도 안내합니다.
  const watchedReelIdsRef = useRef(new Set<string>());
  // 결과를 이미 안내했거나 안내하지 않을 공유입니다.
  const announcedResultIdsRef = useRef(new Set<string>());
  const timersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = timersRef.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  /** 공유 시트로 보낸 공유의 장소 찾기가 시작됐다고 알립니다. */
  const announceProcessing = useCallback((state: SharedSaveState) => {
    // 공유 시트에서 보낸 링크는 이 화면에서 시작한 동작이 아니라 포커스는 그대로 두고 읽어만 줍니다.
    if (state.source !== 'instagram_share') return;
    const key = state.shareResultId ?? state.url;
    if (announcedProcessingKeysRef.current.has(key)) return;
    announcedProcessingKeysRef.current.add(key);
    // 공유 시트에서 앱으로 막 돌아온 때라 VoiceOver가 화면을 읽는 중이에요. 바로 안내하면 버려지므로
    // 잠시 기다렸다가 읽던 내용 뒤에 이어 읽게 합니다.
    const timer = setTimeout(() => {
      timersRef.current.delete(timer);
      announce(SHARE_PROCESSING_MESSAGE, {queue: true});
    }, SHARE_PROCESSING_ANNOUNCE_DELAY_MS);
    timersRef.current.add(timer);
  }, []);

  /** 이 공유의 장소 찾기가 끝나면 결과를 알리도록 기억합니다. */
  const watchResult = useCallback((reelId: string) => {
    watchedReelIdsRef.current.add(reelId);
  }, []);

  /** 이 공유의 결과는 알리지 않습니다. */
  const skipResult = useCallback((reelId: string) => {
    announcedResultIdsRef.current.add(reelId);
  }, []);

  /** 최근 공유 가운데 기억해 둔 공유가 끝났으면 결과를 알립니다. */
  const announceResults = useCallback((reels: HistoryReel[]) => {
    reels.forEach(({ id, processing_status: status }) => {
      if (
        !watchedReelIdsRef.current.has(id) ||
        (status !== 'COMPLETED' && status !== 'FAILED')
      ) {
        return;
      }
      watchedReelIdsRef.current.delete(id);
      if (announcedResultIdsRef.current.has(id)) return;
      announcedResultIdsRef.current.add(id);
      if (status === 'FAILED') {
        announce(SHARE_FAILED_MESSAGE);
        return;
      }
      // 장소 수를 못 읽어도 끝났다는 사실은 알립니다.
      getHistoryReelPlaceCount(id)
        .catch(() => null)
        .then(placeCount => announce(getShareCompletedMessage(placeCount)));
    });
  }, []);

  return { announceProcessing, watchResult, skipResult, announceResults };
}
