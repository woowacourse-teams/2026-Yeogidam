import React from 'react';
import TestRenderer, {act} from 'react-test-renderer';
import {View} from 'react-native';

import {subscribeRecentShares} from '../src/entities/content/recent-shares-poller';
import {getSavedPlaces} from '../src/entities/info/api';
import {resetSavedLibraryForTesting} from '../src/entities/info/savedLibraryStore';
import {MapScreen} from '../src/pages/map/MapScreen';
import {PlaceFolderList} from '../src/pages/map/components/PlaceFolderList';

jest.mock('posthog-react-native', () => ({usePostHog: () => null}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));
jest.mock('../src/components/BottomNavigationBar', () => ({
  BOTTOM_NAVIGATION_BAR_HEIGHT: 64,
  getBottomNavigationBarOffset: () => 0,
}));
jest.mock('../src/entities/info/api', () => ({getSavedPlaces: jest.fn()}));
jest.mock('../src/entities/content/recent-shares-poller', () => ({
  subscribeRecentShares: jest.fn(() => ({
    refresh: jest.fn(),
    unsubscribe: jest.fn(),
  })),
}));
jest.mock('../src/lib/usePlaceFolders', () => ({
  MAX_FOLDER_COUNT: 10,
  syncSavedPlaceFolderIds: jest.fn(),
  usePlaceFolders: () => ({
    folders: [],
    getPlaceFolderIds: () => [],
    createFolder: jest.fn(),
    updateFolder: jest.fn(),
    deleteFolder: jest.fn(),
    setPlaceFolderIds: jest.fn(),
  }),
}));
jest.mock('../src/lib/location-permission', () => ({
  subscribeLocationPermission: () => jest.fn(),
  checkLocationPermission: jest.fn(() => Promise.resolve(false)),
  ensureLocationPermission: jest.fn(() => Promise.resolve(false)),
}));
jest.mock('../src/pages/map/components/FolderDetailHeader', () => ({
  FolderDetailHeader: () => null,
}));
jest.mock('../src/pages/map/components/FolderListSection', () => ({
  FolderListSection: () => null,
}));
jest.mock('../src/pages/map/components/FolderNameDialog', () => ({
  FolderNameDialog: () => null,
}));
jest.mock('../src/pages/map/components/PlaceFolderToggle', () => ({
  PlaceFolderToggle: () => null,
}));
jest.mock('../src/pages/map/components/FolderSelectSection', () => ({
  FolderSelectSection: () => null,
}));
// 지도는 MapScreen이 직접 그려 지도 영역(onCameraChanged)을 보낼 수 있습니다.
// 시트는 안의 내용(장소·폴더 목록)만 그리도록 바꿉니다. 목록이 받은 값만 봅니다.
jest.mock('../src/pages/map/components/MapBottomSheet', () => ({
  MapBottomSheet: ({children}: {children: (content: object) => unknown}) =>
    children({onInteractivePressIn: () => undefined, detail: {}, redraw: () => undefined}),
}));
jest.mock('../src/pages/map/components/PlaceFolderList', () => ({
  PlaceFolderList: () => null,
}));
let mockMapProps: {onCameraChanged?: (event: object) => void} = {};
jest.mock('../spec/GoogleMapNativeComponent', () => (props: object) => {
  mockMapProps = props;
  return null;
});

const completed = (id: string) => ({id, processing_status: 'COMPLETED'});
const processing = (id: string) => ({id, processing_status: 'PROCESSING'});

async function showShares(reels: ReturnType<typeof completed>[]) {
  await act(async () => {
    jest.mocked(subscribeRecentShares).mock.calls[0][0].onResult({
      reels: reels as Parameters<
        Parameters<typeof subscribeRecentShares>[0]['onResult']
      >[0]['reels'],
      nextCursor: null,
    });
    // 저장 장소 store는 새 완료를 감지하면 타이머(0ms)로 다시 받는다.
    await jest.advanceTimersByTimeAsync(0);
  });
}

// 지도가 보이는 영역을 알립니다. 영역이 오기 전에는 빈 이유가 '지도 영역 확인 중'입니다.
// 저장 장소(37.5, 127)가 들어가지 않는 영역이라, 장소가 있으면 빈 이유가 'outOfArea'가 됩니다.
async function showMapArea() {
  await act(async () => {
    mockMapProps.onCameraChanged?.({
      nativeEvent: {
        latitude: 10.5,
        longitude: 10.5,
        zoomLevel: 14,
        southLatitude: 10,
        northLatitude: 11,
        westLongitude: 10,
        eastLongitude: 11,
      },
    });
  });
}

const savedPlaceResponse = [{
  id: 'saved-1',
  createdAt: '2026-11-08T00:00:00Z',
  place: {id: 'place-1', name: '새 장소', latitude: 37.5, longitude: 127},
}] as Awaited<ReturnType<typeof getSavedPlaces>>;

// 저장 장소는 store가 들고 있다. 폴러 구독 · 완료 감지 · 다시 받기의 세부 동작은 savedLibraryStore 테스트가 본다.
// 여기서는 지도가 store를 읽어 완료 뒤 새 목록을 보여 주는지만 본다.
beforeEach(() => {
  jest.useFakeTimers();
  resetSavedLibraryForTesting();
  jest.mocked(subscribeRecentShares).mockClear();
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue([]);
});

afterEach(() => {
  jest.useRealTimers();
});

test('첫 공유 목록에 완료 항목이 있으면 저장 장소를 다시 읽는다', async () => {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<MapScreen />);
  });
  expect(getSavedPlaces).toHaveBeenCalledTimes(1);

  await showShares([completed('new-reel')]);
  expect(getSavedPlaces).toHaveBeenCalledTimes(2);

  await showShares([completed('new-reel')]);
  expect(getSavedPlaces).toHaveBeenCalledTimes(2);
  await act(async () => renderer.unmount());
});

test('첫 공유 목록에 완료 항목이 없어도 이후 완료 전환을 감지한다', async () => {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<MapScreen />);
  });
  expect(getSavedPlaces).toHaveBeenCalledTimes(1);

  await showShares([processing('new-reel')]);
  expect(getSavedPlaces).toHaveBeenCalledTimes(1);

  await showShares([completed('new-reel')]);
  expect(getSavedPlaces).toHaveBeenCalledTimes(2);
  await act(async () => renderer.unmount());
});

test('완료 뒤 다시 받은 장소가 지도 목록에 보인다', async () => {
  jest.mocked(getSavedPlaces)
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(savedPlaceResponse);
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<MapScreen />);
  });
  await act(async () => {
    renderer.root.findByType(View).props.onLayout?.({nativeEvent: {layout: {height: 800}}});
  });
  await showMapArea();
  expect(renderer.root.findByType(PlaceFolderList).props.emptyState.kind).toBe('noSavedPlaces');

  await showShares([completed('new-reel')]);
  // 저장 장소가 하나라도 있으면 빈 목록 안내가 'noSavedPlaces'가 아니라 'outOfArea'가 된다.
  expect(renderer.root.findByType(PlaceFolderList).props.emptyState.kind).toBe('outOfArea');
  await act(async () => renderer.unmount());
});
