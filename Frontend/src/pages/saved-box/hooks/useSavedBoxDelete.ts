import { useState } from 'react';
import { usePostHog } from 'posthog-react-native';

import {
  trackActionFinished,
  useScreenAnalytics,
} from '../../../analytics/uiEvents';
import {
  deleteSavedPlacesInStore,
  deleteSavedPostsInStore,
  getSavedPlacesState,
  getSavedPostsState,
} from '../../../entities/info/savedLibraryStore';
import type { SavedPlacesApiError } from '../../../entities/info/types';
import { showAlert } from '../../../lib/app-alert';
import type { SavedLibraryView } from '../components/SavedPlacesViewToggle';
import type { useSavedLibrarySearch } from './useSavedLibrarySearch';

// 탭별 삭제 확인 창의 문구입니다.
const DELETE_TEXTS = {
  places: {
    title: '선택한 장소의 북마크를 해제할까요?',
    message: (count: number) =>
      `선택한 ${count}곳이 장소 보관함과 지도에서 사라져요. 해당 게시물에서 다시 북마크할 수 있어요.`,
    confirm: { text: '북마크 해제' },
  },
  posts: {
    title: '선택한 게시물을 삭제할까요?',
    message: (count: number) =>
      `선택한 ${count}개의 게시물이 보관함에서 삭제됩니다. 이 게시물에만 담긴 장소는 장소 보관함과 지도에서 사라져요.`,
    confirm: { text: '삭제', style: 'destructive' },
  },
} as const;
// 탭별로 보내는 분석 이벤트 이름입니다.
const DELETE_EVENTS = {
  places: {
    open: 'delete_selected',
    modal: 'delete_confirm',
    cancel: 'delete_confirm_cancel',
    ok: 'delete_confirm_ok',
    finished: 'saved_places_delete',
  },
  posts: {
    open: 'post_delete_selected',
    modal: 'post_delete_confirm',
    cancel: 'post_delete_confirm_cancel',
    ok: 'post_delete_confirm_ok',
    finished: 'saved_posts_delete',
  },
} as const;

type UseSavedBoxDeleteOptions = {
  /** 지금 탭입니다. 고른 것이 장소인지 게시물인지 정합니다. */
  libraryView: SavedLibraryView;
  selectedIds: Set<string>;
  /** 지운 항목을 검색 결과에서도 뺍니다. 검색 결과에서 고른 게시물의 주소도 여기서 찾습니다. */
  librarySearch: Pick<ReturnType<typeof useSavedLibrarySearch>, 'places' | 'posts'>;
  /** 다 지웠을 때 부릅니다. */
  onDeleted: () => void;
  /** 로그인이 만료돼 장소를 지우지 못하면 부릅니다. */
  onAuthenticationRequired: () => void;
};

/** 지우지 못한 항목과 오류입니다. 그 뒤 탭이나 선택을 바꿔도 "재시도"는 확인을 받은 이 항목만 다시 지웁니다. */
type DeleteFailure = {
  view: SavedLibraryView;
  ids: Set<string>;
  error: SavedPlacesApiError;
};

/** 고른 장소나 게시물을 확인을 받고 지웁니다. */
export function useSavedBoxDelete({
  libraryView,
  selectedIds,
  librarySearch,
  onDeleted,
  onAuthenticationRequired,
}: UseSavedBoxDeleteOptions) {
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('saved');
  const [isDeleting, setIsDeleting] = useState(false);
  const [failure, setFailure] = useState<DeleteFailure | null>(null);

  const deletePlaces = async (savedPlaceIds: string[]) => {
    await deleteSavedPlacesInStore(savedPlaceIds);
    librarySearch.places.remove(place => savedPlaceIds.includes(place.savedPlaceId ?? ''));
  };

  const deletePosts = async (ids: Set<string>) => {
    // 검색 결과에서 고른 게시물은 보관함에서 아직 받지 않은 페이지에 있을 수 있어 둘 다 봅니다.
    const loadedPosts = [...(getSavedPostsState().items ?? []), ...librarySearch.posts.items];
    await deleteSavedPostsInStore(
      [...ids].map(
        id => loadedPosts.find(reel => reel.id === id) ?? { id, instagram_url: null },
      ),
    );
    librarySearch.posts.remove(ids);
  };

  const deleteItems = async (view: SavedLibraryView, ids: Set<string>) => {
    if (isDeleting) return;
    const savedPlaceIds = (getSavedPlacesState().items ?? [])
      .filter(item => ids.has(item.place.id))
      .map(item => item.id);
    // 고른 뒤 다시 받은 저장 장소에 그 장소가 없으면 지우지 않고 알립니다.
    if (view === 'places' && savedPlaceIds.length !== ids.size) {
      setFailure({
        view,
        ids,
        error: {
          status: 400,
          errorCode: 'COMMON400_001',
          message: '요청 내용을 확인해주세요.',
          retryable: false,
        },
      });
      return;
    }

    const event = DELETE_EVENTS[view].finished;
    const count = ids.size;
    setIsDeleting(true);
    setFailure(null);
    try {
      if (view === 'places') await deletePlaces(savedPlaceIds);
      else await deletePosts(ids);
      trackActionFinished(posthog, event, 'success', { count });
      onDeleted();
    } catch (nextError) {
      const error = nextError as SavedPlacesApiError;
      trackActionFinished(posthog, event, 'failure', {
        count,
        failure_type: error.errorCode ?? 'unknown',
      });
      setFailure({ view, ids, error });
      if (
        view === 'places' &&
        (error.errorCode === 'AUTH401_001' || error.errorCode === 'AUTH401_002')
      ) {
        onAuthenticationRequired();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  /** 고른 항목을 지울지 묻고, 확인을 누르면 지웁니다. */
  const confirmDelete = () => {
    if (isDeleting || selectedIds.size === 0) return;
    const count = selectedIds.size;
    const events = DELETE_EVENTS[libraryView];
    const { title, message, confirm } = DELETE_TEXTS[libraryView];
    analytics.button(events.open, { count });
    analytics.modal(events.modal, { count });
    showAlert(title, message(count), [
      {
        text: '취소',
        style: 'cancel',
        onPress: () => analytics.button(events.cancel, { count }),
      },
      {
        ...confirm,
        onPress: () => {
          analytics.button(events.ok, { count });
          deleteItems(libraryView, selectedIds);
        },
      },
    ]);
  };

  /** 지우지 못한 항목을 다시 지웁니다. */
  const retryDelete = () => {
    analytics.button('retry_delete');
    if (failure) deleteItems(failure.view, failure.ids);
  };

  return {
    isDeleting,
    deleteError: failure?.error ?? null,
    confirmDelete,
    retryDelete,
  };
}
