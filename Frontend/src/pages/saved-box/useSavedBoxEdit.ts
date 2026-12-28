import { useCallback, useEffect, useRef, useState } from 'react';
import { usePostHog } from 'posthog-react-native';

import {
  trackActionFinished,
  useScreenAnalytics,
} from '../../analytics/uiEvents';
import type { HistoryReel } from '../../entities/content/types';
import {
  deleteSavedPlacesInStore,
  deleteSavedPostsInStore,
} from '../../entities/info/savedLibraryStore';
import type { SavedPlacesApiError } from '../../entities/info/types';
import type { Place } from '../../entities/place/types';
import { announce } from '../../lib/accessibility';
import type { SavedLibraryView } from './components/SavedPlacesViewToggle';
import type { useSavedLibrarySearch } from './useSavedLibrarySearch';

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

type UseSavedBoxEditOptions = {
  /** 지금 탭입니다. 탭을 바꾸면 편집을 끝내므로, 편집하는 것은 늘 지금 탭의 항목입니다. */
  libraryView: SavedLibraryView;
  isGuest: boolean;
  /** 보관함에 있는 장소입니다. 고른 장소의 저장 장소 ID를 여기서 찾습니다. */
  places: Place[];
  /** 보관함에서 받아 둔 게시물입니다. 고른 게시물의 주소를 여기와 검색 결과에서 찾습니다. */
  posts: HistoryReel[];
  /** 지운 항목을 검색 결과에서도 뺍니다. */
  librarySearch: Pick<
    ReturnType<typeof useSavedLibrarySearch>,
    'reels' | 'removePlaces' | 'removeReels'
  >;
  /** 편집을 시작하거나 끝낼 때 부릅니다. */
  onEditModeChange?: (isEditing: boolean) => void;
  /** 로그인이 만료돼 장소를 지우지 못하면 부릅니다. */
  onAuthenticationRequired?: () => void;
  /** 비회원의 장소는 서버 대신 이 함수로 지웁니다. */
  onDeleteGuestPlaces?: (placeIds: string[]) => void;
};

/** 보관함 편집을 시작하고 끝내고, 고른 장소나 게시물을 지웁니다. */
export function useSavedBoxEdit({
  libraryView,
  isGuest,
  places,
  posts,
  librarySearch,
  onEditModeChange,
  onAuthenticationRequired,
  onDeleteGuestPlaces,
}: UseSavedBoxEditOptions) {
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('saved');
  const [isEditing, setIsEditing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<SavedPlacesApiError | null>(
    null,
  );

  useEffect(() => {
    return () => onEditModeChange?.(false);
  }, [onEditModeChange]);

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

  /** 편집을 시작하거나 끝냅니다. 어느 쪽이든 고른 항목을 비웁니다. */
  const changeEditing = useCallback(
    (next: boolean) => {
      setIsEditing(next);
      setSelectedIds(new Set());
      onEditModeChange?.(next);
    },
    [onEditModeChange],
  );

  /** 편집 버튼과 취소 버튼을 눌렀을 때 부릅니다. */
  const toggleEditing = useCallback(() => {
    const next = !isEditing;
    const events = EDIT_EVENTS[libraryView];
    analytics.button(next ? events.start : events.cancel);
    changeEditing(next);
  }, [analytics, changeEditing, isEditing, libraryView]);

  /** 장소나 게시물을 길게 눌렀을 때 부릅니다. */
  const startEditingByLongPress = useCallback(() => {
    analytics.button(EDIT_EVENTS[libraryView].longPress);
    changeEditing(true);
  }, [analytics, changeEditing, libraryView]);

  /** 버튼을 누르지 않고 편집을 끝냅니다(탭을 바꿀 때). */
  const finishEditing = useCallback(() => changeEditing(false), [changeEditing]);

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

  const deleteSelectedPosts = useCallback(async () => {
    if (isDeleting || selectedIds.size === 0) return;
    const count = selectedIds.size;
    // 검색 결과에서 고른 게시물은 보관함에서 아직 받지 않은 페이지에 있을 수 있어 둘 다 봅니다.
    const loadedPosts = [...posts, ...librarySearch.reels];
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
      changeEditing(false);
    } catch (nextError) {
      trackActionFinished(posthog, 'saved_posts_delete', 'failure', {
        count,
        failure_type: (nextError as SavedPlacesApiError).errorCode ?? 'unknown',
      });
      setDeleteError(nextError as SavedPlacesApiError);
    } finally {
      setIsDeleting(false);
    }
  }, [changeEditing, isDeleting, librarySearch, posthog, posts, selectedIds]);

  const deleteSelectedPlaces = useCallback(async () => {
    // 게시물 탭에서 불리면(게시물 삭제 오류의 재시도) 아무것도 하지 않습니다. 장소와 게시물이 선택 상태(`selectedIds`)를 같이 써서, 그대로 두면 게시물 ID로 장소를 지우게 됩니다.
    if (libraryView !== 'places' || isDeleting || selectedIds.size === 0) {
      return;
    }

    const deleteCount = selectedIds.size;
    if (isGuest) {
      librarySearch.removePlaces(place => selectedIds.has(place.id));
      onDeleteGuestPlaces?.([...selectedIds]);
      changeEditing(false);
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
      changeEditing(false);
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
    changeEditing,
    isDeleting,
    isGuest,
    libraryView,
    librarySearch,
    onAuthenticationRequired,
    onDeleteGuestPlaces,
    places,
    posthog,
    selectedIds,
  ]);

  return {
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
  };
}
