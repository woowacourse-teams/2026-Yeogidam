import React from 'react';
import TestRenderer, {act} from 'react-test-renderer';

import {
  markRecentSharesDeleted,
  subscribeRecentShares,
} from '../src/entities/content/recent-shares-poller';
import {deleteSavedMedia, getSavedMedia} from '../src/entities/content/saved-media-api';
import type {HistoryReel} from '../src/entities/content/types';
import {deleteSavedPlaces, getSavedPlaces} from '../src/entities/info/api';
import {
  loadSavedLibraryCache,
  removeCachedSavedPosts,
  saveCachedSavedPlaces,
  saveCachedSavedPostsFirstPage,
} from '../src/entities/info/savedLibraryCache';
import {
  COMPLETED_REFRESH_DELAYS_MS,
  SAVED_LIBRARY_POLL_INTERVAL_MS,
  deleteSavedPlacesInStore,
  deleteSavedPostsInStore,
  getSavedPlacesState,
  getSavedPostsState,
  loadMoreSavedPosts,
  refreshSavedPlaces,
  refreshSavedPosts,
  resetSavedLibraryForTesting,
  retrySavedPosts,
  subscribeSavedLibraryToSession,
  useSavedPlaces,
  useSavedPosts,
} from '../src/entities/info/savedLibraryStore';
import {
  clearPrefetchedSavedPlaces,
  prefetchSavedPlaces,
} from '../src/entities/info/savedPlacesPrefetch';
import type {SavedPlaceListItem} from '../src/entities/info/types';
import {resetSessionForTesting, setSession} from '../src/lib/auth/session';
import {syncSavedPlaceFolderIds} from '../src/lib/usePlaceFolders';

jest.mock('../src/entities/info/api', () => ({
  getSavedPlaces: jest.fn(),
  deleteSavedPlaces: jest.fn(),
}));
jest.mock('../src/entities/content/saved-media-api', () => ({
  getSavedMedia: jest.fn(),
  deleteSavedMedia: jest.fn(),
}));
jest.mock('../src/lib/usePlaceFolders', () => ({syncSavedPlaceFolderIds: jest.fn()}));
jest.mock('../src/entities/info/savedLibraryCache', () => ({
  loadSavedLibraryCache: jest.fn(),
  removeCachedSavedPosts: jest.fn(),
  saveCachedSavedPlaces: jest.fn(),
  saveCachedSavedPostsFirstPage: jest.fn(),
}));
// 폴러는 하나이고 결과를 모든 구독자에게 나눠 준다. 테스트가 emit으로 결과를 보낸다.
jest.mock('../src/entities/content/recent-shares-poller', () => {
  const subscribers = new Set<{onResult: (snapshot: unknown) => void}>();
  return {
    markRecentSharesDeleted: jest.fn(),
    subscribeRecentShares: jest.fn((subscriber: {onResult: (snapshot: unknown) => void}) => {
      subscribers.add(subscriber);
      return {
        refresh: jest.fn(),
        unsubscribe: jest.fn(() => subscribers.delete(subscriber)),
      };
    }),
    __emit: (snapshot: unknown) => subscribers.forEach(subscriber => subscriber.onResult(snapshot)),
    __count: () => subscribers.size,
    __reset: () => subscribers.clear(),
  };
});

const poller = jest.requireMock('../src/entities/content/recent-shares-poller') as {
  __emit: (snapshot: {reels: HistoryReel[]; nextCursor: null}) => void;
  __count: () => number;
  __reset: () => void;
};

subscribeSavedLibraryToSession();

function savedPlace(id: string): SavedPlaceListItem {
  return {id: `saved-${id}`, place: {id: `place-${id}`, name: id}} as unknown as SavedPlaceListItem;
}

function reel(id: string, status: HistoryReel['processing_status'] = 'COMPLETED'): HistoryReel {
  return {
    id,
    instagram_url: null,
    instagram_title: null,
    instagram_description: null,
    instagram_author_username: null,
    instagram_thumbnail_url: null,
    processing_status: status,
    failure_reason: null,
    save_mode: null,
    created_at: '2026-12-18T00:00:00Z',
  };
}

/** 화면 하나가 store를 읽는 것처럼 훅을 붙이고, 다시 그린 횟수를 센다. */
function mount(read: 'places' | 'posts' | 'both') {
  const renders = {places: 0, posts: 0};
  function PlacesReader() {
    useSavedPlaces();
    renders.places += 1;
    return null;
  }
  function PostsReader() {
    useSavedPosts();
    renders.posts += 1;
    return null;
  }
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <>
        {read !== 'posts' && <PlacesReader />}
        {read !== 'places' && <PostsReader />}
      </>,
    );
  });
  return {renders, unmount: () => act(() => renderer.unmount())};
}

async function flush(ms = 0) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** 응답이 오는 때를 테스트가 정하는 요청. */
function pendingRequest<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return {promise, resolve, reject};
}

type SavedPostsPage = Awaited<ReturnType<typeof getSavedMedia>>;

const placeIds = () => getSavedPlacesState().items?.map(item => item.id) ?? null;
const postIds = () => getSavedPostsState().items?.map(item => item.id) ?? null;

beforeEach(() => {
  jest.useFakeTimers();
  resetSessionForTesting();
  resetSavedLibraryForTesting();
  clearPrefetchedSavedPlaces();
  poller.__reset();
  jest.clearAllMocks();
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue([savedPlace('a')]);
  jest.mocked(deleteSavedPlaces).mockReset().mockResolvedValue();
  jest.mocked(getSavedMedia).mockReset().mockResolvedValue({reels: [reel('post-1')], nextCursor: null});
  jest.mocked(deleteSavedMedia).mockReset().mockResolvedValue();
  jest.mocked(loadSavedLibraryCache).mockReset().mockResolvedValue({places: null, posts: null});
});

afterEach(() => {
  jest.useRealTimers();
});

describe('다시 받기', () => {
  test('여러 화면이 동시에 부르면 요청은 한 번만 간다', async () => {
    const [first, second] = await Promise.all([refreshSavedPlaces(), refreshSavedPlaces()]);

    expect(getSavedPlaces).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
  });

  test('받은 장소는 폴더 store와 기기 캐시에도 넘긴다', async () => {
    await refreshSavedPlaces();

    expect(syncSavedPlaceFolderIds).toHaveBeenCalledWith([savedPlace('a')]);
    expect(saveCachedSavedPlaces).toHaveBeenCalledWith([savedPlace('a')]);
    expect(getSavedPlacesState()).toEqual({items: [savedPlace('a')], isLoading: false, error: null});
  });

  test('앱 켤 때 미리 받아 둔 요청이 있으면 그걸 쓴다', async () => {
    jest.mocked(getSavedPlaces).mockResolvedValueOnce([savedPlace('pre')]);
    prefetchSavedPlaces();

    await refreshSavedPlaces();

    expect(getSavedPlaces).toHaveBeenCalledTimes(1);
    expect(placeIds()).toEqual(['saved-pre']);
  });

  test('force로 부르면 받는 중인 요청과 미리 보낸 요청을 쓰지 않고 새로 보낸다', async () => {
    const old = pendingRequest<SavedPlaceListItem[]>();
    jest.mocked(getSavedPlaces)
      .mockResolvedValueOnce([savedPlace('pre')])
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce([savedPlace('new')]);
    prefetchSavedPlaces();
    await flush();

    // 미리 보낸 요청이 남아 있어도 새로 보낸다(두 번째 요청). 그 요청이 끝나기 전에 또 부르면 다시 새로 보낸다.
    refreshSavedPlaces({force: true});
    await refreshSavedPlaces({force: true});
    expect(placeIds()).toEqual(['saved-new']);

    // 미리 보낸 요청의 응답은 나중에도 쓰지 않는다.
    await refreshSavedPlaces();
    expect(getSavedPlaces).toHaveBeenCalledTimes(4);
    expect(placeIds()).toEqual(['saved-a']);
  });

  test('실패하면 오류를 남기고 던지며, 받아 둔 목록은 그대로 둔다', async () => {
    await refreshSavedPlaces();
    const error = new Error('네트워크');
    jest.mocked(getSavedPlaces).mockRejectedValueOnce(error);

    await expect(refreshSavedPlaces()).rejects.toBe(error);

    expect(getSavedPlacesState()).toEqual({items: [savedPlace('a')], isLoading: false, error});
  });
});

describe('삭제', () => {
  test('서버에서 지운 뒤 목록에서 빼고, 폴더 store와 기기 캐시에도 넘긴다', async () => {
    jest.mocked(getSavedPlaces).mockResolvedValueOnce([savedPlace('a'), savedPlace('b')]);
    await refreshSavedPlaces();
    jest.clearAllMocks();

    await deleteSavedPlacesInStore(['saved-a']);

    expect(deleteSavedPlaces).toHaveBeenCalledWith(['saved-a']);
    expect(getSavedPlacesState().items).toEqual([savedPlace('b')]);
    expect(syncSavedPlaceFolderIds).toHaveBeenCalledWith([savedPlace('b')]);
    expect(saveCachedSavedPlaces).toHaveBeenCalledWith([savedPlace('b')]);
    expect(getSavedPlaces).not.toHaveBeenCalled();
  });

  test('삭제 전에 나간 요청의 응답이 늦게 와도 지운 장소가 다시 보이지 않는다', async () => {
    jest.mocked(getSavedPlaces).mockResolvedValueOnce([savedPlace('a'), savedPlace('b')]);
    await refreshSavedPlaces();
    // 공유 완료를 보고 나간 요청. 이 시점 목록에는 a가 있다. 삭제한 뒤 보낸 요청에는 새로 완료된 공유의 장소도 있다.
    const old = pendingRequest<SavedPlaceListItem[]>();
    const afterDeletion = pendingRequest<SavedPlaceListItem[]>();
    jest.mocked(getSavedPlaces)
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(afterDeletion.promise);
    refreshSavedPlaces();

    await deleteSavedPlacesInStore(['saved-a']);
    old.resolve([savedPlace('new'), savedPlace('a'), savedPlace('b')]);
    await flush();
    expect(placeIds()).toEqual(['saved-b']);

    // 버린 요청 대신 새로 보내므로, 그 요청이 받으려던 새 장소를 잃지 않는다.
    afterDeletion.resolve([savedPlace('new'), savedPlace('b')]);
    await flush();
    expect(getSavedPlaces).toHaveBeenCalledTimes(3);
    expect(placeIds()).toEqual(['saved-new', 'saved-b']);
  });

  test('처음 받는 중에 삭제가 먼저 끝나면 다시 받아, 불러오는 중으로 남지 않는다', async () => {
    const old = pendingRequest<SavedPlaceListItem[]>();
    jest.mocked(getSavedPlaces)
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce([savedPlace('b')]);
    refreshSavedPlaces();
    expect(getSavedPlacesState().isLoading).toBe(true);

    await deleteSavedPlacesInStore(['saved-a']);
    old.resolve([savedPlace('a'), savedPlace('b')]);
    await flush();

    expect(getSavedPlacesState()).toEqual({items: [savedPlace('b')], isLoading: false, error: null});
  });

  test('앱을 켤 때 미리 보낸 요청이 남아 있어도 지운 장소가 다시 보이지 않는다', async () => {
    jest.mocked(getSavedPlaces)
      .mockResolvedValueOnce([savedPlace('a'), savedPlace('b')])
      .mockResolvedValueOnce([savedPlace('b')]);
    prefetchSavedPlaces();
    await flush();

    await deleteSavedPlacesInStore(['saved-a']);
    await refreshSavedPlaces();

    expect(placeIds()).toEqual(['saved-b']);
  });

  describe('시간 초과로 끝났을 때', () => {
    const timeout = {status: null, errorCode: 'CLIENT000_002', message: '시간 초과', retryable: true};

    beforeEach(async () => {
      jest.mocked(getSavedPlaces).mockResolvedValueOnce([savedPlace('a'), savedPlace('b')]);
      await refreshSavedPlaces();
      jest.mocked(deleteSavedPlaces).mockRejectedValueOnce(timeout);
    });

    test('새로 받은 저장 장소에 없으면 지워진 것으로 보고 성공으로 끝낸다', async () => {
      jest.mocked(getSavedPlaces).mockResolvedValueOnce([savedPlace('b')]);

      await expect(deleteSavedPlacesInStore(['saved-a'])).resolves.toBeUndefined();

      expect(placeIds()).toEqual(['saved-b']);
    });

    test('삭제 전에 나간 요청이 남아 있어도 그 응답으로 확인하지 않는다', async () => {
      const old = pendingRequest<SavedPlaceListItem[]>();
      jest.mocked(getSavedPlaces)
        .mockReturnValueOnce(old.promise)
        .mockResolvedValueOnce([savedPlace('b')]);
      refreshSavedPlaces();

      await expect(deleteSavedPlacesInStore(['saved-a'])).resolves.toBeUndefined();
      old.resolve([savedPlace('a'), savedPlace('b')]);
      await flush();

      expect(placeIds()).toEqual(['saved-b']);
    });

    test('새로 받은 저장 장소에 남아 있으면 처음 오류를 던진다', async () => {
      jest.mocked(getSavedPlaces).mockResolvedValueOnce([savedPlace('a'), savedPlace('b')]);

      await expect(deleteSavedPlacesInStore(['saved-a'])).rejects.toBe(timeout);

      expect(placeIds()).toEqual(['saved-a', 'saved-b']);
    });

    test('새로 받지도 못하면 처음 오류를 던진다', async () => {
      jest.mocked(getSavedPlaces).mockRejectedValueOnce(new Error('네트워크'));

      await expect(deleteSavedPlacesInStore(['saved-a'])).rejects.toBe(timeout);

      expect(placeIds()).toEqual(['saved-a', 'saved-b']);
    });
  });

  test('실패하면 목록을 그대로 두고 오류를 던진다', async () => {
    await refreshSavedPlaces();
    const error = new Error('네트워크');
    jest.mocked(deleteSavedPlaces).mockRejectedValueOnce(error);

    await expect(deleteSavedPlacesInStore(['saved-a'])).rejects.toBe(error);

    expect(getSavedPlacesState().items).toEqual([savedPlace('a')]);
  });

  test('삭제 중에 다른 계정으로 바뀌면 새 계정의 목록은 건드리지 않는다', async () => {
    await setSession({status: 'member', memberId: 'member-1'});
    await refreshSavedPlaces();
    let resolveDelete!: () => void;
    jest.mocked(deleteSavedPlaces).mockReturnValueOnce(new Promise(resolve => { resolveDelete = resolve; }));
    const deleting = deleteSavedPlacesInStore(['saved-a']);

    await setSession({status: 'member', memberId: 'member-2'});
    jest.mocked(getSavedPlaces).mockResolvedValueOnce([savedPlace('a')]);
    await refreshSavedPlaces();
    resolveDelete();
    await deleting;

    expect(getSavedPlacesState().items).toEqual([savedPlace('a')]);
  });
});

describe('게시물 삭제', () => {
  const cursor = {created_at: '2026-12-17T00:00:00Z', id: 'post-3'};
  const post = (id: string, url: string | null = null) => ({...reel(id), instagram_url: url});

  /** 게시물 세 개와 다음 페이지가 있는 보관함을 만든다. */
  async function loadThreePosts(nextCursor: typeof cursor | null = cursor) {
    jest.mocked(getSavedMedia).mockResolvedValueOnce({
      reels: [reel('post-1'), reel('post-2'), reel('post-3')],
      nextCursor,
    });
    await refreshSavedPosts();
    jest.mocked(getSavedMedia).mockClear();
  }

  test('지운 것만 빼고 다음 페이지를 이어서 받는다. 첫 페이지는 다시 받지 않는다', async () => {
    await loadThreePosts();
    const nextPage = pendingRequest<SavedPostsPage>();
    jest.mocked(getSavedMedia).mockReturnValueOnce(nextPage.promise);

    await deleteSavedPostsInStore([post('post-1')]);
    expect(deleteSavedMedia).toHaveBeenCalledWith(['post-1']);
    expect(postIds()).toEqual(['post-2', 'post-3']);
    expect(getSavedPostsState().isLoadingMore).toBe(true);

    nextPage.resolve({reels: [reel('post-4')], nextCursor: null});
    await flush();
    expect(postIds()).toEqual(['post-2', 'post-3', 'post-4']);
    expect(jest.mocked(getSavedMedia).mock.calls).toEqual([[cursor]]);
  });

  test('다음 페이지가 없으면 게시물을 다시 받지 않는다', async () => {
    await loadThreePosts(null);

    await deleteSavedPostsInStore([post('post-1')]);
    await flush();

    expect(postIds()).toEqual(['post-2', 'post-3']);
    expect(getSavedMedia).not.toHaveBeenCalled();
  });

  test('서버가 함께 지운 장소가 빠지도록 저장 장소를 새로 받는다. 지우기 전에 나간 요청의 응답은 쓰지 않는다', async () => {
    await loadThreePosts(null);
    const old = pendingRequest<SavedPlaceListItem[]>();
    jest.mocked(getSavedPlaces)
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce([savedPlace('b')]);
    refreshSavedPlaces();

    await deleteSavedPostsInStore([post('post-1')]);
    await flush();
    old.resolve([savedPlace('a'), savedPlace('b')]);
    await flush();

    expect(placeIds()).toEqual(['saved-b']);
  });

  test('최근 공유에 표시하고 기기 캐시에서도 뺀다. 같은 주소로 공유한 것도 표시한다', async () => {
    await deleteSavedPostsInStore([post('post-1', 'https://instagram.com/reel/a'), post('post-2')]);

    const isDeleted = jest.mocked(markRecentSharesDeleted).mock.calls[0][0];
    expect(isDeleted(post('post-1', 'https://instagram.com/reel/a'))).toBe(true);
    expect(isDeleted(post('다시 공유한 것', 'https://instagram.com/reel/a'))).toBe(true);
    expect(isDeleted(post('post-2'))).toBe(true);
    expect(isDeleted(post('post-3', 'https://instagram.com/reel/c'))).toBe(false);
    // 주소를 모르는 게시물끼리는 같은 게시물로 보지 않는다.
    expect(isDeleted(post('post-4'))).toBe(false);
    expect(removeCachedSavedPosts).toHaveBeenCalledWith(new Set(['post-1', 'post-2']));
  });

  test('첫 페이지를 받는 중에 지우면, 지운 게시물이 든 응답은 버리고 새로 받는다', async () => {
    await loadThreePosts();
    const old = pendingRequest<SavedPostsPage>();
    jest.mocked(getSavedMedia)
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({reels: [reel('new'), reel('post-2')], nextCursor: null});
    refreshSavedPosts();

    await deleteSavedPostsInStore([post('post-1')]);
    old.resolve({reels: [reel('new'), reel('post-1'), reel('post-2')], nextCursor: null});
    await flush();

    expect(postIds()).toEqual(['new', 'post-2']);
  });

  test('다음 페이지를 받는 중에 지우면, 지운 게시물이 든 응답은 버리고 이어서 다시 받는다', async () => {
    await loadThreePosts();
    const old = pendingRequest<SavedPostsPage>();
    jest.mocked(getSavedMedia)
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({reels: [reel('post-5')], nextCursor: null});
    loadMoreSavedPosts();

    // 검색 결과에서 고르면 아직 받지 않은 페이지의 게시물도 지울 수 있다.
    await deleteSavedPostsInStore([post('post-4')]);
    old.resolve({reels: [reel('post-4'), reel('post-5')], nextCursor: null});
    await flush();

    expect(postIds()).toEqual(['post-1', 'post-2', 'post-3', 'post-5']);
    expect(getSavedPostsState().isLoadingMore).toBe(false);
  });

  test('실패하면 목록과 최근 공유를 그대로 두고 오류를 던진다', async () => {
    await loadThreePosts();
    const error = new Error('네트워크');
    jest.mocked(deleteSavedMedia).mockRejectedValueOnce(error);

    await expect(deleteSavedPostsInStore([post('post-1')])).rejects.toBe(error);

    expect(postIds()).toEqual(['post-1', 'post-2', 'post-3']);
    expect(markRecentSharesDeleted).not.toHaveBeenCalled();
    expect(getSavedPlaces).not.toHaveBeenCalled();
  });

  test('삭제 중에 다른 계정으로 바뀌면 새 계정의 목록은 건드리지 않는다', async () => {
    await setSession({status: 'member', memberId: 'member-1'});
    await loadThreePosts(null);
    const deletion = pendingRequest<void>();
    jest.mocked(deleteSavedMedia).mockReturnValueOnce(deletion.promise);
    const deleting = deleteSavedPostsInStore([post('post-1')]);

    await setSession({status: 'member', memberId: 'member-2'});
    await refreshSavedPosts();
    deletion.resolve();
    await deleting;

    expect(postIds()).toEqual(['post-1']);
    expect(markRecentSharesDeleted).not.toHaveBeenCalled();
  });
});

describe('바뀌었을 때만 알리기', () => {
  test('다시 받은 장소가 그대로면 읽는 화면을 다시 그리지 않는다', async () => {
    const screen = mount('places');
    await act(async () => { await refreshSavedPlaces(); });
    const rendersAfterFirstLoad = screen.renders.places;

    await act(async () => { await refreshSavedPlaces(); });

    expect(screen.renders.places).toBe(rendersAfterFirstLoad);
    screen.unmount();
  });

  test('장소가 바뀌면 장소를 읽는 화면만 다시 그린다', async () => {
    const screen = mount('both');
    await flush();
    const before = {...screen.renders};
    jest.mocked(getSavedPlaces).mockResolvedValueOnce([savedPlace('a'), savedPlace('b')]);

    await act(async () => { await refreshSavedPlaces(); });

    expect(screen.renders.places).toBeGreaterThan(before.places);
    expect(screen.renders.posts).toBe(before.posts);
    screen.unmount();
  });
});

describe('폴러 구독', () => {
  test('읽는 화면이 있을 때만 5초 주기로 구독하고, 모두 떠나면 끊는다', () => {
    expect(poller.__count()).toBe(0);

    const map = mount('places');
    const savedBox = mount('both');
    expect(subscribeRecentShares).toHaveBeenCalledTimes(1);
    expect(subscribeRecentShares).toHaveBeenCalledWith(
      expect.objectContaining({intervalMs: SAVED_LIBRARY_POLL_INTERVAL_MS}),
    );

    map.unmount();
    expect(poller.__count()).toBe(1);
    savedBox.unmount();
    expect(poller.__count()).toBe(0);
  });

  test('비회원이면 구독하지 않는다', async () => {
    await setSession({status: 'guest'});

    const screen = mount('places');

    expect(poller.__count()).toBe(0);
    screen.unmount();
  });

  test('새로 완료된 공유가 생기면 장소를 다시 받는다', async () => {
    const screen = mount('places');
    poller.__emit({reels: [reel('old')], nextCursor: null});
    await flush(10_000);
    jest.mocked(getSavedPlaces).mockClear();

    // 변화 없는 폴링은 다시 받지 않는다.
    poller.__emit({reels: [reel('old')], nextCursor: null});
    await flush(10_000);
    expect(getSavedPlaces).not.toHaveBeenCalled();

    // 처리 중인 공유는 완료가 아니다.
    poller.__emit({reels: [reel('pending', 'PROCESSING'), reel('old')], nextCursor: null});
    await flush(10_000);
    expect(getSavedPlaces).not.toHaveBeenCalled();

    poller.__emit({reels: [reel('new'), reel('old')], nextCursor: null});
    await flush(10_000);
    expect(getSavedPlaces).toHaveBeenCalledTimes(COMPLETED_REFRESH_DELAYS_MS.length);
    expect(getSavedMedia).not.toHaveBeenCalled();
    screen.unmount();
  });

  test('게시물을 읽는 화면이 있으면 게시물도 다시 받는다', async () => {
    const screen = mount('posts');
    poller.__emit({reels: [], nextCursor: null});
    poller.__emit({reels: [reel('new')], nextCursor: null});
    await flush(10_000);

    expect(getSavedMedia).toHaveBeenCalledTimes(COMPLETED_REFRESH_DELAYS_MS.length);
    expect(getSavedPlaces).not.toHaveBeenCalled();
    screen.unmount();
  });

  test('공유 완료 전에 나간 장소 요청이 남아 있어도 새로 받아 새 장소를 넣는다', async () => {
    const screen = mount('places');
    poller.__emit({reels: [], nextCursor: null});
    // 공유 완료 전에 나간 요청이라 응답에 새 장소가 없다.
    let resolveOld!: (items: SavedPlaceListItem[]) => void;
    jest.mocked(getSavedPlaces).mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
    act(() => { refreshSavedPlaces(); });

    jest.mocked(getSavedPlaces).mockResolvedValue([savedPlace('a'), savedPlace('new')]);
    poller.__emit({reels: [reel('new')], nextCursor: null});
    await flush(10_000);
    // 앞 요청의 응답이 나중에 와도 새로 받은 장소를 덮어쓰지 않는다.
    resolveOld([savedPlace('a')]);
    await flush();

    expect(getSavedPlaces).toHaveBeenCalledTimes(1 + COMPLETED_REFRESH_DELAYS_MS.length);
    expect(getSavedPlacesState().items).toEqual([savedPlace('a'), savedPlace('new')]);
    screen.unmount();
  });

  test('공유 완료 전에 나간 게시물 요청이 남아 있어도 새로 받아 새 게시물을 넣는다', async () => {
    const screen = mount('posts');
    poller.__emit({reels: [], nextCursor: null});
    // 공유 완료 전에 나간 요청이라 응답에 새 게시물이 없다.
    let resolveOld!: (page: Awaited<ReturnType<typeof getSavedMedia>>) => void;
    jest.mocked(getSavedMedia).mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
    act(() => { refreshSavedPosts(); });

    jest.mocked(getSavedMedia).mockResolvedValue({reels: [reel('new'), reel('post-1')], nextCursor: null});
    poller.__emit({reels: [reel('new')], nextCursor: null});
    await flush(10_000);
    resolveOld({reels: [reel('post-1')], nextCursor: null});
    await flush();

    expect(getSavedMedia).toHaveBeenCalledTimes(1 + COMPLETED_REFRESH_DELAYS_MS.length);
    expect(getSavedPostsState().items?.map(item => item.id)).toEqual(['new', 'post-1']);
    screen.unmount();
  });

  test('첫 요청의 응답이 첫 폴링 결과보다 늦어도, 온 것부터 보여 주고 나중에 받은 것으로 바꾼다', async () => {
    const first = {places: pendingRequest<SavedPlaceListItem[]>(), posts: pendingRequest<SavedPostsPage>()};
    const second = {places: pendingRequest<SavedPlaceListItem[]>(), posts: pendingRequest<SavedPostsPage>()};
    jest.mocked(getSavedPlaces).mockReturnValueOnce(first.places.promise).mockReturnValueOnce(second.places.promise);
    jest.mocked(getSavedMedia).mockReturnValueOnce(first.posts.promise).mockReturnValueOnce(second.posts.promise);
    const screen = mount('both');
    act(() => {
      refreshSavedPlaces();
      refreshSavedPosts();
    });

    // 첫 폴링 결과에 이미 완료된 공유가 있어 한 번 더 받는다.
    poller.__emit({reels: [reel('new')], nextCursor: null});
    await flush();
    expect(getSavedPlaces).toHaveBeenCalledTimes(2);
    expect(getSavedMedia).toHaveBeenCalledTimes(2);

    first.places.resolve([savedPlace('a')]);
    first.posts.resolve({reels: [reel('post-1')], nextCursor: null});
    await flush();
    expect(placeIds()).toEqual(['saved-a']);
    expect(postIds()).toEqual(['post-1']);
    expect(getSavedPlacesState().isLoading).toBe(false);
    expect(getSavedPostsState().isLoading).toBe(false);

    second.places.resolve([savedPlace('a'), savedPlace('new')]);
    second.posts.resolve({reels: [reel('new'), reel('post-1')], nextCursor: null});
    await flush();
    expect(placeIds()).toEqual(['saved-a', 'saved-new']);
    expect(postIds()).toEqual(['new', 'post-1']);
    screen.unmount();
  });

  test('응답이 폴링 간격보다 느린데 새 완료가 이어져도, 응답이 올 때마다 넣는다', async () => {
    const RESPONSE_MS = 4_000;
    const POLL_MS = 3_000;
    let completed: HistoryReel[] = [];
    // 요청을 보낸 때까지 완료된 공유가 응답에 담긴다.
    jest.mocked(getSavedPlaces).mockImplementation(() => {
      const items = completed.map(item => savedPlace(item.id));
      return new Promise(resolve => setTimeout(() => resolve(items), RESPONSE_MS));
    });
    jest.mocked(getSavedMedia).mockImplementation(() => {
      const page = {reels: [...completed], nextCursor: null};
      return new Promise(resolve => setTimeout(() => resolve(page), RESPONSE_MS));
    });
    const screen = mount('both');
    poller.__emit({reels: [], nextCursor: null});

    for (const id of ['1', '2', '3']) {
      completed = [reel(id), ...completed];
      poller.__emit({reels: completed, nextCursor: null});
      await flush(POLL_MS);
    }

    // 마지막 완료를 보고 보낸 요청은 아직 오지 않았지만, 앞서 온 응답은 들어가 있다.
    expect(placeIds()).toEqual(['saved-2', 'saved-1']);
    expect(postIds()).toEqual(['2', '1']);

    await flush(RESPONSE_MS);
    expect(placeIds()).toEqual(['saved-3', 'saved-2', 'saved-1']);
    expect(postIds()).toEqual(['3', '2', '1']);
    screen.unmount();
  });

  test('완료를 보고 보낸 요청이 실패한 뒤 앞서 보낸 응답이 오면, 그 응답을 넣고 오류는 남긴다', async () => {
    const first = pendingRequest<SavedPlaceListItem[]>();
    const error = new Error('네트워크');
    jest.mocked(getSavedPlaces).mockReturnValueOnce(first.promise).mockRejectedValueOnce(error);
    const screen = mount('places');
    act(() => { refreshSavedPlaces(); });
    poller.__emit({reels: [reel('new')], nextCursor: null});
    await flush();
    expect(getSavedPlacesState()).toEqual({items: null, isLoading: false, error});

    first.resolve([savedPlace('a')]);
    await flush();

    // 새 장소는 아직 받지 못했으므로 오류를 지우지 않는다.
    expect(getSavedPlacesState()).toEqual({items: [savedPlace('a')], isLoading: false, error});
    screen.unmount();
  });

  test('화면이 모두 떠나면 다시 받기를 멈춘다', async () => {
    const screen = mount('places');
    poller.__emit({reels: [], nextCursor: null});
    poller.__emit({reels: [reel('new')], nextCursor: null});
    await flush(0);
    screen.unmount();
    jest.mocked(getSavedPlaces).mockClear();

    await flush(10_000);

    expect(getSavedPlaces).not.toHaveBeenCalled();
  });
});

describe('게시물', () => {
  test('첫 페이지를 받아 기기 캐시에 넘기고, 커서로 다음 페이지를 이어 붙인다', async () => {
    const cursor = {created_at: '2026-12-17T00:00:00Z', id: 'post-2'};
    jest.mocked(getSavedMedia)
      .mockResolvedValueOnce({reels: [reel('post-1'), reel('post-2')], nextCursor: cursor})
      .mockResolvedValueOnce({reels: [reel('post-2'), reel('post-3')], nextCursor: null});

    await refreshSavedPosts();
    expect(saveCachedSavedPostsFirstPage).toHaveBeenCalledTimes(1);
    expect(loadMoreSavedPosts()).toBe(true);
    // 받는 중에 또 부르면 보내지 않는다.
    expect(loadMoreSavedPosts()).toBe(false);
    await flush();

    expect(getSavedMedia).toHaveBeenCalledTimes(2);
    expect(getSavedMedia).toHaveBeenLastCalledWith(cursor);
    expect(getSavedPostsState().items?.map(item => item.id)).toEqual(['post-1', 'post-2', 'post-3']);
    expect(getSavedPostsState().nextCursor).toBeNull();
  });

  test('다음 페이지를 받는 중에 앞서 보낸 첫 페이지 응답이 와도 중간 게시물이 빠지지 않는다', async () => {
    const cursor = {created_at: '2026-12-17T00:00:00Z', id: 'post-2'};
    const oldFirstPage = pendingRequest<SavedPostsPage>();
    const nextPage = pendingRequest<SavedPostsPage>();
    jest.mocked(getSavedMedia)
      .mockResolvedValueOnce({reels: [reel('post-1'), reel('post-2')], nextCursor: cursor})
      .mockReturnValueOnce(oldFirstPage.promise)
      .mockRejectedValueOnce(new Error('네트워크'))
      .mockReturnValueOnce(nextPage.promise);
    const screen = mount('posts');
    await act(async () => { await refreshSavedPosts(); });
    act(() => { refreshSavedPosts(); });
    // 완료를 보고 보낸 요청이 실패해, 먼저 보낸 첫 페이지 요청만 남는다.
    poller.__emit({reels: [reel('new')], nextCursor: null});
    await flush();

    act(() => { loadMoreSavedPosts(); });
    oldFirstPage.resolve({
      reels: [reel('new'), reel('post-1')],
      nextCursor: {created_at: '2026-12-18T00:00:00Z', id: 'post-1'},
    });
    await flush();
    nextPage.resolve({reels: [reel('post-3'), reel('post-4')], nextCursor: null});
    await flush();

    expect(postIds()).toEqual(['post-1', 'post-2', 'post-3', 'post-4']);
    screen.unmount();
  });

  test('다음 페이지가 없으면 더 받지 않는다', async () => {
    await refreshSavedPosts();
    jest.mocked(getSavedMedia).mockClear();

    expect(loadMoreSavedPosts()).toBe(false);

    expect(getSavedMedia).not.toHaveBeenCalled();
  });

  test('게시물이 있는 채로 다시 받으면 isLoading을 켜지 않고, 실패한 뒤 다시 받으면 켠다', async () => {
    await refreshSavedPosts();
    jest.mocked(getSavedMedia).mockRejectedValueOnce(new Error('네트워크'));
    const failing = refreshSavedPosts();
    expect(getSavedPostsState().isLoading).toBe(false);
    await expect(failing).rejects.toThrow('네트워크');
    expect(postIds()).toEqual(['post-1']);

    const retrying = refreshSavedPosts();
    expect(getSavedPostsState().isLoading).toBe(true);
    await retrying;
    expect(getSavedPostsState()).toMatchObject({isLoading: false, error: null});
  });

  describe('다시 시도', () => {
    const cursor = {created_at: '2026-12-17T00:00:00Z', id: 'post-1'};

    beforeEach(async () => {
      jest.mocked(getSavedMedia).mockResolvedValueOnce({reels: [reel('post-1')], nextCursor: cursor});
      await refreshSavedPosts();
      jest.mocked(getSavedMedia).mockClear();
    });

    test('첫 페이지를 다시 받다 실패했으면, 다음 페이지가 있어도 첫 페이지를 받는다', async () => {
      jest.mocked(getSavedMedia)
        .mockRejectedValueOnce(new Error('네트워크'))
        .mockResolvedValueOnce({reels: [reel('new'), reel('post-1')], nextCursor: cursor});
      await refreshSavedPosts().catch(() => undefined);

      retrySavedPosts();
      await flush();

      expect(getSavedMedia).toHaveBeenLastCalledWith();
      expect(postIds()).toEqual(['new', 'post-1']);
      expect(getSavedPostsState().error).toBeNull();
    });

    test('다음 페이지를 받다 실패했으면 다음 페이지를 이어서 받는다', async () => {
      jest.mocked(getSavedMedia)
        .mockRejectedValueOnce(new Error('네트워크'))
        .mockResolvedValueOnce({reels: [reel('post-2')], nextCursor: null});
      loadMoreSavedPosts();
      await flush();
      expect(getSavedPostsState()).toMatchObject({isLoadingMore: false, error: new Error('네트워크')});

      retrySavedPosts();
      await flush();

      expect(getSavedMedia).toHaveBeenLastCalledWith(cursor);
      expect(postIds()).toEqual(['post-1', 'post-2']);
      expect(getSavedPostsState().error).toBeNull();
    });
  });
});

describe('로그인 상태', () => {
  test('로그아웃하면 목록을 비우고 폴러를 끊는다', async () => {
    await setSession({status: 'member', memberId: 'member-1'});
    const screen = mount('places');
    await act(async () => { await refreshSavedPlaces(); });

    await act(async () => { await setSession({status: 'guest'}); });

    expect(getSavedPlacesState().items).toBeNull();
    expect(poller.__count()).toBe(0);
    screen.unmount();
  });

  test('다른 계정으로 바뀌면 이전 계정의 응답이 늦게 와도 버린다', async () => {
    await setSession({status: 'member', memberId: 'member-1'});
    let resolveOld!: (items: SavedPlaceListItem[]) => void;
    jest.mocked(getSavedPlaces).mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
    const oldRequest = refreshSavedPlaces();

    await setSession({status: 'member', memberId: 'member-2'});
    resolveOld([savedPlace('old-account')]);
    await oldRequest;

    expect(getSavedPlacesState().items).toBeNull();
  });

  test('앱을 켤 때 세션 확인이 끝나는 것은 계정 변경이 아니라서 받아 둔 목록을 그대로 둔다', async () => {
    await refreshSavedPlaces();

    await setSession({status: 'member', memberId: 'member-1'});

    expect(getSavedPlacesState().items).toEqual([savedPlace('a')]);
  });
});

describe('앱을 켤 때 기기에 저장해 둔 보관함', () => {
  const member = {status: 'member', memberId: 'member-1'} as const;
  const cursor = {created_at: '2026-12-17T00:00:00Z', id: 'cached-post'};

  beforeEach(() => {
    jest.mocked(loadSavedLibraryCache).mockResolvedValue({
      places: [savedPlace('cached'), savedPlace('b')],
      posts: {reels: [reel('cached-post')], nextCursor: cursor},
    });
  });

  test('서버 응답을 기다리지 않고 먼저 넣고, 응답이 오면 바꾼다', async () => {
    await setSession(member);

    expect(loadSavedLibraryCache).toHaveBeenCalledWith('member-1');
    expect(placeIds()).toEqual(['saved-cached', 'saved-b']);
    expect(getSavedPostsState()).toMatchObject({nextCursor: cursor, isLoading: false, error: null});
    expect(postIds()).toEqual(['cached-post']);
    expect(syncSavedPlaceFolderIds).toHaveBeenCalledWith([savedPlace('cached'), savedPlace('b')]);

    await refreshSavedPlaces();
    await refreshSavedPosts();
    expect(placeIds()).toEqual(['saved-a']);
    expect(postIds()).toEqual(['post-1']);
  });

  test('읽는 사이 서버 응답이 먼저 왔으면 넣지 않는다', async () => {
    const cache = pendingRequest<Awaited<ReturnType<typeof loadSavedLibraryCache>>>();
    jest.mocked(loadSavedLibraryCache).mockReturnValueOnce(cache.promise);
    const settingSession = setSession(member);
    await refreshSavedPlaces();
    await refreshSavedPosts();

    cache.resolve({places: [savedPlace('cached')], posts: {reels: [reel('cached-post')], nextCursor: cursor}});
    await settingSession;

    expect(placeIds()).toEqual(['saved-a']);
    expect(postIds()).toEqual(['post-1']);
  });

  test('읽는 사이 로그아웃하면 넣지 않는다', async () => {
    const cache = pendingRequest<Awaited<ReturnType<typeof loadSavedLibraryCache>>>();
    jest.mocked(loadSavedLibraryCache).mockReturnValueOnce(cache.promise);
    const settingSession = setSession(member);
    await setSession({status: 'guest'});

    cache.resolve({places: [savedPlace('cached')], posts: {reels: [reel('cached-post')], nextCursor: cursor}});
    await settingSession;

    expect(placeIds()).toBeNull();
    expect(postIds()).toBeNull();
  });

  test('앱을 쓰는 중에 로그인하면 읽지 않는다', async () => {
    await setSession({status: 'guest'});

    await setSession(member);

    expect(loadSavedLibraryCache).not.toHaveBeenCalled();
    expect(placeIds()).toBeNull();
  });

  test('첫 응답이 오기 전에 지운 장소와 게시물은 바로 빠지고, 늦게 온 응답으로 돌아오지 않는다', async () => {
    await setSession(member);
    const oldPlaces = pendingRequest<SavedPlaceListItem[]>();
    const oldPosts = pendingRequest<SavedPostsPage>();
    jest.mocked(getSavedPlaces)
      .mockReturnValueOnce(oldPlaces.promise)
      .mockResolvedValue([savedPlace('b')]);
    jest.mocked(getSavedMedia)
      .mockReturnValueOnce(oldPosts.promise)
      .mockResolvedValue({reels: [], nextCursor: null});
    refreshSavedPlaces();
    refreshSavedPosts();

    await deleteSavedPlacesInStore(['saved-cached']);
    expect(placeIds()).toEqual(['saved-b']);
    await deleteSavedPostsInStore([reel('cached-post')]);
    expect(postIds()).toEqual([]);
    oldPlaces.resolve([savedPlace('cached'), savedPlace('b')]);
    oldPosts.resolve({reels: [reel('cached-post')], nextCursor: null});
    await flush();

    expect(placeIds()).toEqual(['saved-b']);
    expect(postIds()).toEqual([]);
  });
});
