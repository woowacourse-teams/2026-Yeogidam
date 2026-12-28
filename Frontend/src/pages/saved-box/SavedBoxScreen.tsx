import { showAlert } from '../../lib/app-alert';
import {
  ALL_CATEGORY,
  CategoryFilterChips,
  filterPlacesByCategory,
  PLACE_CATEGORIES,
} from '../../components/CategoryFilterChips';
import { useIsGuest } from '../../lib/auth/session';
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
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { usePostHog } from 'posthog-react-native';
import { useScreenAnalytics } from '../../analytics/uiEvents';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { v4 as uuidv4 } from 'uuid';

import {
  captureSavedPlaceSelected,
  captureSavedPlacesSearchSubmitted,
  captureSavedPlacesViewed,
  type SavedPlacesSearchMethod,
  type SavedPlaceViewContext,
} from '../../analytics/savedPlaceEvents';
import { setLibraryPersonProperties } from '../../analytics/personProperties';
import {
  getBottomNavigationBarOffset,
} from '../../components/BottomNavigationBar';
import type { HistoryReel } from '../../entities/content/types';
import { toSavedPlaceDisplayPlace } from '../../entities/place/api';
import type { Place } from '../../entities/place/types';
import {
  getSavedPlacesState,
  getSavedPostsState,
  loadMoreSavedPosts,
  refreshSavedPlaces,
  refreshSavedPosts,
  retrySavedPosts,
  useSavedPlaces,
  useSavedPosts,
} from '../../entities/info/savedLibraryStore';
import type { SavedPlacesApiError } from '../../entities/info/types';
import { SavedPlacesErrorState } from './components/SavedPlacesErrorState';
import { SavedPlacesEmptyState } from './components/SavedPlacesEmptyState';
import { SavedPlacesHeader } from './components/SavedPlacesHeader';
import type { SavedPlacesEmptyResultVariant } from './components/SavedPlacesEmptyResult';
import { SavedPlacesSearchPanel } from './components/SavedPlacesSearchPanel';
import { SavedPlacesSkeleton } from './components/SavedPlacesSkeleton';
import { visuallyHiddenTextStyle } from '../../lib/accessibility';
import { RecentSharesSection } from './components/RecentSharesSection';
import {
  type SavedLibraryView,
  SavedPlacesViewToggle,
} from './components/SavedPlacesViewToggle';
import { SavedBoxList } from './components/SavedBoxList';
import { EditActionBar } from './components/EditActionBar';
import { ErrorBanner } from './components/ErrorBanner';
import {
  SAVED_HEADER_HEIGHT,
  SavedBoxStickyLayout,
} from './components/SavedBoxStickyLayout';
import { LIBRARY_GUTTER } from './components/libraryTheme';
import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';
import { useRecentSearches } from './useRecentSearches';
import { useSavedBoxEdit } from './useSavedBoxEdit';
import { useSavedLibrarySearch } from './useSavedLibrarySearch';
import { useShareProgress } from './useShareProgress';
import {
  markStartupFullDisplay,
  markStartupPostsDisplay,
} from '../../lib/performance/startupTrace';

const EMPTY_GUEST_PLACES: Place[] = [];
const EMPTY_POSTS: HistoryReel[] = [];

type SavedBoxScreenProps = {
  isActive?: boolean;
  onNestedBackStateChange?: (canGoBack: boolean) => void;
  onOpenDetail: (place: Place, context?: SavedPlaceViewContext) => void;
  initialScrollOffset?: number;
  onScrollOffsetChange?: (offset: number) => void;
  onAuthenticationRequired?: () => void;
  onOpenGuide?: () => void;
  onEditModeChange?: (isEditing: boolean) => void;
  /** 최근 공유 '전체보기'와 게시물 카드에서 히스토리 화면으로 이동합니다. */
  onOpenHistory?: () => void;
  /** 최근 공유의 실패 항목을 눌렀을 때 해당 실패 상세를 엽니다. */
  onOpenFailedReel?: (reel: HistoryReel) => void;
  /** 게시물 카드를 눌렀을 때 해당 게시물의 상세 페이지를 엽니다. */
  onOpenReel?: (reel: HistoryReel) => void;
  onRequireLogin?: () => void;
  // onOpenInbox?: () => void;
  /** 미리보기·테스트에서 API 대신 고정 목록을 쓸 때 넘깁니다. 비회원은 넘기지 않아도 빈 목록을 씁니다. */
  places?: Place[];
  /** 비회원 시드 장소는 API 대신 이 콜백으로 지웁니다. */
  onDeleteGuestPlaces?: (placeIds: string[]) => void;
};

export function SavedBoxScreen({
  isActive: isScreenActive = true,
  onNestedBackStateChange,
  onOpenDetail,
  initialScrollOffset = 0,
  onScrollOffsetChange,
  onAuthenticationRequired,
  onOpenGuide,
  onEditModeChange,
  onOpenHistory,
  onOpenFailedReel,
  onOpenReel,
  onRequireLogin,
  // onOpenInbox,
  places: placesProp,
  onDeleteGuestPlaces,
}: SavedBoxScreenProps) {
  const isGuest = useIsGuest();
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('saved');
  const { bottom: bottomInset } = useSafeAreaInsets();

  const savedPlaces = useSavedPlaces();
  const storedPlaces = useMemo(
    () => (savedPlaces.items ?? []).map(toSavedPlaceDisplayPlace),
    [savedPlaces.items],
  );
  // 비회원은 서버 보관함이 없어 빈 목록에서 시작합니다.
  const providedPlaces = placesProp ?? (isGuest ? EMPTY_GUEST_PLACES : undefined);
  const hasProvidedPlaces = providedPlaces !== undefined;
  const places = providedPlaces ?? storedPlaces;
  // 첫 요청을 보내기 전에도 불러오는 중으로 봅니다.
  const isLoading =
    !hasProvidedPlaces &&
    savedPlaces.items === null &&
    (savedPlaces.isLoading || savedPlaces.error === null);

  const savedPosts = useSavedPosts();
  const postReels = savedPosts.items ?? EMPTY_POSTS;
  // 첫 요청을 보내기 전에도 불러오는 중으로 봅니다. 비회원은 받을 게시물이 없습니다.
  const isLoadingPosts =
    savedPosts.isLoading ||
    savedPosts.isLoadingMore ||
    (!isGuest && savedPosts.items === null && savedPosts.error === null);
  const postError =
    savedPosts.error === null
      ? null
      : (savedPosts.error as { message?: string }).message ?? '게시물을 불러오지 못했어요.';

  // 🤝 장소/게시물 탭. 토글, 그리드, 편집, 무한 스크롤이 함께 씁니다.
  const [libraryView, setLibraryView] = useState<SavedLibraryView>('posts');
  // 🤝 고른 카테고리. 카테고리 칩, 장소 그리드 필터, 빈 결과 안내가 함께 씁니다.
  const [selectedCategory, setSelectedCategory] = useState(ALL_CATEGORY);
  const activeCategory = selectedCategory;
  // 검색 기록 패널이 열렸는지(배치 상태). 헤더, 검색 기록 패널, 뒤로가기가 함께 씁니다.
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  // 당겨서 새로고침 중인지(배치 상태).
  const [isRefreshing, setIsRefreshing] = useState(false);
  // 저장 장소를 받지 못했다는 배너를 띄울지. 보관함을 보는 동안 실패한 것만 띄웁니다.
  // store의 오류에는 가려진 사이나 돌아와서 다시 받다 실패한 것도 남아서, 그대로 띄우면 돌아왔을 때 화면이 밀립니다.
  const [showsLoadError, setShowsLoadError] = useState(false);
  // 🤝 저장 장소를 받지 못한 오류. 오류 화면, 오류 배너, 헤더 고정 위치, 스크롤 위쪽 여백, 화면 조회 분석이 함께 씁니다.
  // 한 번도 받지 못했으면 배너와 상관없이 오류 화면을 보여 줍니다.
  const placesError =
    !hasProvidedPlaces && (showsLoadError || savedPlaces.items === null)
      ? (savedPlaces.error as SavedPlacesApiError | null)
      : null;

  const { sharedReels, recentRowReels, saveLink } = useShareProgress({
    isGuest,
    onRequireLogin,
  });
  // 검색어가 있으면 보관함 화면은 그대로 두고 그리드 내용만 검색 결과로 바꿉니다.
  const librarySearch = useSavedLibrarySearch({
    places,
    isGuest: Boolean(isGuest),
    onAuthenticationRequired,
  });
  const isSearching = librarySearch.query !== null;
  // 최근 검색어를 그리는 곳은 검색 기록 패널 하나지만, 더하는 곳은 헤더와 패널이 함께 부르는 submitSearch라 여기서 부릅니다.
  const { recentSearches, saveRecentSearch } = useRecentSearches();
  const {
    isEditing,
    selectedIds,
    isDeleting,
    deleteError,
    toggleEditing,
    startEditingByLongPress,
    finishEditing,
    toggleSelection,
    deleteSelectedPlaces,
    deleteSelectedPosts,
  } = useSavedBoxEdit({
    libraryView,
    isGuest,
    places,
    posts: postReels,
    librarySearch,
    onEditModeChange,
    onAuthenticationRequired,
    onDeleteGuestPlaces,
  });

  const scrollViewRef = useRef<ScrollView>(null);
  const initialScrollOffsetRef = useRef(initialScrollOffset);
  const hasRestoredInitialScrollRef = useRef(false);
  const hasCapturedViewRef = useRef(false);
  const hasRequestedPostsRef = useRef(false);
  const isRefreshingRef = useRef(false);
  const activeSearchIdRef = useRef<string | null>(null);
  const isScreenActiveRef = useRef(isScreenActive);
  isScreenActiveRef.current = isScreenActive;

  const hasSavedPlaces =
    places.length > 0 || postReels.length > 0 || sharedReels.length > 0 || postError !== null;
  // 검색 헤더, 최근 공유 줄, 토글이 있는 보관함 모양으로 그릴지입니다. 회원은 한 번 불러온 뒤로는 비어 있어도 이 모양을 지켜,
  // 공유가 끝나 목록을 다시 읽거나 다시 읽기가 실패해도 최근 공유 줄과 링크 입력창이 사라지지 않게 합니다.
  // 비회원은 빈 보관함에서 로그인 안내를 봅니다.
  const showsLibrary =
    hasSavedPlaces || (!isGuest && (hasProvidedPlaces || savedPlaces.items !== null));
  const filteredPlaces = useMemo(
    () =>
      filterPlacesByCategory(
        isSearching ? librarySearch.places : places,
        activeCategory,
      ),
    [isSearching, librarySearch.places, places, activeCategory],
  );
  const visiblePostReels = isSearching ? librarySearch.reels : postReels;
  // 그리드에 보여 줄 항목이 없으면 빈 그리드 대신 안내를 남은 화면 가운데에 둡니다.
  // 검색 결과가 아예 없으면 검색, 검색 결과가 고른 카테고리에만 없으면 카테고리, 담은 것이 없으면 빈 보관함 안내입니다.
  const emptyResult = ((): {
    variant: SavedPlacesEmptyResultVariant;
    title: string;
    description: string;
  } | null => {
    if (libraryView === 'places') {
      if (isSearching) {
        if (librarySearch.isLoadingPlaces || librarySearch.placeError) return null;
        if (librarySearch.places.length === 0) {
          return {
            variant: 'search',
            title: '검색 결과가 없어요',
            description: '다른 키워드로 다시 검색해보세요.',
          };
        }
      } else if (places.length === 0) {
        return {
          variant: 'empty',
          title: '아직 저장한 장소가 없어요',
          description: '릴스를 공유하고 마음에 드는 장소를 담아보세요.',
        };
      }
      if (filteredPlaces.length > 0) return null;
      return isSearching
        ? {
            variant: 'category',
            title: `${activeCategory} 카테고리에 검색 결과가 없어요`,
            description: '다른 카테고리를 골라보세요.',
          }
        : {
            variant: 'empty',
            title: `${activeCategory} 카테고리에 저장한 장소가 없어요`,
            description: '다른 카테고리를 골라보세요.',
          };
    }
    if (isSearching) {
      return librarySearch.isLoadingReels ||
        librarySearch.reelError ||
        librarySearch.reels.length > 0
        ? null
        : {
            variant: 'search',
            title: '검색 결과가 없어요',
            description: '다른 키워드로 다시 검색해보세요.',
          };
    }
    return isLoadingPosts || postError || postReels.length > 0
      ? null
      : {
          variant: 'empty',
          title: '담긴 게시물이 아직 없어요',
          description: '릴스를 공유하고 게시물을 담아보세요.',
        };
  })();
  const bottomActionOffset = getBottomNavigationBarOffset(bottomInset);

  // 앱을 켤 때 기기 캐시로 먼저 그린 시점을 남깁니다. 첫 요청을 보내기 전에 있던 목록이 캐시입니다.
  useEffect(() => {
    const cachedPlaces = getSavedPlacesState().items;
    const cachedPosts = getSavedPostsState().items;
    // 앱이 첫 화면(TTID)을 기록한 뒤에 남깁니다.
    const frame = requestAnimationFrame(() => {
      if (cachedPlaces) markStartupFullDisplay(true, 'cache');
      if (cachedPosts) markStartupPostsDisplay('cache');
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  // 게시물이 처음 생긴 시점을 남깁니다. 캐시로 먼저 그렸으면 위에서 이미 남겨 기록되지 않습니다.
  const hasLoadedPosts = savedPosts.items !== null;
  useEffect(() => {
    if (!hasLoadedPosts) return undefined;
    const frame = requestAnimationFrame(() => markStartupPostsDisplay('network'));
    return () => cancelAnimationFrame(frame);
  }, [hasLoadedPosts]);

  useEffect(() => {
    if (isLoading || placesError || hasCapturedViewRef.current) {
      return;
    }

    hasCapturedViewRef.current = true;
    captureSavedPlacesViewed(posthog, {
      placeCount: places.length,
      entryType: 'direct',
    });
    // 비회원 보관함은 예시 장소라 회원 프로필 속성으로 남기지 않습니다.
    if (!isGuest) {
      setLibraryPersonProperties(posthog, {savedPlaceCount: places.length});
    }
  }, [isGuest, isLoading, places.length, placesError, posthog]);

  useEffect(() => {
    if (
      hasRestoredInitialScrollRef.current ||
      isLoading ||
      !hasSavedPlaces ||
      initialScrollOffsetRef.current <= 0
    ) {
      return;
    }

    const restoreScrollPosition = requestAnimationFrame(() => {
      hasRestoredInitialScrollRef.current = true;
      scrollViewRef.current?.scrollTo({
        y: initialScrollOffsetRef.current,
        animated: false,
      });
    });

    return () => cancelAnimationFrame(restoreScrollPosition);
  }, [hasSavedPlaces, isLoading]);

  /** 저장 장소를 다시 받습니다. 받았으면 true를 돌려줍니다. */
  const loadPlaces = useCallback(async () => {
    if (hasProvidedPlaces) return true;
    try {
      await refreshSavedPlaces();
      // 목록이 그려진 다음 프레임을 TTFD로 봅니다. 앱 시작 직후 첫 로드에서만 기록됩니다.
      requestAnimationFrame(() => markStartupFullDisplay(true));
      return true;
    } catch (loadError) {
      markStartupFullDisplay(false);
      if ((loadError as SavedPlacesApiError).errorCode === 'AUTH401_001') {
        onAuthenticationRequired?.();
      }
      return false;
    }
  }, [hasProvidedPlaces, onAuthenticationRequired]);

  /** 사용자가 저장 장소를 직접 다시 받습니다(당겨서 새로고침, 다시 시도). 실패하면 배너로 알립니다. */
  const reloadPlaces = useCallback(async () => {
    await loadPlaces();
    if (isScreenActiveRef.current) setShowsLoadError(true);
  }, [loadPlaces]);

  const handleRefresh = useCallback(async () => {
    if (isRefreshingRef.current) {
      return;
    }

    isRefreshingRef.current = true;
    setIsRefreshing(true);
    analytics.refreshed();

    try {
      await Promise.all([
        reloadPlaces(),
        // 게시물을 받지 못한 것은 그리드 아래 문구가 알립니다.
        isGuest ? Promise.resolve() : refreshSavedPosts().catch(() => undefined),
        librarySearch.query !== null
          ? librarySearch.search(librarySearch.query)
          : Promise.resolve(),
      ]);
    } finally {
      isRefreshingRef.current = false;
      setIsRefreshing(false);
    }
  }, [analytics, isGuest, librarySearch, reloadPlaces]);

  // 저장 장소는 보관함이 보일 때마다 다시 받습니다. 받아 둔 장소를 그대로 보여 주고, 실패해도 배너를 띄우지 않습니다.
  useEffect(() => {
    if (!isScreenActive || hasProvidedPlaces) return undefined;
    loadPlaces().then(isLoaded => {
      if (isLoaded && isScreenActiveRef.current) setShowsLoadError(true);
    });
    return () => setShowsLoadError(false);
  }, [hasProvidedPlaces, isScreenActive, loadPlaces]);

  // 게시물은 화면이 새로 만들어졌을 때(앱을 켤 때, 보관함 탭을 다시 누를 때) 한 번 받습니다. 다른 화면에서 돌아올 때는
  // 이어 받아 둔 게시물이 첫 페이지로 줄지 않게, 받지 못한 것이 있을 때만 받습니다.
  useEffect(() => {
    if (isGuest || !isScreenActive) return;
    const { items, error } = getSavedPostsState();
    if (!hasRequestedPostsRef.current) {
      hasRequestedPostsRef.current = true;
      refreshSavedPosts().catch(() => undefined);
    } else if (items === null || error !== null) {
      retrySavedPosts();
    }
  }, [isGuest, isScreenActive]);

  const handleChangeLibraryView = useCallback(
    (next: SavedLibraryView) => {
      if (next === libraryView) {
        return;
      }
      analytics.selection('library_view', next);
      if (isEditing) finishEditing();
      setLibraryView(next);
    },
    [analytics, finishEditing, isEditing, libraryView],
  );

  const confirmDeleteSelectedPosts = useCallback(() => {
    if (isDeleting || selectedIds.size === 0) return;
    const count = selectedIds.size;
    analytics.button('post_delete_selected', {count});
    analytics.modal('post_delete_confirm', {count});
    showAlert(
      '선택한 게시물을 삭제할까요?',
      `선택한 ${count}개의 게시물이 보관함에서 삭제됩니다. 이 게시물에만 담긴 장소는 장소 보관함과 지도에서 사라져요.`,
      [
        {
          text: '취소',
          style: 'cancel',
          onPress: () => analytics.button('post_delete_confirm_cancel', {count}),
        },
        {text: '삭제', style: 'destructive', onPress: () => {
          analytics.button('post_delete_confirm_ok', {count});
          deleteSelectedPosts().catch(() => undefined);
        }},
      ],
    );
  }, [analytics, deleteSelectedPosts, isDeleting, selectedIds.size]);

  const handleOpenHistory = useCallback(() => {
    analytics.button('open_history');
    onOpenHistory?.();
  }, [analytics, onOpenHistory]);

  const handleOpenReel = useCallback(
    (reel: HistoryReel) => {
      analytics.button('open_reel_detail');
      if (onOpenReel) {
        onOpenReel(reel);
        return;
      }
      onOpenHistory?.();
    },
    [analytics, onOpenHistory, onOpenReel],
  );

  // 방금 공유한 릴스: 실패한 공유는 해당 실패 상세로 바로 보냅니다.
  const handleOpenRecentReel = useCallback(
    (reel: HistoryReel) => {
      if (reel.deleted_from_library) {
        showAlert('보관함에서 삭제한 게시물이에요.');
        return;
      }
      if (reel.processing_status !== 'FAILED') {
        handleOpenReel(reel);
        return;
      }
      analytics.button('open_reel_detail');
      if (onOpenFailedReel) onOpenFailedReel(reel);
      else handleOpenHistory();
    },
    [analytics, handleOpenHistory, handleOpenReel, onOpenFailedReel],
  );

  const confirmDeleteSelectedPlaces = useCallback(() => {
    if (isDeleting || selectedIds.size === 0) {
      return;
    }

    const count = selectedIds.size;
    analytics.button('delete_selected', {count});
    analytics.modal('delete_confirm', {count});
    showAlert(
      '선택한 장소의 북마크를 해제할까요?',
      `선택한 ${count}곳이 장소 보관함과 지도에서 사라져요. 해당 게시물에서 다시 북마크할 수 있어요.`,
      [
        {
          text: '취소',
          style: 'cancel',
          onPress: () => analytics.button('delete_confirm_cancel', {count}),
        },
        {
          text: '북마크 해제',
          onPress: () => {
            analytics.button('delete_confirm_ok', {count});
            deleteSelectedPlaces().catch(() => undefined);
          },
        },
      ],
    );
  }, [analytics, deleteSelectedPlaces, isDeleting, selectedIds.size]);

  const openPlaceDetail = useCallback(
    (
      place: Place,
      source: SavedPlaceViewContext['source'],
      position: number,
      searchId?: string,
    ) => {
      if (!place.savedPlaceId) {
        onOpenDetail(place);
        return;
      }

      const context: SavedPlaceViewContext = {
        placeId: place.id,
        savedPlaceId: place.savedPlaceId,
        placeViewId: uuidv4(),
        source,
      };
      captureSavedPlaceSelected(posthog, {
        ...context,
        searchId,
        position,
      });
      onOpenDetail(place, context);
    },
    [onOpenDetail, posthog],
  );

  // 검색 기록은 헤더 검색창 아래에 펼쳐지므로, 닫을 때 키보드도 함께 내립니다.
  const closeSearchPanel = useCallback(() => {
    setIsSearchOpen(false);
    Keyboard.dismiss();
  }, []);

  const submitSearch = useCallback(
    (query: string, method: SavedPlacesSearchMethod) => {
      const searchId = uuidv4();
      activeSearchIdRef.current = searchId;
      closeSearchPanel();
      saveRecentSearch(query);
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
      librarySearch
        .search(query)
        .then(result => {
          if (!result || activeSearchIdRef.current !== searchId) return;
          captureSavedPlacesSearchSubmitted(posthog, {
            searchId,
            searchMethod: method,
            resultCount: result.placeCount + result.reelCount,
          });
        })
        .catch(() => undefined);
    },
    [closeSearchPanel, librarySearch, posthog, saveRecentSearch],
  );

  const clearSearch = useCallback(() => {
    activeSearchIdRef.current = null;
    librarySearch.clear();
  }, [librarySearch]);

  const closeNestedScreen = useCallback(() => {
    if (isSearchOpen) closeSearchPanel();
    else if (isEditing) toggleEditing();
    else if (isSearching) clearSearch();
  }, [
    clearSearch,
    closeSearchPanel,
    toggleEditing,
    isEditing,
    isSearchOpen,
    isSearching,
  ]);
  useEffect(() => {
    const canGoBack =
      isScreenActive &&
      (isSearchOpen || isEditing || isSearching);
    onNestedBackStateChange?.(canGoBack);
    if (Platform.OS !== 'android' || !canGoBack) {
      return () => onNestedBackStateChange?.(false);
    }
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        analytics.gesture('hardware_back', { handled: true });
        closeNestedScreen();
        return true;
      },
    );
    return () => {
      subscription.remove();
      onNestedBackStateChange?.(false);
    };
  }, [
    analytics,
    closeNestedScreen,
    isScreenActive,
    isEditing,
    isSearchOpen,
    isSearching,
    onNestedBackStateChange,
  ]);
  const hasEditableItems =
    libraryView === 'places' ? filteredPlaces.length > 0 : visiblePostReels.length > 0;
  // 장소/게시물 토글과 카테고리 칩. 스크롤 내용 안에 한 번(자리 확보), 위에 겹쳐 한 번 그립니다.
  const libraryBar = (
    <View style={styles.libraryBar}>
      {/* 화면에는 보이지 않는 스크린 리더용 제목입니다. 제목 단위 이동으로 '최근 공유'에서 바로 이곳으로 옵니다. */}
      <Text accessibilityRole="header" style={visuallyHiddenTextStyle}>
        보관함 목록
      </Text>
      <SavedPlacesViewToggle
        view={libraryView}
        onChangeView={handleChangeLibraryView}
        isEditing={isEditing}
        // 지금 탭에 고를 항목이 없으면 편집할 것이 없어 버튼을 숨깁니다. 편집 중에는 취소할 수 있게 둡니다.
        onPressEdit={isEditing || hasEditableItems ? toggleEditing : undefined}
      />
      {/* 저장한 장소가 없으면 고를 카테고리도 없어 칩을 숨깁니다. */}
      {libraryView === 'places' && (places.length > 0 || isSearching) ? (
        <CategoryFilterChips
          categories={PLACE_CATEGORIES}
          selectedCategory={activeCategory}
          onSelectCategory={category => {
            analytics.selection('category_filter', category);
            setSelectedCategory(category);
          }}
          style={styles.categoryChips}
        />
      ) : null}
    </View>
  );
  const savedPlacesHeader = (
    <SavedPlacesHeader
      query={librarySearch.query}
      isSearchOpen={isSearchOpen}
      onOpenSearch={() => {
        analytics.button('open_search');
        setIsSearchOpen(true);
      }}
      onCloseSearch={() => {
        analytics.button('close_search');
        closeSearchPanel();
      }}
      onSubmitSearch={submitSearch}
      onClearSearch={() => {
        analytics.button('clear_search');
        clearSearch();
      }}
    />
  );

  // 헤더 아래 오류 띠입니다. 보관함 모양이면 헤더가 내용 위에 떠 있으므로 첫 띠를 헤더 높이만큼 내립니다.
  const banners = (
    <>
      {placesError && showsLibrary ? (
        <ErrorBanner
          message={placesError.message}
          numberOfLines={1}
          onRetry={
            placesError.retryable
              ? () => {
                  analytics.button('retry_load_banner');
                  reloadPlaces();
                }
              : undefined
          }
          style={showsLibrary && styles.bannerBelowHeader}
        />
      ) : null}
      {deleteError ? (
        <ErrorBanner
          message={deleteError.message}
          numberOfLines={2}
          onRetry={
            deleteError.retryable
              ? () => {
                  analytics.button('retry_delete');
                  // 게시물 삭제가 실패해도 장소 삭제를 부르는 버그가 있다. 별도 버그 PR에서 고친다(#758).
                  deleteSelectedPlaces();
                }
              : undefined
          }
          style={
            showsLibrary && !placesError && styles.bannerBelowHeader
          }
        />
      ) : null}
    </>
  );

  // 아직 아무것도 담지 않은 보관함이면 빈 안내 아래에 저장 방법 안내를 함께 둡니다.
  const isLibraryEmpty =
    !isSearching &&
    places.length === 0 &&
    postReels.length === 0 &&
    recentRowReels.length === 0 &&
    postError === null;

  const renderListContent = () => (
    <View style={styles.container}>
      {showsLibrary ? (
        <SavedBoxStickyLayout
          header={savedPlacesHeader}
          banners={banners}
          hasBanner={Boolean(placesError || deleteError)}
          bar={libraryBar}
          aboveBar={
            // 비회원은 공유할 수 없어 최근 공유 줄을 그리지 않습니다.
            isGuest ? null : (
              <RecentSharesSection
                reels={recentRowReels}
                onPressReel={handleOpenRecentReel}
                onPressViewAll={handleOpenHistory}
                onSaveLink={saveLink}
                onRequireLogin={onRequireLogin}
              />
            )
          }
          fillContent={emptyResult !== null}
          scrollViewRef={scrollViewRef}
          refreshControl={
            <RefreshControl
              colors={[colors.primary[500]]}
              onRefresh={handleRefresh}
              progressBackgroundColor={colors.bg.screen}
              refreshing={isRefreshing}
              tintColor={colors.primary[500]}
            />
          }
          onScroll={event => {
            const { contentOffset, contentSize, layoutMeasurement } =
              event.nativeEvent;
            onScrollOffsetChange?.(contentOffset.y);
            const isNearBottom =
              contentSize.height - (contentOffset.y + layoutMeasurement.height) < 240;
            if (libraryView === 'posts' && isNearBottom) {
              if (isSearching) {
                if (librarySearch.loadMoreReels()) {
                  analytics.gesture('load_more', { list: 'search_posts' });
                }
              } else if (loadMoreSavedPosts()) {
                analytics.gesture('load_more', { list: 'posts' });
              }
            }
          }}
        >
          <SavedBoxList
            view={libraryView}
            emptyResult={emptyResult}
            onOpenGuide={
              isLibraryEmpty
                ? () => {
                    analytics.button('empty_open_guide');
                    onOpenGuide?.();
                  }
                : undefined
            }
            isEditing={isEditing}
            selectedIds={selectedIds}
            onLongPressItem={startEditingByLongPress}
            onToggleSelection={toggleSelection}
            places={filteredPlaces}
            onPressPlace={(place, position) =>
              isSearching
                ? openPlaceDetail(
                    place,
                    'saved_places_search',
                    position,
                    activeSearchIdRef.current ?? undefined,
                  )
                : openPlaceDetail(place, 'saved_places_grid', position)
            }
            placeStatus={
              isSearching
                ? {
                    isLoading: librarySearch.isLoadingPlaces,
                    loadingText: '검색하고 있어요.',
                    error: librarySearch.placeError,
                    onRetry: () => {
                      analytics.button('retry_search_places');
                      librarySearch.retryPlaces();
                    },
                  }
                : null
            }
            reels={visiblePostReels}
            onPressReel={handleOpenReel}
            postStatus={
              isSearching
                ? {
                    isLoading: librarySearch.isLoadingReels,
                    loadingText: '검색하고 있어요.',
                    error: librarySearch.reelError,
                    onRetry: () => {
                      analytics.button('retry_search_posts');
                      librarySearch.retryReels();
                    },
                  }
                : {
                    isLoading: isLoadingPosts,
                    loadingText: '게시물을 불러오고 있어요.',
                    error: postError,
                    onRetry: () => {
                      analytics.button('retry_load_posts');
                      retrySavedPosts();
                    },
                  }
            }
          />
        </SavedBoxStickyLayout>
      ) : (
        <>
          <View style={styles.header}>{savedPlacesHeader}</View>
          {banners}
          {isLoading ? (
            <SavedPlacesSkeleton />
          ) : placesError ? (
            <SavedPlacesErrorState
              error={placesError}
              onRetry={() => {
                analytics.button('retry_load');
                reloadPlaces();
              }}
            />
          ) : (
            <SavedPlacesEmptyState
              onLogin={() => {
                analytics.button('empty_login');
                onAuthenticationRequired?.();
              }}
              onOpenGuide={() => {
                analytics.button('empty_open_guide');
                onOpenGuide?.();
              }}
            />
          )}
        </>
      )}
      {isEditing ? (
        <EditActionBar
          kind={libraryView}
          selectedCount={selectedIds.size}
          onCancel={toggleEditing}
          onDelete={
            libraryView === 'posts'
              ? confirmDeleteSelectedPosts
              : confirmDeleteSelectedPlaces
          }
          isDeleting={isDeleting}
          bottomOffset={bottomActionOffset}
        />
      ) : null}
      {isSearchOpen ? (
        <View style={styles.searchPanelOverlay}>
          <SavedPlacesSearchPanel
            recentSearches={recentSearches}
            onSelectRecentSearch={query =>
              submitSearch(query, 'recent_search')
            }
          />
        </View>
      ) : null}
    </View>
  );
  return (
    <View style={styles.container}>
      {renderListContent()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.screen,
  },
  // 검색 헤더(좌우 24)를 시안의 좌우 여백(20)에 맞춥니다.
  header: {
    marginHorizontal: -(24 - LIBRARY_GUTTER),
  },
  // 헤더 검색창 바로 아래부터 목록을 덮어 검색 기록을 보여 줍니다.
  searchPanelOverlay: {
    position: 'absolute',
    top: SAVED_HEADER_HEIGHT,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
  },
  bannerBelowHeader: {
    marginTop: SAVED_HEADER_HEIGHT,
  },
  libraryBar: {
    gap: 16,
    paddingBottom: 8,
    backgroundColor: colors.bg.screen,
  },
  // 칩 목록의 기본 좌우 여백(24)을 시안의 20에 맞춥니다.
  categoryChips: {
    marginHorizontal: -(24 - LIBRARY_GUTTER),
  },
});
