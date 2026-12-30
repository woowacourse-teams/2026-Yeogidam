// @render-scenario 보관함
// @render-keys savedBox.
// @render-paths src/pages/saved-box/, src/components/place/, src/components/PostCard.tsx, src/components/SearchBar.tsx, src/components/CategoryFilterChips.tsx
// @render-device 장소 100곳 이상 보관함에서 스크롤 — JS FPS·드롭 프레임·50ms 이상 긴 작업 수(Perf Monitor, Performance 패널) / 링크 저장 창 입력·카테고리 칩·편집 선택 — 동작 1회당 커밋 시간(React DevTools Profiler)
// 보관함 화면에서 사용자가 하는 동작마다 React가 몇 번 커밋하고, 장소 행·게시물 카드를 몇 번 다시 그리는지 잰다.
// 이 파일은 회귀를 막는 기대값 검사가 아니라 측정용이다. 값은 recordRenderMetric으로 남기고
// (npm run metrics:full, PR 코멘트에 전후 비교로 나온다), expect는 동작이 실제로 일어났는지만 확인한다.
// 리렌더 회귀를 막는 기대값 검사는 savedPlacesIdleRenderCount.test.tsx에 있다.
// 보관함 폴더·컴포넌트 이름이 바뀌면 이 파일의 import도 함께 바꾼다.
import React, {Profiler} from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {ScrollView} from 'react-native';

import {CategoryFilterChips} from '../src/components/CategoryFilterChips';
import {PostCard} from '../src/components/PostCard';
import {PlaceListRow} from '../src/components/place/PlaceListRow';
import {SearchBar} from '../src/components/SearchBar';
import {getHistoryReels} from '../src/entities/content/history-api';
import {clearRecentShares} from '../src/entities/content/recent-shares-poller';
import {getSavedMedia} from '../src/entities/content/saved-media-api';
import type {HistoryReel} from '../src/entities/content/types';
import {getSavedPlaces} from '../src/entities/info/api';
import {resetSavedLibraryForTesting} from '../src/entities/info/savedLibraryStore';
import {SavedBoxScreen} from '../src/pages/saved-box/SavedBoxScreen';
import {PlaceGrid} from '../src/pages/saved-box/components/PlaceGrid';
import {SavedPlacesHeader} from '../src/pages/saved-box/components/SavedPlacesHeader';
import {SavedPlacesLinkDialog} from '../src/pages/saved-box/components/SavedPlacesLinkDialog';
import {SavedPlacesViewToggle} from '../src/pages/saved-box/components/SavedPlacesViewToggle';
import {recordRenderMetric} from '../test-utils/renderMetrics';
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
}));
jest.mock('../src/lib/searchHistoryStorage', () => ({
  getRecentSearches: jest.fn(() => Promise.resolve([])),
  setRecentSearches: jest.fn(() => Promise.resolve()),
}));
jest.mock('../src/entities/info/api', () => ({
  getSavedPlaces: jest.fn(),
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
  getHistoryReels: jest.fn(),
}));
jest.mock('../src/entities/content/saved-media-api', () => ({
  getSavedMedia: jest.fn(),
  deleteSavedMedia: jest.fn(),
  searchSavedMedia: jest.fn(() => Promise.resolve({reels: [], nextCursor: null})),
}));
// 행·카드가 몇 번 그려지는지 세기 위해 실제 컴포넌트를 jest.fn으로 감싼다.
jest.mock('../src/components/place/PlaceListRow', () => {
  const actual = jest.requireActual('../src/components/place/PlaceListRow');
  return {...actual, PlaceListRow: jest.fn(actual.PlaceListRow)};
});
jest.mock('../src/components/PostCard', () => {
  const actual = jest.requireActual('../src/components/PostCard');
  return {...actual, PostCard: jest.fn(actual.PostCard)};
});

const PLACE_COUNT = 150;
const POST_COUNT = 60;
const SETTLE_MS = 20_000;
const SCROLL_EVENTS = 10;
const LINK_TEXT = 'https://www.instagram.com/reel/abc/';
const SEARCH_TEXT = '성수 카페';

// 절반은 카페, 절반은 한식이라 카테고리 칩을 고르면 목록이 절반으로 줄어든다.
const savedPlaces = Array.from({length: PLACE_COUNT}, (_, index) => ({
  id: `saved-${index}`,
  createdAt: '2026-11-08T00:00:00Z',
  place: {
    id: `place-${index}`,
    name: `장소 ${index}`,
    latitude: 37.5,
    longitude: 127,
    categoryCode: index % 2 === 0 ? 'CAFE' : 'KOREAN',
  },
})) as Awaited<ReturnType<typeof getSavedPlaces>>;

const makeReel = (index: number): HistoryReel => ({
  id: `${index + 1}`,
  instagram_url: `https://www.instagram.com/reel/${index}/`,
  instagram_title: null,
  instagram_description: '성수 카페 모음',
  instagram_author_username: 'yeogidam',
  instagram_thumbnail_url: `https://cdn.example.com/${index}.jpg`,
  processing_status: 'COMPLETED',
  failure_reason: null,
  save_mode: null,
  created_at: '2026-10-16T00:00:00Z',
});
const recentReels = Array.from({length: 5}, (_, index) => makeReel(index));
const savedReels = Array.from({length: POST_COUNT}, (_, index) =>
  makeReel(100 + index),
);

const act = ReactTestRenderer.act;

// 첫 테스트는 화면 코드 변환 시간까지 포함되어, 캐시가 빈 CI에서 기본 5초를 넘길 수 있다.
jest.setTimeout(30_000);

async function tick(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

async function settle(ms = SETTLE_MS) {
  for (let elapsed = 0; elapsed < ms; elapsed += 1000) {
    await tick(1000);
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  resetSavedLibraryForTesting();
  clearRecentShares();
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue(savedPlaces);
  jest
    .mocked(getSavedMedia)
    .mockReset()
    .mockResolvedValue({reels: savedReels, nextCursor: null});
  jest.mocked(getHistoryReels).mockReset().mockImplementation(async () => ({
    reels: recentReels.map(reel => ({...reel})),
    nextCursor: null,
  }));
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

async function renderScreen(view: 'places' | 'posts') {
  const profile = {commits: 0};
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <Profiler id="SavedBoxScreen" onRender={() => { profile.commits += 1; }}>
        <SavedBoxScreen {...savedBoxScreenProps} />
      </Profiler>,
    );
  });
  await act(async () => {
    renderer.root.findByType(SavedPlacesViewToggle).props.onChangeView(view);
  });
  await settle();

  // 측정 구간만 세도록 지금까지의 횟수를 비운다.
  const reset = () => {
    profile.commits = 0;
    jest.mocked(PlaceListRow).mockClear();
    jest.mocked(PostCard).mockClear();
  };
  reset();
  const counts = () => ({
    commits: profile.commits,
    rows: jest.mocked(PlaceListRow).mock.calls.length,
    cards: jest.mocked(PostCard).mock.calls.length,
  });
  const cleanup = async () => {
    await act(async () => renderer.unmount());
  };
  return {renderer, reset, counts, cleanup};
}

test(`장소 ${PLACE_COUNT}곳이 있는 장소 탭은 행을 몇 개 한꺼번에 그리나`, async () => {
  const {renderer, cleanup} = await renderScreen('places');

  const mounted = renderer.root.findAllByType(PlaceListRow).length;
  recordRenderMetric(
    'savedBox.places.mountedRows',
    `보관함 장소 ${PLACE_COUNT}곳 중 한꺼번에 그려진 행`,
    mounted,
  );

  expect(mounted).toBeGreaterThan(0);
  await cleanup();
});

test(`게시물 ${POST_COUNT}개가 있는 게시물 탭은 카드를 몇 개 한꺼번에 그리나`, async () => {
  const {renderer, cleanup} = await renderScreen('posts');

  const mounted = renderer.root.findAllByType(PostCard).length;
  recordRenderMetric(
    'savedBox.posts.mountedCards',
    `보관함 게시물 ${POST_COUNT}개 중 한꺼번에 그려진 카드`,
    mounted,
  );

  expect(mounted).toBeGreaterThan(0);
  await cleanup();
});

test('장소 ↔ 게시물 탭을 오가는 동안', async () => {
  const {renderer, reset, counts, cleanup} = await renderScreen('places');
  reset();

  for (const view of ['posts', 'places'] as const) {
    await act(async () => {
      renderer.root.findByType(SavedPlacesViewToggle).props.onChangeView(view);
    });
  }

  const {commits, rows, cards} = counts();
  recordRenderMetric('savedBox.toggle.commits', '보관함 탭 전환 2번 중 React 커밋', commits);
  recordRenderMetric('savedBox.toggle.rowRenders', '보관함 탭 전환 2번 중 장소 행 렌더', rows);
  recordRenderMetric('savedBox.toggle.cardRenders', '보관함 탭 전환 2번 중 게시물 카드 렌더', cards);

  expect(renderer.root.findAllByType(PlaceGrid)).toHaveLength(1);
  await cleanup();
});

test('카테고리 칩을 골랐다가 전체로 되돌리는 동안', async () => {
  const {renderer, reset, counts, cleanup} = await renderScreen('places');
  reset();

  const chips = () => renderer.root.findAllByType(CategoryFilterChips);
  await act(async () => {
    chips()[0].props.onSelectCategory('카페');
  });
  const filtered = renderer.root.findAllByType(PlaceListRow).length;
  await act(async () => {
    chips()[0].props.onSelectCategory('전체');
  });

  const {commits, rows} = counts();
  recordRenderMetric('savedBox.category.commits', '카테고리 칩 2번 선택 중 React 커밋', commits);
  recordRenderMetric('savedBox.category.rowRenders', `카테고리 칩 2번 선택 중 장소 행 렌더 (장소 ${PLACE_COUNT}곳)`, rows);

  expect(filtered).toBe(PLACE_COUNT / 2);
  await cleanup();
});

test(`목록을 ${SCROLL_EVENTS}번 스크롤하는 동안`, async () => {
  const {renderer, reset, counts, cleanup} = await renderScreen('places');
  reset();

  const scroll = renderer.root.findAllByType(ScrollView)[0];
  for (let i = 1; i <= SCROLL_EVENTS; i += 1) {
    await act(async () => {
      scroll.props.onScroll({
        nativeEvent: {
          contentOffset: {x: 0, y: i * 80},
          contentSize: {width: 390, height: 20_000},
          layoutMeasurement: {width: 390, height: 800},
        },
      });
    });
  }

  const {commits, rows} = counts();
  recordRenderMetric('savedBox.scroll.commits', `보관함 스크롤 이벤트 ${SCROLL_EVENTS}번 중 React 커밋`, commits);
  recordRenderMetric('savedBox.scroll.rowRenders', `보관함 스크롤 이벤트 ${SCROLL_EVENTS}번 중 장소 행 렌더`, rows);

  expect(renderer.root.findAllByType(PlaceListRow).length).toBeGreaterThan(0);
  await cleanup();
});

test('편집 모드에서 장소 하나를 선택하는 동안', async () => {
  const {renderer, reset, counts, cleanup} = await renderScreen('places');
  const grid = () => renderer.root.findByType(PlaceGrid);
  await act(async () => {
    grid().props.onLongPressPlace();
  });
  reset();

  await act(async () => {
    grid().props.onTogglePlaceSelection('place-0');
  });

  const {commits, rows} = counts();
  recordRenderMetric('savedBox.select.commits', '편집 모드에서 장소 1개 선택 중 React 커밋', commits);
  recordRenderMetric('savedBox.select.rowRenders', `편집 모드에서 장소 1개 선택 중 장소 행 렌더 (장소 ${PLACE_COUNT}곳)`, rows);

  expect(grid().props.selectedPlaceIds.has('place-0')).toBe(true);
  await cleanup();
});

test(`링크 저장 창에 링크를 한 글자씩 ${LINK_TEXT.length}번 입력하는 동안`, async () => {
  const {renderer, reset, counts, cleanup} = await renderScreen('places');
  await act(async () => {
    // 최근 공유 줄을 컴포넌트 이름이 아니라 props로 찾는다. 리팩토링 효과 측정이 이 테스트를 기준 커밋 코드에도 돌리므로,
    // 그 사이 파일·컴포넌트 이름이 바뀌어도(RecentShares → RecentSharesSection) 양쪽에서 같은 동작을 잴 수 있다.
    // #816부터는 입력창을 최근 공유 줄이 직접 열어 onPressAdd가 없으므로 "링크 추가" 버튼을 누른다.
    const [opener] = renderer.root.findAll(
      node =>
        (typeof node.type === 'function' &&
          typeof node.props.onPressAdd === 'function' &&
          typeof node.props.onPressViewAll === 'function') ||
        (node.props.accessibilityLabel === '링크 추가' &&
          typeof node.props.onPress === 'function'),
    );
    if (typeof opener.props.onPressAdd === 'function') opener.props.onPressAdd();
    else opener.props.onPress();
  });
  reset();

  for (let i = 1; i <= LINK_TEXT.length; i += 1) {
    await act(async () => {
      renderer.root
        .findByType(SavedPlacesLinkDialog)
        .props.onChangeValue(LINK_TEXT.slice(0, i));
    });
  }

  const {commits, rows} = counts();
  recordRenderMetric('savedBox.linkInput.commits', `링크 ${LINK_TEXT.length}글자 입력 중 React 커밋`, commits);
  recordRenderMetric('savedBox.linkInput.rowRenders', `링크 ${LINK_TEXT.length}글자 입력 중 장소 행 렌더 (장소 ${PLACE_COUNT}곳)`, rows);

  const dialog = renderer.root.findByType(SavedPlacesLinkDialog);
  expect(dialog.props.visible).toBe(true);
  expect(dialog.props.value).toBe(LINK_TEXT);
  await cleanup();
});

test(`검색창에 "${SEARCH_TEXT}"를 입력하는 동안`, async () => {
  const {renderer, reset, counts, cleanup} = await renderScreen('places');
  await act(async () => {
    renderer.root.findByType(SavedPlacesHeader).props.onOpenSearch();
  });
  await settle(1000);
  reset();

  const typed = Array.from(SEARCH_TEXT).map((_, i) => SEARCH_TEXT.slice(0, i + 1));
  for (const value of typed) {
    await act(async () => {
      // 입력 중 글자는 헤더가 들고 있다(#761). 검색 기록 패널은 그 아래에 펼쳐진다.
      const header = renderer.root.findByType(SavedPlacesHeader);
      header.findByType(SearchBar).props.onChangeText(value);
    });
  }

  const {commits, rows} = counts();
  recordRenderMetric('savedBox.searchInput.commits', `보관함 검색어 ${typed.length}번 입력 중 React 커밋`, commits);
  recordRenderMetric('savedBox.searchInput.rowRenders', `보관함 검색어 ${typed.length}번 입력 중 장소 행 렌더`, rows);

  expect(
    renderer.root.findByType(SavedPlacesHeader).findByType(SearchBar).props.value,
  ).toBe(SEARCH_TEXT);
  await cleanup();
});
