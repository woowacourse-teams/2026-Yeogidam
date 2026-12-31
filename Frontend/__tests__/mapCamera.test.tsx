import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { AccessibilityInfo, View } from 'react-native';

import { getSavedPlaces, searchSavedPlaces } from '../src/entities/info/api';
import { ONBOARDING_MAP_CENTER } from '../src/entities/onboarding/data';
import { resetSavedLibraryForTesting } from '../src/entities/info/savedLibraryStore';
import { resetSessionForTesting, setSession } from '../src/lib/auth/session';
import { MapScreen } from '../src/pages/map/MapScreen';
import { MapBottomSheet } from '../src/pages/map/components/MapBottomSheet';
import { PlaceDetailSection } from '../src/pages/map/components/PlaceDetailSection';
import { PlaceFolderList } from '../src/pages/map/components/PlaceFolderList';
import { MapMessage } from '../src/pages/map/components/MapMessage';
import type { SearchKeywordStore } from '../src/pages/map/searchKeywordStore';

// 지도 화면의 카메라: 장소로 옮기기 · 여러 곳 맞추기 · 장소 상세 동안 하단 여백 고정 · 지도가 알린 범위.
// 지도(GoogleMapNativeComponent)가 받는 값과 시트 목록으로만 본다. 카메라 로직이 MapScreen에 있든 훅에 있든 같은 테스트가 통과해야 한다.

const mockCapture = jest.fn();
jest.mock('posthog-react-native', () => ({
  usePostHog: () => ({ capture: mockCapture }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../src/components/BottomNavigationBar', () => ({
  BOTTOM_NAVIGATION_BAR_HEIGHT: 64,
  getBottomNavigationBarOffset: () => 0,
}));
jest.mock('../src/entities/info/api', () => ({
  getSavedPlaces: jest.fn(),
  searchSavedPlaces: jest.fn(),
}));
jest.mock('../src/entities/content/recent-shares-poller', () => ({
  subscribeRecentShares: jest.fn(() => ({
    refresh: jest.fn(),
    unsubscribe: jest.fn(),
  })),
}));
jest.mock('../src/lib/usePlaceFolders', () => ({
  MAX_FOLDER_COUNT: 10,
  syncSavedPlaceFolderIds: jest.fn(),
  // 폴더를 그릴 모양으로 바꾸는 순수 함수는 실제 것을 씁니다.
  toFolderListItem: jest.requireActual('../src/lib/usePlaceFolders')
    .toFolderListItem,
  // 폴더 하나(성수 카페 · 연남 카페)가 있다.
  usePlaceFolders: () => ({
    folders: [
      {
        id: 'folder-1',
        name: '카페',
        color: '#000000',
        savedPlaceIds: ['saved-a', 'saved-c'],
      },
    ],
    getPlaceFolderIds: (place: { savedPlaceId?: string }) =>
      place.savedPlaceId === 'saved-a' || place.savedPlaceId === 'saved-c'
        ? ['folder-1']
        : [],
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
// 시트는 안의 내용(장소·폴더 목록)만 그리도록 바꿉니다. 목록이 받은 값만 봅니다.
jest.mock('../src/pages/map/components/MapBottomSheet', () => ({
  MapBottomSheet: jest.fn(
    ({ children }: { children: (content: object) => unknown }) =>
      children({
        onInteractivePressIn: () => undefined,
        detail: {},
        redraw: () => undefined,
      }),
  ),
}));
jest.mock('../src/pages/map/components/PlaceFolderList', () => ({
  PlaceFolderList: () => null,
}));
let mockDetailProps: { onBack: () => void } | null = null;
jest.mock('../src/pages/map/components/PlaceDetailSection', () => ({
  PlaceDetailSection: (props: { onBack: () => void }) => {
    mockDetailProps = props;
    return null;
  },
}));
type MockSearchBarProps = {
  keywordStore: SearchKeywordStore;
  onChangeText: (value: string) => void;
  onSubmit: () => void;
  onFocus: () => void;
  onPressBack?: () => void;
};
let mockSearchBarProps: MockSearchBarProps;
jest.mock('../src/pages/map/components/MapSearchBar', () => ({
  MapSearchBar: (props: MockSearchBarProps) => {
    mockSearchBarProps = props;
    return null;
  },
}));
type MockMapProps = {
  savedPlacesJson: string;
  latitude: number;
  longitude: number;
  zoomLevel: number;
  cameraMoveRequestId: number;
  cameraFitRequestId: number;
  cameraFitPointsJson: string;
  cameraBottomInset: number;
  onCameraChanged?: (event: object) => void;
  onMarkerPressed?: (event: object) => void;
  onMapError?: (event: object) => void;
  onMapPanStarted?: () => void;
};
let mockMapProps: MockMapProps;
jest.mock('../spec/GoogleMapNativeComponent', () => (props: MockMapProps) => {
  mockMapProps = props;
  return null;
});

function savedPlace(
  id: string,
  name: string,
  latitude: number,
  longitude: number,
) {
  return {
    id: `saved-${id}`,
    createdAt: '2026-11-08T00:00:00Z',
    place: { id: `place-${id}`, name, latitude, longitude },
  };
}

const savedPlaces = [
  savedPlace('a', '성수 카페', 37.54, 127.05),
  savedPlace('b', '을지로 식당', 37.56, 126.99),
  savedPlace('c', '연남 카페', 37.56, 126.92),
] as Awaited<ReturnType<typeof getSavedPlaces>>;

// 저장 장소가 모두 들어가는 범위와, 성수 카페만 들어가는 범위입니다.
const ALL_BOUNDS = {
  southLatitude: 37,
  northLatitude: 38,
  westLongitude: 126,
  eastLongitude: 128,
};
const SEONGSU_BOUNDS = {
  southLatitude: 37.53,
  northLatitude: 37.55,
  westLongitude: 127.04,
  eastLongitude: 127.06,
};

const sheetProps = () => jest.mocked(MapBottomSheet).mock.lastCall![0];
const listProps = (renderer: TestRenderer.ReactTestRenderer) =>
  renderer.root.findByType(PlaceFolderList).props;
const listPlaceIds = (renderer: TestRenderer.ReactTestRenderer) =>
  (listProps(renderer).places as { id: string }[]).map(place => place.id);
const fitPoints = () =>
  JSON.parse(mockMapProps.cameraFitPointsJson) as {
    latitude: number;
    longitude: number;
  }[];
const isDetailOpen = (renderer: TestRenderer.ReactTestRenderer) =>
  renderer.root.findAllByType(PlaceDetailSection).length > 0;

async function reportCamera(
  bounds: typeof ALL_BOUNDS | null,
  center = { latitude: 37.5, longitude: 127, zoomLevel: 12 },
) {
  await act(async () => {
    mockMapProps.onCameraChanged?.({
      nativeEvent: {
        ...center,
        // 제스처 중에는 네이티브가 뒤집힌 범위를 보냅니다.
        ...(bounds ?? {
          southLatitude: 1,
          northLatitude: 0,
          westLongitude: 1,
          eastLongitude: 0,
        }),
      },
    });
  });
}

async function renderMap(props: React.ComponentProps<typeof MapScreen> = {}) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<MapScreen {...props} />);
  });
  await act(async () => {
    renderer.root
      .findByType(View)
      .props.onLayout?.({ nativeEvent: { layout: { height: 800 } } });
  });
  await reportCamera(ALL_BOUNDS);
  return renderer;
}

async function setSnap(index: 0 | 1 | 2) {
  await act(async () => sheetProps().onSnapChange(index));
}

async function search(keyword: string) {
  await act(async () => mockSearchBarProps.onChangeText(keyword));
  await act(async () => {
    mockSearchBarProps.onSubmit();
  });
}

async function pressMarker(placeId: string, cameraBottomInset: number) {
  await act(async () => {
    mockMapProps.onMarkerPressed?.({
      nativeEvent: {
        id: placeId,
        latitude: 37.5,
        longitude: 127,
        zoomLevel: 14,
        cameraBottomInset,
      },
    });
  });
}

beforeEach(async () => {
  resetSessionForTesting();
  await setSession({ status: 'member', memberId: 'member-1' });
  resetSavedLibraryForTesting();
  mockDetailProps = null;
  jest.mocked(MapBottomSheet).mockClear();
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue(savedPlaces);
  jest.mocked(searchSavedPlaces).mockReset();
  jest
    .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
    .mockResolvedValue(false);
});

afterEach(() => {
  jest.restoreAllMocks();
  resetSessionForTesting();
});

test('처음 카메라는 회원이면 기본 위치, 비회원이면 온보딩 위치다', async () => {
  const member = await renderMap();
  expect({
    latitude: mockMapProps.latitude,
    longitude: mockMapProps.longitude,
  }).toEqual({
    latitude: 37.5448,
    longitude: 127.0557,
  });
  expect(mockMapProps.zoomLevel).toBe(14);
  await act(async () => member.unmount());

  await setSession({ status: 'guest' });
  const guest = await renderMap();
  expect({
    latitude: mockMapProps.latitude,
    longitude: mockMapProps.longitude,
  }).toEqual(ONBOARDING_MAP_CENTER);
  await act(async () => guest.unmount());
});

test('검색 결과가 한 곳이면 그 장소로 줌 16 이동을 요청한다', async () => {
  jest.mocked(searchSavedPlaces).mockResolvedValue([savedPlaces[1]]);
  const renderer = await renderMap();
  const moveId = mockMapProps.cameraMoveRequestId;
  const fitId = mockMapProps.cameraFitRequestId;

  await search('을지로');

  expect(mockMapProps.cameraMoveRequestId).toBe(moveId + 1);
  expect(mockMapProps.cameraFitRequestId).toBe(fitId);
  expect(mockMapProps).toMatchObject({
    latitude: 37.56,
    longitude: 126.99,
    zoomLevel: 16,
  });
  await act(async () => renderer.unmount());
});

test('검색 결과가 여러 곳이면 그 장소들이 모두 보이게 맞추기를 요청한다', async () => {
  jest
    .mocked(searchSavedPlaces)
    .mockResolvedValue([savedPlaces[0], savedPlaces[2]]);
  const renderer = await renderMap();
  const moveId = mockMapProps.cameraMoveRequestId;
  const fitId = mockMapProps.cameraFitRequestId;
  expect(fitPoints()).toEqual([]);

  await search('카페');

  expect(mockMapProps.cameraFitRequestId).toBe(fitId + 1);
  expect(mockMapProps.cameraMoveRequestId).toBe(moveId);
  expect(fitPoints()).toEqual([
    { latitude: 37.54, longitude: 127.05 },
    { latitude: 37.56, longitude: 126.92 },
  ]);
  await act(async () => renderer.unmount());
});

test('폴더를 열면 폴더 장소들이 모두 보이게 맞추기를 요청한다', async () => {
  const renderer = await renderMap();
  const fitId = mockMapProps.cameraFitRequestId;

  await act(async () => listProps(renderer).onOpenFolder('folder-1'));

  expect(mockMapProps.cameraFitRequestId).toBe(fitId + 1);
  expect(fitPoints()).toEqual([
    { latitude: 37.54, longitude: 127.05 },
    { latitude: 37.56, longitude: 126.92 },
  ]);
  await act(async () => renderer.unmount());
});

test('상세가 아닐 때 지도 하단 여백은 시트 높이를 따르고, 시트를 끝까지 펼치면 0이다', async () => {
  const renderer = await renderMap();
  const middleInset = mockMapProps.cameraBottomInset;
  expect(middleInset).toBeGreaterThan(0);

  await setSnap(2);
  const collapsedInset = mockMapProps.cameraBottomInset;
  expect(collapsedInset).toBeGreaterThan(0);
  expect(collapsedInset).not.toBe(middleInset);

  await setSnap(0);
  expect(mockMapProps.cameraBottomInset).toBe(0);
  await act(async () => renderer.unmount());
});

test('목록에서 장소를 열면 그 장소로 옮기고, 상세가 열린 동안 하단 여백을 고정한다', async () => {
  const renderer = await renderMap();
  const sheetInset = mockMapProps.cameraBottomInset;
  const moveId = mockMapProps.cameraMoveRequestId;

  const place = (listProps(renderer).places as { id: string }[]).find(
    item => item.id === 'place-b',
  );
  await act(async () => listProps(renderer).onSelectPlace(place, 1));

  expect(isDetailOpen(renderer)).toBe(true);
  expect(mockMapProps.cameraMoveRequestId).toBe(moveId + 1);
  expect(mockMapProps).toMatchObject({
    latitude: 37.56,
    longitude: 126.99,
    zoomLevel: 16,
  });
  // 검색창 · 칩이 덮는 높이만큼 줄인 여백이라 시트 높이를 따르는 여백보다 작다.
  const detailInset = mockMapProps.cameraBottomInset;
  expect(detailInset).toBeGreaterThan(0);
  expect(detailInset).toBeLessThan(sheetInset);

  // 상세 동안 시트를 움직여도 여백은 그대로다.
  await setSnap(0);
  expect(mockMapProps.cameraBottomInset).toBe(detailInset);
  await setSnap(2);
  expect(mockMapProps.cameraBottomInset).toBe(detailInset);

  // 상세를 닫으면 다시 시트 높이를 따른다.
  await act(async () => mockDetailProps?.onBack());
  expect(isDetailOpen(renderer)).toBe(false);
  await setSnap(1);
  expect(mockMapProps.cameraBottomInset).toBe(sheetInset);
  await act(async () => renderer.unmount());
});

test('핀을 눌러 연 상세는 핀을 누를 때의 하단 여백을 쓴다', async () => {
  const renderer = await renderMap();
  const moveId = mockMapProps.cameraMoveRequestId;

  await pressMarker('place-a', 123);

  expect(isDetailOpen(renderer)).toBe(true);
  expect(mockMapProps.cameraBottomInset).toBe(123);
  // 핀은 지도가 이미 그 자리에 있어 옮기지 않는다.
  expect(mockMapProps.cameraMoveRequestId).toBe(moveId);
  await setSnap(0);
  expect(mockMapProps.cameraBottomInset).toBe(123);

  // 상세 위에서 다른 핀을 눌러도 처음 연 상세의 여백을 그대로 쓴다.
  await pressMarker('place-c', 77);
  expect(mockMapProps.cameraBottomInset).toBe(123);
  await act(async () => renderer.unmount());
});

test('지도가 보이는 범위를 알리면 목록은 그 안의 장소만 보이고, 제스처 중에는 범위를 지운다', async () => {
  const renderer = await renderMap();
  expect(listPlaceIds(renderer)).toHaveLength(3);

  await reportCamera(SEONGSU_BOUNDS);
  expect(listPlaceIds(renderer)).toEqual(['place-a']);

  await reportCamera(null);
  expect(listPlaceIds(renderer)).toEqual([]);
  expect(listProps(renderer).emptyState.kind).toBe('areaUpdating');
  await act(async () => renderer.unmount());
});

test('지도 탭이 숨어 있는 동안 지도가 알린 카메라는 무시한다', async () => {
  const renderer = await renderMap();
  await reportCamera(SEONGSU_BOUNDS);
  expect(listPlaceIds(renderer)).toEqual(['place-a']);

  await act(async () => renderer.update(<MapScreen isActive={false} />));
  await reportCamera(ALL_BOUNDS);
  await reportCamera(null);

  await act(async () => renderer.update(<MapScreen isActive />));
  expect(listPlaceIds(renderer)).toEqual(['place-a']);
  await act(async () => renderer.unmount());
});

test('지도 탭이 숨어 있는 동안 지도 오류는 안내하지 않고, 보일 때는 안내한다', async () => {
  const renderer = await renderMap();
  const reportError = (message: string) =>
    act(async () => mockMapProps.onMapError?.({ nativeEvent: { message } }));

  await act(async () => renderer.update(<MapScreen isActive={false} />));
  await reportError('숨은 지도 오류');
  expect(renderer.root.findAllByType(MapMessage)).toHaveLength(0);

  await act(async () => renderer.update(<MapScreen isActive />));
  await reportError('지도를 불러오지 못했어요.');
  expect(renderer.root.findByType(MapMessage).props.message).toBe(
    '지도를 불러오지 못했어요.',
  );
  await act(async () => renderer.unmount());
});

test('지도 탭이 숨어 있는 동안 지도를 끌어도 시트를 접지 않고, 보일 때는 접는다', async () => {
  const renderer = await renderMap();
  expect(sheetProps().snapIndex).toBe(1);

  await act(async () => renderer.update(<MapScreen isActive={false} />));
  await act(async () => mockMapProps.onMapPanStarted?.());
  expect(sheetProps().snapIndex).toBe(1);

  await act(async () => renderer.update(<MapScreen isActive />));
  await act(async () => mockMapProps.onMapPanStarted?.());
  expect(sheetProps().snapIndex).toBe(2);
  await act(async () => renderer.unmount());
});
