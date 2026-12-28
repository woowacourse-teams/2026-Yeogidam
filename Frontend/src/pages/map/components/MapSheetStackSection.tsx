import {
  SwipeBackStack,
  type BackGestureRegion,
} from '../../../components/navigation/SwipeBackStack';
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
  FlatList,
  LayoutAnimation,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type PanResponderCallbacks,
} from 'react-native';
import { usePostHog } from 'posthog-react-native';
import { useScreenAnalytics } from '../../../analytics/uiEvents';
import { v4 as uuidv4 } from 'uuid';

import {
  captureSavedPlaceOpened,
  captureSavedPlaceSelected,
  type SavedPlaceViewContext,
} from '../../../analytics/savedPlaceEvents';
import { getPlaceReels } from '../../../entities/info/api';
import type {
  PlaceReel,
  PlaceReelsApiError,
} from '../../../entities/info/types';
import type { Place } from '../../../entities/place/types';
import { CopyToastProvider } from '../../place-detail/components/CopyToast';
import type { PlaceTab } from '../../place-detail/components/PlaceTabs';
import { PlaceDetailContent } from '../../place-detail/components/PlaceDetailContent';
import { usePlaceBookmark } from '../../place-detail/usePlaceBookmark';
import { usePlaceDetailData } from '../../place-detail/usePlaceDetailData';
import { useIsGuest } from '../../../lib/auth/session';
import { usePlaceFolders } from '../../../lib/usePlaceFolders';
import {
  BottomSheetViewToggle,
  type BottomSheetView,
} from './BottomSheetViewToggle';
import { BottomSheetFrame, COLLAPSED_HANDLE_HEIGHT } from './BottomSheetFrame';
import { FolderDetailSection } from './FolderDetailSection';
import { FolderListSection, type FolderListItem } from './FolderListSection';
import { FolderSelectSection } from './FolderSelectSection';
import {
  BottomSheetList,
  type RenderBottomSheetList,
  type BottomSheetListControl,
} from './BottomSheetList';
import { SavedPlaceList, type PlaceResultEmptyState } from './SavedPlaceList';
import {
  findPlaceDetailLayer,
  getMapLayerKeys,
  type MapLayer,
  type SheetSnapIndex,
} from '../mapPages';
import type { MapSheetLayout } from '../mapSheetLayout';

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
// iOS에서 상세 본문을 맨 위에서 이만큼 당기거나 이 속도(pt/ms)로 놓으면 시트를 한 단계 내립니다.
const DETAIL_PULL_DOWN_DISTANCE = 48;
const DETAIL_PULL_DOWN_VELOCITY = 0.5;
const BOTTOM_TAB_CLEARANCE = 92;
const DETAIL_PAGE_BOTTOM_PADDING = 68;
const DETAIL_ACTION_BOTTOM_PADDING = 24;

// 목록 화면에 그리는 내용입니다. 장소 상세(placeDetail)는 renderDetailPage가 따로 그립니다.
// places: 장소 탭 목록 · folders: 폴더 탭 목록 · folderDetail: 폴더 하나를 연 화면
type ListPage = 'places' | 'folders' | 'folderDetail';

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
  // 비회원(시드 게시물을 받음)은 장소를 지울 수 없어 지우기 버튼을 두지 않습니다.
  const canOpenDetailMore = guestReelsByPlace === undefined;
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
  const [selectedPlaceReels, setSelectedPlaceReels] = useState<PlaceReel[]>([]);
  const [reelsError, setReelsError] = useState<PlaceReelsApiError | null>(null);
  const [isReelsLoading, setIsReelsLoading] = useState(false);
  // 장소 상세의 폴더 버튼으로 연 폴더 선택 시트의 장소입니다. 시트를 여는 상세가 이 안에 있어 여기서 엽니다. (#765 7단계)
  const [folderSelectPlace, setFolderSelectPlace] = useState<Place | null>(
    null,
  );
  // 비회원에게는 폴더 버튼을 보여주지 않는다. 비회원 여부는 세션에서 직접 읽는다.
  const isGuest = useIsGuest();
  // 상세 헤더의 폴더 아이콘(담겼는지)에 씁니다. 목록은 지도 화면이 이미 받아 두어 다시 요청하지 않습니다.
  const { getPlaceFolderIds } = usePlaceFolders(!isGuest, { refresh: false });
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
  const previousSelectedPlaceId = useRef<string | null>(
    selectedPlace?.id ?? null,
  );
  const startedInPageMode = useRef(false);
  const sheetDragRevision = useRef(0);
  // 마지막으로 맞춘 높이 단계 위치입니다. 처음 그릴 때는 없습니다.
  const previousGeometry = useRef<{
    topOffset: number;
    middleOffset: number;
    collapsedOffset: number;
    hasDetail: boolean;
  } | null>(null);
  const capturedPlaceViewIdRef = useRef<string | null>(null);
  const isPageModeRef = useRef(false);
  // 🤝 장소 탭 목록 · 열린 폴더(FolderDetailSection)의 장소 목록 — 둘 다 BottomSheetList로 이 스크롤 기억을 쓴다(동시에는 안 그려짐)
  // — 장소를 누를 때(selectPlace) 위치를 저장하고 상세에서 돌아올 때 되살리는 쪽이 시트라, 아래 스크롤 기억 ref들은 시트에 둔다.
  //   목록은 listControl.scrollMemoryProps로 받아 걸기만 한다.
  const resultsScrollOffsetRef = useRef(0);
  // 장소 목록이 BottomSheetList 안에 있어 줄 타입을 모르는 채로 스크롤 위치만 다룹니다.
  const resultsListRef = useRef<FlatList<unknown>>(null);
  const pendingResultsScrollOffsetRef = useRef<number | null>(null);
  const restoringResultsScrollOffsetRef = useRef<number | null>(null);
  const restoreScheduledRef = useRef(false);
  const isResultsUserScrollingRef = useRef(false);
  const [detailTab, setDetailTab] = useState<PlaceTab>('게시물');
  const { placeInfo, placeBlogs } = usePlaceDetailData(
    guestReelsByPlace !== undefined ? null : selectedPlace?.id ?? null,
    detailTab,
  );
  const bookmark = usePlaceBookmark({
    place: selectedPlace,
    reels: selectedPlaceReels,
    isReelsLoading,
    analyticsSource: 'map',
    onAuthenticationRequired,
    onLeaveAfterChange: onSavedPlacesChanged,
  });
  const detailScrollOffset = useRef(0);
  const detailScrollRef = useRef<ScrollView>(null);
  // Android에서 끝까지 올린 상세의 본문이 맨 위에 있으면 ScrollView 스크롤을 잠급니다.
  // 잠그지 않으면 빠르게 쓸어내릴 때 ScrollView가 JS보다 먼저 터치를 가로채 시트가 내려가지 않습니다.
  // 잠긴 동안 위로 끄는 스크롤은 detailPullDownResponder가 직접 처리합니다.
  const [isDetailAtTop, setIsDetailAtTop] = useState(true);
  const isDetailTopLockedRef = useRef(false);
  const isScrollingLockedDetail = useRef(false);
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
  const recordResultsScroll = useCallback((offset: number) => {
    const nextOffset = Math.max(0, offset);
    const restoringOffset = restoringResultsScrollOffsetRef.current;

    // A newly mounted FlatList can emit offset=0 after the restored offset was
    // applied. Ignore only that mount-time event. Any event during an actual
    // user drag must always become the latest saved position.
    if (
      !isResultsUserScrollingRef.current &&
      nextOffset === 0 &&
      resultsScrollOffsetRef.current > 0
    ) {
      return;
    }

    if (
      restoringOffset !== null &&
      (isResultsUserScrollingRef.current ||
        Math.abs(nextOffset - restoringOffset) <= 1)
    ) {
      restoringResultsScrollOffsetRef.current = null;
    }
    resultsScrollOffsetRef.current = nextOffset;
  }, []);
  const restoreResultsScroll = useCallback(() => {
    const savedOffset = pendingResultsScrollOffsetRef.current;
    if (savedOffset === null || restoreScheduledRef.current) {
      return;
    }

    restoreScheduledRef.current = true;
    pendingResultsScrollOffsetRef.current = null;
    restoringResultsScrollOffsetRef.current = savedOffset;
    resultsScrollOffsetRef.current = savedOffset;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          restoreScheduledRef.current = false;
          resultsListRef.current?.scrollToOffset({
            offset: savedOffset,
            animated: false,
          });
        });
      });
    });
  }, []);
  useEffect(() => {
    if (
      !selectedPlaceViewContext ||
      !selectedPlace?.savedAt ||
      capturedPlaceViewIdRef.current === selectedPlaceViewContext.placeViewId
    ) {
      return;
    }

    capturedPlaceViewIdRef.current = selectedPlaceViewContext.placeViewId;
    captureSavedPlaceOpened(posthog, {
      ...selectedPlaceViewContext,
      savedAt: selectedPlace.savedAt,
    });
  }, [posthog, selectedPlace, selectedPlaceViewContext]);

  const loadSelectedPlaceReels = useCallback(async () => {
    if (!selectedPlace) {
      return;
    }

    if (guestReelsByPlace !== undefined) {
      setSelectedPlaceReels(guestReelsByPlace[selectedPlace.id] ?? []);
      setReelsError(null);
      setIsReelsLoading(false);
      return;
    }

    setIsReelsLoading(true);
    setReelsError(null);
    try {
      setSelectedPlaceReels(await getPlaceReels(selectedPlace.id));
    } catch (error) {
      setReelsError(error as PlaceReelsApiError);
    } finally {
      setIsReelsLoading(false);
    }
  }, [guestReelsByPlace, selectedPlace]);

  useEffect(() => {
    loadSelectedPlaceReels();
  }, [loadSelectedPlaceReels]);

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

  useEffect(() => {
    const nextPlaceId = selectedPlace?.id ?? null;
    if (previousSelectedPlaceId.current === nextPlaceId) {
      return;
    }

    previousSelectedPlaceId.current = nextPlaceId;
    setDetailTab('게시물');
    detailScrollOffset.current = 0;
    setIsDetailAtTop(true);
  }, [selectedPlace]);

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
  // 펼친 상세는 본문이 스크롤되므로, 본문이 맨 위일 때 아래로 당기면 시트를 끌어내립니다.
  // Android는 맨 위에서 더 당겨도 본문이 스크롤되지 않으므로 이 드래그가 그대로 시트를 움직입니다.
  // 이 응답자는 Android에만, 그것도 본문 ScrollView 안쪽에 붙습니다. 바깥에 붙이면 응답자를
  // 잡은 직후 ScrollView가 터치를 가로채 드래그가 끊깁니다. iOS는 아래 onTopPull 경로를 씁니다.
  // 끝까지 올린 페이지 모드에서는 iOS처럼 끄는 동안 시트만 따라 내리고, 손을 놓을 때 한 단계
  // 내릴지 정합니다.
  const detailPullDownResponder = useMemo(() => {
    const shouldPullDown: PanResponderCallbacks['onMoveShouldSetPanResponder'] =
      (_, gesture) => {
        const isVertical = Math.abs(gesture.dy) > Math.abs(gesture.dx);
        if (isDetailTopLockedRef.current) {
          // 스크롤이 잠긴 동안에는 위로 끄는 것도 받아 본문을 직접 스크롤합니다.
          if (Math.abs(gesture.dy) <= 4 || !isVertical) return false;
          isScrollingLockedDetail.current = gesture.dy < 0;
          return true;
        }
        isScrollingLockedDetail.current = false;
        return detailScrollOffset.current <= 0 && gesture.dy > 4 && isVertical;
      };
    return PanResponder.create({
      ...sheetDragCallbacks,
      onMoveShouldSetPanResponder: shouldPullDown,
      onMoveShouldSetPanResponderCapture: shouldPullDown,
      onPanResponderGrant: (event, gesture) => {
        if (isScrollingLockedDetail.current) return;
        sheetDragCallbacks.onPanResponderGrant?.(event, gesture);
      },
      onPanResponderTerminate: (event, gesture) => {
        if (isScrollingLockedDetail.current) return;
        sheetDragCallbacks.onPanResponderTerminate?.(event, gesture);
      },
      onPanResponderMove: (event, gesture) => {
        if (isScrollingLockedDetail.current) {
          detailScrollRef.current?.scrollTo({
            y: Math.max(0, -gesture.dy),
            animated: false,
          });
          return;
        }
        if (!startedInPageMode.current) {
          sheetDragCallbacks.onPanResponderMove?.(event, gesture);
          return;
        }
        sheetDragRevision.current += 1;
        const offset = Math.max(
          topOffset,
          Math.min(collapsedOffset, dragStartOffset.current + gesture.dy),
        );
        currentOffset.current = offset;
        translateY.setValue(offset);
      },
      onPanResponderRelease: (event, gesture) => {
        if (isScrollingLockedDetail.current) {
          // 손을 놓을 때 위로 튕긴 속도만큼 조금 더 스크롤해 관성을 흉내 냅니다.
          detailScrollRef.current?.scrollTo({
            y: Math.max(0, -gesture.dy + Math.max(0, -gesture.vy) * 250),
            animated: true,
          });
          return;
        }
        if (!startedInPageMode.current) {
          sheetDragCallbacks.onPanResponderRelease?.(event, gesture);
          return;
        }
        sheetDragRevision.current += 1;
        analytics.gesture('sheet_drag', { direction: 'down', from_snap: 0 });
        const shouldLower =
          gesture.dy >= DETAIL_PULL_DOWN_DISTANCE ||
          gesture.vy >= DETAIL_PULL_DOWN_VELOCITY;
        snapTo(snapOffsets[shouldLower ? 1 : 0]);
      },
    });
  }, [
    analytics,
    collapsedOffset,
    sheetDragCallbacks,
    snapOffsets,
    snapTo,
    topOffset,
    translateY,
  ]);
  // iOS는 본문이 튕기며 네이티브 스크롤이 JS 드래그를 취소하므로, 튕긴 거리만큼 시트를 따라 내립니다.
  const followDetailTopPull = (snapIndex: number, distance: number) => {
    sheetDragRevision.current += 1;
    const offset = Math.min(collapsedOffset, snapOffsets[snapIndex] + distance);
    currentOffset.current = offset;
    translateY.setValue(offset);
  };
  const releaseDetailTopPull = (
    snapIndex: number,
    distance: number,
    velocityY: number,
  ) => {
    if (distance <= 0) return;
    analytics.gesture('sheet_drag', {
      direction: 'down',
      from_snap: snapIndex,
    });
    const shouldLower =
      distance >= DETAIL_PULL_DOWN_DISTANCE ||
      velocityY <= -DETAIL_PULL_DOWN_VELOCITY;
    snapTo(snapOffsets[shouldLower ? snapIndex + 1 : snapIndex]);
  };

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

  const ignoreCollapsedBodyTapOnPressIn = () => {
    ignoreCollapsedBodyTap.current = true;
  };

  const selectPlace = (place: Place, position: number) => {
    pendingResultsScrollOffsetRef.current = resultsScrollOffsetRef.current;
    restoringResultsScrollOffsetRef.current = null;
    isResultsUserScrollingRef.current = false;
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

  const isDetailTopLocked =
    Platform.OS === 'android' && isPageMode && isDetailAtTop;
  isDetailTopLockedRef.current = isDetailTopLocked;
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
        <CopyToastProvider
          bottomOffset={detailBottomOffset + 16}
          notice={bookmark.notice}
        >
          <PlaceDetailContent
            // Keep the detail content mounted across snap changes so its
            // scroll position and header do not jump during expansion.
            key={selectedPlace.id}
            analyticsScreenName="map"
            activeTab={detailTab}
            onTabChange={setDetailTab}
            placeInfo={placeInfo}
            placeBlogs={placeBlogs}
            onScrollOffsetChange={offset => {
              detailScrollOffset.current = offset;
              setIsDetailAtTop(offset <= 0);
            }}
            onTopPull={
              Platform.OS === 'ios' && snapIndex !== 2
                ? distance => followDetailTopPull(snapIndex, distance)
                : undefined
            }
            onTopPullRelease={
              Platform.OS === 'ios' && snapIndex !== 2
                ? (distance, velocityY) =>
                    releaseDetailTopPull(snapIndex, distance, velocityY)
                : undefined
            }
            contentPanHandlers={
              Platform.OS === 'android' && snapIndex !== 2
                ? detailPullDownResponder.panHandlers
                : undefined
            }
            onBack={onPopLayer}
            place={selectedPlace}
            viewContext={selectedPlaceViewContext ?? undefined}
            reels={selectedPlaceReels}
            reelsError={reelsError}
            isReelsLoading={isReelsLoading}
            onRetryReels={loadSelectedPlaceReels}
            onOpenReel={onOpenReel}
            hideBack
            showTitle={false}
            showMetadata={snapIndex !== 2}
            actionsUnderTitle={snapIndex === 2}
            titleInHeader
            onInteractivePressIn={ignoreCollapsedBodyTapOnPressIn}
            onPressFolder={
              isGuest ? undefined : () => setFolderSelectPlace(selectedPlace)
            }
            onPressDelete={
              canOpenDetailMore
                ? () => {
                    bookmark.toggle().catch(() => undefined);
                  }
                : undefined
            }
            isBookmarked={bookmark.isBookmarked}
            isInFolder={getPlaceFolderIds(selectedPlace).length > 0}
            isDeleting={bookmark.isPending}
            headerTopInset={0}
            compactHeader
            scrollEnabled={
              snapIndex !== 2 && !(snapIndex === 0 && isDetailTopLocked)
            }
            scrollViewRef={detailScrollRef}
            contentBottomPadding={
              // 상세 시트는 화면 끝까지 내려오므로 하단 안전 영역만큼 띄웁니다.
              snapIndex === 0
                ? Math.max(DETAIL_PAGE_BOTTOM_PADDING, detailBottomOffset + 12)
                : detailBottomOffset + DETAIL_ACTION_BOTTOM_PADDING
            }
          />
        </CopyToastProvider>
      </View>
    );
  };
  // 목록 화면(목록 · 폴더 상세)의 내용입니다. preview면 폴더 상세를 뒤로 스와이프할 때 밑에 보이는
  // 폴더 목록을 그립니다. 스크롤 기억은 지금 보이는 목록만 씁니다.
  const renderListPage = (preview = false) => {
    const snapIndex = activeSnapIndex;
    const showsBackFolder = preview && hasFolderDetail;
    const page: ListPage = showsBackFolder
      ? 'folders'
      : openedFolder
      ? 'folderDetail'
      : sheetView === 'folders'
      ? 'folders'
      : 'places';
    // 세 목록(장소 탭·폴더 탭·열린 폴더)이 같이 쓰는 시트 목록 틀입니다. 시트 상태를 채워 건넵니다.
    const listControl: BottomSheetListControl = {
      scrollEnabled: snapIndex !== 2,
      bottomPadding: BOTTOM_TAB_CLEARANCE + snapOffsets[snapIndex],
      onRowPressIn: ignoreCollapsedBodyTapOnPressIn,
      scrollMemoryProps: {
        listRef: preview ? undefined : resultsListRef,
        contentOffset: preview
          ? { x: 0, y: resultsScrollOffsetRef.current }
          : undefined,
        onScrollBeginDrag: event => {
          isResultsUserScrollingRef.current = true;
          restoringResultsScrollOffsetRef.current = null;
          if (!preview) recordResultsScroll(event.nativeEvent.contentOffset.y);
        },
        onScroll: event => {
          if (!preview) recordResultsScroll(event.nativeEvent.contentOffset.y);
        },
        onScrollEndDrag: event => {
          if (!preview) recordResultsScroll(event.nativeEvent.contentOffset.y);
          isResultsUserScrollingRef.current = false;
        },
        onMomentumScrollEnd: event => {
          if (!preview) recordResultsScroll(event.nativeEvent.contentOffset.y);
          isResultsUserScrollingRef.current = false;
        },
        onContentSizeChange: preview ? undefined : restoreResultsScroll,
      },
    };
    const renderList: RenderBottomSheetList = props => (
      <BottomSheetList {...props} control={listControl} />
    );
    const toggle =
      sheetView && onChangeSheetView ? (
        <BottomSheetViewToggle
          view={sheetView}
          onChangeView={onChangeSheetView}
        />
      ) : null;
    return (
      <View
        {...(snapIndex === 2 ? panResponder.panHandlers : {})}
        onResponderStart={handleCollapsedBodyTouchStart}
        onResponderEnd={handleCollapsedBodyTouchEnd}
        // 시트는 화면 바닥까지 놓이고 목록일 때는 하단 탭이 아랫부분을 덮으므로, 목록은 탭 위에서 끝냅니다.
        style={[styles.expansionTapArea, { marginBottom: bottomTabOffset }]}
      >
        {page === 'folderDetail' && openedFolder ? (
          <FolderDetailSection
            folder={openedFolder}
            places={places}
            onSelectPlace={selectPlace}
            onDeleted={folderId => onOpenedFolderDeleted?.(folderId)}
            renderList={renderList}
            emptyState={emptyState}
          />
        ) : (
          <>
            {toggle}
            {page === 'folders' ? (
              <FolderListSection
                onOpenFolder={folderId => onOpenFolder?.(folderId)}
                renderList={renderList}
              />
            ) : (
              <SavedPlaceList
                places={places}
                onSelectPlace={selectPlace}
                renderList={renderList}
                emptyState={emptyState}
              />
            )}
          </>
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
            { key: 'list', content: renderListPage(hasFolderDetail) },
            ...(hasFolderDetail
              ? [{ key: 'folderDetail', content: renderListPage() }]
              : []),
            ...(selectedPlace
              ? [{ key: 'placeDetail', content: renderDetailPage() }]
              : []),
          ]}
        />
      </BottomSheetFrame>
      {isGuest ? null : (
        <FolderSelectSection
          visible={folderSelectPlace !== null}
          place={folderSelectPlace}
          screenName="map"
          onClose={() => setFolderSelectPlace(null)}
        />
      )}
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
