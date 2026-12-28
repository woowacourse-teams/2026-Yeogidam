import React from 'react';
import {View} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import {CategoryFilterChips} from '../src/components/CategoryFilterChips';
import {getHistoryReels} from '../src/entities/content/history-api';
import {clearRecentShares} from '../src/entities/content/recent-shares-poller';
import {getSavedMedia} from '../src/entities/content/saved-media-api';
import {getSavedPlaces} from '../src/entities/info/api';
import {resetSavedLibraryForTesting} from '../src/entities/info/savedLibraryStore';
import {resetSessionForTesting, setSession} from '../src/lib/auth/session';
import {RecentSharesSection} from '../src/pages/saved-box/components/RecentSharesSection';
import {SavedPlacesEmptyResult} from '../src/pages/saved-box/components/SavedPlacesEmptyResult';
import {SavedPlacesEmptyState} from '../src/pages/saved-box/components/SavedPlacesEmptyState';
import {SavedPlacesViewToggle} from '../src/pages/saved-box/components/SavedPlacesViewToggle';
import {SavedBoxScreen} from '../src/pages/saved-box/SavedBoxScreen';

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
}));
jest.mock('../src/lib/searchHistoryStorage', () => ({
  getRecentSearches: jest.fn(() => Promise.resolve([])),
  setRecentSearches: jest.fn(() => Promise.resolve()),
}));
jest.mock('../src/entities/info/api', () => ({
  getSavedPlaces: jest.fn(),
  deleteSavedPlaces: jest.fn(),
}));
jest.mock('../src/entities/content/api', () => ({
  getReelProcessingStatus: jest.fn(() => Promise.resolve(null)),
  normalizeInstagramContentUrl: (value: string) => value.trim(),
  saveContent: jest.fn(),
}));
jest.mock('../src/entities/content/history-api', () => ({
  getHistoryReels: jest.fn(),
  getHistoryReelPlaceCount: jest.fn(() => Promise.resolve(0)),
}));
jest.mock('../src/entities/content/saved-media-api', () => ({
  getSavedMedia: jest.fn(),
  deleteSavedMedia: jest.fn(),
}));
jest.mock('../src/lib/app-alert', () => ({showAlert: jest.fn()}));

async function renderScreen(element: React.ReactElement) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(element);
  });
  return renderer;
}

beforeEach(() => {
  resetSavedLibraryForTesting();
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue([]);
  jest.mocked(getSavedMedia).mockReset().mockResolvedValue({reels: [], nextCursor: null});
  jest.mocked(getHistoryReels).mockReset().mockResolvedValue({reels: [], nextCursor: null});
  clearRecentShares();
});

afterEach(() => {
  resetSessionForTesting();
});

describe('회원 빈 보관함', () => {
  test('최근 공유 줄과 토글을 보여 주고, 게시물 탭 자리에 빈 안내와 저장 방법 안내를 둔다', async () => {
    const onOpenGuide = jest.fn();
    const renderer = await renderScreen(
      <SavedBoxScreen onOpenDetail={jest.fn()} onOpenGuide={onOpenGuide} />,
    );

    expect(renderer.root.findAllByType(SavedPlacesEmptyState)).toHaveLength(0);
    expect(renderer.root.findAllByType(RecentSharesSection)).toHaveLength(1);
    expect(renderer.root.findAllByProps({accessibilityLabel: '링크 추가'}).length).toBeGreaterThan(0);
    expect(renderer.root.findAllByType(SavedPlacesViewToggle).length).toBeGreaterThan(0);
    const emptyResult = renderer.root.findByType(SavedPlacesEmptyResult);
    expect(emptyResult.props.title).toBe('담긴 게시물이 아직 없어요');

    const guide = renderer.root.findByProps({testID: 'saved-places-guide-card'});
    await ReactTestRenderer.act(async () => guide.props.onPress());
    expect(onOpenGuide).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('장소 탭은 장소 빈 안내를 보여 주고, 고를 카테고리가 없어 칩을 숨긴다', async () => {
    const renderer = await renderScreen(<SavedBoxScreen onOpenDetail={jest.fn()} />);

    await ReactTestRenderer.act(async () => {
      renderer.root.findAllByType(SavedPlacesViewToggle)[0].props.onChangeView('places');
    });

    expect(renderer.root.findByType(SavedPlacesEmptyResult).props.title).toBe(
      '아직 저장한 장소가 없어요',
    );
    expect(renderer.root.findAllByType(CategoryFilterChips)).toHaveLength(0);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('지금 탭에 고를 항목이 없으면 편집 버튼을 숨긴다', async () => {
    const renderer = await renderScreen(<SavedBoxScreen onOpenDetail={jest.fn()} />);

    for (const toggle of renderer.root.findAllByType(SavedPlacesViewToggle)) {
      expect(toggle.props.onPressEdit).toBeUndefined();
    }
    expect(renderer.root.findAllByProps({accessibilityLabel: '보관함 편집'})).toHaveLength(0);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('공유한 것이 있으면 저장 방법 안내는 두지 않는다', async () => {
    jest.mocked(getHistoryReels).mockResolvedValue({
      reels: [
        {
          id: '8',
          instagram_url: null,
          instagram_title: null,
          instagram_description: null,
          instagram_author_username: null,
          instagram_thumbnail_url: null,
          processing_status: 'PROCESSING',
          failure_reason: null,
          save_mode: null,
          created_at: '2026-12-20T00:00:00Z',
        },
      ],
      nextCursor: null,
    });
    jest.useFakeTimers();
    const renderer = await renderScreen(
      <SavedBoxScreen onOpenDetail={jest.fn()} onOpenGuide={jest.fn()} />,
    );
    expect(renderer.root.findByType(SavedPlacesEmptyResult).props.onOpenGuide).toBeDefined();

    // 최근 공유 목록을 읽어 오면 저장 방법 안내가 빠진다.
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(60_000);
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    });
    expect(renderer.root.findByType(SavedPlacesEmptyResult).props.onOpenGuide).toBeUndefined();
    await ReactTestRenderer.act(async () => renderer.unmount());
    jest.clearAllTimers();
    jest.useRealTimers();
  });
});

describe('비회원 보관함', () => {
  test('비어 있으면 로그인 안내를 보여 주고 최근 공유 줄은 그리지 않는다', async () => {
    await setSession({status: 'guest'});
    const renderer = await renderScreen(<SavedBoxScreen onOpenDetail={jest.fn()} />);

    expect(renderer.root.findAllByType(SavedPlacesEmptyState)).toHaveLength(1);
    expect(renderer.root.findAllByType(RecentSharesSection)).toHaveLength(0);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('장소가 있어도 최근 공유 줄은 그리지 않는다', async () => {
    await setSession({status: 'guest'});
    const places = [{id: '1', name: 'A', address: 'a', fullAddress: 'a'}];
    const renderer = await renderScreen(
      <SavedBoxScreen onOpenDetail={jest.fn()} places={places as never} />,
    );

    expect(renderer.root.findAllByType(SavedPlacesViewToggle).length).toBeGreaterThan(0);
    expect(renderer.root.findAllByType(RecentSharesSection)).toHaveLength(0);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('빈 화면은 로그인 버튼과 그 아래 저장 방법 안내를 제공한다', async () => {
    const onLogin = jest.fn();
    const renderer = await renderScreen(
      <SavedPlacesEmptyState onLogin={onLogin} onOpenGuide={jest.fn()} />,
    );

    const loginButton = renderer.root.findByProps({
      accessibilityLabel: '보관함 로그인',
    });
    const emptyContent = renderer.root.findAllByType(View)[0];
    expect(emptyContent.props.style.transform).toEqual([{translateY: -20}]);
    await ReactTestRenderer.act(async () => loginButton.props.onPress());
    expect(onLogin).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () =>
      loginButton.props.onLayout({
        nativeEvent: {layout: {y: 250, height: 48}},
      }),
    );
    const guide = renderer.root.findByProps({
      testID: 'saved-places-guide-overlay',
    });
    expect(guide.props.style[1].top).toBe(310);

    await ReactTestRenderer.act(async () => renderer.unmount());
  });
});
