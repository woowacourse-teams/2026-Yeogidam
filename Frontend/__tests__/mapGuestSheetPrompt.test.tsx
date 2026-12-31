import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import {
  AccessibilityInfo,
  Animated,
  PanResponder,
  View,
  type GestureResponderEvent,
  type PanResponderCallbacks,
  type PanResponderGestureState,
} from 'react-native';

import { getSavedPlaces } from '../src/entities/info/api';
import { resetSavedLibraryForTesting } from '../src/entities/info/savedLibraryStore';
import {
  isGuestLoginPromptVisible,
  resetGuestLoginPromptForTesting,
} from '../src/lib/auth/guestLoginPrompt';
import { resetSessionForTesting, setSession } from '../src/lib/auth/session';
import { MapScreen } from '../src/pages/map/MapScreen';
import { MapBottomSheet } from '../src/pages/map/components/MapBottomSheet';

// 비회원이 지도 시트를 올리려 하면 로그인 안내를 띄운다.
// 시트(MapBottomSheet)를 실제로 그리고 손잡이를 끌거나 눌러, 안내가 켜졌는지만 본다.
// 안내를 MapScreen이 띄우든 시트가 띄우든 같은 테스트가 통과해야 한다.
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
jest.mock('../src/lib/location-permission', () => ({
  subscribeLocationPermission: jest.fn(() => () => undefined),
  checkLocationPermission: jest.fn(() => Promise.resolve(false)),
  ensureLocationPermission: jest.fn(() => Promise.resolve(false)),
}));
jest.mock('../src/pages/map/components/PlaceFolderList', () => ({
  PlaceFolderList: () => null,
}));
jest.mock('../spec/GoogleMapNativeComponent', () => () => null);

const event = {} as GestureResponderEvent;
let createPanResponder: jest.SpyInstance;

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

// 시트 손잡이의 끌기 콜백입니다. 높이가 바뀌면 다시 만들어지므로 가장 최근 것을 씁니다.
// 시트만 놓을 때 다른 손에 넘기지 않습니다(onPanResponderTerminationRequest가 false).
function sheetDragCallbacks(): PanResponderCallbacks {
  const calls = createPanResponder.mock.calls as [PanResponderCallbacks][];
  const sheetCalls = calls.filter(
    ([config]) =>
      config.onMoveShouldSetPanResponderCapture !== undefined &&
      config.onPanResponderTerminationRequest?.(
        event,
        {} as PanResponderGestureState,
      ) === false,
  );
  return sheetCalls[sheetCalls.length - 1][0];
}

async function dragHandle(dy: number) {
  const gesture = {
    dx: 0,
    dy,
    vx: 0,
    vy: dy < 0 ? -1 : 1,
  } as PanResponderGestureState;
  const callbacks = sheetDragCallbacks();
  await act(async () => callbacks.onPanResponderGrant?.(event, gesture));
  await act(async () => callbacks.onPanResponderMove?.(event, gesture));
  await act(async () => callbacks.onPanResponderRelease?.(event, gesture));
}

const sheetSnapIndex = (renderer: TestRenderer.ReactTestRenderer) =>
  renderer.root.findByType(MapBottomSheet).props.snapIndex;

beforeEach(async () => {
  resetSessionForTesting();
  await setSession({ status: 'guest' });
  resetSavedLibraryForTesting();
  resetGuestLoginPromptForTesting();
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue([]);
  jest
    .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
    .mockResolvedValue(false);
  createPanResponder = jest.spyOn(PanResponder, 'create');
  // 시트가 높이 단계로 움직이는 애니메이션을 바로 끝냅니다.
  jest.spyOn(Animated, 'spring').mockImplementation((value, config) => ({
    start: callback => {
      (value as Animated.Value).setValue(config.toValue as number);
      callback?.({ finished: true });
    },
    stop: jest.fn(),
    reset: jest.fn(),
  }));
  jest
    .spyOn(Animated.Value.prototype, 'stopAnimation')
    .mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
  resetSessionForTesting();
  resetGuestLoginPromptForTesting();
});

test('비회원이 손잡이를 끌어 시트를 끝까지 올리면 로그인 안내를 띄운다', async () => {
  const renderer = await renderMap();
  expect(sheetSnapIndex(renderer)).toBe(1);
  expect(isGuestLoginPromptVisible()).toBe(false);

  await dragHandle(-300);

  expect(sheetSnapIndex(renderer)).toBe(0);
  expect(isGuestLoginPromptVisible()).toBe(true);
  await act(async () => renderer.unmount());
});

test('비회원이 접힌 시트를 중간까지만 끌어 올려도 로그인 안내를 띄운다', async () => {
  const renderer = await renderMap();
  // 내려 접는 것은 올리려는 게 아니라 안내하지 않습니다.
  await dragHandle(300);
  expect(sheetSnapIndex(renderer)).toBe(2);
  expect(isGuestLoginPromptVisible()).toBe(false);

  await dragHandle(-50);

  expect(sheetSnapIndex(renderer)).toBe(1);
  expect(isGuestLoginPromptVisible()).toBe(true);
  await act(async () => renderer.unmount());
});

test('비회원이 손잡이를 눌러 시트를 끝까지 올려도 로그인 안내를 띄운다', async () => {
  const renderer = await renderMap();

  await act(async () =>
    renderer.root
      .findByProps({ accessibilityLabel: '검색 결과 펼치기' })
      .props.onPress(),
  );

  expect(sheetSnapIndex(renderer)).toBe(0);
  expect(isGuestLoginPromptVisible()).toBe(true);
  await act(async () => renderer.unmount());
});

test('회원은 시트를 끝까지 올려도 로그인 안내를 띄우지 않는다', async () => {
  await setSession({ status: 'member', memberId: 'member-1' });
  const renderer = await renderMap();

  await dragHandle(-300);

  expect(sheetSnapIndex(renderer)).toBe(0);
  expect(isGuestLoginPromptVisible()).toBe(false);
  await act(async () => renderer.unmount());
});
