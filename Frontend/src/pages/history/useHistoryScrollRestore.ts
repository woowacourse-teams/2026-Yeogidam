import {useEffect, useRef} from 'react';
import type {ScrollView} from 'react-native';

/**
 * 상세를 닫고 목록으로 돌아올 때의 스크롤.
 * 'restore'는 상세를 열기 전 위치로 되돌리고, 'reset'은 저장해 둔 위치를 버리고 되돌리지 않는다.
 * 'reset'은 목록을 맨 위로 옮기지는 않는다(목록은 상세가 열린 동안에도 그려져 있어 스크롤이 그대로다).
 */
export type HistoryScrollOnReturn = 'restore' | 'reset';

type UseHistoryScrollRestoreOptions = {
  detailOpen: boolean;
  scrollOnReturn: HistoryScrollOnReturn;
  loading: boolean;
  /** 공유 수가 바뀌면 아직 못 되돌린 위치를 다시 맞춘다. */
  reelCount: number;
};

/**
 * 상세를 닫고 돌아오면 스크롤을 상세를 열기 전 위치로 되돌린다.
 * 스크롤할 때마다 부르는 쪽이 `scrollOffsetRef`에 지금 위치를 적는다.
 */
export function useHistoryScrollRestore({
  detailOpen,
  scrollOnReturn,
  loading,
  reelCount,
}: UseHistoryScrollRestoreOptions) {
  const scrollViewRef = useRef<ScrollView>(null);
  const scrollOffsetRef = useRef(0);
  const shouldRestoreScrollRef = useRef(false);
  const detailWasOpenRef = useRef(detailOpen);

  // 상세가 닫히는 렌더에서 돌아올 스크롤 위치를 정한다. 아래 복원 effect와 카드 노출 계산보다 먼저 돌아야 한다.
  useEffect(() => {
    const closed = detailWasOpenRef.current && !detailOpen;
    detailWasOpenRef.current = detailOpen;
    if (!closed) return;
    if (scrollOnReturn === 'reset') {
      // 새 항목이 맨 위에 생기므로 실패 항목의 스크롤 위치로 되돌리지 않는다.
      scrollOffsetRef.current = 0;
      shouldRestoreScrollRef.current = false;
    } else {
      shouldRestoreScrollRef.current = true;
    }
  }, [detailOpen, scrollOnReturn]);

  useEffect(() => {
    if (
      detailOpen ||
      loading ||
      !shouldRestoreScrollRef.current ||
      scrollOffsetRef.current <= 0
    ) {
      return;
    }

    const restoreScroll = requestAnimationFrame(() => {
      scrollViewRef.current?.scrollTo({
        y: scrollOffsetRef.current,
        animated: false,
      });
      shouldRestoreScrollRef.current = false;
    });

    return () => cancelAnimationFrame(restoreScroll);
  }, [loading, reelCount, detailOpen]);

  return {scrollViewRef, scrollOffsetRef};
}
