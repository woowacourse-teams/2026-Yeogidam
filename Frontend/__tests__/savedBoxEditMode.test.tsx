// 보관함 편집 모드: 장소·게시물이 편집 상태(`isEditing`, `selectedIds`)를 같이 쓰게 바꾼 뒤(5단계) 탭별로 맞게 동작하는지 확인한다.
// 특히 삭제가 실패한 뒤 배너의 "재시도"가 확인을 받은 항목만 다시 지우는지 본다.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import {getHistoryReels} from '../src/entities/content/history-api';
import {clearRecentShares} from '../src/entities/content/recent-shares-poller';
import {deleteSavedMedia, getSavedMedia} from '../src/entities/content/saved-media-api';
import type {HistoryReel} from '../src/entities/content/types';
import {deleteSavedPlaces, getSavedPlaces} from '../src/entities/info/api';
import {refreshSavedPlaces, resetSavedLibraryForTesting} from '../src/entities/info/savedLibraryStore';
import {announce} from '../src/lib/accessibility';
import {showAlert} from '../src/lib/app-alert';
import {resetSessionForTesting} from '../src/lib/auth/session';
import {SavedBoxScreen} from '../src/pages/saved-box/SavedBoxScreen';
import {EditActionBar} from '../src/pages/saved-box/components/EditActionBar';
import {ErrorBanner} from '../src/pages/saved-box/components/ErrorBanner';
import {PlaceGrid} from '../src/pages/saved-box/components/PlaceGrid';
import {PostGrid} from '../src/pages/saved-box/components/PostGrid';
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
  getHistoryReelPlaceCount: jest.fn(),
  getHistoryReels: jest.fn(),
}));
jest.mock('../src/entities/content/saved-media-api', () => ({
  getSavedMedia: jest.fn(),
  deleteSavedMedia: jest.fn(),
  searchSavedMedia: jest.fn(),
}));
jest.mock('../src/lib/app-alert', () => ({showAlert: jest.fn()}));
jest.mock('../src/lib/accessibility', () => ({
  ...jest.requireActual('../src/lib/accessibility'),
  announce: jest.fn(),
}));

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
  mockCapture.mockClear();
  jest.mocked(announce).mockClear();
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
  resetSessionForTesting();
  jest.clearAllTimers();
  jest.useRealTimers();
});

async function renderScreen(
  view: 'places' | 'posts',
  onEditModeChange = jest.fn(),
  props: Partial<React.ComponentProps<typeof SavedBoxScreen>> = {},
) {
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SavedBoxScreen {...savedBoxScreenProps} onEditModeChange={onEditModeChange} {...props} />,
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

const pressedButtons = () =>
  mockCapture.mock.calls
    .filter(([name]) => name === 'button_pressed')
    .map(([, properties]) => properties.button_name);

/** 길게 눌러 편집을 시작하고 장소 하나를 골라 북마크 해제까지 누릅니다. */
async function deletePlace(screen: ReactTestRenderer.ReactTestRenderer, placeId = SHARED_ID) {
  await run(() => screen.root.findByType(PlaceGrid).props.onLongPressPlace());
  await run(() => screen.root.findByType(PlaceGrid).props.onTogglePlaceSelection(placeId));
  await run(() => screen.root.findByType(EditActionBar).props.onDelete());
  await pressAlertButton('북마크 해제');
}

const DELETE_ERROR = {
  status: 500,
  errorCode: 'COMMON500',
  message: '삭제하지 못했어요.',
  retryable: true,
};

/** 길게 눌러 편집을 시작하고 게시물 하나를 골라 삭제까지 누릅니다. */
async function deletePost(screen: ReactTestRenderer.ReactTestRenderer) {
  await run(() => screen.root.findByType(PostGrid).props.onLongPressReel());
  await run(() => screen.root.findByType(PostGrid).props.onToggleReelSelection(reel.id));
  await run(() => screen.root.findByType(EditActionBar).props.onDelete());
  await pressAlertButton('삭제');
}

test('게시물 삭제가 실패한 뒤 "재시도"를 누르면 장소가 아니라 그 게시물을 다시 지운다', async () => {
  jest.mocked(deleteSavedMedia).mockRejectedValueOnce(DELETE_ERROR).mockResolvedValueOnce(undefined);
  const screen = await renderScreen('posts');
  await deletePost(screen);

  // 실패하면 편집과 선택은 남는다.
  expect(screen.root.findByType(EditActionBar).props.selectedCount).toBe(1);
  expect(screen.root.findByType(PostGrid).props.selectedReelIds).toEqual(new Set([reel.id]));
  const banner = screen.root.findByType(ErrorBanner);
  expect(banner.props.message).toBe('삭제하지 못했어요.');
  mockCapture.mockClear();

  await run(() => banner.props.onRetry());

  expect(pressedButtons()).toEqual(['retry_delete']);
  expect(jest.mocked(deleteSavedMedia).mock.calls).toEqual([[[reel.id]], [[reel.id]]]);
  expect(deleteSavedPlaces).not.toHaveBeenCalled();
  expect(screen.root.findAllByType(ErrorBanner)).toHaveLength(0);
  expect(screen.root.findAllByType(EditActionBar)).toHaveLength(0);
});

test('게시물 삭제가 실패한 뒤 장소를 골라도, "재시도"는 확인을 받은 게시물만 다시 지운다', async () => {
  jest.mocked(deleteSavedMedia).mockRejectedValueOnce(DELETE_ERROR).mockResolvedValueOnce(undefined);
  const screen = await renderScreen('posts');
  await deletePost(screen);
  await changeView(screen, 'places');
  await run(() => screen.root.findByType(PlaceGrid).props.onLongPressPlace());
  await run(() => screen.root.findByType(PlaceGrid).props.onTogglePlaceSelection(SHARED_ID));

  await run(() => screen.root.findByType(ErrorBanner).props.onRetry());

  expect(deleteSavedMedia).toHaveBeenCalledTimes(2);
  expect(deleteSavedPlaces).not.toHaveBeenCalled();
  // 다 지우면 처음 지울 때처럼 편집을 끝낸다. 새로 고른 장소는 지우지 않고 선택만 풀린다.
  expect(screen.root.findAllByType(EditActionBar)).toHaveLength(0);
  expect(screen.root.findByType(PlaceGrid).props.selectedPlaceIds.size).toBe(0);
});

test.each([
  ['places', '북마크 해제', ['delete_selected', 'delete_confirm_ok'], 'delete_confirm', 'saved_places_delete'],
  ['posts', '삭제', ['post_delete_selected', 'post_delete_confirm_ok'], 'post_delete_confirm', 'saved_posts_delete'],
] as const)('%s 탭의 삭제는 탭별 분석 이름으로 남는다', async (view, confirm, buttons, modal, action) => {
  jest.mocked(deleteSavedMedia).mockResolvedValue(undefined);
  const screen = await renderScreen(view);
  await run(() => screen.root.findAllByType(SavedPlacesViewToggle)[0].props.onPressEdit());
  await run(() => {
    if (view === 'places') screen.root.findByType(PlaceGrid).props.onTogglePlaceSelection(SHARED_ID);
    else screen.root.findByType(PostGrid).props.onToggleReelSelection(SHARED_ID);
  });
  mockCapture.mockClear();

  await run(() => screen.root.findByType(EditActionBar).props.onDelete());
  await pressAlertButton(confirm);

  expect(pressedButtons()).toEqual(buttons);
  const events = mockCapture.mock.calls.filter(([name]) => name !== 'button_pressed');
  expect(JSON.stringify(events)).toContain(`"${modal}"`);
  expect(events).toContainEqual([
    'action_finished',
    expect.objectContaining({action_name: action, count: 1}),
  ]);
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

test.each([
  ['places', ['edit_start', 'toggle_place_selection', 'toggle_place_selection', 'edit_cancel', 'edit_long_press']],
  ['posts', ['post_edit_start', 'toggle_post_selection', 'toggle_post_selection', 'post_edit_cancel', 'post_edit_long_press']],
] as const)('%s 탭의 편집 동작은 탭별 분석 이름으로 남는다', async (view, names) => {
  const screen = await renderScreen(view);
  const toggleEdit = () => screen.root.findAllByType(SavedPlacesViewToggle)[0].props.onPressEdit();
  const toggleSelection = () => {
    if (view === 'places') screen.root.findByType(PlaceGrid).props.onTogglePlaceSelection(SHARED_ID);
    else screen.root.findByType(PostGrid).props.onToggleReelSelection(SHARED_ID);
  };
  mockCapture.mockClear();

  await run(toggleEdit);
  await run(toggleSelection);
  expect(screen.root.findByType(EditActionBar).props.selectedCount).toBe(1);
  await run(toggleSelection);
  expect(screen.root.findByType(EditActionBar).props.selectedCount).toBe(0);
  await run(toggleEdit);
  await run(() => {
    if (view === 'places') screen.root.findByType(PlaceGrid).props.onLongPressPlace();
    else screen.root.findByType(PostGrid).props.onLongPressReel();
  });

  expect(pressedButtons()).toEqual(names);
});

test.each([
  ['places', '편집 모드. 북마크를 해제할 장소를 두 번 탭해 고른 뒤 화면 아래 북마크 해제 버튼을 눌러요'],
  ['posts', '편집 모드. 삭제할 게시물을 두 번 탭해 고른 뒤 화면 아래 삭제하기 버튼을 눌러요'],
] as const)('%s 탭에서 편집을 시작하고 마칠 때 스크린 리더로 알린다', async (view, message) => {
  const screen = await renderScreen(view);
  const toggleEdit = () => screen.root.findAllByType(SavedPlacesViewToggle)[0].props.onPressEdit();
  expect(announce).not.toHaveBeenCalled();

  await run(toggleEdit);
  expect(jest.mocked(announce).mock.calls).toEqual([[message]]);

  await run(toggleEdit);
  expect(jest.mocked(announce).mock.calls).toEqual([[message], ['편집을 마쳤어요']]);
});

test('편집 중에 보관함을 떠나면 편집이 끝났다고 알린다', async () => {
  const onEditModeChange = jest.fn();
  const screen = await renderScreen('places', onEditModeChange);
  await run(() => screen.root.findByType(PlaceGrid).props.onLongPressPlace());
  onEditModeChange.mockClear();

  await act(async () => screen.unmount());
  renderer = null;

  expect(onEditModeChange.mock.calls).toEqual([[false]]);
});

test('지우는 동안에는 하단 버튼을 다시 눌러도 확인 창을 띄우지 않는다', async () => {
  let finish!: () => void;
  jest.mocked(deleteSavedPlaces).mockReturnValue(
    new Promise(resolve => { finish = () => resolve(undefined as never); }),
  );
  const screen = await renderScreen('places');
  await deletePlace(screen);
  expect(screen.root.findByType(EditActionBar).props.isDeleting).toBe(true);
  jest.mocked(showAlert).mockClear();

  await run(() => screen.root.findByType(EditActionBar).props.onDelete());
  expect(showAlert).not.toHaveBeenCalled();
  expect(deleteSavedPlaces).toHaveBeenCalledTimes(1);

  await run(finish);
  expect(screen.root.findAllByType(EditActionBar)).toHaveLength(0);
});

test.each(['AUTH401_001', 'AUTH401_002'])(
  '장소를 지우다 로그인이 만료되면(%s) 배너로 알리고 로그인 화면을 연다',
  async errorCode => {
    jest.mocked(deleteSavedPlaces).mockRejectedValue({
      status: 401, errorCode, message: '로그인이 만료됐어요.', retryable: true,
    });
    const onAuthenticationRequired = jest.fn();
    const screen = await renderScreen('places', undefined, {onAuthenticationRequired});

    await deletePlace(screen);

    expect(onAuthenticationRequired).toHaveBeenCalledTimes(1);
    expect(screen.root.findByType(ErrorBanner).props.message).toBe('로그인이 만료됐어요.');
  },
);

test('고른 뒤 다시 받은 저장 장소에 그 장소가 없으면 지우지 않고 배너로 알린다', async () => {
  const other = {...savedPlaces[0], id: 'saved-2', place: {...savedPlaces[0].place, id: '102'}};
  const screen = await renderScreen('places');
  await run(() => screen.root.findByType(PlaceGrid).props.onLongPressPlace());
  await run(() => screen.root.findByType(PlaceGrid).props.onTogglePlaceSelection(SHARED_ID));
  jest.mocked(getSavedPlaces).mockResolvedValue([other]);
  await run(() => refreshSavedPlaces().catch(() => undefined));

  await run(() => screen.root.findByType(EditActionBar).props.onDelete());
  await pressAlertButton('북마크 해제');

  expect(deleteSavedPlaces).not.toHaveBeenCalled();
  const banner = screen.root.findByType(ErrorBanner);
  expect(banner.props.message).toBe('요청 내용을 확인해주세요.');
  expect(banner.props.onRetry).toBeUndefined();
  expect(screen.root.findByType(EditActionBar).props.selectedCount).toBe(1);
});
