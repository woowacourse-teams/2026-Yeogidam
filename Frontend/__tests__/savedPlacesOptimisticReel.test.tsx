import React from 'react';
import {Text} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import {saveContent} from '../src/entities/content/api';
import {getHistoryReelPlaceCount, getHistoryReels} from '../src/entities/content/history-api';
import {clearRecentShares} from '../src/entities/content/recent-shares-poller';
import {showAlert} from '../src/lib/app-alert';
import {setSharedSaveState} from '../src/lib/reel-save-state';
import type {HistoryReel} from '../src/entities/content/types';
import {getSavedPlaces} from '../src/entities/info/api';
import {resetSavedLibraryForTesting} from '../src/entities/info/savedLibraryStore';
import {SavedPlacesLinkDialog} from '../src/pages/saved-box/components/SavedPlacesLinkDialog';
import {RecentSharesSection} from '../src/pages/saved-box/components/RecentSharesSection';
import {SavedBoxScreen} from '../src/pages/saved-box/SavedBoxScreen';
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
}));
jest.mock('../src/lib/searchHistoryStorage', () => ({
  getRecentSearches: jest.fn(() => Promise.resolve([])),
  setRecentSearches: jest.fn(() => Promise.resolve()),
}));
jest.mock('../src/entities/info/api', () => ({
  getSavedPlaces: jest.fn(() => Promise.resolve([])),
  deleteSavedPlaces: jest.fn(),
}));
jest.mock('../src/entities/content/api', () => ({
  getReelProcessingStatus: jest.fn(() => Promise.resolve(null)),
  normalizeInstagramContentUrl: (value: string) => value.trim(),
  saveContent: jest.fn(),
}));
jest.mock('../src/entities/content/history-api', () => ({
  getHistoryReels: jest.fn(),
  getHistoryReelDetail: jest.fn(() => Promise.reject(new Error('unused'))),
  getHistoryReelPlaceCount: jest.fn(),
}));
jest.mock('../src/lib/app-alert', () => ({showAlert: jest.fn()}));

const LINK = 'https://www.instagram.com/reel/abc/';
// 서버에 저장된 장소. id는 보관함에서의 ID, place.id는 장소 ID다.
const savedPlaces = [
  {id: 'saved-1', createdAt: '2026-11-08T00:00:00Z', place: {id: '1', name: 'A', latitude: 37.5, longitude: 127, categoryCode: 'CAFE'}},
] as Awaited<ReturnType<typeof getSavedPlaces>>;

const serverReel = (id: string): HistoryReel => ({
  id,
  instagram_url: LINK,
  instagram_title: null,
  instagram_description: '성수 카페',
  instagram_author_username: 'yeogidam',
  instagram_thumbnail_url: `https://cdn.example.com/${id}.jpg`,
  processing_status: 'PROCESSING',
  failure_reason: null,
  save_mode: null,
  created_at: '2026-11-06T00:00:00Z',
});

async function tick(ms: number) {
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

async function renderAndSave() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SavedBoxScreen {...savedBoxScreenProps} />,
    );
  });
  // 사용자처럼 최근 공유 줄의 "+ 링크 추가"를 눌러 입력창을 연 뒤 저장합니다.
  await ReactTestRenderer.act(async () => {
    renderer.root.findByProps({accessibilityLabel: '링크 추가'}).props.onPress();
  });
  expect(renderer.root.findByType(SavedPlacesLinkDialog).props.visible).toBe(true);
  await ReactTestRenderer.act(async () => {
    renderer.root.findByType(SavedPlacesLinkDialog).props.onChangeValue(LINK);
  });
  await ReactTestRenderer.act(async () => {
    await renderer.root.findByType(SavedPlacesLinkDialog).props.onSubmit();
  });
  return renderer;
}

const rowReels = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  renderer.root.findByType(RecentSharesSection).props.reels as HistoryReel[];

beforeEach(() => {
  jest.useFakeTimers();
  resetSavedLibraryForTesting();
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue(savedPlaces);
  jest.mocked(getHistoryReels).mockReset();
  jest.mocked(showAlert).mockReset();
  jest.mocked(getHistoryReelPlaceCount).mockReset();
  jest.mocked(saveContent).mockReset().mockResolvedValue({
    reelId: '8',
    status: 'PROCESSING',
    reused: false,
  });
});

test('최근 공유는 완료 항목의 추출 장소 수를 한 번만 조회해 표시한다', async () => {
  jest.mocked(getHistoryReelPlaceCount).mockResolvedValue(2);
  const reel = {...serverReel('8'), processing_status: 'COMPLETED' as const};
  const props = {
    reels: [reel],
    onPressReel: jest.fn(),
    onPressViewAll: jest.fn(),
    onRequireLogin: jest.fn(),
    onSaveLink: jest.fn(),
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<RecentSharesSection {...props} />);
  });

  expect(getHistoryReelPlaceCount).toHaveBeenCalledTimes(1);
  expect(getHistoryReelPlaceCount).toHaveBeenCalledWith('8');
  expect(renderer.root.findAllByType(Text).map(node => node.props.children)).toContain(2);

  await ReactTestRenderer.act(async () => {
    renderer.update(<RecentSharesSection {...props} reels={[{...reel}]} />);
  });
  expect(getHistoryReelPlaceCount).toHaveBeenCalledTimes(1);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('최근 공유 장소 수 조회 실패 시 완료 항목은 계속 표시하고 재요청하지 않는다', async () => {
  jest.mocked(getHistoryReelPlaceCount).mockRejectedValue(new Error('network'));
  const reel = {...serverReel('8'), processing_status: 'COMPLETED' as const};
  const props = {
    reels: [reel],
    onPressReel: jest.fn(),
    onPressViewAll: jest.fn(),
    onRequireLogin: jest.fn(),
    onSaveLink: jest.fn(),
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<RecentSharesSection {...props} />);
  });

  expect(renderer.root.findAllByType(Text).map(node => node.props.children)).toContain('완료');
  await ReactTestRenderer.act(async () => {
    renderer.update(<RecentSharesSection {...props} reels={[{...reel}]} />);
  });
  expect(getHistoryReelPlaceCount).toHaveBeenCalledTimes(1);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

test('저장 요청 직후에는 서버 목록에 없어도 처리 중 항목을 최근 공유에 바로 보여 준다', async () => {
  // 서버 목록은 아직 비어 있다.
  jest.mocked(getHistoryReels).mockResolvedValue({reels: [], nextCursor: null});
  const renderer = await renderAndSave();

  const reels = rowReels(renderer);
  expect(reels).toHaveLength(1);
  expect(reels[0]).toMatchObject({id: '8', processing_status: 'PROCESSING'});
  const labels = renderer.root
    .findAllByType(Text)
    .map(node => [node.props.children].flat().join(''));
  expect(labels).toContain('장소 찾는 중');
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('서버 목록에 같은 항목이 오면 임시 항목과 겹치지 않는다', async () => {
  jest
    .mocked(getHistoryReels)
    .mockResolvedValue({reels: [serverReel('8')], nextCursor: null});
  const renderer = await renderAndSave();
  expect(rowReels(renderer)).toHaveLength(1); // 임시 항목

  await tick(5000); // 공유 목록 폴링이 서버 목록을 가져온다
  const reels = rowReels(renderer);
  expect(reels).toHaveLength(1);
  expect(reels[0].instagram_thumbnail_url).toBe('https://cdn.example.com/8.jpg');
  await ReactTestRenderer.act(async () => renderer.unmount());
});

describe('기기에 남은 실패 공유', () => {
  const completed = (id: string) => ({...serverReel(id), processing_status: 'COMPLETED' as const});

  async function renderWithFailedShare(reels: HistoryReel[]) {
    jest.mocked(getHistoryReels).mockResolvedValue({reels, nextCursor: null});
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <SavedBoxScreen {...savedBoxScreenProps} />,
      );
    });
    await tick(60_000); // 최근 공유 목록을 가져온다
    await ReactTestRenderer.act(async () => {
      setSharedSaveState({
        url: LINK,
        status: 'FAILED',
        source: 'instagram_share',
        reel: {
          id: 'old-failed',
          processing_status: 'FAILED',
          failure_reason: 'IG_FETCH_FAILED',
          instagram_thumbnail_url: null,
          created_at: '2026-01-01T00:00:00Z',
        },
      });
    });
    return renderer;
  }

  afterEach(() => {
    setSharedSaveState(null);
    clearRecentShares();
  });

  test('서버 목록에 없으면 최근 공유 맨 앞에 끼워 넣지 않는다', async () => {
    const renderer = await renderWithFailedShare(['1', '2', '3', '4'].map(completed));

    expect(rowReels(renderer).map(reel => reel.id)).toEqual(['1', '2', '3', '4']);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('서버 목록에 있으면 서버 순서대로 보여 준다', async () => {
    const failed = {...serverReel('old-failed'), processing_status: 'FAILED' as const};
    const renderer = await renderWithFailedShare([completed('1'), failed]);

    expect(rowReels(renderer).map(reel => reel.id)).toEqual(['1', 'old-failed']);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });
});

describe('최근 공유 링 누르기', () => {
  async function renderWithHandlers() {
    jest.mocked(getHistoryReels).mockResolvedValue({reels: [], nextCursor: null});
    const onOpenReel = jest.fn();
    const onOpenHistory = jest.fn();
    const onOpenFailedReel = jest.fn();
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <SavedBoxScreen
          {...savedBoxScreenProps}
          onOpenHistory={onOpenHistory}
          onOpenFailedReel={onOpenFailedReel}
          onOpenReel={onOpenReel}
        />,
      );
    });
    return {renderer, onOpenReel, onOpenHistory, onOpenFailedReel};
  }

  const press = async (
    renderer: ReactTestRenderer.ReactTestRenderer,
    status: HistoryReel['processing_status'],
  ) =>
    ReactTestRenderer.act(async () =>
      renderer.root
        .findByType(RecentSharesSection)
        .props.onPressReel({...serverReel('8'), processing_status: status}),
    );

  test('성공·처리 중·대기 중은 상세(진행) 화면으로 보낸다', async () => {
    for (const status of ['COMPLETED', 'PROCESSING', 'PENDING'] as const) {
      const {renderer, onOpenReel, onOpenHistory} = await renderWithHandlers();
      await press(renderer, status);
      expect(onOpenReel).toHaveBeenCalledWith(
        expect.objectContaining({id: '8', processing_status: status}),
      );
      expect(onOpenHistory).not.toHaveBeenCalled();
      await ReactTestRenderer.act(async () => renderer.unmount());
    }
  });

  test('실패한 공유는 해당 실패 상세로 보낸다', async () => {
    const {renderer, onOpenReel, onOpenHistory, onOpenFailedReel} = await renderWithHandlers();
    await press(renderer, 'FAILED');
    expect(onOpenFailedReel).toHaveBeenCalledWith(
      expect.objectContaining({id: '8', processing_status: 'FAILED'}),
    );
    expect(onOpenHistory).not.toHaveBeenCalled();
    expect(onOpenReel).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('보관함에서 삭제한 공유는 상세로 들어가지 않고 안내한다', async () => {
    const {renderer, onOpenReel, onOpenHistory} = await renderWithHandlers();
    await ReactTestRenderer.act(async () => {
      renderer.root.findByType(RecentSharesSection).props.onPressReel({
        ...serverReel('8'),
        processing_status: 'COMPLETED',
        deleted_from_library: true,
      });
    });
    expect(showAlert).toHaveBeenCalledWith('보관함에서 삭제한 게시물이에요.');
    expect(onOpenReel).not.toHaveBeenCalled();
    expect(onOpenHistory).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => renderer.unmount());
  });
});