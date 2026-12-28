import { useScreenReaderEnabled } from '../../lib/accessibility';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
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
import type { BottomSheetView } from './components/BottomSheetViewToggle';
import { getPlaceResultEmptyState } from './components/SavedPlaceList';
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
  type MapLayer,
  type SheetSnapIndex,
} from './mapPages';
import {
  getBackPlaceList,
  getCameraFitPointsJson,
  getFolderScopedPlaces,
  getPinColorByPlaceId,
  getPlaceList,
} from './mapPlaces';
import {
  MapSheetStackSection,
  type MapPageState,
} from './components/MapSheetStackSection';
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

import type { BackGestureRegion } from '../../components/navigation/SwipeBackStack';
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
  // 🤝 검색어가 있는지 · 검색창을 눌렀는지(isSearchFocused). 검색창 · 시트 · 뒤로가기가 같이 씀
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
  // 🤝 장소/폴더 탭. 지도 핀 · 시트 페이지가 같이 씀
  const [sheetView, setSheetView] = useState<BottomSheetView>('places');
  // 🤝 시트 안에 쌓은 페이지(폴더 상세 · 장소 상세). App의 detailLayers처럼 쌓고 뺀다. 목록은 맨 아래에 늘 깔려 있다.
  // 지도(핀 색·선택한 핀·카메라 여백) · 검색창 · 시트 · 뒤로가기가 같이 씀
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
  // 🤝 시트 높이 단계. 현재 위치 버튼 · 지도 카메라 여백 · 검색창 · 시트 · 뒤로가기가 같이 씀
  const [snapIndex, setSnapIndex] = useState<SheetSnapIndex>(1);
  const isPlaceDetailVisible = openedPlace !== null;
  const isSheetExpanded = snapIndex === 0;
  // 장소 상세를 열고 시트를 중간 높이로 올립니다. 지금 높이는 상세를 닫을 때 돌아갈 높이로 기억합니다.
  const openPlace = useCallback(
    (place: Place, viewContext: SavedPlaceViewContext | null) => {
      // 상세 위에서 핀을 누르면 쌓지 않고 맨 위 상세를 바꿉니다.
      setMapLayers(current => [
        ...current.filter(layer => layer.kind !== 'placeDetail'),
        { kind: 'placeDetail', place, viewContext, entrySnapIndex: snapIndex },
      ]);
      setSnapIndex(1);
    },
    [snapIndex],
  );
  // 장소 상세를 닫고 상세를 열 때의 높이로 돌아갑니다.
  const closePlace = useCallback(() => {
    if (!openedPlace) return;
    setSnapIndex(openedPlace.entrySnapIndex);
    setMapLayers(current =>
      current.filter(layer => layer.kind !== 'placeDetail'),
    );
  }, [openedPlace]);
  // 검색창 뒤로가기 · 카테고리 선택이 상세를 닫을 때 씁니다.
  // 중간·접힘에서 연 상세를 끝까지 펼쳤으면 닫지 않고 연 높이로만 내립니다.
  const backToPlaceList = useCallback(() => {
    if (!openedPlace) return;
    if (snapIndex === 0 && openedPlace.entrySnapIndex !== 0) {
      setSnapIndex(openedPlace.entrySnapIndex);
      return;
    }
    closePlace();
  }, [closePlace, openedPlace, snapIndex]);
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
  // 🤝 저장 장소를 다시 읽으라는 신호. 공유가 끝나거나 시트에서 북마크를 바꾸면 오름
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
  // 결과 목록이 비었을 때 왜 비었는지입니다. 규칙과 순서는 SavedPlaceList 쪽 함수가 정하고, 여기서는 재료만 넘깁니다.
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

  const handleListPlaceSelect = (place: Place, sheetVisibleHeight: number) => {
    if (place.latitude === undefined || place.longitude === undefined) return;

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

  const handleChangeSheetView = (view: BottomSheetView) => {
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
    if (isPlaceDetailVisible) backToPlaceList();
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
  const handleSearchBack = useCallback(() => {
    analytics.button('search_back');
    if (isPlaceDetailVisible) {
      backToPlaceList();
      setIsSearchFocused(false);
      Keyboard.dismiss();
      return;
    }

    if (openedFolderId !== null) {
      handleCloseFolder();
      return;
    }

    if (isSheetExpanded) {
      setSnapIndex(1);
      setIsSearchFocused(false);
      Keyboard.dismiss();
      return;
    }

    if (hasActiveSearch) {
      setSearchKeyword('');
      setSearchMatches(null);
      setIsSearchFocused(false);
      Keyboard.dismiss();
      return;
    }

    if (isSearchFocused) {
      setIsSearchFocused(false);
      Keyboard.dismiss();
    }
  }, [
    analytics,
    backToPlaceList,
    handleCloseFolder,
    hasActiveSearch,
    isPlaceDetailVisible,
    isSearchFocused,
    isSheetExpanded,
    openedFolderId,
    setSearchKeyword,
  ]);

  useEffect(() => {
    const hasSearchBackState =
      isActive &&
      (isPlaceDetailVisible ||
        isSheetExpanded ||
        hasActiveSearch ||
        isSearchFocused ||
        openedFolderId !== null);
    onNestedBackStateChange?.(hasSearchBackState);
    if (Platform.OS !== 'android' || !hasSearchBackState) {
      return () => onNestedBackStateChange?.(false);
    }

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        analytics.gesture('hardware_back', { handled: true });
        handleSearchBack();
        return true;
      },
    );

    return () => {
      subscription.remove();
      onNestedBackStateChange?.(false);
    };
  }, [
    analytics,
    handleSearchBack,
    isActive,
    hasActiveSearch,
    isPlaceDetailVisible,
    isSearchFocused,
    isSheetExpanded,
    onNestedBackStateChange,
    openedFolderId,
  ]);

  const renderMap = (page: MapPageState) => {
    if (page.isDetail && !detailCameraRef.current) {
      // Keep the map padding unchanged while the detail sheet opens.
      const markerCamera =
        listPlaceCameraRef.current?.placeId === page.place?.id
          ? listPlaceCameraRef.current?.camera ?? null
          : markerCameraRef.current?.placeId === page.place?.id
          ? markerCameraRef.current?.camera ?? null
          : null;
      detailCameraRef.current = {
        ...(markerCamera ?? lastMapCameraRef.current),
      };
    }
    const cameraBottomInset =
      page.isDetail && detailCameraRef.current
        ? detailCameraRef.current.bottomInset
        : page.isExpanded
        ? 0
        : page.sheetVisibleHeight;
    return (
      <MapView
        bottom={bottomNavigationOffset}
        latitude={mapCenter.latitude}
        longitude={mapCenter.longitude}
        zoomLevel={mapZoomLevel}
        cameraMoveRequestId={cameraMoveRequestId}
        cameraFitPointsJson={cameraFitPointsJson}
        cameraFitRequestId={cameraFitRequestId}
        cameraBottomInset={cameraBottomInset}
        places={page.clearsSearch ? placesWithCoordinates : markerPlaces}
        selectedPlaceId={page.place?.id}
        pinColorByPlaceId={pinColorByPlaceId}
        showsCurrentLocation={locationGranted}
        currentLocationRequestId={currentLocationRequestId}
        onMapError={message => {
          if (!isActive) return;
          setMapMessage(message);
        }}
        onPressMarker={(placeId, camera) => {
          const place = markerPlaces.find(
            candidate => candidate.id === placeId,
          );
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
        }}
        onPanStart={() => {
          if (!isActive) return;
          // 지도를 탭할 때처럼 끌거나 확대해도 검색 키보드를 내립니다.
          Keyboard.dismiss();
          // 중간 높이 시트는 지도를 가리지 않도록 접습니다.
          setSnapIndex(current => (current === 1 ? 2 : current));
        }}
        onCameraChange={(camera, bounds) => {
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
        }}
      />
    );
  };

  const renderMapPage = (sheet: React.ReactNode, page: MapPageState) => {
    return (
      <View style={styles.mapStage} pointerEvents="box-none">
        {sheet}
        <CurrentLocationButton
          translateY={page.translateY}
          bottom={page.sheetBottomOffset + page.sheetHeight + 16}
          topInset={topInset}
          disabled={page.isExpanded}
          onPress={handleCurrentLocation}
        />
        <View pointerEvents="box-none" style={styles.searchOverlay}>
          <MapSearchBar
            keywordStore={searchKeywordStore}
            clearsSearch={page.clearsSearch}
            onChangeText={handleSearchKeywordChange}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            onSubmit={handleSearch}
            topInset={topInset}
            onPressBack={
              (!page.clearsSearch && hasActiveSearch) ||
              (!page.isBackPreview && isSearchFocused) ||
              page.isExpanded ||
              page.isDetail ||
              openedFolderId !== null
                ? handleSearchBack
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
    );
  };

  return (
    <View
      style={styles.container}
      onLayout={event => setMapHeight(event.nativeEvent.layout.height)}
    >
      {mapHeight > 0 ? (
        <MapSheetStackSection
          onOpenReel={onOpenReel}
          isActive={isActive}
          onBackGestureRegionChange={onBackGestureRegionChange}
          pageHeight={mapHeight}
          pageBackAvailable={
            hasActiveSearch || isSearchFocused || openedFolderId !== null
          }
          pageBackStateKey={`${hasActiveSearch}:${isSearchFocused}:${openedFolderId}`}
          onPageBack={handleSearchBack}
          backPlaces={getBackPlaceList(placesWithCoordinates, {
            screenReaderEnabled,
            visibleBounds,
          })}
          renderMap={renderMap}
          renderPage={renderMapPage}
          topInset={topInset}
          bottomTabOffset={bottomNavigationOffset}
          detailBottomOffset={getBottomNavigationBarOffset(bottomInset)}
          places={placeList}
          // 시트가 탭·열린 폴더를 보고 장소 목록·폴더 목록·열린 폴더 페이지를 고른다. 비회원은 토글 없이 장소 목록만.
          sheetView={isGuest ? undefined : sheetView}
          onChangeSheetView={handleChangeSheetView}
          openedFolder={
            openedFolder
              ? {
                  id: openedFolder.id,
                  name: openedFolder.name,
                  color: openedFolder.color,
                  // 폴더에 담긴 장소 수입니다. 폴더 목록·폴더 선택 시트와 같은 기준입니다. (#765 7-2단계)
                  count: openedFolder.savedPlaceIds.length,
                }
              : null
          }
          onOpenedFolderDeleted={folderId => {
            if (openedFolderId === folderId) handleCloseFolder();
          }}
          onOpenFolder={handleOpenFolder}
          emptyState={placeListEmptyState}
          // 폴더 목록에서 사라진 폴더(지운 직후 등)의 페이지는 그리지 않습니다.
          layers={
            openedFolder
              ? mapLayers
              : mapLayers.filter(layer => layer.kind !== 'folderDetail')
          }
          snapIndex={snapIndex}
          onSnapChange={setSnapIndex}
          onOpenPlace={openPlace}
          onClosePlace={closePlace}
          onListPlaceSelect={handleListPlaceSelect}
          guestReelsByPlace={isGuest ? {} : undefined}
          onAuthenticationRequired={onAuthenticationRequired}
          onGuestExpandInteraction={isGuest ? showGuestLoginPrompt : undefined}
          onSavedPlacesChanged={() =>
            setSavedPlacesRefreshSignal(signal => signal + 1)
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fafafa',
  },
  mapStage: {
    flex: 1,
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
