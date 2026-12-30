import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { HistoryReel } from '../../../entities/content/types';
import {
  getSavedPlacesState,
  getSavedPostsState,
  loadMoreSavedPosts,
  refreshSavedPlaces,
  refreshSavedPosts,
  retrySavedPosts,
  useSavedPlaces,
  useSavedPosts,
} from '../../../entities/info/savedLibraryStore';
import type { SavedPlacesApiError } from '../../../entities/info/types';
import { toSavedPlaceDisplayPlace } from '../../../entities/place/api';
import type { Place } from '../../../entities/place/types';
import {
  markStartupFullDisplay,
  markStartupPostsDisplay,
} from '../../../lib/performance/startupTrace';

const EMPTY_PLACES: Place[] = [];
const EMPTY_POSTS: HistoryReel[] = [];

type UseSavedBoxItemsOptions = {
  isGuest: boolean;
  /** 보관함이 가려지지 않고 보이는지입니다. */
  isScreenActive: boolean;
  /** 로그인이 만료돼 저장 장소를 받지 못하면 부릅니다. */
  onAuthenticationRequired: () => void;
};

/** 보관함에 보여 줄 저장 장소와 게시물을 store에서 읽고, 보관함이 보일 때 서버에서 받습니다. */
export function useSavedBoxItems({
  isGuest,
  isScreenActive,
  onAuthenticationRequired,
}: UseSavedBoxItemsOptions) {
  const savedPlaces = useSavedPlaces();
  const savedPosts = useSavedPosts();
  // 저장 장소를 받지 못한 것을 알릴지. 보관함을 보는 동안 실패한 것만 알립니다.
  // store의 오류에는 가려진 사이나 돌아와서 다시 받다 실패한 것도 남아서, 그대로 띄우면 돌아왔을 때 화면이 밀립니다.
  const [showsLoadError, setShowsLoadError] = useState(false);
  const hasRequestedPostsRef = useRef(false);
  const isScreenActiveRef = useRef(isScreenActive);
  isScreenActiveRef.current = isScreenActive;

  const storedPlaces = useMemo(
    () => (savedPlaces.items ?? []).map(toSavedPlaceDisplayPlace),
    [savedPlaces.items],
  );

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

  /** 저장 장소를 다시 받습니다. 받았으면 true를 돌려줍니다. */
  const loadPlaces = useCallback(async () => {
    try {
      await refreshSavedPlaces();
      // 목록이 그려진 다음 프레임을 TTFD로 봅니다. 앱 시작 직후 첫 로드에서만 기록됩니다.
      requestAnimationFrame(() => markStartupFullDisplay(true));
      return true;
    } catch (loadError) {
      markStartupFullDisplay(false);
      if ((loadError as SavedPlacesApiError).errorCode === 'AUTH401_001') {
        onAuthenticationRequired();
      }
      return false;
    }
  }, [onAuthenticationRequired]);

  // 저장 장소는 보관함이 보일 때마다 다시 받습니다. 받아 둔 장소를 그대로 보여 주고, 실패해도 배너를 띄우지 않습니다.
  useEffect(() => {
    if (!isScreenActive || isGuest) return undefined;
    loadPlaces().then(isLoaded => {
      if (isLoaded && isScreenActiveRef.current) setShowsLoadError(true);
    });
    return () => setShowsLoadError(false);
  }, [isGuest, isScreenActive, loadPlaces]);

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

  /** 사용자가 저장 장소를 직접 다시 받습니다(당겨서 새로고침, 다시 시도). 실패하면 배너로 알립니다. */
  const reloadPlaces = async () => {
    await loadPlaces();
    if (isScreenActiveRef.current) setShowsLoadError(true);
  };

  /** 저장 장소와 게시물을 모두 다시 받습니다. 비회원은 서버 보관함이 없어 받지 않습니다. */
  const refresh = async () => {
    if (isGuest) return;
    await Promise.all([
      reloadPlaces(),
      // 게시물을 받지 못한 것은 그리드 아래 문구가 알립니다.
      refreshSavedPosts().catch(() => undefined),
    ]);
  };

  return {
    refresh,
    places: {
      // 비회원은 서버 보관함이 없어 늘 비어 있습니다.
      items: isGuest ? EMPTY_PLACES : storedPlaces,
      /** 한 번이라도 받았는지(기기 캐시 포함)입니다. */
      hasLoaded: !isGuest && savedPlaces.items !== null,
      // 첫 요청을 보내기 전에도 불러오는 중으로 봅니다. 받아 둔 장소가 있으면 다시 받는 동안에도 false입니다.
      isLoading:
        !isGuest &&
        savedPlaces.items === null &&
        (savedPlaces.isLoading || savedPlaces.error === null),
      /** 한 번도 받지 못했으면 `showsLoadError`와 상관없이 알려, 오류 화면을 보여 줍니다. */
      error:
        !isGuest && (showsLoadError || savedPlaces.items === null)
          ? (savedPlaces.error as SavedPlacesApiError | null)
          : null,
      retry: reloadPlaces,
    },
    posts: {
      items: savedPosts.items ?? EMPTY_POSTS,
      // 첫 요청을 보내기 전에도 불러오는 중으로 봅니다. 비회원은 받을 게시물이 없습니다.
      isLoading:
        savedPosts.isLoading ||
        savedPosts.isLoadingMore ||
        (!isGuest && savedPosts.items === null && savedPosts.error === null),
      error:
        savedPosts.error === null
          ? null
          : (savedPosts.error as { message?: string }).message ?? '게시물을 불러오지 못했어요.',
      retry: retrySavedPosts,
      loadMore: loadMoreSavedPosts,
    },
  };
}
