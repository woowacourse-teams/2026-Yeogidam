import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  LayoutAnimation,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type PanResponderCallbacks,
} from 'react-native';
import { colors } from '@design-system/tokens';

import { useScreenAnalytics } from '../../../analytics/uiEvents';
import { showGuestLoginPrompt } from '../../../lib/auth/guestLoginPrompt';
import type { SheetSnapIndex } from '../mapPages';
import {
  COLLAPSED_HANDLE_HEIGHT,
  SHEET_CORNER_RADIUS,
  type MapSheetLayout,
} from '../mapSheetLayout';

// 장소 상세가 시트에서 받아 쓰는 것입니다. 목록과 달리 상세는 본문을 당겨 시트를 내리고,
// 끝까지 올린 페이지 모드에서 스크롤을 잠가야 해서 시트를 움직이는 도구가 필요합니다.
export type PlaceDetailSheetControls = {
  snapIndex: SheetSnapIndex;
  /** 지금 높이 단계에서 손잡이 아래로 보이는 내용 높이입니다. */
  contentHeight: number;
  /** 끝까지 올려 시트가 화면 꼭대기에 붙은 상태입니다. 끄는 동안에도 바뀝니다. */
  isPageMode: boolean;
  /** 시트를 끄는 제스처입니다. 본문을 당겨 시트를 내릴 때 그대로 씁니다. */
  dragCallbacks: PanResponderCallbacks;
  /** 지금 끄는 제스처가 페이지 모드에서 시작했는지입니다. */
  startedInPageMode: () => boolean;
  /** 페이지 모드에서 끄는 동안 시트를 끈 거리(dy)만큼 따라 내립니다. */
  followDrag: (dy: number) => void;
  /** iOS: 본문이 맨 위에서 튕긴 거리만큼 시트를 따라 내립니다. */
  followTopPull: (snapIndex: SheetSnapIndex, distance: number) => void;
  /** 정한 높이 단계로 옮기고 MapScreen에 알립니다. */
  snapToIndex: (snapIndex: SheetSnapIndex) => void;
  /** 버튼을 누르기 시작했음을 알립니다. 접힌 시트에서 버튼을 눌렀을 때 시트가 펼쳐지지 않게 합니다. */
  onInteractivePressIn: () => void;
};

// 시트가 안에 그릴 내용(children)에 건네는 것입니다.
export type MapBottomSheetContent = {
  /** 줄·버튼을 누르기 시작했음을 알립니다. 접힌 시트에서 눌렀을 때 시트가 펼쳐지지 않게 합니다. */
  onInteractivePressIn: () => void;
  /** 장소 상세만 쓰는 시트 도구입니다. */
  detail: PlaceDetailSheetControls;
  /** 내용을 다시 그립니다. 뒤로 스와이프를 시작할 때 밑에 비칠 목록이 기억한 스크롤 위치를 다시 읽게 합니다. */
  redraw: () => void;
};

type MapBottomSheetProps = {
  /** 시트 높이와 높이 단계별 위치입니다. MapScreen이 셉니다(getMapSheetLayout). */
  layout: MapSheetLayout;
  /** 시트 위치 값입니다. MapScreen이 들고 있고, 내 위치 버튼도 이 값을 따라 움직입니다. */
  translateY: Animated.Value;
  /** 시트 높이 단계입니다. MapScreen이 들고 있고, 시트를 끌어 바뀌면 onSnapChange로 알립니다. */
  snapIndex: SheetSnapIndex;
  onSnapChange: (snapIndex: SheetSnapIndex) => void;
  /** 장소 상세가 열렸는지입니다. 상세만 끝까지 올리면 화면 꼭대기에 붙는 페이지가 됩니다. */
  hasDetail: boolean;
  /** 시트 카드 맨 위부터 그려집니다. 손잡이가 그 위에 뜨므로 페이지는 손잡이 높이(COLLAPSED_HANDLE_HEIGHT)만큼 위를 비웁니다. */
  children: (content: MapBottomSheetContent) => React.ReactNode;
};

const PAGE_MODE_TRIGGER_OFFSET = 72;
const MIDDLE_TO_EXPANDED_DRAG_THRESHOLD = 48;
const MIDDLE_TO_EXPANDED_VELOCITY_THRESHOLD = 0.35;

// 지도 위로 올라오는 시트 하나입니다. 둥근 카드와 손잡이를 그리고, 끌기·탭으로 높이 단계를 옮깁니다.
// 접힌 시트는 내용 어디를 눌러도 펼쳐지고 끌 수 있습니다. 안에 무엇을 그릴지는 MapScreen이 children으로 정합니다.
export function MapBottomSheet({
  layout,
  translateY,
  snapIndex: activeSnapIndex,
  onSnapChange,
  hasDetail,
  children,
}: MapBottomSheetProps) {
  const analytics = useScreenAnalytics('map');
  // 시트가 마지막으로 맞춘 높이 단계입니다. 시트가 직접 바꾼 높이(끌기·탭)가 props로 돌아올 때
  // 애니메이션을 한 번 더 시작하지 않고, MapScreen이 바꾼 높이만 따라가려고 둡니다.
  // 시트 위치 값은 중간 높이에서 시작하므로 1로 시작합니다. 처음 높이가 다르면 첫 렌더 뒤 그 높이로 옮깁니다.
  const committedSnapIndex = useRef<SheetSnapIndex>(1);
  const commitSnapIndex = useCallback(
    (nextSnapIndex: SheetSnapIndex) => {
      committedSnapIndex.current = nextSnapIndex;
      onSnapChange(nextSnapIndex);
    },
    [onSnapChange],
  );
  const sheetHeight = layout.height;
  const [topOffset, middleOffset, collapsedOffset] = layout.snapOffsets;
  const snapOffsets = useMemo(
    () => [topOffset, middleOffset, collapsedOffset],
    [collapsedOffset, middleOffset, topOffset],
  );
  const currentOffset = useRef(middleOffset);
  const dragStartOffset = useRef(middleOffset);
  const collapsedBodyTouchStart = useRef<{ x: number; y: number } | null>(null);
  const ignoreCollapsedBodyTap = useRef(false);
  const startedInPageMode = useRef(false);
  const sheetDragRevision = useRef(0);
  // 마지막으로 맞춘 높이 단계 위치입니다. 처음 그릴 때는 없습니다.
  const previousGeometry = useRef<{
    topOffset: number;
    middleOffset: number;
    collapsedOffset: number;
    hasDetail: boolean;
  } | null>(null);
  const isPageModeRef = useRef(false);
  const [, setRedrawCount] = useState(0);
  const redraw = useCallback(() => setRedrawCount(count => count + 1), []);
  const dragStartSnapIndex = useRef(activeSnapIndex);
  const [isPageMode, setIsPageMode] = useState(false);
  const [tapDirection, setTapDirection] = useState<'up' | 'down'>('up');
  const isExpanded = activeSnapIndex === 0;
  // 비회원이 시트를 올리려 하면 로그인을 안내합니다(끝까지 올렸을 때 · 위로 끌어 놓았을 때).
  // 안내는 App이 띄우고, 비회원이 아니면 showGuestLoginPrompt가 아무것도 하지 않습니다.
  useEffect(() => {
    if (isExpanded) showGuestLoginPrompt();
  }, [isExpanded]);
  const updatePageMode = useCallback((nextIsPageMode: boolean) => {
    if (isPageModeRef.current === nextIsPageMode) {
      return;
    }

    isPageModeRef.current = nextIsPageMode;
    setIsPageMode(nextIsPageMode);
  }, []);
  // 정한 높이 단계로 시트를 옮깁니다. 높이 단계를 알리지는 않습니다(알리는 것은 snapTo).
  const moveToSnap = useCallback(
    (nextSnapIndex: SheetSnapIndex, previousSnapIndex: SheetSnapIndex) => {
      const nearestOffset = snapOffsets[nextSnapIndex];
      const nextIsPageMode = nextSnapIndex === 0 && hasDetail;
      if (isPageModeRef.current !== nextIsPageMode) {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      }

      currentOffset.current = nearestOffset;
      if (nextSnapIndex < previousSnapIndex) {
        setTapDirection('up');
      } else if (nextSnapIndex > previousSnapIndex) {
        setTapDirection('down');
      }
      updatePageMode(nextIsPageMode);
      Animated.spring(translateY, {
        toValue: nearestOffset,
        useNativeDriver: true,
        damping: 22,
        stiffness: 240,
        mass: 0.7,
      }).start();
    },
    [hasDetail, snapOffsets, translateY, updatePageMode],
  );

  // 시트가 직접(끌기·탭·스와이프) 높이를 바꿀 때 씁니다. 가장 가까운 단계로 옮기고 MapScreen에 알립니다.
  const snapTo = useCallback(
    (nextOffset: number) => {
      const clampedOffset = Math.max(
        topOffset,
        Math.min(collapsedOffset, nextOffset),
      );
      const nearestSnapIndex = snapOffsets.reduce(
        (closestIndex, offset, index) =>
          Math.abs(offset - clampedOffset) <
          Math.abs(snapOffsets[closestIndex] - clampedOffset)
            ? index
            : closestIndex,
        0,
      ) as SheetSnapIndex;
      commitSnapIndex(nearestSnapIndex);
      moveToSnap(nearestSnapIndex, activeSnapIndex);
    },
    [
      activeSnapIndex,
      collapsedOffset,
      commitSnapIndex,
      moveToSnap,
      snapOffsets,
      topOffset,
    ],
  );

  // 높이 단계 위치가 바뀌면(처음 그릴 때 · 화면 크기 · 장소 상세를 열고 닫을 때) 시트를 맞춥니다.
  useLayoutEffect(() => {
    const previous = previousGeometry.current;
    previousGeometry.current = {
      topOffset,
      middleOffset,
      collapsedOffset,
      hasDetail,
    };
    if (previous && previous.hasDetail !== hasDetail) {
      // 장소 상세를 열고 닫으면 접힘 위치(상세는 하단 탭이 숨어 바닥까지 내려감)와 페이지 모드가 바뀝니다.
      // 지금 높이 단계의 새 위치로 옮깁니다. 접힌 상세를 닫으면 탭 높이만큼 올라갑니다.
      moveToSnap(activeSnapIndex, activeSnapIndex);
      return;
    }
    if (
      previous &&
      previous.topOffset === topOffset &&
      previous.middleOffset === middleOffset &&
      previous.collapsedOffset === collapsedOffset
    )
      return;
    // Preserve the logical snap, not a pixel value from a different layout.
    // Do not restore state from stopAnimation's asynchronous native callback:
    // it can arrive after a back action and overwrite its destination height.
    // 처음 그릴 때는 시트가 마지막으로 맞춘 단계(중간)에 두고, 처음 높이가 다르면 아래 effect가 옮깁니다.
    const offset =
      snapOffsets[previous ? activeSnapIndex : committedSnapIndex.current];
    translateY.stopAnimation();
    translateY.setValue(offset);
    currentOffset.current = offset;
  }, [
    activeSnapIndex,
    collapsedOffset,
    hasDetail,
    middleOffset,
    moveToSnap,
    snapOffsets,
    topOffset,
    translateY,
  ]);

  // MapScreen이 높이 단계를 바꾸면(검색 결과 · 핀 · 폴더 열기 · 지도 끌기) 그 높이로 옮깁니다.
  // 시트가 직접 바꾼 높이는 committedSnapIndex와 같아 다시 움직이지 않습니다.
  useLayoutEffect(() => {
    const previousSnapIndex = committedSnapIndex.current;
    if (previousSnapIndex === activeSnapIndex) return;
    committedSnapIndex.current = activeSnapIndex;
    moveToSnap(activeSnapIndex, previousSnapIndex);
  }, [activeSnapIndex, moveToSnap]);

  const sheetDragCallbacks = useMemo<PanResponderCallbacks>(
    () => ({
      // 끝까지 올린 상세(페이지 모드)에서도 핸들을 끌어 시트를 내릴 수 있어야 하므로 막지 않습니다.
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dy) > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onMoveShouldSetPanResponderCapture: (_, gesture) =>
        Math.abs(gesture.dy) > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const revision = ++sheetDragRevision.current;
        startedInPageMode.current = isPageModeRef.current;
        dragStartSnapIndex.current = activeSnapIndex;
        dragStartOffset.current = currentOffset.current;
        translateY.stopAnimation(value => {
          if (sheetDragRevision.current !== revision) return;
          dragStartOffset.current = value;
          currentOffset.current = value;
        });
      },
      onPanResponderMove: (_, gesture) => {
        // Ignore a delayed stopAnimation callback once dragging has moved
        // the sheet; it must not restore the old middle-height position.
        sheetDragRevision.current += 1;
        let nextOffset = Math.max(
          topOffset,
          Math.min(collapsedOffset, dragStartOffset.current + gesture.dy),
        );

        // Once the sheet reaches the search bar, it becomes a page and its
        // actual animated position is reset as well. Keeping both positions
        // aligned makes repeated open/close drags reliable.
        if (hasDetail) {
          if (isPageModeRef.current) {
            if (nextOffset <= PAGE_MODE_TRIGGER_OFFSET) {
              nextOffset = 0;
            } else {
              updatePageMode(false);
            }
          } else if (nextOffset <= PAGE_MODE_TRIGGER_OFFSET) {
            nextOffset = 0;
            updatePageMode(true);
          }
        }

        currentOffset.current = nextOffset;
        // Reaching page mode removes the handle that owns this responder.
        // Commit the logical snap now, before its release can be lost.
        if (hasDetail && nextOffset === 0) commitSnapIndex(0);
        translateY.setValue(nextOffset);
      },
      onPanResponderRelease: (_, gesture) => {
        sheetDragRevision.current += 1;
        if (gesture.dy < -4 || gesture.vy < -0.35) {
          showGuestLoginPrompt();
        }

        if (Math.abs(gesture.dy) < 3) {
          analytics.button('sheet_handle_tap');
          snapTo(isExpanded ? collapsedOffset : topOffset);
          return;
        }
        analytics.gesture('sheet_drag', {
          direction: gesture.dy < 0 ? 'up' : 'down',
          from_snap: dragStartSnapIndex.current,
        });

        const releasedOffset = Math.max(
          topOffset,
          Math.min(collapsedOffset, dragStartOffset.current + gesture.dy),
        );
        if (
          startedInPageMode.current &&
          releasedOffset > PAGE_MODE_TRIGGER_OFFSET
        ) {
          snapTo(snapOffsets[1]);
          return;
        }

        if (dragStartSnapIndex.current === 2 && gesture.dy < -4) {
          snapTo(snapOffsets[1]);
          return;
        }

        if (dragStartSnapIndex.current === 1 && gesture.dy < 0) {
          const shouldExpand =
            Math.abs(gesture.dy) >= MIDDLE_TO_EXPANDED_DRAG_THRESHOLD ||
            gesture.vy <= -MIDDLE_TO_EXPANDED_VELOCITY_THRESHOLD;
          snapTo(shouldExpand ? snapOffsets[0] : snapOffsets[1]);
          return;
        }

        snapTo(releasedOffset);
      },
      onPanResponderTerminate: () => {
        sheetDragRevision.current += 1;
        snapTo(currentOffset.current);
      },
    }),
    [
      activeSnapIndex,
      analytics,
      commitSnapIndex,
      collapsedOffset,
      hasDetail,
      isExpanded,
      snapOffsets,
      snapTo,
      topOffset,
      translateY,
      updatePageMode,
    ],
  );
  const panResponder = useMemo(
    () => PanResponder.create(sheetDragCallbacks),
    [sheetDragCallbacks],
  );
  // 장소 상세가 본문을 당겨 시트를 내릴 때 쓰는 도구입니다.
  const startedDragInPageMode = useCallback(
    () => startedInPageMode.current,
    [],
  );
  // 페이지 모드에서 끄는 동안에는 페이지 모드를 풀지 않고 시트만 따라 내립니다.
  const followDrag = useCallback(
    (dy: number) => {
      sheetDragRevision.current += 1;
      const offset = Math.max(
        topOffset,
        Math.min(collapsedOffset, dragStartOffset.current + dy),
      );
      currentOffset.current = offset;
      translateY.setValue(offset);
    },
    [collapsedOffset, topOffset, translateY],
  );
  const followTopPull = useCallback(
    (snapIndex: SheetSnapIndex, distance: number) => {
      sheetDragRevision.current += 1;
      const offset = Math.min(
        collapsedOffset,
        snapOffsets[snapIndex] + distance,
      );
      currentOffset.current = offset;
      translateY.setValue(offset);
    },
    [collapsedOffset, snapOffsets, translateY],
  );
  const snapToIndex = useCallback(
    (snapIndex: SheetSnapIndex) => {
      sheetDragRevision.current += 1;
      snapTo(snapOffsets[snapIndex]);
    },
    [snapOffsets, snapTo],
  );

  const toggleSheet = () => {
    analytics.button('toggle_sheet');
    if (activeSnapIndex === 2) {
      snapTo(snapOffsets[1]);
      return;
    }

    if (activeSnapIndex === 0) {
      snapTo(snapOffsets[1]);
      return;
    }

    snapTo(tapDirection === 'up' ? snapOffsets[0] : snapOffsets[2]);
  };

  const expandCollapsedSheet = () => {
    if (activeSnapIndex === 2) {
      snapTo(snapOffsets[1]);
    }
  };

  const handleCollapsedBodyTouchStart = (event: GestureResponderEvent) => {
    if (activeSnapIndex !== 2) return;
    collapsedBodyTouchStart.current = {
      x: event.nativeEvent.pageX,
      y: event.nativeEvent.pageY,
    };
    ignoreCollapsedBodyTap.current = false;
  };

  const handleCollapsedBodyTouchEnd = (event: GestureResponderEvent) => {
    const start = collapsedBodyTouchStart.current;
    collapsedBodyTouchStart.current = null;
    if (
      activeSnapIndex === 2 &&
      !ignoreCollapsedBodyTap.current &&
      start !== null &&
      Math.abs(event.nativeEvent.pageY - start.y) < 10 &&
      Math.abs(event.nativeEvent.pageX - start.x) < 10
    ) {
      expandCollapsedSheet();
    }
    ignoreCollapsedBodyTap.current = false;
  };

  const ignoreCollapsedBodyTapOnPressIn = useCallback(() => {
    ignoreCollapsedBodyTap.current = true;
  }, []);

  const content: MapBottomSheetContent = {
    onInteractivePressIn: ignoreCollapsedBodyTapOnPressIn,
    detail: {
      snapIndex: activeSnapIndex,
      contentHeight: Math.max(
        0,
        sheetHeight - snapOffsets[activeSnapIndex] - COLLAPSED_HANDLE_HEIGHT,
      ),
      isPageMode,
      dragCallbacks: sheetDragCallbacks,
      startedInPageMode: startedDragInPageMode,
      followDrag,
      followTopPull,
      snapToIndex,
      onInteractivePressIn: ignoreCollapsedBodyTapOnPressIn,
    },
    redraw,
  };
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View
        // 시트는 화면 바닥까지 놓입니다. 목록일 때는 하단 탭이 아랫부분을 덮습니다.
        style={[
          styles.sheet,
          { height: sheetHeight, transform: [{ translateY }] },
        ]}
      >
        <View
          // 접힌 시트는 내용을 끌거나 눌러도 펼쳐집니다. 줄·버튼을 누르면 onInteractivePressIn으로 막습니다.
          {...(activeSnapIndex === 2 ? panResponder.panHandlers : {})}
          onResponderStart={handleCollapsedBodyTouchStart}
          onResponderEnd={handleCollapsedBodyTouchEnd}
          style={styles.body}
        >
          {children(content)}
        </View>
        <View
          // 손잡이는 내용 위에 띄웁니다. 내용은 카드 맨 위부터 그려져, 뒤로 스와이프하면 카드가 통째로 넘어가는 것처럼 보입니다.
          {...panResponder.panHandlers}
          style={styles.handleOverlay}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="검색 결과 펼치기"
            onPress={toggleSheet}
            style={styles.handleArea}
          >
            <View style={styles.pill} />
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bg.screen,
    borderTopLeftRadius: SHEET_CORNER_RADIUS,
    borderTopRightRadius: SHEET_CORNER_RADIUS,
    overflow: 'hidden',
    shadowColor: colors.text.primary,
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  pill: {
    alignSelf: 'center',
    width: 97,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.text.primary,
    opacity: 0.15,
    marginBottom: 7,
  },
  handleArea: {
    paddingTop: 14,
    paddingHorizontal: 14,
    paddingBottom: 2,
    minHeight: COLLAPSED_HANDLE_HEIGHT,
  },
  body: {
    flex: 1,
  },
  handleOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});
