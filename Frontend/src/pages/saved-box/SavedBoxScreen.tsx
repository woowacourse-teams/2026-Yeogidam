import { showAlert } from '../../lib/app-alert';
import {
  ALL_CATEGORY,
  CategoryFilterChips,
  filterPlacesByCategory,
  PLACE_CATEGORIES,
} from '../../components/CategoryFilterChips';
import { clearShareResult } from '../../lib/share-intent';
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
import {
  trackActionFinished,
  useScreenAnalytics,
} from '../../analytics/uiEvents';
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
import { toSavedPlaceDisplayPlace } from '../../entities/place/api';
import type { Place } from '../../entities/place/types';
import {
  deleteSavedPlacesInStore,
  deleteSavedPostsInStore,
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
import type { SaveLinkResult } from './components/LinkDialogSection';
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
import { useSavedLibrarySearch } from './useSavedLibrarySearch';
import {
  getReelProcessingStatus,
  normalizeInstagramContentUrl,
  saveContent,
} from '../../entities/content/api';
import { getHistoryReelPlaceCount } from '../../entities/content/history-api';
import { announce } from '../../lib/accessibility';
import {
  getShareCompletedMessage,
  SHARE_FAILED_MESSAGE,
  SHARE_PROCESSING_MESSAGE,
  SHARE_STILL_PROCESSING_MESSAGE,
} from './shareStatusMessages';
import { getRecentSharesSnapshot, subscribeRecentShares } from '../../entities/content/recent-shares-poller';
import type {
  HistoryReel,
  ReelProcessingStatus,
  SaveSource,
} from '../../entities/content/types';
import {
  normalizeReelError,
} from '../../entities/content/errors';
import {
  getSharedSaveState,
  setSharedSaveState,
  subscribeSharedSaveState,
} from '../../lib/reel-save-state';
import {
  getRecentSearches,
  setRecentSearches as persistRecentSearches,
} from '../../lib/searchHistoryStorage';
import {
  markStartupFullDisplay,
  markStartupPostsDisplay,
} from '../../lib/performance/startupTrace';

const REEL_POLL_INTERVAL_MS = 3000;
const REEL_POLL_TIMEOUT_MS = 90_000;
const REEL_POLL_FAILURE_LIMIT = 3;
const MAX_RECENT_SEARCHES = 10;
// 검색 헤더 높이(SearchBar header 레이아웃과 같음). 목록이 있을 때 헤더를 내용 위에 겹쳐 둡니다.
// 공용 폴러는 구독자 중 가장 짧은 주기를 따릅니다. 최근 공유 행은 하단 탭 바(5초)나
// 링크 처리 폴링(3초)이 읽은 결과를 받아 쓰면 되므로, 자체 주기는 길게 잡아 요청을 늘리지 않습니다.
const RECENT_SHARES_INTERVAL_MS = 60_000;
// 공유 시트에서 앱으로 돌아온 직후 VoiceOver가 화면을 다 읽을 때까지 기다리는 시간입니다.
const SHARE_PROCESSING_ANNOUNCE_DELAY_MS = 1000;
// 장소 찾기가 이만큼 지나도 끝나지 않으면 멈춘 게 아니라고 한 번 알립니다.
const SHARE_STILL_PROCESSING_ANNOUNCE_MS = 10_000;

// 편집 동작마다 탭별로 보내는 분석 이벤트 이름과 스크린 리더 안내입니다.
const EDIT_EVENTS = {
  places: {
    start: 'edit_start',
    cancel: 'edit_cancel',
    longPress: 'edit_long_press',
    toggle: 'toggle_place_selection',
    announceStart:
      '편집 모드. 북마크를 해제할 장소를 두 번 탭해 고른 뒤 화면 아래 북마크 해제 버튼을 눌러요',
  },
  posts: {
    start: 'post_edit_start',
    cancel: 'post_edit_cancel',
    longPress: 'post_edit_long_press',
    toggle: 'toggle_post_selection',
    announceStart:
      '편집 모드. 삭제할 게시물을 두 번 탭해 고른 뒤 화면 아래 삭제하기 버튼을 눌러요',
  },
} as const;

// 폴링은 대부분 같은 목록을 돌려줍니다. 내용이 같으면 이전 배열을 그대로 써서 보관함 전체를 다시 그리지 않습니다.
function isSameHistoryReels(current: HistoryReel[], next: HistoryReel[]) {
  return (
    current.length === next.length &&
    current.every((reel, index) => {
      const nextReel = next[index] as Record<string, unknown>;
      const keys = Object.keys(reel);
      return (
        keys.length === Object.keys(nextReel).length &&
        keys.every(key => (reel as Record<string, unknown>)[key] === nextReel[key])
      );
    })
  );
}

/** 방금 완료된 공유의 장소와 게시물을 새로 받습니다. 저장 장소를 받았으면 true를 돌려줍니다. */
async function refreshCompletedShare() {
  const [placesResult] = await Promise.allSettled([
    refreshSavedPlaces({ force: true }),
    refreshSavedPosts({ force: true }),
  ]);
  return placesResult.status === 'fulfilled';
}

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
  const savedPlaces = useSavedPlaces();
  const savedPosts = useSavedPosts();
  const storedPlaces = useMemo(
    () => (savedPlaces.items ?? []).map(toSavedPlaceDisplayPlace),
    [savedPlaces.items],
  );
  // 비회원은 서버 보관함이 없어 빈 목록에서 시작합니다.
  const providedPlaces = placesProp ?? (isGuest ? EMPTY_GUEST_PLACES : undefined);
  const hasProvidedPlaces = providedPlaces !== undefined;
  const places = providedPlaces ?? storedPlaces;
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('saved');
  const initialScrollOffsetRef = useRef(initialScrollOffset);
  const hasRestoredInitialScrollRef = useRef(false);
  const { bottom: bottomInset } = useSafeAreaInsets();
  // 🤝 장소/게시물 탭. 토글·그리드·편집·무한 스크롤이 함께 씁니다.
  const [libraryView, setLibraryView] = useState<SavedLibraryView>('posts');
  // 🤝 편집 중인지와 고른 항목입니다. 탭을 바꾸면 편집이 끝나므로, 편집하는 것은 늘 지금 탭(libraryView)의 항목입니다.
  // 토글의 편집 버튼, 그리드, 하단 버튼, 뒤로가기가 함께 씁니다.
  const [isEditing, setIsEditing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(),
  );
  // 🤝 최근 공유 목록. 최근 공유 줄, 보관함이 비었는지 판단(hasSavedPlaces)이 함께 씁니다.
  // 탭을 다시 눌러 화면이 새로 마운트돼도 최근 공유 줄이 비지 않도록 폴러의 마지막 결과로 시작합니다.
  const [sharedReels, setSharedReels] = useState<HistoryReel[]>(
    () => (isGuest ? [] : getRecentSharesSnapshot()?.reels ?? []),
  );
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
  // 검색 기록 패널이 열렸는지(배치 상태). 헤더, 검색 기록 패널, 뒤로가기가 함께 씁니다.
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  // 최근 검색어. 그리는 곳은 검색 기록 패널 하나지만, 쓰는 곳은 헤더와 패널이 함께 부르는 Screen의 검색 실행(submitSearch)이라 Screen에 둡니다.
  // 저장 effect는 불러오기를 마친 뒤(isRecentSearchesHydrated)에만 기기에 저장합니다.
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [isRecentSearchesHydrated, setIsRecentSearchesHydrated] =
    useState(false);
  // 첫 요청을 보내기 전에도 불러오는 중으로 봅니다.
  const isLoading =
    !hasProvidedPlaces &&
    savedPlaces.items === null &&
    (savedPlaces.isLoading || savedPlaces.error === null);
  // 저장 장소를 받지 못했다는 배너를 띄울지. 보관함을 보는 동안 실패한 것만 띄웁니다.
  // store의 오류에는 가려진 사이나 돌아와서 다시 받다 실패한 것도 남아서, 그대로 띄우면 돌아왔을 때 화면이 밀립니다.
  const [showsLoadError, setShowsLoadError] = useState(false);
  // 🤝 저장 장소를 받지 못한 오류. 오류 화면, 오류 배너, 헤더 고정 위치, 스크롤 위쪽 여백, 화면 조회 분석이 함께 씁니다.
  // 한 번도 받지 못했으면 배너와 상관없이 오류 화면을 보여 줍니다.
  const placesError =
    !hasProvidedPlaces && (showsLoadError || savedPlaces.items === null)
      ? (savedPlaces.error as SavedPlacesApiError | null)
      : null;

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
  // 당겨서 새로고침 중인지(배치 상태).
  const [isRefreshing, setIsRefreshing] = useState(false);
  // 삭제 중인지. 그리는 곳은 하단 버튼 하나지만, 중복 실행을 막는 삭제 함수들이 Screen에 있어 함께 둡니다.
  const [isDeleting, setIsDeleting] = useState(false);
  // 🤝 삭제 오류. 삭제 오류 띠, 헤더 고정 위치, 스크롤 위쪽 여백이 함께 씁니다.
  const [deleteError, setDeleteError] = useState<SavedPlacesApiError | null>(
    null,
  );
  // 🤝 장소를 찾는 중인 공유. processingReelId는 공유 진행 추적만 쓰고, processingReel은 최근 공유 줄의 임시 카드에도 씁니다.
  // 공유 진행 추적을 훅으로 옮길지는 기준 2에서 정합니다.
  const [processingReelId, setProcessingReelId] = useState<string | null>(null);
  const [processingReel, setProcessingReel] =
    useState<ReelProcessingStatus | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const hasCapturedViewRef = useRef(false);
  const isRefreshingRef = useRef(false);
  const isScreenActiveRef = useRef(isScreenActive);
  isScreenActiveRef.current = isScreenActive;
  const hasRequestedPostsRef = useRef(false);
  const reelPollStartedAtRef = useRef<number | null>(null);
  const reelPollFailureCountRef = useRef(0);
  const saveRequestIdRef = useRef<string | null>(null);
  // 같은 공유의 결과를 폴링마다 다시 읽지 않도록 안내한 공유 ID를 기억합니다.
  const announcedResultIdsRef = useRef(new Set<string>());
  const announcedProcessingKeysRef = useRef(new Set<string>());
  const remindedProcessingIdsRef = useRef(new Set<string>());
  // 이 화면에서 장소 찾기를 시작한 공유입니다. 상태 확인 폴링이 90초 뒤 멈춰도
  // 최근 공유 목록에서 끝난 것을 보고 결과를 안내합니다.
  const watchedReelIdsRef = useRef(new Set<string>());
  const shareAnnounceTimersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = shareAnnounceTimersRef.current;
    return () => timers.forEach(clearTimeout);
  }, []);
  // 진행 상태가 링 색으로만 보이므로, 장소 찾기가 끝나거나 실패하면 스크린 리더로도 알립니다.
  const announceExtractionResult = useCallback(
    async (reelId: string, status: 'COMPLETED' | 'FAILED') => {
      if (announcedResultIdsRef.current.has(reelId)) return;
      announcedResultIdsRef.current.add(reelId);
      if (status === 'FAILED') {
        announce(SHARE_FAILED_MESSAGE);
        return;
      }
      let placeCount: number | null = null;
      try {
        placeCount = await getHistoryReelPlaceCount(reelId);
      } catch {
        // 장소 수를 못 읽어도 끝났다는 사실은 알립니다.
      }
      announce(getShareCompletedMessage(placeCount));
    },
    [],
  );
  const hasSavedPlaces =
    places.length > 0 || postReels.length > 0 || sharedReels.length > 0 || postError !== null;
  // 검색 헤더, 최근 공유 줄, 토글이 있는 보관함 모양으로 그릴지입니다. 회원은 한 번 불러온 뒤로는 비어 있어도 이 모양을 지켜,
  // 공유가 끝나 목록을 다시 읽거나 다시 읽기가 실패해도 최근 공유 줄과 링크 입력창이 사라지지 않게 합니다.
  // 비회원은 빈 보관함에서 로그인 안내를 봅니다.
  const showsLibrary =
    hasSavedPlaces || (!isGuest && (hasProvidedPlaces || savedPlaces.items !== null));
  // 🤝 고른 카테고리. 카테고리 칩, 장소 그리드 필터, 빈 결과 안내가 함께 씁니다.
  const [selectedCategory, setSelectedCategory] = useState(ALL_CATEGORY);
  const activeCategory = selectedCategory;
  // 검색어가 있으면 보관함 화면은 그대로 두고 그리드 내용만 검색 결과로 바꿉니다.
  const librarySearch = useSavedLibrarySearch({
    places,
    isGuest: Boolean(isGuest),
    onAuthenticationRequired,
  });
  const isSearching = librarySearch.query !== null;
  const activeSearchIdRef = useRef<string | null>(null);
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

  useEffect(() => {
    return () => onEditModeChange?.(false);
  }, [onEditModeChange]);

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

  useEffect(() => {
    let isMounted = true;

    getRecentSearches()
      .then(savedSearches => {
        if (!isMounted) {
          return;
        }

        setRecentSearches(savedSearches.slice(0, MAX_RECENT_SEARCHES));
        setIsRecentSearchesHydrated(true);
      })
      .catch(() => {
        if (!isMounted) {
          return;
        }

        setIsRecentSearchesHydrated(true);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isRecentSearchesHydrated) {
      return;
    }

    persistRecentSearches(recentSearches).catch(() => undefined);
  }, [isRecentSearchesHydrated, recentSearches]);

  useEffect(() => {
    if (isGuest) {
      return;
    }
    let isActive = true;
    const verifiedKeys = new Set<string>();
    const verificationInFlight = new Set<string>();

    const verifySharedReelBeforeShowing = async (
      state: NonNullable<ReturnType<typeof getSharedSaveState>>,
      verificationKey: string,
    ) => {
      verificationInFlight.add(verificationKey);
      try {
        // 토큰 갱신과 401 재시도는 Spring API 클라이언트가 처리합니다.
        let currentStatus: ReelProcessingStatus | null;
        try {
          currentStatus = await getReelProcessingStatus(state.reel.id);
        } catch (statusError) {
          throw normalizeReelError(statusError);
        }

        if (!isActive) {
          return;
        }
        if (!currentStatus) {
          if (__DEV__) {
            console.warn('[InstagramShare][status-response]', {
              requestId: state.shareResultId ?? null,
              reelId: state.reel.id,
              result: null,
            });
          }
          setSharedSaveState(null);
          await clearShareResult(state.shareResultId);
          return;
        }

        verifiedKeys.add(verificationKey);
        verifiedKeys.add(`${currentStatus.id}:${currentStatus.created_at}`);
        if (__DEV__) {
          console.info('[InstagramShare][status-response]', {
            requestId: state.shareResultId ?? null,
            reelId: currentStatus.id,
            status: currentStatus.processing_status,
            failureReason: currentStatus.failure_reason,
          });
        }
        setSharedSaveState({
          ...state,
          status: currentStatus.processing_status,
          reel: currentStatus,
        });
      } catch (pollError) {
        const normalized = normalizeReelError(pollError);
        if (__DEV__) {
          console.warn('[InstagramShare][status-error]', {
            requestId: state.shareResultId ?? null,
            reelId: state.reel.id,
            errorCode: normalized.errorCode ?? null,
            message: normalized.message,
          });
        }
        // 앱 진입 시 상태를 확인하지 못한 경우 추측으로 카드를 표시하지 않습니다.
      } finally {
        verificationInFlight.delete(verificationKey);
      }
    };

    const refreshAfterExternalShare = async (requestId?: string) => {
      const hasPlaces = await refreshCompletedShare();
      // 받지 못했으면 남겨 두어, 다음에 앱을 켤 때 다시 확인합니다.
      if (hasPlaces && isActive) await clearShareResult(requestId);
    };

    const applySharedState = (state: ReturnType<typeof getSharedSaveState>) => {
      if (!state) {
        // 완료되어 소비했거나 새 공유 URL을 아직 찾지 못한 경우
        // 이전 요청의 진단 정보를 현재 요청처럼 남겨두지 않습니다.
        setProcessingReelId(null);
        setProcessingReel(null);
        return;
      }

      const hasRealReelId = !state.reel.id.startsWith('share-');
      const isShareInProgress =
        state.status === 'PENDING' || state.status === 'PROCESSING';
      // 공유 시트에서 보낸 링크는 이 화면에서 시작한 동작이 아니라 포커스는 그대로 두고 읽어만 줍니다.
      const announceShareProcessing = () => {
        if (state.source !== 'instagram_share') return;
        const key = state.shareResultId ?? state.url;
        if (announcedProcessingKeysRef.current.has(key)) return;
        announcedProcessingKeysRef.current.add(key);
        // 공유 시트에서 앱으로 막 돌아온 때라 VoiceOver가 화면을 읽는 중이에요. 바로 안내하면 버려지므로
        // 잠시 기다렸다가 읽던 내용 뒤에 이어 읽게 합니다.
        const timer = setTimeout(() => {
          shareAnnounceTimersRef.current.delete(timer);
          announce(SHARE_PROCESSING_MESSAGE, {queue: true});
        }, SHARE_PROCESSING_ANNOUNCE_DELAY_MS);
        shareAnnounceTimersRef.current.add(timer);
      };
      if (isShareInProgress && !hasRealReelId) {
        // Share Extension이 현재 requestId/URL로 API 응답을 기다리는 실제 상태입니다.
        // reelId가 오기 전에는 상태 API를 호출하지 않고 응답 대기 카드만 표시합니다.
        setProcessingReelId(null);
        setProcessingReel(state.reel);
        announceShareProcessing();
        return;
      }

      const verificationKey = `${state.reel.id}:${state.reel.created_at}`;
      if (
        state.source === 'instagram_share' &&
        (state.status === 'PENDING' || state.status === 'PROCESSING') &&
        !verifiedKeys.has(verificationKey)
      ) {
        setProcessingReelId(null);
        setProcessingReel(null);
        if (!verificationInFlight.has(verificationKey)) {
          verifySharedReelBeforeShowing(state, verificationKey).catch(
            () => undefined,
          );
        }
        return;
      }

      setProcessingReelId(
        (state.status === 'PROCESSING' || state.status === 'PENDING') &&
          hasRealReelId
          ? state.reel.id
          : null,
      );
      setProcessingReel(state.reel);
      if (isShareInProgress && hasRealReelId) {
        watchedReelIdsRef.current.add(state.reel.id);
        announceShareProcessing();
      }
      if (state.status === 'COMPLETED') {
        if (state.source === 'instagram_share') {
          refreshAfterExternalShare(state.shareResultId).catch(() => undefined);
          setSharedSaveState(null);
        }
        // URL 입력으로 접수한 항목은 히스토리 목록에 나타날 때까지 유지합니다.
        // 즉시 완료 응답에서 상태를 지우면 목록 반영 전 잠시 카드가 사라집니다.
      }
    };

    applySharedState(getSharedSaveState());
    const unsubscribe = subscribeSharedSaveState(applySharedState);
    return () => {
      isActive = false;
      unsubscribe();
    };
  }, [isGuest]);

  // 진행 카드와 공유 상태만 바꾸고, 입력창을 닫거나 오류를 보여 주는 일은 LinkDialogSection이 결과를 보고 합니다.
  const saveLink = async (value: string): Promise<SaveLinkResult> => {
    const normalizedUrl =
      normalizeInstagramContentUrl(value) ?? value.trim();
    saveRequestIdRef.current = uuidv4();
    const clientRequestId = saveRequestIdRef.current;
    const initialReel: ReelProcessingStatus = {
      id: `manual-${Date.now()}`,
      processing_status: 'PROCESSING',
      failure_reason: null,
      instagram_thumbnail_url: null,
      created_at: new Date().toISOString(),
    };

    // 새 링크 요청은 이전 릴스의 카드/폴링 상태를 이어받지 않습니다.
    setProcessingReelId(null);
    setProcessingReel(initialReel);
    setSharedSaveState({
      url: normalizedUrl,
      status: 'PROCESSING',
      source: 'url_input',
      reel: initialReel,
    });
    try {
      const response = await saveContent(
        value,
        'url_input',
        clientRequestId,
      );
      const nextReel: ReelProcessingStatus = {
        id: response.reelId,
        processing_status: response.status,
        failure_reason: response.failureReason ?? null,
        instagram_thumbnail_url: null,
        created_at: new Date().toISOString(),
      };
      setSharedSaveState({
        url: normalizedUrl,
        status: response.status,
        source: 'url_input',
        reused: response.reused,
        reel: nextReel,
      });
      trackActionFinished(posthog, 'link_save_request', 'success', {
        source: 'url_input',
        status: response.status,
        reused: response.reused ?? false,
      });
      handleSaveResponse(response, normalizedUrl, 'url_input');
      const {status} = response;
      const isFinished = status === 'COMPLETED' || status === 'FAILED';
      if (!isFinished) watchedReelIdsRef.current.add(response.reelId);
      // 입력창이 닫힌 뒤 포커스가 갈 곳이 없으므로 방금 추가한 공유로 옮깁니다.
      // 썸네일 label이 진행 상태를 읽어 주므로 따로 안내하지 않습니다.
      if (isFinished) announcedResultIdsRef.current.add(response.reelId);
      return {status: 'saved', focusReelId: response.reelId};
      // v2 대기함 흐름 복원 시:
      // if (response.saveMode === 'REVIEW_QUEUE') onOpenInbox?.();
    } catch (submitError) {
      const normalizedError = normalizeReelError(submitError);
      trackActionFinished(posthog, 'link_save_request', 'failure', {
        source: 'url_input',
        failure_type: normalizedError.errorCode,
      });
      const failedReel: ReelProcessingStatus = {
        id: `manual-failed-${Date.now()}`,
        processing_status: 'FAILED',
        failure_reason: normalizedError.errorCode,
        instagram_thumbnail_url: null,
        created_at: new Date().toISOString(),
      };
      setProcessingReel(failedReel);
      setSharedSaveState({
        url: normalizedUrl,
        status: 'FAILED',
        source: 'url_input',
        reel: failedReel,
      });
      return {
        status: 'failed',
        message: normalizedError.message,
        requiresLogin: normalizedError.errorCode === 'AUTH401_001',
      };
    }
  };

  const handleSaveResponse = (
    response: Awaited<ReturnType<typeof saveContent>>,
    url: string,
    source: SaveSource,
  ) => {
    if (response.status === 'COMPLETED') {
      setProcessingReelId(null);
      setProcessingReel({
        id: response.reelId,
        processing_status: 'COMPLETED',
        failure_reason: null,
        instagram_thumbnail_url: null,
        created_at: new Date().toISOString(),
      });
      // 이미 완료된 공유는 폴링을 기다리지 않고 바로 받습니다. 추출이 끝나 완료된 공유는 store가 폴러를 보고 받습니다.
      if (source === 'url_input') refreshCompletedShare().catch(() => undefined);
      return;
    }

    // REEL-01의 200 FAILED 결과는 reused 값과 관계없이 재시도 UI를 표시합니다.
    setProcessingReelId(response.reelId);
    setProcessingReel({
      id: response.reelId,
      processing_status: response.status,
      failure_reason: response.failureReason ?? null,
      instagram_thumbnail_url: null,
      created_at: new Date().toISOString(),
    });
  };

  useEffect(() => {
    if (!processingReelId) {
      reelPollStartedAtRef.current = null;
      reelPollFailureCountRef.current = 0;
      return;
    }

    if (processingReel?.processing_status === 'FAILED') {
      reelPollStartedAtRef.current = null;
      reelPollFailureCountRef.current = 0;
      return;
    }

    let isActive = true;
    const persistedStartedAt = Date.parse(processingReel?.created_at ?? '');
    reelPollStartedAtRef.current ??= Number.isFinite(persistedStartedAt)
      ? Math.min(persistedStartedAt, Date.now())
      : Date.now();
    const poll = async (recentReels: Promise<HistoryReel[]>) => {
      if (!isActive) return;
      if (
        Date.now() - (reelPollStartedAtRef.current ?? Date.now()) >=
        REEL_POLL_TIMEOUT_MS
      ) {
        if (isActive) {
          setProcessingReelId(null);
        }
        return;
      }
      try {
        let nextStatus: ReelProcessingStatus | null;
        try {
          // 서버에 단건 상태 조회 API가 없어 공유 목록 첫 페이지에서 찾습니다.
          const reel = (await recentReels).find(
            item => item.id === processingReelId,
          );
          nextStatus = reel
            ? {
                id: reel.id,
                processing_status: reel.processing_status,
                failure_reason: reel.failure_reason,
                instagram_thumbnail_url: reel.instagram_thumbnail_url,
                created_at: reel.created_at,
              }
            : null;
        } catch (statusError) {
          throw normalizeReelError(statusError);
        }

        if (isActive && !nextStatus) {
          if (__DEV__) {
            console.warn('[InstagramShare][status-response]', {
              reelId: processingReelId,
              result: null,
            });
          }
          reelPollFailureCountRef.current += 1;
          if (reelPollFailureCountRef.current >= REEL_POLL_FAILURE_LIMIT) {
            setProcessingReelId(null);
          }
          return;
        }

        if (isActive && nextStatus) {
          reelPollFailureCountRef.current = 0;
          setProcessingReel(nextStatus);
          if (__DEV__) {
            console.info('[InstagramShare][status-response]', {
              reelId: nextStatus.id,
              status: nextStatus.processing_status,
              failureReason: nextStatus.failure_reason,
            });
          }
          const sharedState = getSharedSaveState();
          if (sharedState?.reel.id === nextStatus.id) {
            setSharedSaveState({
              ...sharedState,
              status: nextStatus.processing_status,
              reel: nextStatus,
            });
          }
          if (
            nextStatus.processing_status === 'COMPLETED' ||
            nextStatus.processing_status === 'FAILED'
          ) {
            announceExtractionResult(
              nextStatus.id,
              nextStatus.processing_status,
            ).catch(() => undefined);
          }
          if (nextStatus.processing_status === 'COMPLETED') {
            setProcessingReelId(null);
          }
        }
      } catch (pollError) {
        if (isActive) {
          reelPollFailureCountRef.current += 1;
          const normalizedError = normalizeReelError(pollError);
          if (__DEV__) {
            console.warn('[InstagramShare][status-error]', {
              reelId: processingReelId,
              errorCode: normalizedError.errorCode ?? null,
              message: normalizedError.message,
              attempt: reelPollFailureCountRef.current,
            });
          }
          if (normalizedError.errorCode === 'AUTH401_001') {
            setProcessingReelId(null);
            onRequireLogin?.();
          } else if (normalizedError.errorCode === 'AUTH403_001') {
            setProcessingReelId(null);
          } else if (
            !normalizedError.retryable ||
            reelPollFailureCountRef.current >= REEL_POLL_FAILURE_LIMIT
          ) {
            setProcessingReelId(null);
          }
        }
      }
    };

    // 히스토리 화면·배지와 같은 앱 공용 목록 폴러를 3초 주기로 구독합니다.
    const subscription = subscribeRecentShares({
      intervalMs: REEL_POLL_INTERVAL_MS,
      onResult: ({ reels }) => {
        poll(Promise.resolve(reels)).catch(() => undefined);
      },
      onError: pollError => {
        poll(Promise.reject(pollError)).catch(() => undefined);
      },
    });
    return () => {
      isActive = false;
      subscription.unsubscribe();
    };
  }, [
    announceExtractionResult,
    onRequireLogin,
    processingReel?.created_at,
    processingReel?.id,
    processingReel?.processing_status,
    processingReelId,
  ]);

  const processingStatus = processingReel?.processing_status;
  useEffect(() => {
    if (
      !processingReelId ||
      (processingStatus !== 'PENDING' && processingStatus !== 'PROCESSING') ||
      remindedProcessingIdsRef.current.has(processingReelId)
    ) {
      return;
    }
    // 진행 중에는 반복해 읽지 않고, 오래 걸릴 때만 한 번 알립니다. 끝나면 정리되어 읽지 않아요.
    const startedAt = reelPollStartedAtRef.current ?? Date.now();
    const timeoutId = setTimeout(() => {
      remindedProcessingIdsRef.current.add(processingReelId);
      announce(SHARE_STILL_PROCESSING_MESSAGE, {queue: true});
    }, Math.max(0, SHARE_STILL_PROCESSING_ANNOUNCE_MS - (Date.now() - startedAt)));
    return () => clearTimeout(timeoutId);
  }, [processingReelId, processingStatus]);

  useEffect(() => {
    if (isGuest) {
      setSharedReels([]);
      return;
    }
    const subscription = subscribeRecentShares({
      intervalMs: RECENT_SHARES_INTERVAL_MS,
      onResult: ({ reels }) => {
        setSharedReels(current => (isSameHistoryReels(current, reels) ? current : reels));
        reels.forEach(reel => {
          if (
            watchedReelIdsRef.current.has(reel.id) &&
            (reel.processing_status === 'COMPLETED' || reel.processing_status === 'FAILED')
          ) {
            watchedReelIdsRef.current.delete(reel.id);
            announceExtractionResult(reel.id, reel.processing_status).catch(() => undefined);
          }
        });
      },
    });
    return () => subscription.unsubscribe();
  }, [announceExtractionResult, isGuest]);

  // 방금 저장한 릴스는 서버 목록에 잡히기 전에도 "최근 공유" 줄에 보여 줍니다.
  // 서버가 접수한 실패 항목은 보여 주되, 요청 자체가 실패한 임시 카드는 숨깁니다.
  // 공유 확장의 실패 결과는 기기에 남아 앱을 켤 때 복원되므로 서버 목록에 있을 때만 보여 줍니다.
  const recentRowReels = useMemo(() => {
    if (
      !processingReel ||
      (processingReel.processing_status === 'FAILED' &&
        (processingReel.id.startsWith('manual-failed-') ||
          getSharedSaveState()?.source !== 'url_input')) ||
      sharedReels.some(reel => reel.id === processingReel.id)
    ) {
      return sharedReels;
    }
    const pendingReel: HistoryReel = {
      id: processingReel.id,
      instagram_url: null,
      instagram_title: null,
      instagram_description: null,
      instagram_author_username: null,
      instagram_thumbnail_url: processingReel.instagram_thumbnail_url,
      processing_status: processingReel.processing_status,
      failure_reason: null,
      save_mode: null,
      created_at: processingReel.created_at,
    };
    return [pendingReel, ...sharedReels];
  }, [processingReel, sharedReels]);

  // 편집 모드에 들어가고 나올 때 스크린 리더로 알려 줍니다. 화면 모양만 바뀌어서 알 수 없었어요.
  const wasEditingRef = useRef(isEditing);
  useEffect(() => {
    if (wasEditingRef.current === isEditing) return;
    wasEditingRef.current = isEditing;
    if (!isEditing) {
      announce('편집을 마쳤어요');
      return;
    }
    announce(EDIT_EVENTS[libraryView].announceStart);
  }, [isEditing, libraryView]);

  const handlePressEdit = useCallback(() => {
    const next = !isEditing;
    const events = EDIT_EVENTS[libraryView];
    analytics.button(next ? events.start : events.cancel);
    setIsEditing(next);
    setSelectedIds(new Set());
    onEditModeChange?.(next);
  }, [analytics, isEditing, libraryView, onEditModeChange]);

  const handleChangeLibraryView = useCallback(
    (next: SavedLibraryView) => {
      if (next === libraryView) {
        return;
      }
      analytics.selection('library_view', next);
      if (isEditing) {
        setIsEditing(false);
        setSelectedIds(new Set());
        onEditModeChange?.(false);
      }
      setLibraryView(next);
    },
    [analytics, isEditing, libraryView, onEditModeChange],
  );

  // 장소·게시물을 길게 누르면 편집을 시작합니다.
  const enterEditMode = useCallback(() => {
    analytics.button(EDIT_EVENTS[libraryView].longPress);
    setIsEditing(true);
    setSelectedIds(new Set());
    onEditModeChange?.(true);
  }, [analytics, libraryView, onEditModeChange]);

  const toggleSelection = useCallback(
    (id: string) => {
      analytics.button(EDIT_EVENTS[libraryView].toggle);
      setSelectedIds(current => {
        const next = new Set(current);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
    },
    [analytics, libraryView],
  );

  const handleDeleteSelectedPosts = useCallback(async () => {
    if (isDeleting || selectedIds.size === 0) return;
    const count = selectedIds.size;
    // 검색 결과에서 고른 게시물은 보관함에서 아직 받지 않은 페이지에 있을 수 있어 둘 다 봅니다.
    const loadedPosts = [...postReels, ...librarySearch.reels];
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteSavedPostsInStore(
        [...selectedIds].map(
          id => loadedPosts.find(reel => reel.id === id) ?? { id, instagram_url: null },
        ),
      );
      trackActionFinished(posthog, 'saved_posts_delete', 'success', { count });
      librarySearch.removeReels(selectedIds);
      setSelectedIds(new Set());
      setIsEditing(false);
      onEditModeChange?.(false);
    } catch (nextError) {
      trackActionFinished(posthog, 'saved_posts_delete', 'failure', {
        count,
        failure_type: (nextError as SavedPlacesApiError).errorCode ?? 'unknown',
      });
      setDeleteError(nextError as SavedPlacesApiError);
    } finally {
      setIsDeleting(false);
    }
  }, [
    isDeleting,
    librarySearch,
    onEditModeChange,
    postReels,
    posthog,
    selectedIds,
  ]);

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
          handleDeleteSelectedPosts().catch(() => undefined);
        }},
      ],
    );
  }, [analytics, handleDeleteSelectedPosts, isDeleting, selectedIds.size]);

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

  const handleDeleteSelectedPlaces = useCallback(async () => {
    // 게시물 탭에서 불리면(게시물 삭제 오류의 재시도) 아무것도 하지 않습니다. 장소와 게시물이 선택 상태(`selectedIds`)를 같이 써서, 그대로 두면 게시물 ID로 장소를 지우게 됩니다.
    // 장소 선택이 늘 비어 있어 아무 일도 없던 지금 동작과 같습니다.
    if (libraryView !== 'places' || isDeleting || selectedIds.size === 0) {
      return;
    }

    const deleteCount = selectedIds.size;
    if (isGuest) {
      librarySearch.removePlaces(place => selectedIds.has(place.id));
      onDeleteGuestPlaces?.([...selectedIds]);
      setSelectedIds(new Set());
      setIsEditing(false);
      onEditModeChange?.(false);
      return;
    }

    const savedPlaceIds = places.flatMap(place =>
      selectedIds.has(place.id) && place.savedPlaceId
        ? [place.savedPlaceId]
        : [],
    );
    if (savedPlaceIds.length !== selectedIds.size) {
      setDeleteError({
        status: 400,
        errorCode: 'COMMON400_001',
        message: '요청 내용을 확인해주세요.',
        retryable: false,
      });
      return;
    }

    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteSavedPlacesInStore(savedPlaceIds);
      trackActionFinished(posthog, 'saved_places_delete', 'success', {
        count: deleteCount,
      });
      const deletedIds = new Set(savedPlaceIds);
      librarySearch.removePlaces(place =>
        deletedIds.has(place.savedPlaceId ?? ''),
      );
      setSelectedIds(new Set());
      setIsEditing(false);
      onEditModeChange?.(false);
    } catch (nextError) {
      const apiError = nextError as SavedPlacesApiError;
      trackActionFinished(posthog, 'saved_places_delete', 'failure', {
        count: deleteCount,
        failure_type: apiError.errorCode,
      });
      setDeleteError(apiError);
      if (
        apiError.errorCode === 'AUTH401_001' ||
        apiError.errorCode === 'AUTH401_002'
      ) {
        onAuthenticationRequired?.();
      }
    } finally {
      setIsDeleting(false);
    }
  }, [
    isDeleting,
    isGuest,
    libraryView,
    librarySearch,
    onAuthenticationRequired,
    onDeleteGuestPlaces,
    onEditModeChange,
    places,
    posthog,
    selectedIds,
  ]);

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
            handleDeleteSelectedPlaces().catch(() => undefined);
          },
        },
      ],
    );
  }, [analytics, handleDeleteSelectedPlaces, isDeleting, selectedIds.size]);

  const saveRecentSearch = useCallback((value: string) => {
    const normalizedValue = value.trim();
    if (!normalizedValue) {
      return;
    }

    setRecentSearches(current => {
      const nextSearches = current.filter(item => item !== normalizedValue);
      return [normalizedValue, ...nextSearches].slice(0, MAX_RECENT_SEARCHES);
    });
  }, []);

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
    else if (isEditing) handlePressEdit();
    else if (isSearching) clearSearch();
  }, [
    clearSearch,
    closeSearchPanel,
    handlePressEdit,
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
        onPressEdit={isEditing || hasEditableItems ? handlePressEdit : undefined}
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
                  handleDeleteSelectedPlaces();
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
            onLongPressItem={enterEditMode}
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
          onCancel={handlePressEdit}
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
