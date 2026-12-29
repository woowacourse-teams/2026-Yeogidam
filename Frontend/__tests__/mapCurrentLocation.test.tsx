import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { AccessibilityInfo, View } from 'react-native';

import { getSavedPlaces } from '../src/entities/info/api';
import { resetSavedLibraryForTesting } from '../src/entities/info/savedLibraryStore';
import { resetSessionForTesting, setSession } from '../src/lib/auth/session';
import { ensureLocationPermission } from '../src/lib/location-permission';
import { MapScreen } from '../src/pages/map/MapScreen';
import { CurrentLocationButton } from '../src/pages/map/components/CurrentLocationButton';
import { MapMessage } from '../src/pages/map/components/MapMessage';

// 지도 화면의 내 위치: 권한 구독 · 회원의 첫 자동 이동 · 내 위치 버튼.
// 지도(GoogleMapNativeComponent)가 받는 값과 안내 문구로만 본다. 위치 로직이 MapScreen에 있든 훅에 있든 같은 테스트가 통과해야 한다.
jest.mock('posthog-react-native', () => ({ usePostHog: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../src/components/BottomNavigationBar', () => ({
  BOTTOM_NAVIGATION_BAR_HEIGHT: 64,
  getBottomNavigationBarOffset: () => 0,
}));
jest.mock('../src/entities/info/api', () => ({ getSavedPlaces: jest.fn() }));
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
// 권한이 바뀌면 구독자에게 알리는 모듈이다. 테스트가 __emit으로 권한 변화를 보낸다.
jest.mock('../src/lib/location-permission', () => {
  type MockListener = (mockGranted: boolean) => void;
  const listeners = new Set<MockListener>();
  return {
    subscribeLocationPermission: jest.fn((listener: MockListener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
    checkLocationPermission: jest.fn(() => Promise.resolve(false)),
    ensureLocationPermission: jest.fn(() => Promise.resolve(false)),
    __emit: (value: boolean) => listeners.forEach(listener => listener(value)),
    __reset: () => listeners.clear(),
  };
});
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
// 시트는 안의 내용(장소·폴더 목록)만 그리도록 바꿉니다. 목록이 받은 값만 봅니다.
jest.mock('../src/pages/map/components/MapBottomSheet', () => ({
  MapBottomSheet: ({ children }: { children: (content: object) => unknown }) =>
    children({
      onInteractivePressIn: () => undefined,
      detail: {},
      redraw: () => undefined,
    }),
}));
jest.mock('../src/pages/map/components/PlaceFolderList', () => ({
  PlaceFolderList: () => null,
}));
let mockMapProps: {
  showsCurrentLocation?: boolean;
  currentLocationRequestId?: number;
} = {};
jest.mock('../spec/GoogleMapNativeComponent', () => (props: object) => {
  mockMapProps = props;
  return null;
});

const permission = jest.requireMock('../src/lib/location-permission') as {
  __emit: (granted: boolean) => void;
  __reset: () => void;
};

async function renderMap() {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<MapScreen />);
  });
  await act(async () => {
    renderer.root
      .findByType(View)
      .props.onLayout?.({ nativeEvent: { layout: { height: 800 } } });
  });
  return renderer;
}

async function emitPermission(granted: boolean) {
  await act(async () => permission.__emit(granted));
}

async function pressCurrentLocation(renderer: TestRenderer.ReactTestRenderer) {
  await act(async () => {
    await renderer.root.findByType(CurrentLocationButton).props.onPress();
  });
}

beforeEach(async () => {
  resetSessionForTesting();
  await setSession({ status: 'member', memberId: 'member-1' });
  resetSavedLibraryForTesting();
  permission.__reset();
  mockMapProps = {};
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue([]);
  jest.mocked(ensureLocationPermission).mockReset().mockResolvedValue(false);
  jest
    .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
    .mockResolvedValue(false);
});

afterEach(() => {
  jest.restoreAllMocks();
  resetSessionForTesting();
});

test('회원은 위치 권한이 생기면 내 위치 점을 켜고, 처음 한 번만 내 위치로 옮긴다', async () => {
  const renderer = await renderMap();
  expect(mockMapProps.showsCurrentLocation).toBe(false);
  expect(mockMapProps.currentLocationRequestId).toBe(0);

  await emitPermission(true);
  expect(mockMapProps.showsCurrentLocation).toBe(true);
  expect(mockMapProps.currentLocationRequestId).toBe(1);

  // 권한을 잃었다가 다시 받아도 자동으로 다시 옮기지 않는다.
  await emitPermission(false);
  expect(mockMapProps.showsCurrentLocation).toBe(false);
  await emitPermission(true);
  expect(mockMapProps.currentLocationRequestId).toBe(1);
  await act(async () => renderer.unmount());
});

test('비회원은 위치 권한이 있어도 내 위치 점만 켜고 자동으로 옮기지 않는다', async () => {
  await setSession({ status: 'guest' });
  const renderer = await renderMap();

  await emitPermission(true);
  expect(mockMapProps.showsCurrentLocation).toBe(true);
  expect(mockMapProps.currentLocationRequestId).toBe(0);
  await act(async () => renderer.unmount());
});

test('내 위치 버튼은 권한을 받으면 내 위치로 옮기고, 받지 못하면 옮기지 않는다', async () => {
  const renderer = await renderMap();

  await pressCurrentLocation(renderer);
  expect(ensureLocationPermission).toHaveBeenCalledWith(
    false,
    expect.any(Function),
  );
  expect(mockMapProps.currentLocationRequestId).toBe(0);

  jest.mocked(ensureLocationPermission).mockResolvedValue(true);
  await pressCurrentLocation(renderer);
  expect(mockMapProps.currentLocationRequestId).toBe(1);
  await pressCurrentLocation(renderer);
  expect(mockMapProps.currentLocationRequestId).toBe(2);
  await act(async () => renderer.unmount());
});

test('내 위치 버튼에서 권한 확인이 실패하면 지도 위에 안내 문구를 띄운다', async () => {
  jest.mocked(ensureLocationPermission).mockRejectedValue(new Error('native'));
  const renderer = await renderMap();
  expect(renderer.root.findAllByType(MapMessage)).toHaveLength(0);

  await pressCurrentLocation(renderer);
  expect(renderer.root.findByType(MapMessage).props.message).toBe(
    '위치 권한을 확인하지 못했어요. 다시 시도해 주세요.',
  );
  expect(mockMapProps.currentLocationRequestId).toBe(0);
  await act(async () => renderer.unmount());
});
