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
import type { Place } from '../../entities/place/types';
import { SavedPlacesErrorState } from './components/SavedPlacesErrorState';
import { SavedPlacesEmptyState } from './components/SavedPlacesEmptyState';
import { SavedPlacesHeader } from './components/SavedPlacesHeader';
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
import { getEmptyResult } from './emptyResult';
import { useRecentSearches } from './useRecentSearches';
import { useSavedBoxDelete } from './useSavedBoxDelete';
import { useSavedBoxEdit } from './useSavedBoxEdit';
import { useSavedBoxItems } from './useSavedBoxItems';
import { useSavedLibrarySearch } from './useSavedLibrarySearch';
import { useShareProgress } from './useShareProgress';

const SEARCHING_TEXT = '검색하고 있어요.';

type SavedBoxScreenProps = {
  isActive?: boolean;
  onNestedBackStateChange?: (canGoBack: boolean) => void;
  onOpenDetail: (place: Place, context?: SavedPlaceViewContext) => void;
  /** 로그인이 만료됐거나 로그인이 필요한 버튼을 눌렀을 때 로그인 화면을 엽니다. */
  onAuthenticationRequired?: () => void;
  onOpenGuide?: () => void;
  onEditModeChange?: (isEditing: boolean) => void;
  /** 최근 공유 '전체보기'와 게시물 카드에서 히스토리 화면으로 이동합니다. */
  onOpenHistory?: () => void;
  /** 최근 공유의 실패 항목을 눌렀을 때 해당 실패 상세를 엽니다. */
  onOpenFailedReel?: (reel: HistoryReel) => void;
  /** 게시물 카드를 눌렀을 때 해당 게시물의 상세 페이지를 엽니다. */
  onOpenReel?: (reel: HistoryReel) => void;
  // onOpenInbox?: () => void;
};

export function SavedBoxScreen({
  isActive: isScreenActive = true,
  onNestedBackStateChange,
  onOpenDetail,
  onAuthenticationRequired,
  onOpenGuide,
  onEditModeChange,
  onOpenHistory,
  onOpenFailedReel,
  onOpenReel,
  // onOpenInbox,
}: SavedBoxScreenProps) {
  const isGuest = useIsGuest();
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('saved');
  const { bottom: bottomInset } = useSafeAreaInsets();

  // 🤝 보관함의 저장 장소와 게시물. 그리드, 검색, 카테고리 칩, 빈 결과 안내, 오류 배너가 함께 씁니다.
  const { places, posts, refresh } = useSavedBoxItems({
    isGuest,
    isScreenActive,
    onAuthenticationRequired,
  });

  // 🤝 장소/게시물 탭. 토글, 그리드, 편집, 무한 스크롤이 함께 씁니다.
  const [libraryView, setLibraryView] = useState<SavedLibraryView>('posts');
  // 🤝 고른 카테고리. 카테고리 칩, 장소 그리드 필터, 빈 결과 안내가 함께 씁니다.
  const [selectedCategory, setSelectedCategory] = useState(ALL_CATEGORY);
  // 검색 기록 패널이 열렸는지(배치 상태). 헤더, 검색 기록 패널, 뒤로가기가 함께 씁니다.
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  // 당겨서 새로고침 중인지(배치 상태).
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { sharedReels, recentRowReels, saveLink } = useShareProgress({ isGuest });
  // 검색어가 있으면 보관함 화면은 그대로 두고 그리드 내용만 검색 결과로 바꿉니다.
  const librarySearch = useSavedLibrarySearch({
    places: places.items,
    isGuest,
    onAuthenticationRequired,
  });
  const { clear: clearLibrarySearch } = librarySearch;
  const isSearching = librarySearch.query !== null;
  // 최근 검색어를 그리는 곳은 검색 기록 패널 하나지만, 더하는 곳은 헤더와 패널이 함께 부르는 submitSearch라 여기서 부릅니다.
  const { recentSearches, saveRecentSearch } = useRecentSearches();
  const {
    isEditing,
    selectedIds,
    toggleEditing,
    startEditingByLongPress,
    finishEditing,
    toggleSelection,
  } = useSavedBoxEdit({ libraryView, onEditModeChange });
  const { isDeleting, deleteError, confirmDelete, retryDelete } =
    useSavedBoxDelete({
      libraryView,
      selectedIds,
      librarySearch,
      onDeleted: finishEditing,
      onAuthenticationRequired,
    });

  const scrollViewRef = useRef<ScrollView>(null);
  const hasCapturedViewRef = useRef(false);
  const isRefreshingRef = useRef(false);
  const activeSearchIdRef = useRef<string | null>(null);
  const hasSavedPlaces =
    places.items.length > 0 ||
    posts.items.length > 0 ||
    sharedReels.length > 0 ||
    posts.error !== null;
  // 검색 헤더, 최근 공유 줄, 토글이 있는 보관함 모양으로 그릴지입니다. 회원은 한 번 불러온 뒤로는 비어 있어도 이 모양을 지켜,
  // 공유가 끝나 목록을 다시 읽거나 다시 읽기가 실패해도 최근 공유 줄과 링크 입력창이 사라지지 않게 합니다.
  // 비회원은 빈 보관함에서 로그인 안내를 봅니다.
  const showsLibrary = hasSavedPlaces || places.hasLoaded;
  // 그리드에 보여 줄 장소와 게시물입니다. 검색 중이면 검색 결과를 씁니다.
  const shownPlaces = isSearching ? librarySearch.places : places;
  const shownPosts = isSearching ? librarySearch.posts : posts;
  const filteredPlaces = useMemo(
    () => filterPlacesByCategory(shownPlaces.items, selectedCategory),
    [shownPlaces.items, selectedCategory],
  );
  // 그리드에 보여 줄 항목이 없으면 빈 그리드 대신 안내를 남은 화면 가운데에 둡니다.
  const emptyResult = getEmptyResult({
    view: libraryView,
    isSearching,
    category: selectedCategory,
    placeCount: shownPlaces.items.length,
    visiblePlaceCount: filteredPlaces.length,
    isPlacesPending:
      isSearching && (shownPlaces.isLoading || Boolean(shownPlaces.error)),
    postCount: shownPosts.items.length,
    isPostsPending: shownPosts.isLoading || Boolean(shownPosts.error),
  });
  const bottomActionOffset = getBottomNavigationBarOffset(bottomInset);

  useEffect(() => {
    if (places.isLoading || places.error || hasCapturedViewRef.current) {
      return;
    }

    hasCapturedViewRef.current = true;
    captureSavedPlacesViewed(posthog, {
      placeCount: places.items.length,
      entryType: 'direct',
    });
    // 비회원 보관함은 예시 장소라 회원 프로필 속성으로 남기지 않습니다.
    if (!isGuest) {
      setLibraryPersonProperties(posthog, {savedPlaceCount: places.items.length});
    }
  }, [isGuest, places.isLoading, places.items.length, places.error, posthog]);

  const handleRefresh = async () => {
    if (isRefreshingRef.current) {
      return;
    }

    isRefreshingRef.current = true;
    setIsRefreshing(true);
    analytics.refreshed();

    try {
      await Promise.all([
        refresh(),
        librarySearch.query !== null
          ? librarySearch.search(librarySearch.query)
          : Promise.resolve(),
      ]);
    } finally {
      isRefreshingRef.current = false;
      setIsRefreshing(false);
    }
  };

  const handleChangeLibraryView = (next: SavedLibraryView) => {
    if (next === libraryView) {
      return;
    }
    analytics.selection('library_view', next);
    if (isEditing) finishEditing();
    setLibraryView(next);
  };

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

  const submitSearch = (query: string, method: SavedPlacesSearchMethod) => {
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
  };

  const clearSearch = useCallback(() => {
    activeSearchIdRef.current = null;
    clearLibrarySearch();
  }, [clearLibrarySearch]);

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
    libraryView === 'places' ? filteredPlaces.length > 0 : shownPosts.items.length > 0;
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
      {libraryView === 'places' && (places.items.length > 0 || isSearching) ? (
        <CategoryFilterChips
          categories={PLACE_CATEGORIES}
          selectedCategory={selectedCategory}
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
      {places.error && showsLibrary ? (
        <ErrorBanner
          message={places.error.message}
          numberOfLines={1}
          onRetry={
            places.error.retryable
              ? () => {
                  analytics.button('retry_load_banner');
                  places.retry();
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
          onRetry={deleteError.retryable ? retryDelete : undefined}
          style={
            showsLibrary && !places.error && styles.bannerBelowHeader
          }
        />
      ) : null}
    </>
  );

  // 아직 아무것도 담지 않은 보관함이면 빈 안내 아래에 저장 방법 안내를 함께 둡니다.
  const isLibraryEmpty =
    !isSearching &&
    places.items.length === 0 &&
    posts.items.length === 0 &&
    recentRowReels.length === 0 &&
    posts.error === null;

  const renderListContent = () => (
    <View style={styles.container}>
      {showsLibrary ? (
        <SavedBoxStickyLayout
          header={savedPlacesHeader}
          banners={banners}
          hasBanner={Boolean(places.error || deleteError)}
          bar={libraryBar}
          aboveBar={
            // 비회원은 공유할 수 없어 최근 공유 줄을 그리지 않습니다.
            isGuest ? null : (
              <RecentSharesSection
                reels={recentRowReels}
                onPressReel={handleOpenRecentReel}
                onPressViewAll={handleOpenHistory}
                onSaveLink={saveLink}
                onRequireLogin={onAuthenticationRequired}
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
            const isNearBottom =
              contentSize.height - (contentOffset.y + layoutMeasurement.height) < 240;
            if (libraryView === 'posts' && isNearBottom && shownPosts.loadMore()) {
              analytics.gesture('load_more', {
                list: isSearching ? 'search_posts' : 'posts',
              });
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
                    isLoading: librarySearch.places.isLoading,
                    loadingText: SEARCHING_TEXT,
                    error: librarySearch.places.error,
                    onRetry: () => {
                      analytics.button('retry_search_places');
                      librarySearch.places.retry();
                    },
                  }
                : null
            }
            reels={shownPosts.items}
            onPressReel={handleOpenReel}
            postStatus={{
              isLoading: shownPosts.isLoading,
              loadingText: isSearching ? SEARCHING_TEXT : '게시물을 불러오고 있어요.',
              error: shownPosts.error,
              onRetry: () => {
                analytics.button(isSearching ? 'retry_search_posts' : 'retry_load_posts');
                shownPosts.retry();
              },
            }}
          />
        </SavedBoxStickyLayout>
      ) : (
        <>
          <View style={styles.header}>{savedPlacesHeader}</View>
          {banners}
          {places.isLoading ? (
            <SavedPlacesSkeleton />
          ) : places.error ? (
            <SavedPlacesErrorState
              error={places.error}
              onRetry={() => {
                analytics.button('retry_load');
                places.retry();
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
          onDelete={confirmDelete}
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
