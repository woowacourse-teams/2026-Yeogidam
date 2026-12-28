import {useSyncExternalStore} from 'react';

import {getSession, isMemberChanged, onSessionChange} from '../../lib/auth/session';
import {syncSavedPlaceFolderIds} from '../../lib/usePlaceFolders';
import {
  subscribeRecentShares,
  type RecentSharesSnapshot,
  type RecentSharesSubscription,
} from '../content/recent-shares-poller';
import {getSavedMedia} from '../content/saved-media-api';
import type {HistoryCursor, HistoryReel} from '../content/types';
import {deleteSavedPlaces, getSavedPlaces} from './api';
import {saveCachedSavedPlaces, saveCachedSavedPostsFirstPage} from './savedLibraryCache';
import {takePrefetchedSavedPlaces} from './savedPlacesPrefetch';
import type {SavedPlaceListItem} from './types';

/**
 * 보관함 = 사용자가 저장한 장소와 게시물 전체. 보관함 화면만이 아니라 지도·폴더·공유 상세도 읽는다.
 * 화면마다 따로 불러오던 목록을 여기 한 곳에 두고, 바뀌었을 때만 읽는 화면에 알린다.
 *
 * - 다시 받기: 화면이 부른다(보일 때, 새로고침, 상세에서 나올 때). 동시에 부르면 요청은 한 번만 간다.
 * - 새로 완료된 공유: 읽는 화면이 있으면 폴러를 구독해 여기서 한 번만 감지하고, 장소·게시물을 다시 받는다.
 * - 로그아웃·계정 변경: 목록을 비운다(app/sessionSubscriptions.ts에서 등록).
 */

/** 폴러를 구독하는 주기. 폴러는 구독자 중 가장 짧은 주기로 돌아서, 보관함이 열려 있으면 3초로 받는다. */
export const SAVED_LIBRARY_POLL_INTERVAL_MS = 5_000;
/**
 * 새 완료를 감지한 뒤 장소·게시물을 다시 받는 시각.
 * 백엔드가 장소 저장과 완료 상태 변경을 한 트랜잭션으로 묶어서(MediaExtractionResultWriter.recordSuccess),
 * 완료가 보이면 저장 장소도 이미 들어가 있다. 그래서 한 번만 받는다.
 */
export const COMPLETED_REFRESH_DELAYS_MS = [0];

export type SavedPlacesState = {
  /** 아직 한 번도 받지 못했으면 null. */
  items: SavedPlaceListItem[] | null;
  /** 받은 목록이 없는 채로 받는 중. 이미 목록이 있으면 다시 받는 동안에도 false. */
  isLoading: boolean;
  /** 마지막 요청이 실패했으면 그 오류. 성공하면 지운다. */
  error: unknown | null;
};

export type SavedPostsState = {
  items: HistoryReel[] | null;
  nextCursor: HistoryCursor | null;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: unknown | null;
};

const INITIAL_PLACES: SavedPlacesState = {items: null, isLoading: false, error: null};
const INITIAL_POSTS: SavedPostsState = {
  items: null,
  nextCursor: null,
  isLoading: false,
  isLoadingMore: false,
  error: null,
};

let placesState = INITIAL_PLACES;
let postsState = INITIAL_POSTS;
const placesListeners = new Set<() => void>();
const postsListeners = new Set<() => void>();

/** 계정이 바뀌면 올려서, 그 전에 보낸 요청의 응답을 버린다. */
let generation = 0;
let placesInFlight: Promise<SavedPlaceListItem[]> | null = null;
let postsInFlight: Promise<HistoryReel[]> | null = null;
/** 요청마다 올리는 번호. 마지막으로 보낸 요청이 실패했을 때만 오류를 남긴다. */
let placesRequestId = 0;
let postsRequestId = 0;
/** 목록에 넣은 응답의 요청 번호. 이보다 먼저 보낸 요청의 응답은 늦게 와도 버린다. */
let placesAppliedId = 0;
let postsAppliedId = 0;

let pollerSubscription: RecentSharesSubscription | null = null;
/** 마지막으로 본 완료된 공유 id. 구독을 새로 시작하면 null로 두고 첫 결과로 채운다. */
let completedShareIds: Set<string> | null = null;
let completedRefreshTimer: ReturnType<typeof setTimeout> | null = null;

function isSame(a: unknown, b: unknown) {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function setPlacesState(next: SavedPlacesState) {
  if (isSame(placesState, next)) return;
  placesState = next;
  placesListeners.forEach(listener => listener());
}

function setPostsState(next: SavedPostsState) {
  if (isSame(postsState, next)) return;
  postsState = next;
  postsListeners.forEach(listener => listener());
}

/** 목록을 직접 고칠 때 부른다. 그 전에 보낸 요청은 고치기 전 목록을 돌려주므로 응답을 버린다. */
function discardPlacesRequests() {
  placesRequestId += 1;
  placesAppliedId = placesRequestId;
  placesInFlight = null;
}

function discardPostsRequests() {
  postsRequestId += 1;
  postsAppliedId = postsRequestId;
  postsInFlight = null;
}

/** 저장 장소를 다시 받는다. 받는 중이면 그 요청을 같이 쓴다. 실패하면 오류를 던져 부른 화면이 안내하게 한다. */
export function refreshSavedPlaces(): Promise<SavedPlaceListItem[]> {
  if (placesInFlight) return placesInFlight;

  const requestGeneration = generation;
  const requestId = ++placesRequestId;
  if (placesState.items === null) setPlacesState({...placesState, isLoading: true});
  const request = (takePrefetchedSavedPlaces() ?? getSavedPlaces()).then(
    items => {
      if (requestGeneration === generation && requestId > placesAppliedId) {
        placesAppliedId = requestId;
        syncSavedPlaceFolderIds(items);
        saveCachedSavedPlaces(items);
        setPlacesState({
          items,
          isLoading: false,
          error: requestId === placesRequestId ? null : placesState.error,
        });
      }
      return items;
    },
    error => {
      if (requestGeneration === generation && requestId === placesRequestId) {
        setPlacesState({...placesState, isLoading: false, error});
      }
      throw error;
    },
  );
  placesInFlight = request;
  request
    .finally(() => {
      if (placesInFlight === request) placesInFlight = null;
    })
    .catch(() => undefined);
  return request;
}

/**
 * 저장 장소를 서버에서 지우고, 성공하면 목록에서도 뺀다. 실패하면 목록은 그대로 두고 오류를 던진다.
 * 다시 받지 않고 직접 빼므로, 삭제 전에 나간 요청의 응답(지운 장소가 들어 있다)은 버린다.
 */
export async function deleteSavedPlacesInStore(savedPlaceIds: string[]): Promise<void> {
  const requestGeneration = generation;
  await deleteSavedPlaces(savedPlaceIds);
  if (requestGeneration !== generation) return;

  discardPlacesRequests();
  if (placesState.items === null) return;
  const deletedIds = new Set(savedPlaceIds);
  const items = placesState.items.filter(item => !deletedIds.has(item.id));
  syncSavedPlaceFolderIds(items);
  saveCachedSavedPlaces(items);
  setPlacesState({...placesState, items, isLoading: false});
}

/** 게시물 첫 페이지를 다시 받는다. 받는 중이면 그 요청을 같이 쓰고, 더 받던 요청의 응답은 버린다. */
export function refreshSavedPosts(): Promise<HistoryReel[]> {
  if (postsInFlight) return postsInFlight;

  const requestGeneration = generation;
  const requestId = ++postsRequestId;
  setPostsState({
    ...postsState,
    isLoading: postsState.items === null,
    isLoadingMore: false,
  });
  const request = getSavedMedia().then(
    page => {
      if (requestGeneration === generation && requestId > postsAppliedId) {
        postsAppliedId = requestId;
        saveCachedSavedPostsFirstPage(page);
        setPostsState({
          items: page.reels,
          nextCursor: page.nextCursor,
          isLoading: false,
          isLoadingMore: false,
          error: requestId === postsRequestId ? null : postsState.error,
        });
      }
      return page.reels;
    },
    error => {
      if (requestGeneration === generation && requestId === postsRequestId) {
        setPostsState({...postsState, isLoading: false, error});
      }
      throw error;
    },
  );
  postsInFlight = request;
  request
    .finally(() => {
      if (postsInFlight === request) postsInFlight = null;
    })
    .catch(() => undefined);
  return request;
}

/** 게시물 다음 페이지를 받아 뒤에 붙인다. 다음 페이지가 없거나 이미 받는 중이면 아무것도 하지 않는다. */
export async function loadMoreSavedPosts(): Promise<void> {
  const cursor = postsState.nextCursor;
  if (!cursor || postsState.isLoadingMore || postsInFlight) return;

  const requestGeneration = generation;
  // 받은 페이지는 지금 있는 게시물 뒤에 붙인다. 먼저 보낸 첫 페이지 응답이 그사이 들어와 게시물을 바꾸지 않게 버린다.
  discardPostsRequests();
  const requestId = ++postsRequestId;
  setPostsState({...postsState, isLoadingMore: true});
  try {
    const page = await getSavedMedia(cursor);
    if (requestGeneration !== generation || requestId !== postsRequestId) return;
    const current = postsState.items ?? [];
    const currentIds = new Set(current.map(reel => reel.id));
    setPostsState({
      ...postsState,
      items: [...current, ...page.reels.filter(reel => !currentIds.has(reel.id))],
      nextCursor: page.nextCursor,
      isLoadingMore: false,
      error: null,
    });
  } catch (error) {
    if (requestGeneration !== generation || requestId !== postsRequestId) return;
    setPostsState({...postsState, isLoadingMore: false, error});
  }
}

function stopCompletedRefresh() {
  if (completedRefreshTimer) clearTimeout(completedRefreshTimer);
  completedRefreshTimer = null;
}

/**
 * 새 완료를 감지하면 정해진 간격으로 장소와 게시물을 다시 받는다. 읽는 화면이 있는 쪽만 받는다.
 * 받는 중인 요청은 완료 전에 나갔을 수 있어 같이 쓰지 않고 새로 보낸다. 그 요청의 응답이 먼저 오면 우선 넣고, 새 응답으로 바꾼다.
 */
function startCompletedRefresh() {
  stopCompletedRefresh();
  const run = (attempt: number) => {
    completedRefreshTimer = null;
    if (placesListeners.size > 0) {
      placesInFlight = null;
      refreshSavedPlaces().catch(() => undefined);
    }
    if (postsListeners.size > 0) {
      postsInFlight = null;
      refreshSavedPosts().catch(() => undefined);
    }
    const nextAttempt = attempt + 1;
    if (nextAttempt < COMPLETED_REFRESH_DELAYS_MS.length) {
      completedRefreshTimer = setTimeout(
        () => run(nextAttempt),
        COMPLETED_REFRESH_DELAYS_MS[nextAttempt] - COMPLETED_REFRESH_DELAYS_MS[attempt],
      );
    }
  };
  completedRefreshTimer = setTimeout(() => run(0), COMPLETED_REFRESH_DELAYS_MS[0]);
}

function handleRecentShares({reels}: RecentSharesSnapshot) {
  const completedIds = new Set(
    reels.filter(reel => reel.processing_status === 'COMPLETED').map(reel => String(reel.id)),
  );
  const previousIds = completedShareIds;
  completedShareIds = completedIds;
  // 첫 결과에 이미 완료된 공유가 있어도, 목록을 처음 받은 뒤에 완료됐을 수 있어 한 번 다시 받는다.
  const hasNewCompletion = previousIds
    ? [...completedIds].some(id => !previousIds.has(id))
    : completedIds.size > 0;
  if (hasNewCompletion) startCompletedRefresh();
}

function hasListeners() {
  return placesListeners.size > 0 || postsListeners.size > 0;
}

/** 읽는 화면이 있고 비회원이 아닐 때만 폴러를 구독한다. */
function updatePollerSubscription() {
  const shouldSubscribe = hasListeners() && getSession().status !== 'guest';
  if (shouldSubscribe && !pollerSubscription) {
    completedShareIds = null;
    pollerSubscription = subscribeRecentShares({
      intervalMs: SAVED_LIBRARY_POLL_INTERVAL_MS,
      onResult: handleRecentShares,
    });
  } else if (!shouldSubscribe && pollerSubscription) {
    pollerSubscription.unsubscribe();
    pollerSubscription = null;
    completedShareIds = null;
    stopCompletedRefresh();
  }
}

function subscribePlaces(listener: () => void) {
  placesListeners.add(listener);
  updatePollerSubscription();
  return () => {
    placesListeners.delete(listener);
    updatePollerSubscription();
  };
}

function subscribePosts(listener: () => void) {
  postsListeners.add(listener);
  updatePollerSubscription();
  return () => {
    postsListeners.delete(listener);
    updatePollerSubscription();
  };
}

export function getSavedPlacesState(): SavedPlacesState {
  return placesState;
}

export function getSavedPostsState(): SavedPostsState {
  return postsState;
}

/** 저장 장소를 읽는다. 게시물이 바뀌어도 다시 그리지 않는다. */
export function useSavedPlaces(): SavedPlacesState {
  return useSyncExternalStore(subscribePlaces, getSavedPlacesState);
}

/** 저장 게시물을 읽는다. 장소가 바뀌어도 다시 그리지 않는다. */
export function useSavedPosts(): SavedPostsState {
  return useSyncExternalStore(subscribePosts, getSavedPostsState);
}

/** 로그아웃·탈퇴·계정 변경 때 이전 계정의 목록을 버린다. */
export function clearSavedLibrary() {
  generation += 1;
  placesInFlight = null;
  postsInFlight = null;
  completedShareIds = null;
  stopCompletedRefresh();
  setPlacesState(INITIAL_PLACES);
  setPostsState(INITIAL_POSTS);
}

/**
 * 비회원이 되거나 회원이 바뀌면 목록을 비우고, 폴러 구독을 로그인 상태에 맞춘다. 앱 시작 때 한 번 등록한다.
 * 앱을 켤 때 세션 확인(loading)이 끝나는 것은 계정 변경이 아니라서, 그사이 받은 목록은 그대로 둔다.
 */
export function subscribeSavedLibraryToSession() {
  return onSessionChange((next, previous) => {
    if (
      next.status === 'guest' ||
      (previous.status === 'member' && isMemberChanged(next, previous))
    ) {
      clearSavedLibrary();
    }
    updatePollerSubscription();
  });
}

export function resetSavedLibraryForTesting() {
  pollerSubscription?.unsubscribe();
  pollerSubscription = null;
  placesListeners.clear();
  postsListeners.clear();
  clearSavedLibrary();
  placesState = INITIAL_PLACES;
  postsState = INITIAL_POSTS;
}
