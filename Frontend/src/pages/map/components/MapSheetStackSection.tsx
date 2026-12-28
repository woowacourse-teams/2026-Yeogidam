import {
  SwipeBackStack,
  type BackGestureRegion,
} from '../../../components/navigation/SwipeBackStack';
import React, {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  LayoutAnimation,
  PanResponder,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type PanResponderCallbacks,
} from 'react-native';
import { usePostHog } from 'posthog-react-native';
import { useScreenAnalytics } from '../../../analytics/uiEvents';
import { v4 as uuidv4 } from 'uuid';

import {
  captureSavedPlaceSelected,
  type SavedPlaceViewContext,
} from '../../../analytics/savedPlaceEvents';
import type { PlaceReel } from '../../../entities/info/types';
import type { Place } from '../../../entities/place/types';
import type { BottomSheetView } from './BottomSheetViewToggle';
import { BottomSheetFrame, COLLAPSED_HANDLE_HEIGHT } from './BottomSheetFrame';
import { FolderDetailSection } from './FolderDetailSection';
import type { FolderListItem } from './FolderListSection';
import {
  BottomSheetList,
  type RenderBottomSheetList,
  type BottomSheetListControl,
} from './BottomSheetList';
import type { PlaceResultEmptyState } from './SavedPlaceList';
import {
  findPlaceDetailLayer,
  getMapLayerKeys,
  type MapLayer,
  type SheetSnapIndex,
} from '../mapPages';
import type { MapSheetLayout } from '../mapSheetLayout';
import { useSheetListScrollMemory } from '../useSheetListScrollMemory';
import { PlaceFolderList } from './PlaceFolderList';
import { PlaceDetailSection } from './PlaceDetailSection';

type MapSheetStackSectionProps = {
  /** 지정하면 장소 상세의 게시물을 눌렀을 때 앱 안의 게시물 상세로 이동합니다. */
  onOpenReel?: (reel: PlaceReel) => void;
  /** 시트 높이와 높이 단계별 위치입니다. MapScreen이 셉니다(getMapSheetLayout). */
  layout: MapSheetLayout;
  /** 🤝 시트 위치 값입니다. MapScreen이 들고 있고, 내 위치 버튼도 이 값을 따라 움직입니다. */
  translateY: Animated.Value;
  isActive?: boolean;
  onBackGestureRegionChange?: (region: BackGestureRegion) => void;
  places: Place[];
  emptyState?: PlaceResultEmptyState;
  /** 장소/폴더 보기입니다. 지정하지 않으면(비회원) 토글 없이 장소 목록만 보여줍니다. */
  sheetView?: BottomSheetView;
  onChangeSheetView?: (view: BottomSheetView) => void;
  /** 열린 폴더입니다. 있으면 폴더 상세 페이지를 보여주고 그 뒤에 폴더 목록 페이지를 둡니다. */
  openedFolder?: FolderListItem | null;
  onOpenedFolderDeleted?: (folderId: string) => void;
  onOpenFolder?: (folderId: string) => void;
  /** 하단 탭(안전 영역 포함) 높이입니다. 목록일 때는 이만큼 탭에 덮입니다. */
  bottomTabOffset?: number;
  /** 장소 상세에는 바텀 네비게이션이 없어 하단 안전 영역만큼만 띄웁니다. */
  detailBottomOffset?: number;
  /** 시트 안에 쌓은 페이지(폴더 상세 · 장소 상세)입니다. MapScreen이 들고 있고, 목록은 맨 아래에 늘 깔려 있습니다. */
  layers: MapLayer[];
  /** 시트 높이 단계입니다. MapScreen이 들고 있고, 시트를 끌어 바뀌면 onSnapChange로 알립니다. */
  snapIndex: SheetSnapIndex;
  onSnapChange: (snapIndex: SheetSnapIndex) => void;
  /** 목록에서 장소를 눌렀을 때 호출합니다. */
  onOpenPlace: (
    place: Place,
    viewContext: SavedPlaceViewContext | null,
  ) => void;
  /** 뒤로 스와이프가 끝나면 호출합니다. MapScreen이 맨 위 페이지를 닫습니다. */
  onPopLayer: () => void;
  /** 목록에서 장소를 열 때 호출합니다. 중간 높이 시트가 가리는 높이를 함께 넘깁니다. */
  onListPlaceSelect?: (place: Place, sheetVisibleHeight: number) => void;
  onAuthenticationRequired?: () => void;
  onGuestExpandInteraction?: () => void;
  /** 북마크가 바뀐 장소 상세를 벗어날 때 호출합니다. */
  onSavedPlacesChanged?: () => void;
  guestReelsByPlace?: Record<string, PlaceReel[]>;
};

const PAGE_MODE_TRIGGER_OFFSET = 72;
const MIDDLE_TO_EXPANDED_DRAG_THRESHOLD = 48;
const MIDDLE_TO_EXPANDED_VELOCITY_THRESHOLD = 0.35;
const BOTTOM_TAB_CLEARANCE = 92;

// 시트 하나를 위아래로 끌고(Sheet), 그 안에 페이지(목록 · 폴더 상세 · 장소 상세)를 쌓습니다(Stack).
// 뒤로 스와이프하면 시트 안의 내용만 옆으로 밀립니다.
export function MapSheetStackSection({
  onOpenReel,
  layout,
  translateY,
  isActive = true,
  onBackGestureRegionChange,
  places,
  emptyState = { kind: 'noSavedPlaces', category: null },
  sheetView,
  onChangeSheetView,
  openedFolder = null,
  onOpenedFolderDeleted,
  onOpenFolder,
  bottomTabOffset = 0,
  detailBottomOffset = 0,
  layers,
  snapIndex: activeSnapIndex,
  onSnapChange,
  onOpenPlace,
  onPopLayer,
  onListPlaceSelect,
  onAuthenticationRequired,
  onGuestExpandInteraction,
  onSavedPlacesChanged,
  guestReelsByPlace,
}: MapSheetStackSectionProps) {
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('map');
  const openedPlace = findPlaceDetailLayer(layers);
  const selectedPlace = openedPlace?.place ?? null;
  const selectedPlaceViewContext = openedPlace?.viewContext ?? null;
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
  // 장소 탭 목록 · 열린 폴더(FolderDetailSection)의 장소 목록 스크롤 기억입니다.
  // 장소를 누를 때(selectPlace) 위치를 저장하고, 목록은 listControl.scrollMemoryProps로 받아 걸기만 합니다.
  const listScroll = useSheetListScrollMemory();
  const [, refreshBackPreview] = useState(0);
  const dragStartSnapIndex = useRef(activeSnapIndex);
  const [isPageMode, setIsPageMode] = useState(false);
  const [tapDirection, setTapDirection] = useState<'up' | 'down'>('up');
  const isExpanded = activeSnapIndex === 0;
  const backGestureTop = Math.max(0, snapOffsets[activeSnapIndex]);
  const backGestureBottom = selectedPlace
    ? detailBottomOffset
    : bottomTabOffset;
  useLayoutEffect(() => {
    onBackGestureRegionChange?.({
      top: backGestureTop,
      bottom: backGestureBottom,
    });
  }, [backGestureBottom, backGestureTop, onBackGestureRegionChange]);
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
      const nextIsPageMode = nextSnapIndex === 0 && selectedPlace !== null;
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
    [selectedPlace, snapOffsets, translateY, updatePageMode],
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

  const hasDetail = selectedPlace !== null;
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
        if (selectedPlace) {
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
        if (selectedPlace && nextOffset === 0) commitSnapIndex(0);
        translateY.setValue(nextOffset);
      },
      onPanResponderRelease: (_, gesture) => {
        sheetDragRevision.current += 1;
        if (gesture.dy < -4 || gesture.vy < -0.35) {
          onGuestExpandInteraction?.();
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
      isExpanded,
      selectedPlace,
      snapOffsets,
      snapTo,
      topOffset,
      translateY,
      onGuestExpandInteraction,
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

  const selectPlace = (place: Place, position: number) => {
    listScroll.rememberBeforeOpen();
    let viewContext: SavedPlaceViewContext | null = null;
    if (place.savedPlaceId) {
      viewContext = {
        placeId: place.id,
        savedPlaceId: place.savedPlaceId,
        placeViewId: uuidv4(),
        source: 'map_search_result',
      };
      captureSavedPlaceSelected(posthog, { ...viewContext, position });
    }

    // 핀과 달리 목록은 지도를 움직이지 않으므로, 상세가 열릴 중간 높이 위로 장소를 옮겨 보여줍니다.
    onListPlaceSelect?.(place, layout.visibleHeights[1]);
    // 상세를 열고 중간 높이로 올리는 것은 MapScreen이 정합니다.
    onOpenPlace(place, viewContext);
  };

  // 장소 상세 화면의 내용입니다. 시트 틀(BottomSheetFrame)은 화면들이 같이 씁니다.
  const renderDetailPage = () => {
    if (!selectedPlace) return null;
    const snapIndex = activeSnapIndex;
    return (
      <View
        {...(snapIndex === 2 ? panResponder.panHandlers : {})}
        onResponderStart={handleCollapsedBodyTouchStart}
        onResponderEnd={handleCollapsedBodyTouchEnd}
        style={[
          styles.detailArea,
          {
            height: Math.max(
              0,
              sheetHeight - snapOffsets[snapIndex] - COLLAPSED_HANDLE_HEIGHT,
            ),
          },
        ]}
      >
        <PlaceDetailSection
          place={selectedPlace}
          viewContext={selectedPlaceViewContext}
          guestReelsByPlace={guestReelsByPlace}
          onOpenReel={onOpenReel}
          onAuthenticationRequired={onAuthenticationRequired}
          onSavedPlacesChanged={onSavedPlacesChanged}
          onBack={onPopLayer}
          detailBottomOffset={detailBottomOffset}
          sheet={{
            snapIndex,
            isPageMode,
            dragCallbacks: sheetDragCallbacks,
            startedInPageMode: startedDragInPageMode,
            followDrag,
            followTopPull,
            snapToIndex,
            onInteractivePressIn: ignoreCollapsedBodyTapOnPressIn,
          }}
        />
      </View>
    );
  };
  // 목록 틀(BottomSheetList)을 쓰는 페이지(장소·폴더 목록 · 폴더 상세)의 내용입니다.
  // preview면 폴더 상세를 뒤로 스와이프할 때 밑에 보이는 폴더 목록을 그립니다. 스크롤 기억은 지금 보이는 목록만 씁니다.
  const renderBottomSheetListPage = (preview = false) => {
    const snapIndex = activeSnapIndex;
    const showsBackFolder = preview && hasFolderDetail;
    // 세 목록(장소 탭·폴더 탭·열린 폴더)이 같이 쓰는 시트 목록 틀입니다. 시트 상태를 채워 건넵니다.
    const listControl: BottomSheetListControl = {
      scrollEnabled: snapIndex !== 2,
      bottomPadding: BOTTOM_TAB_CLEARANCE + snapOffsets[snapIndex],
      onRowPressIn: ignoreCollapsedBodyTapOnPressIn,
      scrollMemoryProps: listScroll.getScrollMemoryProps(preview),
    };
    const renderList: RenderBottomSheetList = props => (
      <BottomSheetList {...props} control={listControl} />
    );
    return (
      <View
        {...(snapIndex === 2 ? panResponder.panHandlers : {})}
        onResponderStart={handleCollapsedBodyTouchStart}
        onResponderEnd={handleCollapsedBodyTouchEnd}
        // 시트는 화면 바닥까지 놓이고 목록일 때는 하단 탭이 아랫부분을 덮으므로, 목록은 탭 위에서 끝냅니다.
        style={[styles.expansionTapArea, { marginBottom: bottomTabOffset }]}
      >
        {!showsBackFolder && openedFolder ? (
          <FolderDetailSection
            folder={openedFolder}
            places={places}
            onSelectPlace={selectPlace}
            onDeleted={folderId => onOpenedFolderDeleted?.(folderId)}
            renderList={renderList}
            emptyState={emptyState}
          />
        ) : (
          <PlaceFolderList
            sheetView={sheetView}
            onChangeSheetView={onChangeSheetView}
            showsFolders={showsBackFolder || sheetView === 'folders'}
            places={places}
            emptyState={emptyState}
            onSelectPlace={selectPlace}
            onOpenFolder={folderId => onOpenFolder?.(folderId)}
            renderList={renderList}
          />
        )}
      </View>
    );
  };
  const hasFolderDetail = openedFolder !== null;
  const layerKeys = getMapLayerKeys(layers);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <BottomSheetFrame
        height={sheetHeight}
        translateY={translateY}
        handlePanHandlers={panResponder.panHandlers}
        onPressHandle={toggleSheet}
      >
        <SwipeBackStack
          activeKey={layerKeys.activeKey}
          // 스와이프는 페이지만 닫습니다. 높이·검색 같은 상태는 되돌리지 않습니다.
          backKey={layerKeys.backKey}
          onSwipeStart={() => refreshBackPreview(revision => revision + 1)}
          transitionKey={activeSnapIndex}
          onBack={onPopLayer}
          enabled={isActive}
          // 스택이 시트 안에 있어 시트에 닿은 터치만 받으므로 따로 영역을 두지 않습니다.
          // 시트가 움직여도 스택의 화면 위치를 다시 재지 않기 때문이기도 합니다.
          screens={[
            {
              key: 'placeFolderList',
              content: renderBottomSheetListPage(hasFolderDetail),
            },
            ...(hasFolderDetail
              ? [{ key: 'folderDetail', content: renderBottomSheetListPage() }]
              : []),
            ...(selectedPlace
              ? [{ key: 'placeDetail', content: renderDetailPage() }]
              : []),
          ]}
        />
      </BottomSheetFrame>
    </View>
  );
}

const styles = StyleSheet.create({
  detailArea: {
    minHeight: 0,
    overflow: 'hidden',
  },
  expansionTapArea: {
    flex: 1,
  },
});
