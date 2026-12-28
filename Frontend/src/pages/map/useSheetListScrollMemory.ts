import { useCallback, useMemo, useRef } from 'react';
import type { FlatList } from 'react-native';

import type { BottomSheetListControl } from './components/BottomSheetList';

// 시트 목록(장소 탭 목록 · 열린 폴더의 장소 목록)의 스크롤 위치를 기억합니다.
// 장소를 열면 지도 범위가 바뀌어 목록 내용이 바뀌므로, 상세에서 돌아왔을 때 연 순간의 위치로 되살립니다.
// 두 목록은 동시에 지금 보이는 목록이 되지 않아 기억 하나를 같이 씁니다.
export function useSheetListScrollMemory() {
  const scrollOffsetRef = useRef(0);
  // 장소 목록이 BottomSheetList 안에 있어 줄 타입을 모르는 채로 스크롤 위치만 다룹니다.
  const listRef = useRef<FlatList<unknown>>(null);
  const pendingOffsetRef = useRef<number | null>(null);
  const restoringOffsetRef = useRef<number | null>(null);
  const restoreScheduledRef = useRef(false);
  const isUserScrollingRef = useRef(false);

  const record = useCallback((offset: number) => {
    const nextOffset = Math.max(0, offset);
    const restoringOffset = restoringOffsetRef.current;

    // A newly mounted FlatList can emit offset=0 after the restored offset was
    // applied. Ignore only that mount-time event. Any event during an actual
    // user drag must always become the latest saved position.
    if (
      !isUserScrollingRef.current &&
      nextOffset === 0 &&
      scrollOffsetRef.current > 0
    ) {
      return;
    }

    if (
      restoringOffset !== null &&
      (isUserScrollingRef.current ||
        Math.abs(nextOffset - restoringOffset) <= 1)
    ) {
      restoringOffsetRef.current = null;
    }
    scrollOffsetRef.current = nextOffset;
  }, []);

  const restore = useCallback(() => {
    const savedOffset = pendingOffsetRef.current;
    if (savedOffset === null || restoreScheduledRef.current) {
      return;
    }

    restoreScheduledRef.current = true;
    pendingOffsetRef.current = null;
    restoringOffsetRef.current = savedOffset;
    scrollOffsetRef.current = savedOffset;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          restoreScheduledRef.current = false;
          listRef.current?.scrollToOffset({
            offset: savedOffset,
            animated: false,
          });
        });
      });
    });
  }, []);

  // 목록에서 장소를 열기 직전에 부릅니다. 상세에서 돌아오면 이 위치로 되살립니다.
  const rememberBeforeOpen = useCallback(() => {
    pendingOffsetRef.current = scrollOffsetRef.current;
    restoringOffsetRef.current = null;
    isUserScrollingRef.current = false;
  }, []);

  // 목록 FlatList에 거는 props입니다. preview(폴더 상세 뒤에 비친 목록)는 기억한 위치만 보여 주고 기록하지 않습니다.
  const getScrollMemoryProps = useCallback(
    (preview: boolean): BottomSheetListControl['scrollMemoryProps'] => ({
      listRef: preview ? undefined : listRef,
      contentOffset: preview ? { x: 0, y: scrollOffsetRef.current } : undefined,
      onScrollBeginDrag: event => {
        isUserScrollingRef.current = true;
        restoringOffsetRef.current = null;
        if (!preview) record(event.nativeEvent.contentOffset.y);
      },
      onScroll: event => {
        if (!preview) record(event.nativeEvent.contentOffset.y);
      },
      onScrollEndDrag: event => {
        if (!preview) record(event.nativeEvent.contentOffset.y);
        isUserScrollingRef.current = false;
      },
      onMomentumScrollEnd: event => {
        if (!preview) record(event.nativeEvent.contentOffset.y);
        isUserScrollingRef.current = false;
      },
      onContentSizeChange: preview ? undefined : restore,
    }),
    [record, restore],
  );

  return useMemo(
    () => ({ rememberBeforeOpen, getScrollMemoryProps }),
    [getScrollMemoryProps, rememberBeforeOpen],
  );
}
