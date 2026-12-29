import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { AccessibilityInfo, View } from 'react-native';

import { getSavedPlaces, searchSavedPlaces } from '../src/entities/info/api';
import { resetSavedLibraryForTesting } from '../src/entities/info/savedLibraryStore';
import { MapScreen } from '../src/pages/map/MapScreen';
import { MapBottomSheet } from '../src/pages/map/components/MapBottomSheet';
import { PlaceDetailSection } from '../src/pages/map/components/PlaceDetailSection';
import { PlaceFolderList } from '../src/pages/map/components/PlaceFolderList';
import type { SearchKeywordStore } from '../src/pages/map/searchKeywordStore';

// 지도 화면의 검색: 제출 · 서버 실패 시 기기 안 검색 · 로그인 풀림 · 늦은 응답 버리기 · 지우기.
// 검색창이 받는 props, 목록 · 지도 핀 · 시트 높이 · 장소 상세로만 본다. 검색 로직이 MapScreen에 있든 훅에 있든 같은 테스트가 통과해야 한다.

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
jest.mock('../src/pages/map/components/PlaceDetailSection', () => ({
  PlaceDetailSection: () => null,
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
  onCameraChanged?: (event: object) => void;
  onMarkerPressed?: (event: object) => void;
};
let mockMapProps: MockMapProps;
jest.mock('../spec/GoogleMapNativeComponent', () => (props: MockMapProps) => {
  mockMapProps = props;
  return null;
});

function savedPlace(id: string, name: string, index: number) {
  return {
    id: `saved-${id}`,
    createdAt: '2026-11-08T00:00:00Z',
    place: {
      id: `place-${id}`,
      name,
      latitude: 37.5 + index * 0.01,
      longitude: 127 + index * 0.01,
    },
  };
}

const savedPlaces = [
  savedPlace('a', '성수 카페', 0),
  savedPlace('b', '을지로 식당', 1),
  savedPlace('c', '연남 카페', 2),
] as Awaited<ReturnType<typeof getSavedPlaces>>;

const listPlaceIds = (renderer: TestRenderer.ReactTestRenderer) =>
  (
    renderer.root.findByType(PlaceFolderList).props.places as { id: string }[]
  ).map(place => place.id);
const pinIds = () =>
  (JSON.parse(mockMapProps.savedPlacesJson) as { id: string }[]).map(
    place => place.id,
  );
const sheetSnapIndex = () =>
  jest.mocked(MapBottomSheet).mock.lastCall?.[0].snapIndex;
const isDetailOpen = (renderer: TestRenderer.ReactTestRenderer) =>
  renderer.root.findAllByType(PlaceDetailSection).length > 0;

async function renderMap() {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <MapScreen onAuthenticationRequired={mockAuthenticationRequired} />,
    );
  });
  await act(async () => {
    renderer.root
      .findByType(View)
      .props.onLayout?.({ nativeEvent: { layout: { height: 800 } } });
  });
  // 저장 장소가 모두 들어가는 지도 범위를 알립니다. 범위가 오기 전에는 목록이 비어 있습니다.
  await act(async () => {
    mockMapProps.onCameraChanged?.({
      nativeEvent: {
        latitude: 37.5,
        longitude: 127,
        zoomLevel: 12,
        southLatitude: 37,
        northLatitude: 38,
        westLongitude: 126,
        eastLongitude: 128,
      },
    });
  });
  return renderer;
}

async function type(value: string) {
  await act(async () => mockSearchBarProps.onChangeText(value));
}

async function submit() {
  await act(async () => {
    mockSearchBarProps.onSubmit();
  });
}

const mockAuthenticationRequired = jest.fn();

beforeEach(() => {
  resetSavedLibraryForTesting();
  mockCapture.mockClear();
  mockAuthenticationRequired.mockClear();
  jest.mocked(MapBottomSheet).mockClear();
  jest.mocked(getSavedPlaces).mockReset().mockResolvedValue(savedPlaces);
  jest.mocked(searchSavedPlaces).mockReset();
  jest
    .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
    .mockResolvedValue(false);
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('검색을 제출하면 서버 결과만 목록 · 핀에 보이고, 상세를 닫고, 시트를 중간 높이로 열고, 이벤트를 보낸다', async () => {
  // 서버는 최근에 저장한 순으로 준다. 결과도 그 순서를 따른다.
  jest
    .mocked(searchSavedPlaces)
    .mockResolvedValue([savedPlaces[2], savedPlaces[0]]);
  const renderer = await renderMap();
  expect(listPlaceIds(renderer)).toHaveLength(3);

  // 핀을 눌러 상세를 열고, 시트를 접어 둔다.
  await act(async () => {
    mockMapProps.onMarkerPressed?.({
      nativeEvent: {
        id: 'place-b',
        latitude: 37.51,
        longitude: 127.01,
        zoomLevel: 14,
        cameraBottomInset: 0,
      },
    });
  });
  expect(isDetailOpen(renderer)).toBe(true);
  await act(async () =>
    jest.mocked(MapBottomSheet).mock.lastCall?.[0].onSnapChange(0),
  );
  expect(sheetSnapIndex()).toBe(0);

  await type(' 카페 ');
  await submit();

  expect(searchSavedPlaces).toHaveBeenCalledWith('카페');
  expect(listPlaceIds(renderer)).toEqual(['place-c', 'place-a']);
  expect(pinIds()).toEqual(['place-c', 'place-a']);
  expect(isDetailOpen(renderer)).toBe(false);
  expect(sheetSnapIndex()).toBe(1);
  expect(mockCapture).toHaveBeenCalledWith(
    'map_search_submitted',
    expect.objectContaining({
      result_count: 2,
      has_result: true,
      query_length: 2,
    }),
  );
  await act(async () => renderer.unmount());
});

test('빈 검색어는 제출해도 서버에 묻지 않는다', async () => {
  const renderer = await renderMap();
  await type('   ');
  await submit();
  expect(searchSavedPlaces).not.toHaveBeenCalled();
  await act(async () => renderer.unmount());
});

test('서버 검색이 실패하면 기기 안에서 이름으로 찾은 장소를 보여 준다', async () => {
  jest.mocked(searchSavedPlaces).mockRejectedValue(new Error('server'));
  const renderer = await renderMap();

  await type('을지로');
  await submit();

  expect(listPlaceIds(renderer)).toEqual(['place-b']);
  await act(async () => renderer.unmount());
});

test('로그인이 풀렸으면 로그인을 요청하고 목록은 그대로 둔다', async () => {
  jest.mocked(searchSavedPlaces).mockRejectedValue({ status: 401 });
  const renderer = await renderMap();

  await type('카페');
  await submit();

  expect(mockAuthenticationRequired).toHaveBeenCalledTimes(1);
  expect(listPlaceIds(renderer)).toHaveLength(3);
  expect(mockCapture).not.toHaveBeenCalledWith(
    'map_search_submitted',
    expect.anything(),
  );
  await act(async () => renderer.unmount());
});

test('응답이 오기 전에 검색어를 지우면 그 응답은 버린다', async () => {
  let resolveSearch!: (
    results: Awaited<ReturnType<typeof searchSavedPlaces>>,
  ) => void;
  jest.mocked(searchSavedPlaces).mockImplementation(
    () =>
      new Promise(resolve => {
        resolveSearch = resolve;
      }),
  );
  const renderer = await renderMap();

  await type('카페');
  await submit();
  await type('');
  await act(async () => resolveSearch([savedPlaces[0]]));

  expect(listPlaceIds(renderer)).toHaveLength(3);
  await act(async () => renderer.unmount());
});

test('먼저 보낸 검색의 응답이 늦게 와도 마지막 검색 결과를 유지한다', async () => {
  const resolvers: ((
    results: Awaited<ReturnType<typeof searchSavedPlaces>>,
  ) => void)[] = [];
  jest.mocked(searchSavedPlaces).mockImplementation(
    () =>
      new Promise(resolve => {
        resolvers.push(resolve);
      }),
  );
  const renderer = await renderMap();

  await type('카페');
  await submit();
  await submit();
  await act(async () => resolvers[1]([savedPlaces[0]]));
  await act(async () => resolvers[0]([savedPlaces[2]]));

  expect(listPlaceIds(renderer)).toEqual(['place-a']);
  await act(async () => renderer.unmount());
});

test('검색어를 지우면 결과도 지워 전체 목록으로 돌아온다', async () => {
  jest.mocked(searchSavedPlaces).mockResolvedValue([savedPlaces[0]]);
  const renderer = await renderMap();

  await type('카페');
  await submit();
  expect(listPlaceIds(renderer)).toEqual(['place-a']);

  await type('');
  expect(listPlaceIds(renderer)).toHaveLength(3);
  await act(async () => renderer.unmount());
});

test('검색창 뒤로가기는 검색어 · 결과 · 포커스를 지우고, 되돌릴 게 없으면 뒤로가기 버튼을 숨긴다', async () => {
  jest.mocked(searchSavedPlaces).mockResolvedValue([savedPlaces[0]]);
  const renderer = await renderMap();
  expect(mockSearchBarProps.onPressBack).toBeUndefined();

  await act(async () => mockSearchBarProps.onFocus());
  await type('카페');
  await submit();
  expect(mockSearchBarProps.onPressBack).toBeDefined();

  await act(async () => mockSearchBarProps.onPressBack?.());

  expect(mockSearchBarProps.keywordStore.get()).toBe('');
  expect(listPlaceIds(renderer)).toHaveLength(3);
  expect(mockSearchBarProps.onPressBack).toBeUndefined();
  await act(async () => renderer.unmount());
});
