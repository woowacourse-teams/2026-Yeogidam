// 보관함이 savedLibraryStore를 읽을 때의 동작을 확인한다: 언제 다시 받는지, 못 받았을 때 무엇을 보여 주는지, 지운 뒤 무엇이 남는지.
// store와 폴러는 실제 코드를 쓰고 서버 API만 바꿔 끼운다.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {BackHandler, Platform, RefreshControl, ScrollView} from 'react-native';

import {getHistoryReels} from '../src/entities/content/history-api';
import {clearRecentShares, subscribeRecentShares} from '../src/entities/content/recent-shares-poller';
import {deleteSavedMedia, getSavedMedia} from '../src/entities/content/saved-media-api';
import type {HistoryCursor, HistoryReel} from '../src/entities/content/types';
import {deleteSavedPlaces, getSavedPlaces, searchSavedPlaces} from '../src/entities/info/api';
import {
  deleteSavedPlacesInStore,
  resetSavedLibraryForTesting,
} from '../src/entities/info/savedLibraryStore';
import {showAlert} from '../src/lib/app-alert';
import {SavedBoxScreen} from '../src/pages/saved-box/SavedBoxScreen';
import {EditActionBar} from '../src/pages/saved-box/components/EditActionBar';
import {ErrorBanner} from '../src/pages/saved-box/components/ErrorBanner';
import {GridStatusText} from '../src/pages/saved-box/components/GridStatusText';
import {PlaceGrid} from '../src/pages/saved-box/components/PlaceGrid';
import {PostGrid} from '../src/pages/saved-box/components/PostGrid';
import {RecentSharesSection} from '../src/pages/saved-box/components/RecentSharesSection';
import {SavedPlacesErrorState} from '../src/pages/saved-box/components/SavedPlacesErrorState';
import {SavedPlacesHeader} from '../src/pages/saved-box/components/SavedPlacesHeader';
import {SavedPlacesSkeleton} from '../src/pages/saved-box/components/SavedPlacesSkeleton';
import {SavedPlacesViewToggle} from '../src/pages/saved-box/components/SavedPlacesViewToggle';
import {savedBoxScreenProps} from '../test-utils/savedBoxScreenProps';

const mockCapture = jest.fn();
jest.mock('posthog-react-native', () => {
  const posthog = {capture: (...args: unknown[]) => mockCapture(...args), setPersonProperties: () => undefined};
  return {usePostHog: () => posthog};
});
jest.mock(
  '../src/assets/icons/place-detail/instagram-outline.svg',
  () => 'InstagramIcon',
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, right: 0, bottom: 0, left: 0}),
}));
jest.mock('../src/components/BottomNavigationBar', () => ({
  BOTTOM_NAVIGATION_BAR_HEIGHT: 64,
  bottomNavigationBarContainerStyle: {},
  getBottomNavigationBarOffset: () => 0,
}));
jest.mock('../src/analytics/savedPlaceEvents', () => ({
  captureSavedPlaceSelected: jest.fn(),
  captureSavedPlacesViewed: jest.fn(),
  captureSavedPlacesSearchSubmitted: jest.fn(),
}));
jest.mock('../src/lib/searchHistoryStorage', () => ({
  getRecentSearches: jest.fn(() => Promise.resolve([])),
  setRecentSearches: jest.fn(() => Promise.resolve()),
}));
jest.mock('../src/entities/info/api', () => ({
  getSavedPlaces: jest.fn(),
  deleteSavedPlaces: jest.fn(),
  searchSavedPlaces: jest.fn(),
}));
jest.mock('../src/entities/content/api', () => ({
  getReelProcessingStatus: jest.fn(),
  normalizeInstagramContentUrl: (value: string) => value.trim(),
  saveContent: jest.fn(),
}));
jest.mock('../src/entities/content/history-api', () => ({
  getHistoryReelPlaceCount: jest.fn(() => Promise.resolve(0)),
  getHistoryReels: jest.fn(),
}));
jest.mock('../src/entities/content/saved-media-api', () => ({
  getSavedMedia: jest.fn(),
  deleteSavedMedia: jest.fn(),
  searchSavedMedia: jest.fn(() => Promise.resolve({reels: [], nextCursor: null})),
}));
jest.mock('../src/lib/app-alert', () => ({showAlert: jest.fn()}));

// 첫 테스트는 화면 코드 변환 시간까지 포함되어 기본 5초를 넘길 수 있다.
jest.setTimeout(30_000);

const act = ReactTestRenderer.act;
type Screen = ReactTestRenderer.ReactTestRenderer;

const LOADING_POSTS = '게시물을 불러오고 있어요.';
const NETWORK_ERROR = {
  status: null,
  errorCode: 'CLIENT000_001',
  message: '인터넷 연결을 확인해주세요.',
  retryable: true,
};
const PAGE_SIZE = 50;

function post(id: string): HistoryReel {
  return {
    id,
    instagram_url: `https://www.instagram.com/reel/${id}/`,
    instagram_title: null,
    instagram_description: '성수 카페 모음',
    instagram_author_username: 'yeogidam',
    instagram_thumbnail_url: `https://cdn.example.com/${id}.jpg`,
    processing_status: 'COMPLETED',
    failure_reason: null,
    save_mode: null,
    created_at: '2026-10-16T00:00:00Z',
  };
}

function savedPlace(id: string) {
  return {
    id: `saved-${id}`,
    createdAt: '2026-11-08T00:00:00Z',
    place: {id: `place-${id}`, name: `장소 ${id}`, latitude: 37.5, longitude: 127, categoryCode: 'CAFE'},
  } as Awaited<ReturnType<typeof getSavedPlaces>>[number];
}

/** 서버에 담긴 게시물. 커서 뒤 50개씩 돌려주고, 지우면 빠진다. */
let serverPosts: HistoryReel[] = [];
function serveSavedMedia(cursor?: HistoryCursor) {
  const start = cursor ? serverPosts.findIndex(item => item.id === cursor.id) + 1 : 0;
  const reels = serverPosts.slice(start, start + PAGE_SIZE);
  const last = reels.at(-1);
  const hasNext = start + PAGE_SIZE < serverPosts.length;
  return Promise.resolve({
    reels,
    nextCursor: hasNext && last ? {created_at: last.created_at, id: last.id} : null,
  });
}

const postIds = (count: number, from = 1) =>
  Array.from({length: count}, (_, index) => `post-${from + index}`);

async function flush(ms = 0) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  });
}

let current: Screen | null = null;

function element(isActive: boolean, screenKey = 'saved-0') {
  return <SavedBoxScreen key={screenKey} {...savedBoxScreenProps} isActive={isActive} />;
}

async function open() {
  await act(async () => {
    current = ReactTestRenderer.create(element(true));
  });
  await flush();
  return current!;
}

/** 다른 화면으로 갔다가(false) 돌아온다(true). */
async function show(screen: Screen, isActive: boolean) {
  await act(async () => screen.update(element(isActive)));
  await flush();
}

async function changeView(screen: Screen, view: 'places' | 'posts') {
  await act(async () => screen.root.findByType(SavedPlacesViewToggle).props.onChangeView(view));
}

async function pullToRefresh(screen: Screen) {
  await act(async () => {
    screen.root.findByType(ScrollView).props.refreshControl.props.onRefresh();
  });
}

async function scrollToEnd(screen: Screen) {
  await act(async () => {
    screen.root.findByType(ScrollView).props.onScroll({
      nativeEvent: {
        contentOffset: {y: 900},
        contentSize: {height: 1300},
        layoutMeasurement: {height: 400},
      },
    });
  });
}

/** 마지막 확인 창에서 이름이 text인 버튼을 누릅니다. */
async function pressAlertButton(text: string) {
  const buttons = jest.mocked(showAlert).mock.calls.at(-1)?.[2] ?? [];
  const button = buttons.find(item => item.text === text);
  if (!button?.onPress) throw new Error(`확인 창에 "${text}" 버튼이 없습니다.`);
  await act(async () => { button.onPress!(); });
  await flush();
}

async function deletePosts(screen: Screen, ids: string[]) {
  await act(async () => screen.root.findByType(PostGrid).props.onLongPressReel());
  for (const id of ids) {
    await act(async () => screen.root.findByType(PostGrid).props.onToggleReelSelection(id));
  }
  await act(async () => screen.root.findByType(EditActionBar).props.onDelete());
  await pressAlertButton('삭제');
}

async function deletePlace(screen: Screen, placeId: string) {
  await act(async () => screen.root.findByType(PlaceGrid).props.onLongPressPlace());
  await act(async () => screen.root.findByType(PlaceGrid).props.onTogglePlaceSelection(placeId));
  await act(async () => screen.root.findByType(EditActionBar).props.onDelete());
  await pressAlertButton('북마크 해제');
}

const shownPosts = (screen: Screen) =>
  (screen.root.findByType(PostGrid).props.reels as HistoryReel[]).map(item => item.id);
const shownPlaces = (screen: Screen) =>
  (screen.root.findByType(PlaceGrid).props.places as {id: string}[]).map(item => item.id);
const bannerMessages = (screen: Screen) =>
  screen.root.findAllByType(ErrorBanner).map(node => node.props.message);
/** 그리드 아래 문구. 없으면 null. */
function gridStatus(screen: Screen) {
  const [status] = screen.root.findAllByType(GridStatusText);
  if (!status) return null;
  if (status.props.isLoading) return status.props.loadingText;
  return status.props.error;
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

const finishedActions = () =>
  mockCapture.mock.calls
    .filter(([name]) => name === 'action_finished')
    .map(([, properties]) => [properties.action_name, properties.outcome]);

beforeEach(() => {
  jest.useFakeTimers();
  resetSavedLibraryForTesting();
  clearRecentShares();
  mockCapture.mockClear();
  serverPosts = postIds(100).map(post);
  jest.mocked(showAlert).mockReset();
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue([savedPlace('a'), savedPlace('b')]);
  jest.mocked(deleteSavedPlaces).mockReset().mockResolvedValue(undefined);
  jest.mocked(searchSavedPlaces).mockReset().mockResolvedValue([]);
  jest.mocked(getSavedMedia).mockReset().mockImplementation(serveSavedMedia);
  jest.mocked(deleteSavedMedia).mockReset().mockImplementation(async ids => {
    serverPosts = serverPosts.filter(item => !ids.includes(item.id));
  });
  jest.mocked(getHistoryReels).mockReset().mockResolvedValue({reels: [], nextCursor: null});
});

afterEach(async () => {
  if (current) {
    const screen = current;
    await act(async () => screen.unmount());
    current = null;
  }
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe('게시물을 받는 때', () => {
  test('다른 화면에서 돌아와도 다시 받지 않아, 이어 받아 둔 게시물이 첫 페이지로 줄지 않는다', async () => {
    const screen = await open();
    await scrollToEnd(screen);
    await flush();
    expect(shownPosts(screen)).toHaveLength(100);
    jest.mocked(getSavedMedia).mockClear();
    jest.mocked(getSavedPlaces).mockClear();

    await show(screen, false);
    await show(screen, true);

    expect(shownPosts(screen)).toHaveLength(100);
    expect(getSavedMedia).not.toHaveBeenCalled();
    // 저장 장소는 보일 때마다 받는다.
    expect(getSavedPlaces).toHaveBeenCalledTimes(1);
  });

  test('받지 못한 채로 돌아오면 다시 받는다', async () => {
    jest.mocked(getSavedMedia).mockRejectedValueOnce(NETWORK_ERROR);
    const screen = await open();
    expect(gridStatus(screen)).toBe(NETWORK_ERROR.message);

    await show(screen, false);
    await show(screen, true);

    expect(shownPosts(screen)).toHaveLength(50);
    expect(gridStatus(screen)).toBeNull();
  });

  test('다음 페이지를 받지 못한 채로 돌아오면 받아 둔 게시물을 두고 다음 페이지를 다시 받는다', async () => {
    const screen = await open();
    jest.mocked(getSavedMedia).mockRejectedValueOnce(NETWORK_ERROR);
    await scrollToEnd(screen);
    await flush();
    expect(gridStatus(screen)).toBe(NETWORK_ERROR.message);

    await show(screen, false);
    await show(screen, true);

    expect(shownPosts(screen)).toHaveLength(100);
  });

  test('보관함 탭을 다시 누르면 받아 둔 장소와 게시물을 바로 보여 주면서 첫 페이지를 다시 받는다', async () => {
    const screen = await open();
    serverPosts = [post('new'), ...serverPosts];
    const response = pendingRequest<Awaited<ReturnType<typeof getSavedMedia>>>();
    jest.mocked(getSavedMedia).mockClear().mockReturnValueOnce(response.promise);

    // 같은 탭을 다시 누르면 App이 key를 바꿔 화면을 새로 만든다.
    await act(async () => screen.update(element(true, 'saved-1')));

    expect(screen.root.findAllByType(SavedPlacesSkeleton)).toHaveLength(0);
    expect(shownPosts(screen)).toEqual(postIds(50));
    expect(gridStatus(screen)).toBeNull();
    expect(getSavedMedia).toHaveBeenCalledTimes(1);

    response.resolve(await serveSavedMedia());
    await flush();
    expect(shownPosts(screen)).toEqual(['new', ...postIds(49)]);
  });

  test('보관함이 가려져 있을 때 공유가 완료돼도 받아서, 돌아오면 새 게시물이 바로 보인다', async () => {
    const screen = await open();
    await flush(5000); // 완료가 없는 첫 공유 목록
    await show(screen, false);
    serverPosts = [post('new'), ...serverPosts];
    jest.mocked(getHistoryReels).mockResolvedValue({reels: [post('new')], nextCursor: null});

    await flush(5000);
    await flush();
    jest.mocked(getSavedMedia).mockClear();
    await show(screen, true);

    expect(shownPosts(screen)[0]).toBe('new');
    expect(getSavedMedia).not.toHaveBeenCalled();
  });
});

describe('게시물을 불러오는 중 문구', () => {
  test('게시물이 있으면 새로고침하는 동안 띄우지 않는다', async () => {
    const screen = await open();
    const response = pendingRequest<Awaited<ReturnType<typeof getSavedMedia>>>();
    jest.mocked(getSavedMedia).mockReturnValueOnce(response.promise);

    await pullToRefresh(screen);

    expect(gridStatus(screen)).toBeNull();
    response.resolve(await serveSavedMedia());
    await flush();
  });

  test('다음 페이지를 받는 동안에는 띄운다', async () => {
    const screen = await open();
    const response = pendingRequest<Awaited<ReturnType<typeof getSavedMedia>>>();
    jest.mocked(getSavedMedia).mockReturnValueOnce(response.promise);

    await scrollToEnd(screen);

    expect(gridStatus(screen)).toBe(LOADING_POSTS);
    response.resolve({reels: [], nextCursor: null});
    await flush();
    expect(gridStatus(screen)).toBeNull();
  });

  test('첫 페이지를 다시 받지 못했으면 오류를 띄우고, 누르면 문구를 바꾸고 첫 페이지를 다시 받는다', async () => {
    const screen = await open();
    serverPosts = [post('new'), ...serverPosts];
    jest.mocked(getSavedMedia).mockRejectedValueOnce(NETWORK_ERROR);
    await pullToRefresh(screen);
    await flush();
    expect(shownPosts(screen)).toHaveLength(50);
    expect(gridStatus(screen)).toBe(NETWORK_ERROR.message);
    const response = pendingRequest<Awaited<ReturnType<typeof getSavedMedia>>>();
    jest.mocked(getSavedMedia).mockClear().mockReturnValueOnce(response.promise);

    await act(async () => screen.root.findByType(GridStatusText).props.onRetry());

    expect(gridStatus(screen)).toBe(LOADING_POSTS);
    expect(getSavedMedia).toHaveBeenCalledWith();
    response.resolve(await serveSavedMedia());
    await flush();
    expect(shownPosts(screen)[0]).toBe('new');
    expect(gridStatus(screen)).toBeNull();
  });
});

describe('저장 장소를 받지 못했을 때', () => {
  test('한 번도 받지 못했으면 오류 화면을 보여 주고, 다시 시도하면 받는다', async () => {
    jest.mocked(getSavedPlaces).mockRejectedValueOnce(NETWORK_ERROR);
    jest.mocked(getSavedMedia).mockReturnValue(new Promise(() => undefined));
    const screen = await open();
    expect(screen.root.findByType(SavedPlacesErrorState).props.error).toBe(NETWORK_ERROR);
    const response = pendingRequest<Awaited<ReturnType<typeof getSavedPlaces>>>();
    jest.mocked(getSavedPlaces).mockReturnValueOnce(response.promise);

    await act(async () => screen.root.findByType(SavedPlacesErrorState).props.onRetry());
    expect(screen.root.findAllByType(SavedPlacesSkeleton)).toHaveLength(1);

    response.resolve([savedPlace('a')]);
    await flush();
    await changeView(screen, 'places');
    expect(shownPlaces(screen)).toEqual(['place-a']);
  });

  test('새로고침이 실패하면 배너를 띄우고, 다시 받으면 지운다', async () => {
    const screen = await open();
    jest.mocked(getSavedPlaces).mockRejectedValueOnce(NETWORK_ERROR);

    await pullToRefresh(screen);
    await flush();
    expect(bannerMessages(screen)).toEqual([NETWORK_ERROR.message]);

    await act(async () => screen.root.findByType(ErrorBanner).props.onRetry());
    await flush();
    expect(bannerMessages(screen)).toEqual([]);
  });

  test('보는 동안 공유가 완료돼 다시 받다 실패해도 배너를 띄운다', async () => {
    const screen = await open();
    await flush(5000);
    jest.mocked(getHistoryReels).mockResolvedValue({reels: [post('new')], nextCursor: null});
    jest.mocked(getSavedPlaces).mockRejectedValueOnce(NETWORK_ERROR);

    await flush(5000);
    await flush();

    expect(bannerMessages(screen)).toEqual([NETWORK_ERROR.message]);
  });

  test('돌아와서 다시 받다 실패하면 배너를 띄우지 않고 받아 둔 장소를 보여 준다', async () => {
    const screen = await open();
    await changeView(screen, 'places');
    await show(screen, false);
    jest.mocked(getSavedPlaces).mockRejectedValueOnce(NETWORK_ERROR);

    await show(screen, true);

    expect(bannerMessages(screen)).toEqual([]);
    expect(shownPlaces(screen)).toEqual(['place-a', 'place-b']);
  });

  test('가려진 사이 실패한 것은 돌아와도 배너로 띄우지 않는다', async () => {
    const screen = await open();
    await flush(5000);
    await show(screen, false);
    jest.mocked(getHistoryReels).mockResolvedValue({reels: [post('new')], nextCursor: null});
    jest.mocked(getSavedPlaces).mockRejectedValueOnce(NETWORK_ERROR);
    await flush(5000);
    await flush();
    const response = pendingRequest<Awaited<ReturnType<typeof getSavedPlaces>>>();
    jest.mocked(getSavedPlaces).mockReturnValueOnce(response.promise);

    await show(screen, true);
    expect(bannerMessages(screen)).toEqual([]);

    response.resolve([savedPlace('a')]);
    await flush();
    expect(bannerMessages(screen)).toEqual([]);
  });

  test('새로고침하다 다른 화면으로 가면, 그 요청이 실패해도 돌아왔을 때 배너를 띄우지 않는다', async () => {
    const screen = await open();
    const refreshing = pendingRequest<Awaited<ReturnType<typeof getSavedPlaces>>>();
    jest.mocked(getSavedPlaces).mockReturnValueOnce(refreshing.promise);
    await pullToRefresh(screen);
    await show(screen, false);
    refreshing.reject(NETWORK_ERROR);
    await flush();
    const response = pendingRequest<Awaited<ReturnType<typeof getSavedPlaces>>>();
    jest.mocked(getSavedPlaces).mockReturnValueOnce(response.promise);

    await show(screen, true);

    expect(bannerMessages(screen)).toEqual([]);
    response.resolve([savedPlace('a')]);
    await flush();
  });
});

describe('삭제', () => {
  test('게시물 하나를 지우면 이어 받아 둔 나머지는 남고, 다음 페이지를 이어서 받는다', async () => {
    serverPosts = postIds(120).map(post);
    const screen = await open();
    await scrollToEnd(screen);
    await flush();
    expect(shownPosts(screen)).toHaveLength(100);

    await deletePosts(screen, ['post-3']);

    expect(shownPosts(screen)).toEqual(postIds(120).filter(id => id !== 'post-3'));
    expect(screen.root.findAllByType(EditActionBar)).toHaveLength(0);
    expect(finishedActions()).toEqual([['saved_posts_delete', 'success']]);
  });

  test('받아 둔 게시물을 모두 지우면 빈 안내 대신 불러오는 중 문구를 띄우고 다음 페이지를 보여 준다', async () => {
    serverPosts = postIds(60).map(post);
    const screen = await open();
    const response = pendingRequest<Awaited<ReturnType<typeof getSavedMedia>>>();
    jest.mocked(getSavedMedia).mockReturnValueOnce(response.promise);

    await deletePosts(screen, postIds(50));
    expect(gridStatus(screen)).toBe(LOADING_POSTS);

    response.resolve({reels: postIds(10, 51).map(post), nextCursor: null});
    await flush();
    expect(shownPosts(screen)).toEqual(postIds(10, 51));
  });

  test('방금 지운 게시물은 최근 공유에서 눌러도 안내만 하고, 지우기 전에 나간 공유 목록 응답이 늦게 와도 그대로다', async () => {
    jest.mocked(getHistoryReels).mockResolvedValue({reels: [post('post-1')], nextCursor: null});
    const screen = await open();
    await flush(5000);
    const late = pendingRequest<Awaited<ReturnType<typeof getHistoryReels>>>();
    jest.mocked(getHistoryReels).mockReturnValueOnce(late.promise);
    const other = subscribeRecentShares({intervalMs: 60_000, onResult: jest.fn()});
    other.refresh();

    await deletePosts(screen, ['post-1']);
    late.resolve({reels: [post('post-1')], nextCursor: null});
    await flush();
    other.unsubscribe();

    const recent = screen.root.findByType(RecentSharesSection);
    await act(async () => recent.props.onPressReel(recent.props.reels[0]));
    expect(showAlert).toHaveBeenLastCalledWith('보관함에서 삭제한 게시물이에요.');
  });

  test('시간 초과로 끝났어도 서버에서 지워졌으면 성공으로 끝내고, 검색 결과에서도 뺀다', async () => {
    const screen = await open();
    await changeView(screen, 'places');
    jest.mocked(searchSavedPlaces).mockResolvedValue([savedPlace('a'), savedPlace('b')]);
    await act(async () => screen.root.findByType(SavedPlacesHeader).props.onSubmitSearch('장소', 'keyboard'));
    await flush();
    expect(shownPlaces(screen)).toEqual(['place-a', 'place-b']);
    jest.mocked(deleteSavedPlaces).mockRejectedValueOnce({
      status: null, errorCode: 'CLIENT000_002', message: '시간이 초과됐어요.', retryable: true,
    });
    jest.mocked(getSavedPlaces).mockResolvedValue([savedPlace('b')]);

    await deletePlace(screen, 'place-a');

    expect(shownPlaces(screen)).toEqual(['place-b']);
    expect(screen.root.findAllByType(EditActionBar)).toHaveLength(0);
    expect(bannerMessages(screen)).toEqual([]);
    expect(finishedActions()).toEqual([['saved_places_delete', 'success']]);
  });

  test('지우지 못하면 편집과 선택을 남기고 배너로 알린다', async () => {
    const screen = await open();
    await changeView(screen, 'places');
    jest.mocked(deleteSavedPlaces).mockRejectedValueOnce(NETWORK_ERROR);

    await deletePlace(screen, 'place-a');

    expect(shownPlaces(screen)).toEqual(['place-a', 'place-b']);
    expect(screen.root.findByType(EditActionBar).props.selectedCount).toBe(1);
    expect(bannerMessages(screen)).toEqual([NETWORK_ERROR.message]);
    expect(finishedActions()).toEqual([['saved_places_delete', 'failure']]);
  });

  test('다른 화면이 store에서 지운 장소는 보관함에서도 바로 빠진다', async () => {
    const screen = await open();
    await changeView(screen, 'places');

    await act(async () => { await deleteSavedPlacesInStore(['saved-a']); });

    expect(shownPlaces(screen)).toEqual(['place-b']);
  });
});

test('당겨서 새로고침은 장소와 게시물을 모두 받고, 다 받으면 멈춘다', async () => {
  const screen = await open();
  jest.mocked(getSavedPlaces).mockClear();
  jest.mocked(getSavedMedia).mockClear();
  const isRefreshing = () =>
    (screen.root.findByType(ScrollView).props.refreshControl as React.ReactElement<
      React.ComponentProps<typeof RefreshControl>
    >).props.refreshing;

  await pullToRefresh(screen);
  await flush();

  expect(getSavedPlaces).toHaveBeenCalledTimes(1);
  expect(getSavedMedia).toHaveBeenCalledTimes(1);
  expect(isRefreshing()).toBe(false);
});

test.each([
  ['검색', (screen: Screen) => screen.root.findByType(SavedPlacesHeader).props.onSubmitSearch('장소', 'keyboard')],
  ['편집', (screen: Screen) => screen.root.findByType(SavedPlacesViewToggle).props.onPressEdit()],
])('%s 중에 뒤로가기 상태를 받은 App이 다시 그려져도, 같은 상태를 되풀이해서 알리지 않는다', async (_name, start) => {
  const report = jest.fn();
  // App처럼 받은 값을 상태에 넣어, 알릴 때마다 보관함도 다시 그린다.
  function Host() {
    const [, setState] = React.useState({saved: false});
    const handleChange = React.useCallback((canGoBack: boolean) => {
      report(canGoBack);
      // 되풀이되더라도 테스트가 끝나게 20번까지만 다시 그린다.
      if (report.mock.calls.length > 20) return;
      setState(state => (state.saved === canGoBack ? state : {saved: canGoBack}));
    }, []);
    return <SavedBoxScreen {...savedBoxScreenProps} onNestedBackStateChange={handleChange} />;
  }
  let screen!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => { screen = ReactTestRenderer.create(<Host />); });
  await flush();
  report.mockClear();
  jest.mocked(searchSavedPlaces).mockResolvedValue([savedPlace('a')]);

  await act(async () => start(screen));
  await flush();

  // 시작하기 전 effect를 정리하면서 false, 시작하면서 true를 한 번씩 알린다.
  expect(report.mock.calls).toEqual([[false], [true]]);
  await act(async () => screen.unmount());
});

test('Android 뒤로가기는 검색 기록 패널, 편집, 검색 결과 순서로 하나씩 닫고, 닫을 것이 없으면 App에 맡긴다', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  type Handler = Parameters<typeof BackHandler.addEventListener>[1];
  const handlers = new Set<Handler>();
  const addEventListener = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_name, handler) => {
    handlers.add(handler);
    return {remove: () => handlers.delete(handler)};
  });
  const pressBack = async () => {
    expect(handlers.size).toBe(1);
    await act(async () => { expect([...handlers][0]({} as never)).toBe(true); });
    await flush();
  };
  const screen = await open();
  const header = () => screen.root.findByType(SavedPlacesHeader).props;
  const isEditing = () => screen.root.findAllByType(EditActionBar).length > 0;
  jest.mocked(searchSavedPlaces).mockResolvedValue([savedPlace('a')]);
  await changeView(screen, 'places');
  expect(handlers.size).toBe(0);

  await act(async () => header().onSubmitSearch('장소', 'keyboard'));
  await flush();
  await act(async () => screen.root.findByType(SavedPlacesViewToggle).props.onPressEdit());
  await act(async () => header().onOpenSearch());
  mockCapture.mockClear();

  await pressBack();
  expect([header().isSearchOpen, isEditing(), header().query]).toEqual([false, true, '장소']);
  await pressBack();
  expect([isEditing(), header().query]).toEqual([false, '장소']);
  await pressBack();
  expect(header().query).toBeNull();
  expect(handlers.size).toBe(0);
  expect(mockCapture.mock.calls.filter(([, properties]) => properties?.gesture_name === 'hardware_back')).toHaveLength(3);

  await act(async () => header().onOpenSearch());
  expect(handlers.size).toBe(1);
  await show(screen, false);
  expect(handlers.size).toBe(0);
  addEventListener.mockRestore();
  platform.restore();
});
