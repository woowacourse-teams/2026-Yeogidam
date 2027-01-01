// 보관함의 최근 검색어: 기기에 저장해 둔 것을 불러오고, 검색하면 맨 앞에 더해 다시 저장하는지 확인한다.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import {captureSavedPlacesSearchSubmitted} from '../src/analytics/savedPlaceEvents';
import {resetSavedLibraryForTesting} from '../src/entities/info/savedLibraryStore';
import {getRecentSearches, setRecentSearches} from '../src/lib/searchHistoryStorage';
import {SavedBoxScreen} from '../src/pages/saved-box/SavedBoxScreen';
import {SavedPlacesHeader} from '../src/pages/saved-box/components/SavedPlacesHeader';
import {SavedPlacesSearchPanel} from '../src/pages/saved-box/components/SavedPlacesSearchPanel';
import {savedBoxScreenProps} from '../test-utils/savedBoxScreenProps';

jest.mock('posthog-react-native', () => ({usePostHog: () => null}));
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
  getRecentSearches: jest.fn(),
  setRecentSearches: jest.fn(),
}));
jest.mock('../src/entities/info/api', () => ({
  getSavedPlaces: jest.fn(() => Promise.resolve([])),
  deleteSavedPlaces: jest.fn(),
  searchSavedPlaces: jest.fn(() => Promise.resolve([])),
}));
jest.mock('../src/entities/content/api', () => ({
  getReelProcessingStatus: jest.fn(),
  normalizeInstagramContentUrl: (value: string) => value.trim(),
  saveContent: jest.fn(),
}));
jest.mock('../src/entities/content/history-api', () => ({
  getHistoryReelPlaceCount: jest.fn(),
  getHistoryReels: jest.fn(() => Promise.resolve({reels: [], nextCursor: null})),
}));
jest.mock('../src/entities/content/saved-media-api', () => ({
  getSavedMedia: jest.fn(() => Promise.resolve({reels: [], nextCursor: null})),
  deleteSavedMedia: jest.fn(),
  searchSavedMedia: jest.fn(() => Promise.resolve({reels: [], nextCursor: null})),
}));

// 첫 테스트는 화면 코드 변환 시간까지 포함되어 기본 5초를 넘길 수 있다.
jest.setTimeout(30_000);

const act = ReactTestRenderer.act;
let screen: ReactTestRenderer.ReactTestRenderer;

async function open() {
  await act(async () => {
    screen = ReactTestRenderer.create(<SavedBoxScreen {...savedBoxScreenProps} />);
  });
}

async function search(query: string) {
  await act(async () => screen.root.findByType(SavedPlacesHeader).props.onSubmitSearch(query, 'keyboard'));
}

/** 검색창을 눌러 펼친 검색 기록에 보이는 검색어입니다. */
async function shownSearches() {
  await act(async () => screen.root.findByType(SavedPlacesHeader).props.onOpenSearch());
  return screen.root.findByType(SavedPlacesSearchPanel).props.recentSearches;
}

beforeEach(() => {
  jest.useFakeTimers();
  resetSavedLibraryForTesting();
  jest.mocked(captureSavedPlacesSearchSubmitted).mockClear();
  jest.mocked(getRecentSearches).mockReset().mockResolvedValue([]);
  jest.mocked(setRecentSearches).mockReset().mockResolvedValue(undefined);
});

afterEach(async () => {
  await act(async () => screen.unmount());
  jest.clearAllTimers();
  jest.useRealTimers();
});

test('기기에 저장해 둔 검색어를 10개까지 보여 준다', async () => {
  const saved = Array.from({length: 12}, (_, index) => `검색어 ${index}`);
  jest.mocked(getRecentSearches).mockResolvedValue(saved);
  await open();

  expect(await shownSearches()).toEqual(saved.slice(0, 10));
});

test('검색하면 맨 앞에 더하고, 같은 검색어는 하나만 남기고, 10개까지 기기에 저장한다', async () => {
  const saved = ['성수', '카페', ...Array.from({length: 8}, (_, index) => `검색어 ${index}`)];
  jest.mocked(getRecentSearches).mockResolvedValue(saved);
  await open();

  await search('카페');
  expect(setRecentSearches).toHaveBeenLastCalledWith(['카페', '성수', ...saved.slice(2)]);

  await search('망원');
  const expected = ['망원', '카페', '성수', ...saved.slice(2, 9)];
  expect(setRecentSearches).toHaveBeenLastCalledWith(expected);
  expect(await shownSearches()).toEqual(expected);
});

test('기기에서 다 읽기 전에는 저장하지 않아, 저장해 둔 검색어를 지우지 않는다', async () => {
  let finish!: (searches: string[]) => void;
  jest.mocked(getRecentSearches).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await open();
  await search('망원');
  expect(setRecentSearches).not.toHaveBeenCalled();

  await act(async () => finish(['성수']));
  expect(await shownSearches()).toEqual(['성수']);
});

test('검색 기록을 누르면 그 검색어로 다시 검색한다', async () => {
  jest.mocked(getRecentSearches).mockResolvedValue(['성수', '카페']);
  await open();
  await shownSearches();

  await act(async () => screen.root.findByType(SavedPlacesSearchPanel).props.onSelectRecentSearch('카페'));

  expect(screen.root.findAllByType(SavedPlacesSearchPanel)).toHaveLength(0);
  expect(screen.root.findByType(SavedPlacesHeader).props.query).toBe('카페');
  expect(captureSavedPlacesSearchSubmitted).toHaveBeenCalledWith(
    null,
    expect.objectContaining({searchMethod: 'recent_search', resultCount: 0}),
  );
  expect(setRecentSearches).toHaveBeenLastCalledWith(['카페', '성수']);
});
