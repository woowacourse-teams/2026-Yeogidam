import { useEffect, useRef, useState } from 'react';

import { getHistoryReelPlaceCount } from '../../../entities/content/history-api';
import type { HistoryReel } from '../../../entities/content/types';

/**
 * 공유 목록 응답에는 장소 수가 없어서, 완료된 공유마다 한 번만 장소 수를 읽어 캐시합니다.
 * 실패하면 다시 시도하지 않고 마커 없이 보여 줍니다(폴링마다 재요청하지 않기 위해).
 */
export function useExtractedPlaceCounts(reels: HistoryReel[]) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const requestedIds = useRef(new Set<string>());
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    reels
      .filter(
        reel =>
          reel.processing_status === 'COMPLETED' &&
          !requestedIds.current.has(reel.id),
      )
      .forEach(reel => {
        requestedIds.current.add(reel.id);
        (async () => {
          try {
            const count = await getHistoryReelPlaceCount(reel.id);
            if (isMountedRef.current) {
              setCounts(current => ({ ...current, [reel.id]: count }));
            }
          } catch {
            // 개수를 못 읽어도 "완료"로 충분히 알 수 있습니다.
          }
        })();
      });
  }, [reels]);

  return counts;
}
