import { useScreenReaderEnabled } from '../../lib/accessibility';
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
  BackHandler,
  Keyboard,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import {
  ALL_CATEGORY,
  CATEGORY_CHIPS_HEIGHT,
  CATEGORY_CHIPS_TOP_GAP,
  CategoryFilterChips,
  filterPlacesByCategory,
  PLACE_CATEGORIES,
} from '../../components/CategoryFilterChips';
import type { PlaceFolderView } from './components/PlaceFolderToggle';
import { getPlaceResultEmptyState } from './components/PlaceList';
import {
  syncSavedPlaceFolderIds,
  usePlaceFolders,
} from '../../lib/usePlaceFolders';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePostHog } from 'posthog-react-native';
import {
  trackUi,
  UI_EVENTS,
  useScreenAnalytics,
} from '../../analytics/uiEvents';
import { v4 as uuidv4 } from 'uuid';

import {
  captureSavedPlaceSelected,
  type SavedPlaceViewContext,
} from '../../analytics/savedPlaceEvents';
import {
  BOTTOM_NAVIGATION_BAR_HEIGHT,
  getBottomNavigationBarOffset,
} from '../../components/BottomNavigationBar';
import { toSavedPlaceDisplayPlace } from '../../entities/place/api';
import type { Place } from '../../entities/place/types';
import type { PlaceReel } from '../../entities/info/types';
import { ONBOARDING_MAP_CENTER } from '../../entities/onboarding/data';
import { getSavedPlaces, searchSavedPlaces } from '../../entities/info/api';
import { subscribeRecentShares } from '../../entities/content/recent-shares-poller';
import {
  SEARCH_BAR_HEIGHT,
  SEARCH_BAR_TOP_GAP,
} from '../../components/SearchBar';
import { MapSearchBar } from './components/MapSearchBar';
import { createSearchKeywordStore } from './searchKeywordStore';
import {
  findFolderDetailLayer,
  findPlaceDetailLayer,
  getMapBackAction,
  getMapLayerKeys,
  type MapLayer,
  type SheetSnapIndex,
} from './mapPages';
import {
  getCameraFitPointsJson,
  getFolderScopedPlaces,
  getPinColorByPlaceId,
  getPlaceList,
} from './mapPlaces';
import {
  MapBottomSheet,
  type MapBottomSheetContent,
} from './components/MapBottomSheet';
import { type SheetListControl } from './components/SheetList';
import { FolderDetailSection } from './components/FolderDetailSection';
import { PlaceDetailSection } from './components/PlaceDetailSection';
import { PlaceFolderList } from './components/PlaceFolderList';
import {
  COLLAPSED_HANDLE_HEIGHT,
  getMapSheetLayout,
  SHEET_CORNER_RADIUS,
} from './mapSheetLayout';
import { useSheetListScrollMemory } from './useSheetListScrollMemory';
import {
  MapView,
  type MapCamera,
  type MapVisibleBounds,
} from './components/MapView';
import { CurrentLocationButton } from './components/CurrentLocationButton';
import { MapMessage } from './components/MapMessage';

import {
  checkLocationPermission,
  ensureLocationPermission,
  subscribeLocationPermission,
} from '../../lib/location-permission';

import {
  SwipeBackStack,
  type BackGestureRegion,
} from '../../components/navigation/SwipeBackStack';
import {
  filterPlacesByKeyword,
  isAuthenticationError,
  pickSearchedPlaces,
} from './mapSearch';
import { showGuestLoginPrompt } from '../../lib/auth/guestLoginPrompt';
import { useIsGuest } from '../../lib/auth/session';

type MapScreenProps = {
  /** 지정하면 장소 상세의 게시물을 눌렀을 때 앱 안의 게시물 상세로 이동합니다. */
  onOpenReel?: (reel: PlaceReel) => void;
  onBackGestureRegionChange?: (region: BackGestureRegion) => void;
  /** 장소 상세가 열리면 바텀 네비게이션을 숨기도록 알립니다. */
  onPlaceDetailVisibleChange?: (isVisible: boolean) => void;
  isActive?: boolean;
  onNestedBackStateChange?: (canGoBack: boolean) => void;
  onAuthenticationRequired?: () => void;
};

const SAVED_PLACES_COMPLETION_POLL_INTERVAL_MS = 5000;
const COMPLETED_PLACE_REFRESH_DELAYS_MS = [0, 700, 1500, 3000, 5000];
// 시트 목록 끝이 하단 탭에 가리지 않도록 더 두는 여백입니다.
const SHEET_LIST_BOTTOM_CLEARANCE = 92;

export function MapScreen({
  onOpenReel,
  onBackGestureRegionChange,
  onPlaceDetailVisibleChange,
  isActive = true,
  onNestedBackStateChange,
  onAuthenticationRequired,
}: MapScreenProps) {
  // 비회원 여부는 App에서 받지 않고 세션에서 직접 읽는다.
  const isGuest = useIsGuest();
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('map');
  // 🤝 위치 권한이 있는지. 지도(내 위치 점) · 첫 위치 요청이 같이 씀
  const [locationGranted, setLocationGranted] = useState(false);
  const didRequestInitialCurrentLocation = useRef(false);
  useEffect(() => {
    const unsubscribe = subscribeLocationPermission(setLocationGranted);
    const refresh = () => {
      checkLocationPermission().catch(error =>
        console.warn('위치 권한 확인 실패', error),
      );
    };
    refresh();
    return () => {
      unsubscribe();
    };
  }, []);
  const handleCurrentLocation = async () => {
    try {
      const granted = await ensureLocationPermission(false, event => {
        if (event === 'shown') analytics.modal('location_settings');
        else analytics.button(`location_settings_${event}`);
      });
      analytics.button('current_location', { permission_granted: granted });
      if (granted) setCurrentLocationRequestId(requestId => requestId + 1);
    } catch {
      analytics.button('current_location', { permission_granted: false });
      setMapMessage('위치 권한을 확인하지 못했어요. 다시 시도해 주세요.');
    }
  };
  const { top: topInset, bottom: bottomInset } = useSafeAreaInsets();
  const [mapHeight, setMapHeight] = useState(0);
  const [searchKeywordStore] = useState(createSearchKeywordStore);
  // 🤝 검색어가 있는지 · 검색창을 눌렀는지(isSearchFocused). 검색창(< 버튼) · 시트 목록(빈 안내) · 뒤로가기가 같이 씀
  // 검색어 글자는 검색창만 구독하고, 이 화면은 검색어가 있는지만 알고 있습니다.
  const [hasActiveSearch, setHasActiveSearch] = useState(false);
  const setSearchKeyword = useCallback(
    (value: string) => {
      searchKeywordStore.set(value);
      setHasActiveSearch(value.trim().length > 0);
    },
    [searchKeywordStore],
  );
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  // 🤝 검색 결과 장소. 지도 핀 · 시트 목록이 같이 씀
  // 서버 검색 결과는 폴더·좌표 조건까지만 걸러 두고, 카테고리는 바뀔 때마다 다시 적용합니다.
  const [searchMatches, setSearchMatches] = useState<Place[] | null>(null);
  // 🤝 고른 카테고리. 카테고리 칩 · 지도 핀 · 시트 목록이 같이 씀
  const [selectedCategory, setSelectedCategory] = useState(ALL_CATEGORY);
  // 🤝 장소/폴더 탭. 지도 핀(폴더 탭이면 폴더 색) · 장소·폴더 목록 페이지(PlaceFolderList)가 같이 씀
  const [sheetView, setSheetView] = useState<PlaceFolderView>('places');
  // 🤝 시트 안에 쌓은 페이지(폴더 상세 · 장소 상세). App의 detailLayers처럼 쌓고 뺀다. 목록은 맨 아래에 늘 깔려 있다.
  // 지도(핀 색·선택한 핀·카메라 여백) · 검색창(< 버튼) · 시트 안 스택 · 뒤로가기가 같이 씀
  const [mapLayers, setMapLayers] = useState<MapLayer[]>([]);
  const openedFolderId = findFolderDetailLayer(mapLayers)?.folderId ?? null;
  const openedPlace = findPlaceDetailLayer(mapLayers);
  const { folders, getPlaceFolderIds } = usePlaceFolders(!isGuest);
  // 🤝 지도 카메라 위치·줌(아래 이동 요청 id도). 검색 · 폴더 · 카테고리 · 시트 목록이 바꾸고 지도가 따라감
  const [mapCenter, setMapCenter] = useState(
    isGuest
      ? ONBOARDING_MAP_CENTER
      : { latitude: 37.5448, longitude: 127.0557 },
  );
  const [mapZoomLevel, setMapZoomLevel] = useState(14);
  const lastMapCameraRef = useRef<MapCamera>({
    ...mapCenter,
    zoomLevel: mapZoomLevel,
    bottomInset: 0,
  });
  const [cameraFitRequestId, setCameraFitRequestId] = useState(0);
  // 같은 좌표로 다시 옮길 때도 지도가 움직이도록, 좌표와 별개로 이동 요청을 보낸다.
  const [cameraMoveRequestId, setCameraMoveRequestId] = useState(0);
  // 🤝 시트 높이 단계. 내 위치 버튼 · 지도 카메라 여백 · 시트(MapBottomSheet) · 시트 목록 · 뒤로 스와이프 영역이 같이 씀
  const [snapIndex, setSnapIndex] = useState<SheetSnapIndex>(1);
  const isPlaceDetailVisible = openedPlace !== null;
  const isSheetExpanded = snapIndex === 0;
  // 장소 상세를 열고 시트를 중간 높이로 올립니다.
  const openPlace = useCallback(
    (place: Place, viewContext: SavedPlaceViewContext | null) => {
      // 상세 위에서 핀을 누르면 쌓지 않고 맨 위 상세를 바꿉니다.
      setMapLayers(current => [
        ...current.filter(layer => layer.kind !== 'placeDetail'),
        { kind: 'placeDetail', place, viewContext },
      ]);
      setSnapIndex(1);
    },
    [],
  );
  // 장소 상세를 닫습니다. 시트는 지금 높이 그대로 목록을 보여 줍니다.
  const closePlace = useCallback(() => {
    setMapLayers(current =>
      current.filter(layer => layer.kind !== 'placeDetail'),
    );
  }, []);
  useEffect(() => {
    onPlaceDetailVisibleChange?.(isPlaceDetailVisible);
  }, [isPlaceDetailVisible, onPlaceDetailVisibleChange]);
  useEffect(() => {
    if (isGuest && isSheetExpanded) showGuestLoginPrompt();
  }, [isGuest, isSheetExpanded]);
  const detailCameraRef = useRef<MapCamera | null>(null);
  // 목록에서 연 상세는 열리기 전 카메라 대신 이 카메라의 하단 여백을 씁니다.
  const listPlaceCameraRef = useRef<{
    placeId: string;
    camera: MapCamera;
  } | null>(null);
  // 핀을 눌러 연 상세는 핀을 누를 때의 카메라 하단 여백을 씁니다.
  const markerCameraRef = useRef<{
    placeId: string;
    camera: MapCamera;
  } | null>(null);
  if (!isPlaceDetailVisible) {
    detailCameraRef.current = null;
    markerCameraRef.current = null;
  }
  // 🤝 내 위치로 가 달라는 요청. 내 위치 버튼이 올리면 지도가 이동
  const [currentLocationRequestId, setCurrentLocationRequestId] = useState(0);

  useEffect(() => {
    if (
      isGuest ||
      !locationGranted ||
      didRequestInitialCurrentLocation.current
    ) {
      return;
    }

    didRequestInitialCurrentLocation.current = true;
    setCurrentLocationRequestId(requestId => requestId + 1);
  }, [isGuest, locationGranted]);
  // 🤝 지도 위 안내 문구. 지도 오류 · 내 위치 · 장소 불러오기가 쓰고 안내가 보여 줌
  const [mapMessage, setMapMessage] = useState<string | null>(null);
  // 🤝 저장한 장소 목록(불러오는 중 · 실패 포함). 지도 핀 · 시트 목록이 같이 씀
  const [savedPlaces, setSavedPlaces] = useState<Place[]>([]);
  const [isSavedPlacesLoading, setIsSavedPlacesLoading] = useState(true);
  const [savedPlacesLoadFailed, setSavedPlacesLoadFailed] = useState(false);
  // 🤝 저장 장소를 다시 읽으라는 신호. 공유가 끝나거나 장소 상세에서 북마크를 바꾸면 오름
  const [savedPlacesRefreshSignal, setSavedPlacesRefreshSignal] = useState(0);
  const completedReelIdsRef = useRef<Set<string> | null>(null);

  // 첫 공유 목록에 이미 완료된 릴스가 있어도, 첫 장소 조회 이후 완료됐을 수 있다.
  useEffect(() => {
    if (isGuest) {
      completedReelIdsRef.current = null;
      return;
    }
    const subscription = subscribeRecentShares({
      intervalMs: SAVED_PLACES_COMPLETION_POLL_INTERVAL_MS,
      onResult: ({ reels }) => {
        const completedIds = new Set(
          reels
            .filter(reel => reel.processing_status === 'COMPLETED')
            .map(reel => String(reel.id)),
        );
        const previousIds = completedReelIdsRef.current;
        completedReelIdsRef.current = completedIds;
        if (!previousIds) {
          if (completedIds.size > 0) {
            setSavedPlacesRefreshSignal(signal => signal + 1);
          }
          return;
        }
        for (const id of completedIds) {
          if (!previousIds.has(id)) {
            setSavedPlacesRefreshSignal(signal => signal + 1);
            return;
          }
        }
      },
    });
    return () => {
      subscription.unsubscribe();
      completedReelIdsRef.current = null;
    };
  }, [isGuest]);
  const bottomNavigationOffset =
    BOTTOM_NAVIGATION_BAR_HEIGHT + getBottomNavigationBarOffset(bottomInset);
  const detailBottomOffset = getBottomNavigationBarOffset(bottomInset);
  // 시트 높이와 높이 단계별 위치입니다. 장소 상세면 접힘 위치만 바닥 쪽으로 내려갑니다(하단 탭이 숨음).
  const sheetLayout = getMapSheetLayout({
    pageHeight: mapHeight,
    topInset,
    bottomTabOffset: bottomNavigationOffset,
    detailBottomOffset,
    isDetail: isPlaceDetailVisible,
  });
  // 🤝 시트 위치 값. 시트가 끌어 움직이고, 내 위치 버튼이 따라 움직입니다.
  const [sheetTranslateY] = useState(() => new Animated.Value(0));
  // 뒤로 스와이프를 시작할 수 있는 곳(시트 위쪽 ~ 시트 아래를 덮는 하단 탭 위)을 App에 알립니다.
  const backGestureTop = Math.max(0, sheetLayout.snapOffsets[snapIndex]);
  const backGestureBottom = isPlaceDetailVisible
    ? detailBottomOffset
    : bottomNavigationOffset;
  useLayoutEffect(() => {
    if (mapHeight === 0) return;
    onBackGestureRegionChange?.({
      top: backGestureTop,
      bottom: backGestureBottom,
    });
  }, [backGestureBottom, backGestureTop, mapHeight, onBackGestureRegionChange]);
  // 장소 탭 목록 · 열린 폴더의 장소 목록 스크롤 기억입니다.
  // 목록에서 장소를 열 때(selectListPlace) 위치를 저장하고, 목록은 scrollMemoryProps를 받아 걸기만 합니다.
  const listScroll = useSheetListScrollMemory();

  const screenReaderEnabled = useScreenReaderEnabled();
  // 🤝 지도에 지금 보이는 범위. 지도가 알려 주고 시트 목록이 그 안의 장소만 보여 줌
  const [visibleBounds, setVisibleBounds] = useState<MapVisibleBounds | null>(
    null,
  );
  useEffect(() => {
    if (isGuest) {
      setSavedPlaces([]);
      setSavedPlacesLoadFailed(false);
      setIsSavedPlacesLoading(false);
      return;
    }
    // 탭이 숨겨진 채 마운트돼 있으므로, 다시 보일 때마다 목록을 새로 읽는다.
    if (!isActive) return;
    let isMounted = true;

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const refresh = async (attempt: number) => {
      try {
        const savedPlaceItems = await getSavedPlaces();
        if (!isMounted) return;
        syncSavedPlaceFolderIds(savedPlaceItems);
        setSavedPlacesLoadFailed(false);
        setSavedPlaces(
          Array.from(
            new Map(
              savedPlaceItems
                .map(toSavedPlaceDisplayPlace)
                .map(place => [place.id, place]),
            ).values(),
          ),
        );
      } catch (error) {
        if (isMounted) {
          setSavedPlacesLoadFailed(true);
          setMapMessage(
            (error as Error).message ?? '저장한 장소를 불러오지 못했어요.',
          );
        }
      } finally {
        if (isMounted) setIsSavedPlacesLoading(false);
      }

      // 공유 완료 직후에는 자동 저장 장소가 목록에 늦게 반영될 수 있습니다.
      // 추출 장소가 0건일 수도 있어 짧은 기간만 재조회합니다.
      if (
        isMounted &&
        savedPlacesRefreshSignal > 0 &&
        attempt + 1 < COMPLETED_PLACE_REFRESH_DELAYS_MS.length
      ) {
        timeoutId = setTimeout(
          () => refresh(attempt + 1).catch(() => undefined),
          COMPLETED_PLACE_REFRESH_DELAYS_MS[attempt + 1],
        );
      }
    };
    refresh(0).catch(() => undefined);

    return () => {
      isMounted = false;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [isGuest, isActive, savedPlacesRefreshSignal]);
  // 폴더에 담거나 폴더를 지운 결과가 목록을 다시 읽기 전에도 보이도록 훅의 소속을 씁니다.
  const allPlacesWithCoordinates = useMemo(
    () =>
      savedPlaces
        .filter(
          place =>
            place.latitude !== undefined && place.longitude !== undefined,
        )
        .map(place => ({
          ...place,
          folderIds: getPlaceFolderIds(place),
        })),
    [getPlaceFolderIds, savedPlaces],
  );
  const openedFolder = useMemo(
    () => folders.find(folder => folder.id === openedFolderId) ?? null,
    [folders, openedFolderId],
  );
  const isFolderListVisible =
    !isGuest && sheetView === 'folders' && !openedFolder;
  const folderScopedPlaces = useMemo(
    () =>
      getFolderScopedPlaces(
        allPlacesWithCoordinates,
        openedFolder,
        isFolderListVisible,
      ),
    [allPlacesWithCoordinates, isFolderListVisible, openedFolder],
  );
  const pinColorByPlaceId = useMemo(
    () =>
      getPinColorByPlaceId(
        allPlacesWithCoordinates,
        folders,
        openedFolder,
        isFolderListVisible,
      ),
    [allPlacesWithCoordinates, folders, isFolderListVisible, openedFolder],
  );
  const placesWithCoordinates = useMemo(
    () => filterPlacesByCategory(folderScopedPlaces, selectedCategory),
    [folderScopedPlaces, selectedCategory],
  );
  const searchedPlaces = useMemo(
    () =>
      searchMatches && filterPlacesByCategory(searchMatches, selectedCategory),
    [searchMatches, selectedCategory],
  );
  // 결과 목록이 비었을 때 왜 비었는지입니다. 규칙과 순서는 PlaceList 쪽 함수가 정하고, 여기서는 재료만 넘깁니다.
  const placeListEmptyState = getPlaceResultEmptyState({
    isFolderOpen: openedFolder !== null,
    isSearching: hasActiveSearch,
    isAreaKnown: visibleBounds !== null,
    isLoading: isSavedPlacesLoading,
    loadFailed: savedPlacesLoadFailed,
    category: selectedCategory === ALL_CATEGORY ? null : selectedCategory,
    searchMatchCount: searchMatches?.length ?? null,
    searchedPlaceCount: searchedPlaces?.length ?? null,
    savedPlaceCount: savedPlaces.length,
    categoryPlaceCount: placesWithCoordinates.length,
  });
  const placeList = useMemo(
    () =>
      getPlaceList(searchedPlaces ?? placesWithCoordinates, {
        isFolderOpen: openedFolder !== null,
        screenReaderEnabled,
        visibleBounds,
      }),
    [
      openedFolder,
      placesWithCoordinates,
      screenReaderEnabled,
      searchedPlaces,
      visibleBounds,
    ],
  );
  const markerPlaces = searchedPlaces ?? placesWithCoordinates;
  const cameraFitPointsJson = useMemo(
    () =>
      getCameraFitPointsJson({
        searchedPlaces,
        places: placesWithCoordinates,
        isFolderOpen: openedFolder !== null,
      }),
    [openedFolder, placesWithCoordinates, searchedPlaces],
  );

  // 응답이 오기 전에 검색어가 바뀌거나 지워졌으면(카테고리·폴더 전환 포함) 그 응답은 버립니다.
  const searchRequestIdRef = useRef(0);

  const handleSearch = () => {
    const keyword = searchKeywordStore.get().trim();
    if (!keyword) return;

    const requestId = ++searchRequestIdRef.current;
    const candidatePlaces = folderScopedPlaces;
    searchSavedPlaces(keyword)
      .then(results => pickSearchedPlaces(candidatePlaces, results))
      .catch(error => {
        if (isAuthenticationError(error)) {
          onAuthenticationRequired?.();
          return null;
        }
        // 운영 서버에 검색 API가 반영되기 전이나 일시적인 오류에는 기기 안 검색으로 결과를 보여 줍니다.
        return filterPlacesByKeyword(candidatePlaces, keyword);
      })
      .then(places => {
        if (
          places === null ||
          requestId !== searchRequestIdRef.current ||
          searchKeywordStore.get().trim() !== keyword
        ) {
          return;
        }
        const visiblePlaces = filterPlacesByCategory(places, selectedCategory);
        trackUi(posthog, UI_EVENTS.mapSearchSubmitted, {
          result_count: visiblePlaces.length,
          has_result: visiblePlaces.length > 0,
          query_length: keyword.length,
        });
        setSearchMatches(places);
        // 검색 결과는 바로 확인할 수 있도록 상세를 닫고 목록을 중간 높이로 엽니다.
        setMapLayers(current =>
          current.filter(layer => layer.kind !== 'placeDetail'),
        );
        setSnapIndex(1);
        focusMapOnPlaces(visiblePlaces);
      });
  };

  const focusMapOnPlaces = (places: Place[]) => {
    if (places.length >= 2) {
      setCameraFitRequestId(requestId => requestId + 1);
    } else if (
      places[0]?.latitude !== undefined &&
      places[0]?.longitude !== undefined
    ) {
      setMapCenter({
        latitude: places[0].latitude,
        longitude: places[0].longitude,
      });
      setMapZoomLevel(16);
      setCameraMoveRequestId(requestId => requestId + 1);
    }
  };

  // 핀과 달리 목록은 지도를 움직이지 않으므로, 상세가 열릴 중간 높이 위로 장소를 옮겨 보여줍니다.
  const focusMapOnListPlace = (place: Place) => {
    if (place.latitude === undefined || place.longitude === undefined) return;
    const sheetVisibleHeight = sheetLayout.visibleHeights[1];

    // 지도는 하단 여백만 받으므로, 위를 덮는 검색창·칩 높이만큼 여백을 줄여
    // 칩 아래부터 시트 위까지 보이는 영역의 가운데에 장소를 둡니다.
    const topOverlayHeight =
      topInset +
      SEARCH_BAR_TOP_GAP +
      SEARCH_BAR_HEIGHT +
      CATEGORY_CHIPS_TOP_GAP +
      CATEGORY_CHIPS_HEIGHT;
    listPlaceCameraRef.current = {
      placeId: place.id,
      camera: {
        latitude: place.latitude,
        longitude: place.longitude,
        zoomLevel: 16,
        bottomInset: Math.max(0, sheetVisibleHeight - topOverlayHeight),
      },
    };
    focusMapOnPlaces([place]);
  };

  // 시트 목록(장소 탭 · 열린 폴더)에서 장소를 눌렀을 때 상세를 엽니다.
  const selectListPlace = (place: Place, position: number) => {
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
    focusMapOnListPlace(place);
    openPlace(place, viewContext);
  };

  const handleChangeSheetView = (view: PlaceFolderView) => {
    analytics.selection('sheet_mode', view);
    setSheetView(view);
    setMapLayers(current =>
      current.filter(layer => layer.kind !== 'folderDetail'),
    );
    setSelectedCategory(ALL_CATEGORY);
    setSearchMatches(null);
    setSearchKeyword('');
  };

  const handleOpenFolder = (folderId: string) => {
    const folder = folders.find(candidate => candidate.id === folderId);
    if (!folder) return;

    analytics.button('open_folder', {
      place_count: allPlacesWithCoordinates.filter(place =>
        place.folderIds.includes(folderId),
      ).length,
    });
    setMapLayers(current => [...current, { kind: 'folderDetail', folderId }]);
    setSelectedCategory(ALL_CATEGORY);
    setSearchMatches(null);
    setSearchKeyword('');
    // 끝까지 올린 시트는 지도를 덮으므로, 폴더 장소가 지도에 보이도록 중간 높이로 내린다.
    if (isSheetExpanded) setSnapIndex(1);
    focusMapOnPlaces(
      allPlacesWithCoordinates.filter(place =>
        place.folderIds.includes(folderId),
      ),
    );
  };

  const handleCloseFolder = useCallback(() => {
    analytics.button('close_folder');
    setMapLayers(current =>
      current.filter(layer => layer.kind !== 'folderDetail'),
    );
    setSelectedCategory(ALL_CATEGORY);
  }, [analytics]);

  const handleSelectCategory = (category: string) => {
    // 폴더 목록에서는 시트를 그대로 두고 지도 핀만 거릅니다.
    if (isPlaceDetailVisible) closePlace();
    analytics.selection('category_filter', category);
    setSelectedCategory(category);
    // 보관함처럼 검색은 유지하고, 검색 결과를 새 카테고리로 다시 걸러 지도를 맞춥니다.
    if (searchMatches) {
      focusMapOnPlaces(filterPlacesByCategory(searchMatches, category));
    }
  };

  const handleSearchKeywordChange = (value: string) => {
    setSearchKeyword(value);
    if (!value.trim()) {
      setSearchMatches(null);
    }
  };
  // 뒤로 스와이프가 끝나면 맨 위 페이지(장소 상세 → 폴더 상세)를 닫습니다. 페이지가 아닌 높이·검색은 되돌리지 않습니다.
  const popLayer = useCallback(() => {
    const top = mapLayers[mapLayers.length - 1];
    if (top?.kind === 'placeDetail') closePlace();
    else if (top?.kind === 'folderDetail') handleCloseFolder();
  }, [closePlace, handleCloseFolder, mapLayers]);

  const backAction = getMapBackAction(mapLayers, {
    hasActiveSearch,
    isSearchFocused,
  });
  // 뒤로가기 버튼(검색창 < · 안드로이드 시스템 뒤로가기)입니다. 스와이프가 하는 일(페이지 닫기)에 검색 뒤로가기를 더 합니다.
  const goBack = useCallback(() => {
    analytics.button('search_back');
    switch (backAction) {
      case 'closePlaceDetail':
        closePlace();
        setIsSearchFocused(false);
        Keyboard.dismiss();
        return;
      case 'closeFolderDetail':
        handleCloseFolder();
        return;
      case 'clearSearch':
        setSearchKeyword('');
        setSearchMatches(null);
        setIsSearchFocused(false);
        Keyboard.dismiss();
        return;
      case 'blurSearch':
        setIsSearchFocused(false);
        Keyboard.dismiss();
        return;
    }
  }, [analytics, backAction, closePlace, handleCloseFolder, setSearchKeyword]);

  useEffect(() => {
    // 되돌릴 게 없으면 App이 뒤로가기를 처리합니다(보관함 탭으로 가거나 앱을 나감).
    const hasSearchBackState = isActive && backAction !== null;
    onNestedBackStateChange?.(hasSearchBackState);
    if (Platform.OS !== 'android' || !hasSearchBackState) {
      return () => onNestedBackStateChange?.(false);
    }

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        analytics.gesture('hardware_back', { handled: true });
        goBack();
        return true;
      },
    );

    return () => {
      subscription.remove();
      onNestedBackStateChange?.(false);
    };
  }, [analytics, backAction, goBack, isActive, onNestedBackStateChange]);

  const selectedPlaceId = openedPlace?.place.id;
  if (isPlaceDetailVisible && !detailCameraRef.current) {
    // Keep the map padding unchanged while the detail sheet opens.
    const markerCamera =
      listPlaceCameraRef.current?.placeId === selectedPlaceId
        ? listPlaceCameraRef.current?.camera ?? null
        : markerCameraRef.current?.placeId === selectedPlaceId
        ? markerCameraRef.current?.camera ?? null
        : null;
    detailCameraRef.current = {
      ...(markerCamera ?? lastMapCameraRef.current),
    };
  }
  const cameraBottomInset =
    isPlaceDetailVisible && detailCameraRef.current
      ? detailCameraRef.current.bottomInset
      : isSheetExpanded
      ? 0
      : sheetLayout.visibleHeights[snapIndex];

  const handlePressMarker = (placeId: string, camera: MapCamera) => {
    const place = markerPlaces.find(candidate => candidate.id === placeId);
    if (!place) return;

    const viewContext = place.savedPlaceId
      ? {
          placeId: place.id,
          savedPlaceId: place.savedPlaceId,
          placeViewId: uuidv4(),
          source: 'map_marker' as const,
        }
      : null;
    if (viewContext) {
      captureSavedPlaceSelected(posthog, viewContext);
    }

    listPlaceCameraRef.current = null;
    markerCameraRef.current = { placeId: place.id, camera };
    openPlace(place, viewContext);
  };

  const handleMapPanStart = () => {
    if (!isActive) return;
    // 지도를 탭할 때처럼 끌거나 확대해도 검색 키보드를 내립니다.
    Keyboard.dismiss();
    // 중간 높이 시트는 지도를 가리지 않도록 접습니다.
    setSnapIndex(current => (current === 1 ? 2 : current));
  };

  const handleMapCameraChange = (
    camera: Omit<MapCamera, 'bottomInset'>,
    bounds: MapVisibleBounds | null,
  ) => {
    if (!isActive) return;
    // 제스처 중에는 범위를 모르므로 이전 범위를 바로 지웁니다.
    if (!bounds) {
      setVisibleBounds(null);
      return;
    }
    lastMapCameraRef.current = {
      ...camera,
      bottomInset: cameraBottomInset,
    };
    setVisibleBounds(bounds);
  };

  // 폴더 목록에서 사라진 폴더(지운 직후 등)의 페이지는 그리지 않습니다.
  const sheetLayers = openedFolder
    ? mapLayers
    : mapLayers.filter(layer => layer.kind !== 'folderDetail');
  const openedFolderItem = openedFolder
    ? {
        id: openedFolder.id,
        name: openedFolder.name,
        color: openedFolder.color,
        // 폴더에 담긴 장소 수입니다. 폴더 목록·폴더 선택 시트와 같은 기준입니다. (#765 7-2단계)
        count: openedFolder.savedPlaceIds.length,
      }
    : null;

  // 목록 틀(SheetList)을 쓰는 페이지(장소·폴더 목록 · 폴더 상세)입니다.
  // preview면 폴더 상세를 뒤로 스와이프할 때 밑에 보이는 폴더 목록을 그립니다. 스크롤 기억은 지금 보이는 목록만 씁니다.
  const renderSheetListPage = (
    sheet: MapBottomSheetContent,
    preview = false,
  ) => {
    const showsBackFolder = preview && openedFolderItem !== null;
    // 세 목록(장소 탭·폴더 탭·열린 폴더)이 시트 목록 틀(SheetList)에 넘길 시트 값입니다. 높이 단계·접힌 시트 탭·스크롤 기억으로 채웁니다.
    const listControl: SheetListControl = {
      scrollEnabled: snapIndex !== 2,
      bottomPadding:
        SHEET_LIST_BOTTOM_CLEARANCE + sheetLayout.snapOffsets[snapIndex],
      onRowPressIn: sheet.onInteractivePressIn,
      scrollMemoryProps: listScroll.getScrollMemoryProps(preview),
    };
    return (
      <View
        // 시트는 화면 바닥까지 놓이고 목록일 때는 하단 탭이 아랫부분을 덮으므로, 목록은 탭 위에서 끝냅니다.
        style={[styles.sheetPage, { marginBottom: bottomNavigationOffset }]}
      >
        {!showsBackFolder && openedFolderItem ? (
          <FolderDetailSection
            folder={openedFolderItem}
            places={placeList}
            onSelectPlace={selectListPlace}
            onDeleted={folderId => {
              if (openedFolderId === folderId) handleCloseFolder();
            }}
            listControl={listControl}
            emptyState={placeListEmptyState}
          />
        ) : (
          <PlaceFolderList
            // 비회원은 토글 없이 장소 목록만 봅니다.
            sheetView={isGuest ? undefined : sheetView}
            onChangeSheetView={handleChangeSheetView}
            showsFolders={showsBackFolder || sheetView === 'folders'}
            places={placeList}
            emptyState={placeListEmptyState}
            onSelectPlace={selectListPlace}
            onOpenFolder={handleOpenFolder}
            listControl={listControl}
          />
        )}
      </View>
    );
  };

  const renderPlaceDetailPage = (sheet: MapBottomSheetContent) => {
    if (!openedPlace) return null;
    return (
      <View style={styles.sheetPage}>
        <PlaceDetailSection
          place={openedPlace.place}
          viewContext={openedPlace.viewContext}
          guestReelsByPlace={isGuest ? {} : undefined}
          onOpenReel={onOpenReel}
          onAuthenticationRequired={onAuthenticationRequired}
          onSavedPlacesChanged={() =>
            setSavedPlacesRefreshSignal(signal => signal + 1)
          }
          onBack={popLayer}
          detailBottomOffset={detailBottomOffset}
          sheet={sheet.detail}
        />
      </View>
    );
  };

  const layerKeys = getMapLayerKeys(sheetLayers);

  return (
    <View
      style={styles.container}
      onLayout={event => setMapHeight(event.nativeEvent.layout.height)}
    >
      {mapHeight > 0 ? (
        <>
          {/* 지도입니다. 시트 밖(밑)에 한 번만 그려, 시트 안을 스와이프해도 밀리지 않습니다. */}
          <MapView
            bottom={bottomNavigationOffset}
            latitude={mapCenter.latitude}
            longitude={mapCenter.longitude}
            zoomLevel={mapZoomLevel}
            cameraMoveRequestId={cameraMoveRequestId}
            cameraFitPointsJson={cameraFitPointsJson}
            cameraFitRequestId={cameraFitRequestId}
            cameraBottomInset={cameraBottomInset}
            places={markerPlaces}
            selectedPlaceId={selectedPlaceId}
            pinColorByPlaceId={pinColorByPlaceId}
            showsCurrentLocation={locationGranted}
            currentLocationRequestId={currentLocationRequestId}
            onMapError={message => {
              if (!isActive) return;
              setMapMessage(message);
            }}
            onPressMarker={handlePressMarker}
            onPanStart={handleMapPanStart}
            onCameraChange={handleMapCameraChange}
          />
          {/* 시트 하나를 위아래로 끌고(MapBottomSheet), 그 안에 페이지(목록 · 폴더 상세 · 장소 상세)를 쌓습니다(SwipeBackStack).
              뒤로 스와이프하면 시트 안의 내용만 옆으로 밀립니다. */}
          <MapBottomSheet
            layout={sheetLayout}
            translateY={sheetTranslateY}
            snapIndex={snapIndex}
            onSnapChange={setSnapIndex}
            hasDetail={isPlaceDetailVisible}
            onGuestExpandInteraction={
              isGuest ? showGuestLoginPrompt : undefined
            }
          >
            {sheet => (
              <SwipeBackStack
                activeKey={layerKeys.activeKey}
                // 스와이프는 페이지만 닫습니다. 높이·검색 같은 상태는 되돌리지 않습니다.
                backKey={layerKeys.backKey}
                onSwipeStart={sheet.redraw}
                transitionKey={snapIndex}
                onBack={popLayer}
                enabled={isActive}
                // 시트 카드 안에서 내용만 넘어가므로 카드 배경색과 옅은 그림자만 씁니다.
                appearance="sheet"
                topCornerRadius={SHEET_CORNER_RADIUS}
                // 스택이 시트 안에 있어 시트에 닿은 터치만 받으므로 따로 영역을 두지 않습니다.
                // 시트가 움직여도 스택의 화면 위치를 다시 재지 않기 때문이기도 합니다.
                screens={[
                  {
                    key: 'placeFolderList',
                    content: renderSheetListPage(
                      sheet,
                      openedFolderItem !== null,
                    ),
                  },
                  ...(openedFolderItem
                    ? [
                        {
                          key: 'folderDetail',
                          content: renderSheetListPage(sheet),
                        },
                      ]
                    : []),
                  ...(openedPlace
                    ? [
                        {
                          key: 'placeDetail',
                          content: renderPlaceDetailPage(sheet),
                        },
                      ]
                    : []),
                ]}
              />
            )}
          </MapBottomSheet>
          {/* 시트 위에 뜨는 것들입니다. 스택 밖에 한 번만 그려, 시트 안을 스와이프해도 밀리지 않습니다. */}
          <View style={styles.mapOverlay} pointerEvents="box-none">
            <CurrentLocationButton
              translateY={sheetTranslateY}
              bottom={sheetLayout.height + 16}
              topInset={topInset}
              disabled={isSheetExpanded}
              onPress={handleCurrentLocation}
            />
            <View pointerEvents="box-none" style={styles.searchOverlay}>
              <MapSearchBar
                keywordStore={searchKeywordStore}
                onChangeText={handleSearchKeywordChange}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => setIsSearchFocused(false)}
                onSubmit={handleSearch}
                topInset={topInset}
                onPressBack={
                  hasActiveSearch ||
                  isSearchFocused ||
                  isPlaceDetailVisible ||
                  openedFolderId !== null
                    ? goBack
                    : undefined
                }
              />
              <CategoryFilterChips
                categories={PLACE_CATEGORIES}
                selectedCategory={selectedCategory}
                onSelectCategory={handleSelectCategory}
                style={{
                  marginTop:
                    topInset +
                    SEARCH_BAR_TOP_GAP +
                    SEARCH_BAR_HEIGHT +
                    CATEGORY_CHIPS_TOP_GAP,
                }}
              />
            </View>
            {mapMessage ? (
              <MapMessage
                message={mapMessage}
                top={topInset + 72}
                onClose={() => {
                  analytics.button('close_message');
                  setMapMessage(null);
                }}
              />
            ) : null}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fafafa',
  },
  // 시트 안 페이지입니다. 시트 카드 맨 위부터 그려지고, 그 위에 뜬 손잡이만큼 위를 비웁니다.
  sheetPage: {
    flex: 1,
    paddingTop: COLLAPSED_HANDLE_HEIGHT,
  },
  // 스택 안 화면(끌 때 그림자 elevation 12)보다 위에 그립니다.
  mapOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
    elevation: 20,
  },
  searchOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
    elevation: 20,
  },
});
