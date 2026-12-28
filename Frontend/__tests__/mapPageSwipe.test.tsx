import React from 'react';
import {
  Alert,
  Animated,
  FlatList,
  PanResponder,
  Text,
  View,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import type { Place } from '../src/entities/place/types';
import { SwipeBackStack } from '../src/components/navigation/SwipeBackStack';
import {
  MapSheetStackSection,
  type MapPageState,
} from '../src/pages/map/components/MapSheetStackSection';
import { PlaceDetailContent } from '../src/pages/place-detail/components/PlaceDetailContent';
import * as placeBookmark from '../src/pages/place-detail/usePlaceBookmark';
import * as infoApi from '../src/entities/info/api';
import {
  findPlaceDetailLayer,
  type MapLayer,
  type MapPlaceDetailLayer,
  type SheetSnapIndex,
} from '../src/pages/map/mapPages';

jest.mock('posthog-react-native', () => ({ usePostHog: () => null }));
jest.mock('../src/components/SearchBar', () => ({
  SEARCH_BAR_HEIGHT: 44,
  SEARCH_BAR_TOP_GAP: 16,
}));
jest.mock('../src/pages/place-detail/components/PlaceDetailContent', () => ({
  PlaceDetailContent: () => null,
}));
jest.mock(
  '../src/pages/place-detail/components/PlaceDetailActionSheet',
  () => ({ PlaceDetailActionSheet: () => null }),
);
// 폴더 페이지는 어느 화면에 무엇이 그려지는지만 보도록 글자로 바꿉니다.
jest.mock('../src/pages/map/components/BottomSheetViewToggle', () => ({
  BottomSheetViewToggle: () => {
    const { Text: MockText } = require('react-native');
    return <MockText>폴더 목록</MockText>;
  },
}));
jest.mock('../src/pages/map/components/FolderListSection', () => ({
  FolderListSection: () => {
    const { Text: MockText } = require('react-native');
    return <MockText>폴더 목록 내용</MockText>;
  },
}));
jest.mock('../src/pages/map/components/FolderDetailHeader', () => ({
  FolderDetailHeader: () => {
    const { Text: MockText } = require('react-native');
    return <MockText>폴더 상세</MockText>;
  },
}));
jest.mock('../src/pages/map/components/FolderMenuSection', () => ({
  FolderMenuSection: () => null,
}));

const place: Place = {
  id: 'one',
  name: '테스트 카페',
  address: '서울',
  fullAddress: '서울 광진구',
};
const places = [place];
const guestReelsByPlace = { one: [] };
const renderOverlay = (page: MapPageState) => (
  <View testID={`map-overlay-${page.isDetail ? 'detail' : 'list'}`}>
    <Text>검색창</Text>
  </View>
);
type SheetProps = React.ComponentProps<typeof MapSheetStackSection>;
type ControlledProps = Omit<
  SheetProps,
  'layers' | 'snapIndex' | 'onSnapChange' | 'onOpenPlace' | 'onPopLayer'
>;
type SheetControls = { openPlace: (target: Place) => void };
// MapScreen처럼 열린 장소 상세와 시트 높이 단계를 들고 시트를 그립니다.
function ControlledSheet({
  initialSnapIndex = 1,
  controls,
  onCloseFolder,
  ...props
}: Partial<ControlledProps> & {
  initialSnapIndex?: SheetSnapIndex;
  controls?: { current: SheetControls | null };
  onCloseFolder?: () => void;
}) {
  const [snapIndex, setSnapIndex] = React.useState(initialSnapIndex);
  const [placeLayers, setPlaceLayers] = React.useState<MapLayer[]>([]);
  const openedPlace = findPlaceDetailLayer(placeLayers);
  const openPlace = (
    target: Place,
    viewContext: MapPlaceDetailLayer['viewContext'] = null,
  ) => {
    setPlaceLayers([
      {
        kind: 'placeDetail',
        place: target,
        viewContext,
        entrySnapIndex: snapIndex,
      },
    ]);
    setSnapIndex(1);
  };
  if (controls) controls.current = { openPlace };
  return (
    <MapSheetStackSection
      pageHeight={800}
      bottomTabOffset={80}
      places={places}
      guestReelsByPlace={guestReelsByPlace}
      renderOverlay={renderOverlay}
      {...props}
      // 폴더는 테스트가 openedFolder로 열고 닫으므로 그 값으로 폴더 상세 레이어를 깝니다.
      layers={[
        ...(props.openedFolder
          ? [{ kind: 'folderDetail' as const, folderId: props.openedFolder.id }]
          : []),
        ...placeLayers,
      ]}
      snapIndex={snapIndex}
      onSnapChange={setSnapIndex}
      onOpenPlace={openPlace}
      // MapScreen처럼 맨 위 페이지를 닫습니다: 장소 상세가 있으면 그것을, 없으면 폴더 상세를.
      onPopLayer={() => {
        if (openedPlace) {
          setSnapIndex(openedPlace.entrySnapIndex);
          setPlaceLayers([]);
          return;
        }
        onCloseFolder?.();
      }}
    />
  );
}
async function render(
  overrides: React.ComponentProps<typeof ControlledSheet> = {},
) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<ControlledSheet {...overrides} />);
  });
  return renderer;
}
async function openDetail(renderer: TestRenderer.ReactTestRenderer) {
  await act(async () =>
    renderer.root
      .findByProps({ accessibilityLabel: '테스트 카페 상세 보기' })
      .props.onPress(),
  );
}
beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(Animated, 'spring').mockImplementation((value, config) => ({
    start: callback => {
      (value as Animated.Value).setValue(config.toValue as number);
      callback?.({ finished: true });
    },
    stop: jest.fn(),
    reset: jest.fn(),
  }));
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('핀 상세 진입과 복귀 중 공유 지도는 한 인스턴스를 유지한다', async () => {
  const mount = jest.fn();
  const unmount = jest.fn();
  function NativeMap({ selectedId }: { selectedId: string | null }) {
    React.useEffect(() => {
      mount();
      return () => unmount();
    }, []);
    return <View testID="shared-map" accessibilityLabel={selectedId ?? ''} />;
  }
  const renderer = await render({
    renderMap: page => <NativeMap selectedId={page.place?.id ?? null} />,
  });
  const map = renderer.root.findByType(NativeMap);
  expect(
    renderer.root.findByType(SwipeBackStack).findAllByType(NativeMap),
  ).toHaveLength(0);
  for (let entry = 0; entry < 2; entry += 1) {
    await openDetail(renderer);
    expect(renderer.root.findByType(NativeMap)).toBe(map);
    expect(map.props.selectedId).toBe(place.id);
    await act(async () =>
      renderer.root.findByType(SwipeBackStack).props.onBack(),
    );
    expect(renderer.root.findByType(NativeMap)).toBe(map);
    expect(map.props.selectedId).toBeNull();
  }
  expect(mount).toHaveBeenCalledTimes(1);
  expect(unmount).not.toHaveBeenCalled();
  await act(async () => renderer.unmount());
  expect(unmount).toHaveBeenCalledTimes(1);
});

test('검색창 같은 위에 뜨는 것은 스택 밖에 하나만 그리고, 스택은 시트만 쌓으며 목록 인스턴스를 유지한다', async () => {
  const renderer = await render();
  const originalList = renderer.root.findByType(FlatList);
  await openDetail(renderer);
  const stack = renderer.root.findByType(SwipeBackStack);
  expect(stack.props.activeKey).toBe('placeDetail');
  expect(stack.props.backKey).toBe('list');
  // 스와이프해도 밀리지 않도록 스택 밖에 한 번만, 지금 보이는 시트 기준으로 그립니다.
  const overlays = (root: TestRenderer.ReactTestInstance) =>
    root
      .findAll(node => typeof node.type === 'string')
      .map(node => node.props.testID)
      .filter(id => typeof id === 'string' && id.startsWith('map-overlay'));
  expect(overlays(renderer.root)).toEqual(['map-overlay-detail']);
  expect(overlays(stack)).toEqual([]);
  expect(
    renderer.root
      .findByProps({ testID: 'back-screen-placeDetail' })
      .findAllByType(PlaceDetailContent),
  ).toHaveLength(1);
  await act(async () => stack.props.onBack());
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe('list');
  expect(renderer.root.findByType(FlatList)).toBe(originalList);
  await openDetail(renderer);
  expect(
    renderer.root.findByProps({ testID: 'back-screen-placeDetail' }).props
      .pointerEvents,
  ).toBe('auto');
  await act(async () => renderer.unmount());
});

test('폴더 상세 뒤로 스와이프는 실제 폴더 목록 화면으로 돌아간다', async () => {
  function FolderFlow() {
    const [opened, setOpened] = React.useState(true);
    return (
      <ControlledSheet
        onCloseFolder={() => setOpened(false)}
        sheetView="folders"
        onChangeSheetView={() => undefined}
        openedFolder={
          opened
            ? { id: 'folder-one', name: '폴더', color: '#F07B3F', count: 1 }
            : null
        }
      />
    );
  }
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<FolderFlow />);
  });

  const stack = renderer.root.findByType(SwipeBackStack);
  expect(stack.props.activeKey).toBe('folderDetail');
  expect(stack.props.backKey).toBe('list');
  const listScreen = renderer.root.findByProps({ testID: 'back-screen-list' });
  expect(
    listScreen.findAllByType(Text).map(node => node.props.children),
  ).toContain('폴더 목록 내용');
  expect(
    listScreen.findAllByType(Text).map(node => node.props.children),
  ).not.toContain('폴더 상세');

  const detailHandle = renderer.root
    .findByProps({ testID: 'back-screen-folderDetail' })
    .findByProps({ accessibilityLabel: '검색 결과 펼치기' });
  await act(async () => detailHandle.props.onPress());
  // 높이만 바뀌는 뒤로가기는 없으므로, 펼쳐도 뒤에는 목록이 깔립니다.
  expect(renderer.root.findByType(SwipeBackStack).props.backKey).toBe('list');
  expect(
    renderer.root.findAllByProps({ testID: 'back-screen-state-back' }),
  ).toHaveLength(0);

  await openDetail(renderer);
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe(
    'placeDetail',
  );
  expect(renderer.root.findByType(SwipeBackStack).props.backKey).toBe(
    'folderDetail',
  );
  await act(async () =>
    renderer.root.findByType(SwipeBackStack).props.onBack(),
  );
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe(
    'folderDetail',
  );

  await act(async () =>
    renderer.root.findByType(SwipeBackStack).props.onBack(),
  );
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe('list');
  expect(renderer.root.findByProps({ testID: 'back-screen-list' })).toBe(
    listScreen,
  );
  expect(
    renderer.root.findAllByProps({ testID: 'back-screen-folderDetail' }),
  ).toHaveLength(0);
  await act(async () => renderer.unmount());
});

test('펼친 상세에서 뒤로가기하면 높이를 거치지 않고 바로 닫힌다', async () => {
  const renderer = await render();
  await openDetail(renderer);
  const handle = renderer.root
    .findByProps({ testID: 'back-screen-placeDetail' })
    .findByProps({ accessibilityLabel: '검색 결과 펼치기' });
  await act(async () => handle.props.onPress());
  const expandedStack = renderer.root.findByType(SwipeBackStack);
  expect(expandedStack.props.enabled).toBe(true);
  expect(expandedStack.props.activeKey).toBe('placeDetail');
  expect(expandedStack.props.backKey).toBe('list');
  expect(
    renderer.root.findAllByProps({ testID: 'back-screen-state-back' }),
  ).toHaveLength(0);
  await act(async () => expandedStack.props.onBack());
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe('list');
  await act(async () => renderer.unmount());
});

test('목록을 끝까지 드래그해도 전체 페이지가 되지 않고 카테고리 칩 아래에서 멈춘다', async () => {
  const create = jest.spyOn(PanResponder, 'create');
  // 시트가 자기 위치 값을 만들므로, 모든 Animated.Value의 setValue를 엿봅니다.
  const setValue = jest.spyOn(Animated.Value.prototype, 'setValue');
  const renderer = await render();
  const handlers = create.mock.calls[0][0];
  jest
    .spyOn(Animated.Value.prototype, 'stopAnimation')
    .mockImplementation(() => undefined);
  const event = {} as GestureResponderEvent;
  const pan = { dy: -300, dx: 0, vy: -1 } as PanResponderGestureState;
  await act(async () => handlers.onPanResponderGrant?.(event, pan));
  await act(async () => handlers.onPanResponderMove?.(event, pan));
  // 검색바(16 + 44) + 칩 간격(8) + 칩(34) + 목록 간격(12)
  const listTop = 16 + 44 + 8 + 34 + 12;
  expect(setValue).toHaveBeenLastCalledWith(listTop);
  await act(async () => handlers.onPanResponderTerminate?.(event, pan));
  const stack = renderer.root.findByType(SwipeBackStack);
  expect(stack.props.transitionKey).toBe(0);
  // 쌓인 페이지가 없으면 목록에서 스와이프해도 할 일이 없습니다.
  expect(stack.props.backKey).toBeNull();
  expect(stack.props.gestureRegion.top).toBe(listTop);
  await act(async () => renderer.unmount());
});

test('접힌 목록에서 마커 상세를 열어도 뒤 목록은 복귀 높이에 고정되고 복귀 후 내려가지 않는다', async () => {
  const controls: { current: SheetControls | null } = { current: null };
  const renderer = await render({ initialSnapIndex: 2, controls });
  const getListTranslation = () => {
    const stack = renderer.root.findByType(SwipeBackStack);
    // 목록 화면에 넣은 시트(BottomSheetFrame)의 위치 값입니다.
    const sheet = stack.props.screens.find(
      (screen: { key: string }) => screen.key === 'list',
    ).content;
    return sheet.props.translateY;
  };
  const listTranslation = getListTranslation();
  expect(listTranslation.__getValue()).toBe(585);
  // 지도에서 핀을 누른 것처럼 MapScreen 쪽에서 상세를 엽니다.
  await act(async () => controls.current?.openPlace(place));
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe(
    'placeDetail',
  );
  // Check the native node, not only the numeric destination passed to render.
  expect(getListTranslation()).toBe(listTranslation);
  expect(listTranslation.__getValue()).toBe(585);
  const springsBeforeBack = jest.mocked(Animated.spring).mock.calls.length;
  await act(async () =>
    renderer.root.findByType(SwipeBackStack).props.onBack(),
  );
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe('list');
  expect(getListTranslation()).toBe(listTranslation);
  expect(listTranslation.__getValue()).toBe(585);
  expect(jest.mocked(Animated.spring).mock.calls.length).toBe(
    springsBeforeBack,
  );
  await act(async () => renderer.unmount());
});

test('장소 상세의 북마크 해제 버튼은 안내 창 없이 바로 해제한다', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const toggle = jest.fn(() => Promise.resolve());
  jest.spyOn(placeBookmark, 'usePlaceBookmark').mockReturnValue({
    isBookmarked: true,
    isPending: false,
    toggle,
    notice: null,
  });
  jest.spyOn(infoApi, 'getPlaceReels').mockResolvedValue([]);
  // 회원: 시드 게시물을 넘기지 않습니다.
  const renderer = await render({ guestReelsByPlace: undefined });
  await openDetail(renderer);
  const detail = renderer.root.findAllByType(PlaceDetailContent)[0];
  expect(detail.props.onPressDelete).toBeDefined();
  await act(async () => detail.props.onPressDelete());
  expect(alert).not.toHaveBeenCalled();
  expect(toggle).toHaveBeenCalledTimes(1);
});

test('비회원 장소 상세에는 지우기 버튼이 없다', async () => {
  const renderer = await render();
  await openDetail(renderer);
  const detail = renderer.root.findAllByType(PlaceDetailContent)[0];
  expect(detail.props.onPressDelete).toBeUndefined();
});
