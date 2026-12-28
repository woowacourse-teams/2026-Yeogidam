// 보관함 편집 모드: 장소·게시물이 편집 상태(`isEditing`, `selectedIds`)를 같이 쓰게 바꾼 뒤(5단계) 탭별로 맞게 동작하는지 확인한다.
// 특히 게시물 삭제가 실패한 뒤 배너의 "재시도"가 장소 삭제로 이어지지 않는지 본다(삭제 함수의 탭 조건).
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import {getHistoryReels} from '../src/entities/content/history-api';
import {clearRecentShares} from '../src/entities/content/recent-shares-poller';
import {deleteSavedMedia, getSavedMedia} from '../src/entities/content/saved-media-api';
import type {HistoryReel} from '../src/entities/content/types';
import {deleteSavedPlaces, getSavedPlaces} from '../src/entities/info/api';
import {resetSavedLibraryForTesting} from '../src/entities/info/savedLibraryStore';
import {showAlert} from '../src/lib/app-alert';
import {SavedBoxScreen} from '../src/pages/saved-box/SavedBoxScreen';
import {EditActionBar} from '../src/pages/saved-box/components/EditActionBar';
import {ErrorBanner} from '../src/pages/saved-box/components/ErrorBanner';
import {PlaceGrid} from '../src/pages/saved-box/components/PlaceGrid';
import {PostGrid} from '../src/pages/saved-box/components/PostGrid';
import {SavedPlacesViewToggle} from '../src/pages/saved-box/components/SavedPlacesViewToggle';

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
jest.mock('../src/lib/app-alert', () => ({showAlert: jest.fn()}));

// 첫 테스트는 화면 코드 변환 시간까지 포함되어 기본 5초를 넘길 수 있다.
jest.setTimeout(30_000);

const act = ReactTestRenderer.act;

// 서버의 장소 ID와 게시물 ID는 둘 다 숫자라 겹칠 수 있다. 일부러 같게 두어, 게시물 선택이 장소 삭제로 넘어가면 실제로 지워지게 한다.
const SHARED_ID = '101';
const savedPlaces = [
  {
    id: 'saved-1',
    createdAt: '2026-11-08T00:00:00Z',
    place: {id: SHARED_ID, name: '성수 카페', latitude: 37.5, longitude: 127, categoryCode: 'CAFE'},
  },
] as Awaited<ReturnType<typeof getSavedPlaces>>;

const reel: HistoryReel = {
  id: SHARED_ID,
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
  jest.mocked(showAlert).mockReset();
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue(savedPlaces);
  jest.mocked(deleteSavedPlaces).mockReset().mockResolvedValue(undefined as never);
  jest.mocked(getSavedMedia).mockReset().mockResolvedValue({reels: [reel], nextCursor: null});
  jest.mocked(deleteSavedMedia).mockReset();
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

async function renderScreen(view: 'places' | 'posts', onEditModeChange = jest.fn()) {
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SavedBoxScreen onOpenDetail={jest.fn()} onEditModeChange={onEditModeChange} />,
    );
  });
  await flush();
  await changeView(renderer!, view);
  return renderer!;
}

async function changeView(screen: ReactTestRenderer.ReactTestRenderer, view: 'places' | 'posts') {
  await act(async () => {
    screen.root.findByType(SavedPlacesViewToggle).props.onChangeView(view);
  });
  await flush();
}

async function run(fn: () => void) {
  await act(async () => {
    fn();
  });
  await flush();
}

/** 마지막 확인 창에서 이름이 text인 버튼을 누릅니다. */
async function pressAlertButton(text: string) {
  const buttons = jest.mocked(showAlert).mock.calls.at(-1)?.[2] ?? [];
  const button = buttons.find(item => item.text === text);
  if (!button?.onPress) throw new Error(`확인 창에 "${text}" 버튼이 없습니다.`);
  await run(() => button.onPress!());
}

test('게시물 삭제가 실패한 뒤 "재시도"를 눌러도 장소 삭제를 부르지 않고, 편집과 선택은 남는다', async () => {
  jest.mocked(deleteSavedMedia).mockRejectedValue({
    status: 500,
    errorCode: 'COMMON500',
    message: '삭제하지 못했어요.',
    retryable: true,
  });
  const screen = await renderScreen('posts');

  await run(() => screen.root.findByType(PostGrid).props.onLongPressReel());
  await run(() => screen.root.findByType(PostGrid).props.onToggleReelSelection(reel.id));
  await run(() => screen.root.findByType(EditActionBar).props.onDelete());
  await pressAlertButton('삭제');

  expect(deleteSavedMedia).toHaveBeenCalledWith([reel.id]);
  const banner = screen.root.findByType(ErrorBanner);
  expect(banner.props.message).toBe('삭제하지 못했어요.');

  await run(() => banner.props.onRetry());

  expect(deleteSavedPlaces).not.toHaveBeenCalled();
  // ID가 겹치지 않아도 재시도가 장소 삭제로 넘어가면 "요청 내용을 확인해주세요." 오류로 바뀐다. 처음 오류가 그대로여야 한다.
  const bannerAfterRetry = screen.root.findByType(ErrorBanner);
  expect(bannerAfterRetry.props.message).toBe('삭제하지 못했어요.');
  expect(bannerAfterRetry.props.onRetry).toBeDefined();
  const bar = screen.root.findByType(EditActionBar);
  expect(bar.props.kind).toBe('posts');
  expect(bar.props.selectedCount).toBe(1);
  expect(screen.root.findByType(PostGrid).props.selectedReelIds).toEqual(new Set([reel.id]));
});

test('편집 중에 탭을 바꾸면 하단 버튼이 사라지고, 편집이 끝났다고 한 번 알린다', async () => {
  const onEditModeChange = jest.fn();
  const screen = await renderScreen('places', onEditModeChange);

  await run(() => screen.root.findByType(PlaceGrid).props.onLongPressPlace());
  await run(() => screen.root.findByType(PlaceGrid).props.onTogglePlaceSelection(SHARED_ID));
  expect(screen.root.findAllByType(EditActionBar)).toHaveLength(1);
  onEditModeChange.mockClear();

  await changeView(screen, 'posts');

  expect(screen.root.findAllByType(EditActionBar)).toHaveLength(0);
  expect(onEditModeChange.mock.calls).toEqual([[false]]);
  expect(screen.root.findByType(PostGrid).props.isEditing).toBe(false);
  expect(screen.root.findByType(PostGrid).props.selectedReelIds.size).toBe(0);
});

test.each([
  ['places', 'PlaceGrid'],
  ['posts', 'PostGrid'],
] as const)('%s 탭에서 길게 누르면 그 탭의 하단 버튼이 뜬다', async (view, gridName) => {
  const onEditModeChange = jest.fn();
  const screen = await renderScreen(view, onEditModeChange);

  await run(() => {
    if (gridName === 'PlaceGrid') screen.root.findByType(PlaceGrid).props.onLongPressPlace();
    else screen.root.findByType(PostGrid).props.onLongPressReel();
  });

  const bar = screen.root.findByType(EditActionBar);
  expect(bar.props.kind).toBe(view);
  expect(bar.props.selectedCount).toBe(0);
  expect(onEditModeChange).toHaveBeenLastCalledWith(true);
});
