// 보관함 그리드 아래 오류 문구(GridStatusText)를 누르면 실패한 요청을 다시 보내는지 확인한다.
// 장소 검색, 게시물 검색, 게시물 불러오기 세 곳이다. 저장 장소를 아직 받지 못했을 때 장소 탭의 안내도 확인한다. 문구 위치·누르는 영역 같은 모양은 실기기에서 본다.
import React from 'react';
import {ScrollView} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import {getHistoryReels} from '../src/entities/content/history-api';
import {clearRecentShares} from '../src/entities/content/recent-shares-poller';
import {getSavedMedia, searchSavedMedia} from '../src/entities/content/saved-media-api';
import type {HistoryReel} from '../src/entities/content/types';
import {getSavedPlaces, searchSavedPlaces} from '../src/entities/info/api';
import {resetSavedLibraryForTesting} from '../src/entities/info/savedLibraryStore';
import {SavedBoxScreen} from '../src/pages/saved-box/SavedBoxScreen';
import {ErrorBanner} from '../src/pages/saved-box/components/ErrorBanner';
import {GridStatusText} from '../src/pages/saved-box/components/GridStatusText';
import {PlaceGrid} from '../src/pages/saved-box/components/PlaceGrid';
import {SavedPlacesEmptyResult} from '../src/pages/saved-box/components/SavedPlacesEmptyResult';
import {SavedPlacesHeader} from '../src/pages/saved-box/components/SavedPlacesHeader';
import {SavedPlacesViewToggle} from '../src/pages/saved-box/components/SavedPlacesViewToggle';
import {savedBoxScreenProps} from '../test-utils/savedBoxScreenProps';

jest.mock('posthog-react-native', () => ({usePostHog: () => null}));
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
  getHistoryReelPlaceCount: jest.fn(),
  getHistoryReels: jest.fn(),
}));
jest.mock('../src/entities/content/saved-media-api', () => ({
  getSavedMedia: jest.fn(),
  deleteSavedMedia: jest.fn(),
  searchSavedMedia: jest.fn(),
}));

// 첫 테스트는 화면 코드 변환 시간까지 포함되어 기본 5초를 넘길 수 있다.
jest.setTimeout(30_000);

const act = ReactTestRenderer.act;

const savedPlaces = [
  {
    id: 'saved-1',
    createdAt: '2026-11-08T00:00:00Z',
    place: {id: 'place-1', name: '성수 카페', latitude: 37.5, longitude: 127, categoryCode: 'CAFE'},
  },
] as Awaited<ReturnType<typeof getSavedPlaces>>;

const reel: HistoryReel = {
  id: '101',
  instagram_url: 'https://www.instagram.com/reel/101/',
  instagram_title: null,
  instagram_description: '성수 카페 모음',
  instagram_author_username: 'yeogidam',
  instagram_thumbnail_url: 'https://cdn.example.com/101.jpg',
  processing_status: 'COMPLETED',
  failure_reason: null,
  save_mode: null,
  created_at: '2026-10-16T00:00:00Z',
};

async function flush() {
  await act(async () => {
    jest.advanceTimersByTime(100);
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  });
}

let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

beforeEach(() => {
  jest.useFakeTimers();
  resetSavedLibraryForTesting();
  clearRecentShares();
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue(savedPlaces);
  jest.mocked(getSavedMedia).mockReset().mockResolvedValue({reels: [reel], nextCursor: null});
  jest.mocked(searchSavedPlaces).mockReset().mockResolvedValue([]);
  jest.mocked(searchSavedMedia).mockReset().mockResolvedValue({reels: [], nextCursor: null});
  jest.mocked(getHistoryReels).mockReset().mockResolvedValue({reels: [], nextCursor: null});
});

afterEach(async () => {
  if (renderer) {
    const current = renderer;
    await act(async () => current.unmount());
    renderer = null;
  }
  jest.clearAllTimers();
  jest.useRealTimers();
});

async function renderScreen(view: 'places' | 'posts') {
  await act(async () => {
    renderer = ReactTestRenderer.create(<SavedBoxScreen {...savedBoxScreenProps} />);
  });
  await flush();
  await act(async () => {
    renderer!.root.findByType(SavedPlacesViewToggle).props.onChangeView(view);
  });
  await flush();
  return renderer!;
}

async function submitSearch(screen: ReactTestRenderer.ReactTestRenderer, query: string) {
  await act(async () => {
    screen.root.findByType(SavedPlacesHeader).props.onSubmitSearch(query, 'keyboard');
  });
  await flush();
}

type Instance = ReactTestRenderer.ReactTestInstance;

/** 누를 수 있는(onPress가 있는) 가장 바깥 요소들입니다. */
function pressables(root: Instance) {
  return root.findAll(node => typeof node.props.onPress === 'function', {deep: false});
}

/** 그 요소 안에 그려진 글자를 이어 붙입니다. */
function textOf(node: Instance): string {
  return node.children
    .map(child => (typeof child === 'string' ? child : textOf(child)))
    .join('');
}

/** 화면에 그려진 그리드 아래 오류 문구입니다. 없으면 null입니다. */
function gridErrorText(screen: ReactTestRenderer.ReactTestRenderer) {
  const texts = screen.root
    .findAllByType(GridStatusText)
    .filter(node => node.props.error !== null && !node.props.isLoading)
    .map(node => textOf(node));
  return texts.length > 0 ? texts.join(' ') : null;
}

async function pressGridRetry(screen: ReactTestRenderer.ReactTestRenderer) {
  const [statusText] = screen.root
    .findAllByType(GridStatusText)
    .filter(node => node.props.error !== null && !node.props.isLoading);
  const [retry] = pressables(statusText);
  await act(async () => {
    retry.props.onPress();
  });
  await flush();
}

test('게시물을 불러오지 못하면 오류 문구를 보여 주고, 누르면 다시 불러온다', async () => {
  jest
    .mocked(getSavedMedia)
    .mockReset()
    .mockRejectedValueOnce({message: '게시물을 불러오지 못했어요.'})
    .mockResolvedValue({reels: [reel], nextCursor: null});
  const screen = await renderScreen('posts');

  expect(gridErrorText(screen)).toContain('게시물을 불러오지 못했어요.');
  expect(gridErrorText(screen)).toContain('다시 시도하기');
  const callsBefore = jest.mocked(getSavedMedia).mock.calls.length;

  await pressGridRetry(screen);

  expect(jest.mocked(getSavedMedia).mock.calls.length).toBe(callsBefore + 1);
  expect(gridErrorText(screen)).toBeNull();
});

/** 장소 탭에 지금 보이는 안내입니다. */
function placesTabNotice(screen: ReactTestRenderer.ReactTestRenderer) {
  return {
    empty: screen.root.findAllByType(SavedPlacesEmptyResult).map(node => node.props.title),
    status: screen.root.findAllByType(GridStatusText).map(node => textOf(node)).join(''),
    banner: screen.root.findAllByType(ErrorBanner).map(node => node.props.message),
  };
}

const placesError = {
  status: 500,
  errorCode: 'SERVER500_001',
  message: '장소를 불러오지 못했어요.',
  retryable: true,
};

describe('게시물을 먼저 받은 뒤의 장소 탭', () => {
  test('저장 장소를 받는 중이면 저장한 장소가 없다고 하지 않고, 불러오는 중이라고 알린다', async () => {
    let resolvePlaces!: (places: typeof savedPlaces) => void;
    jest.mocked(getSavedPlaces).mockReturnValue(
      new Promise(resolve => {
        resolvePlaces = resolve;
      }),
    );
    const screen = await renderScreen('places');

    expect(placesTabNotice(screen)).toEqual({
      empty: [],
      status: '장소를 불러오고 있어요.',
      banner: [],
    });

    await act(async () => resolvePlaces(savedPlaces));
    await flush();

    expect(placesTabNotice(screen)).toEqual({empty: [], status: '', banner: []});
    expect(screen.root.findByType(PlaceGrid).props.places).toHaveLength(1);
  });

  test('저장 장소를 받지 못하면 저장한 장소가 없다고 하지 않고, 배너로만 알린다', async () => {
    jest.mocked(getSavedPlaces).mockRejectedValue(placesError);
    const screen = await renderScreen('places');

    expect(placesTabNotice(screen)).toEqual({
      empty: [],
      status: '',
      banner: ['장소를 불러오지 못했어요.'],
    });

    jest.mocked(getSavedPlaces).mockResolvedValue([]);
    await act(async () => screen.root.findByType(ErrorBanner).props.onRetry());
    await flush();

    expect(placesTabNotice(screen)).toEqual({
      empty: ['아직 저장한 장소가 없어요'],
      status: '',
      banner: [],
    });
  });

  test('저장한 장소가 없는 것을 확인한 뒤 새로고침이 실패하면, 빈 안내를 그대로 둔다', async () => {
    jest.mocked(getSavedPlaces).mockResolvedValue([]);
    const screen = await renderScreen('places');
    jest.mocked(getSavedPlaces).mockRejectedValue(placesError);

    await act(async () => {
      screen.root.findByType(ScrollView).props.refreshControl.props.onRefresh();
    });
    await flush();

    expect(placesTabNotice(screen)).toEqual({
      empty: ['아직 저장한 장소가 없어요'],
      status: '',
      banner: ['장소를 불러오지 못했어요.'],
    });
  });
});

test('장소 검색이 실패하면 오류 문구를 보여 주고, 누르면 같은 검색어로 다시 검색한다', async () => {
  jest
    .mocked(searchSavedPlaces)
    .mockRejectedValueOnce({message: '검색하지 못했어요.'})
    .mockResolvedValue([]);
  const screen = await renderScreen('places');
  await submitSearch(screen, '성수');

  expect(gridErrorText(screen)).toContain('검색하지 못했어요.');
  expect(gridErrorText(screen)).toContain('다시 시도하기');

  await pressGridRetry(screen);

  expect(jest.mocked(searchSavedPlaces).mock.calls).toEqual([['성수'], ['성수']]);
  expect(gridErrorText(screen)).toBeNull();
});

test('게시물 검색이 실패하면 오류 문구를 보여 주고, 누르면 같은 검색어로 다시 검색한다', async () => {
  jest
    .mocked(searchSavedMedia)
    .mockRejectedValueOnce({message: '검색하지 못했어요.'})
    .mockResolvedValue({reels: [], nextCursor: null});
  const screen = await renderScreen('posts');
  await submitSearch(screen, '성수');

  expect(gridErrorText(screen)).toContain('검색하지 못했어요.');
  expect(gridErrorText(screen)).toContain('다시 시도하기');

  await pressGridRetry(screen);

  expect(jest.mocked(searchSavedMedia).mock.calls.map(([query]) => query)).toEqual(['성수', '성수']);
  expect(gridErrorText(screen)).toBeNull();
});

describe('GridStatusText', () => {
  async function render(props: Partial<React.ComponentProps<typeof GridStatusText>>) {
    let node!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      node = ReactTestRenderer.create(
        <GridStatusText
          isLoading={false}
          loadingText="불러오고 있어요."
          error={null}
          onRetry={jest.fn()}
          {...props}
        />,
      );
    });
    return node;
  }

  test('불러오는 중이면 안내 문구만 보여 주고 누를 수 없다', async () => {
    const node = await render({isLoading: true, error: '오류'});
    expect(JSON.stringify(node.toJSON())).toContain('불러오고 있어요.');
    expect(pressables(node.root)).toHaveLength(0);
  });

  test('오류가 있으면 오류 문구를 보여 주고, 누르면 onRetry를 부른다', async () => {
    const onRetry = jest.fn();
    const node = await render({error: '불러오지 못했어요.', onRetry});
    const json = JSON.stringify(node.toJSON());
    expect(json).toContain('불러오지 못했어요.');
    expect(json).toContain('다시 시도하기');
    await act(async () => pressables(node.root)[0].props.onPress());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test('불러오는 중도 오류도 아니면 아무것도 그리지 않는다', async () => {
    const node = await render({});
    expect(node.toJSON()).toBeNull();
  });
});
