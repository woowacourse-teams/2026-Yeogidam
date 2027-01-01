import {useEffect, useRef, useState} from 'react';

import {getHistoryReelPlaceCount} from '../../../entities/content/history-api';

/** 거의 같은 때 화면에 들어온 카드를 모으는 시간. */
const COLLECT_MS = 50;

/**
 * 완료된 공유에서 찾은 장소 수. 히스토리 응답에는 장소 수가 없어 공유마다 따로 묻는다.
 * 서버가 IP마다 초당 10번, 순간 30번까지만 받으므로, 부르는 쪽은 화면에 보인 카드만 넘긴다.
 * 모아서 물은 수는 한 번에 넣어 다시 그리는 횟수를 줄인다. 못 읽은 공유는 다시 묻지 않고 숫자 없이 둔다.
 */
export function useHistoryPlaceCounts() {
  const [placeCounts, setPlaceCounts] = useState<Record<string, number>>({});
  const waitingIdsRef = useRef<string[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const loadWaitingCounts = async () => {
    timerRef.current = null;
    const ids = waitingIdsRef.current;
    waitingIdsRef.current = [];
    const results = await Promise.allSettled(
      ids.map(async id => [id, await getHistoryReelPlaceCount(id)] as const),
    );
    const loaded = results.flatMap(result =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    if (loaded.length > 0) {
      setPlaceCounts(current => ({...current, ...Object.fromEntries(loaded)}));
    }
  };

  const requestPlaceCount = (reelId: string) => {
    waitingIdsRef.current.push(reelId);
    if (!timerRef.current) timerRef.current = setTimeout(loadWaitingCounts, COLLECT_MS);
  };

  return {placeCounts, requestPlaceCount};
}
