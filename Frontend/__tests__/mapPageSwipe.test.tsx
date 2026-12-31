import React from 'react';
import {
  Alert,
  Animated,
  FlatList,
  PanResponder,
  Text,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import type { Place } from '../src/entities/place/types';
import { SwipeBackStack } from '../src/components/navigation/SwipeBackStack';
import { MapBottomSheet } from '../src/pages/map/components/MapBottomSheet';
import type { SheetListControl } from '../src/pages/map/components/SheetList';
import { FolderDetailSection } from '../src/pages/map/components/FolderDetailSection';
import type { PlaceFolder } from '../src/lib/usePlaceFolders';
import type { PlaceFolderView } from '../src/pages/map/components/PlaceFolderToggle';
import { PlaceDetailSection } from '../src/pages/map/components/PlaceDetailSection';
import { PlaceFolderList } from '../src/pages/map/components/PlaceFolderList';
import { useSheetListScrollMemory } from '../src/pages/map/hooks/useSheetListScrollMemory';
import {
  getMapSheetLayout,
  SHEET_CORNER_RADIUS,
} from '../src/pages/map/mapSheetLayout';
import { PlaceDetailContent } from '../src/pages/place-detail/components/PlaceDetailContent';
import * as placeBookmark from '../src/pages/place-detail/usePlaceBookmark';
import * as infoApi from '../src/entities/info/api';
import { resetSessionForTesting, setSession } from '../src/lib/auth/session';
import {
  findPlaceDetailLayer,
  getMapLayerKeys,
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
jest.mock('../src/pages/map/components/PlaceFolderToggle', () => ({
  PlaceFolderToggle: () => {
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
const valueOf = (value: Animated.Value) =>
  (value as unknown as { __getValue: () => number }).__getValue();
type SheetControls = {
  openPlace: (target: Place) => void;
  setSnapIndex: (snapIndex: SheetSnapIndex) => void;
  translateY: Animated.Value;
};
// MapScreen처럼 열린 장소 상세, 시트 높이 단계와 위치 값을 들고
// 시트(MapBottomSheet) 안에 스택과 목록 · 폴더 상세 · 장소 상세를 그립니다.
function ControlledSheet({
  initialSnapIndex = 1,
  controls,
  onCloseFolder,
  sheetView,
  onChangeSheetView,
  openedFolder = null,
}: {
  initialSnapIndex?: SheetSnapIndex;
  controls?: { current: SheetControls | null };
  onCloseFolder?: () => void;
  sheetView?: PlaceFolderView;
  onChangeSheetView?: (view: PlaceFolderView) => void;
  openedFolder?: PlaceFolder | null;
}) {
  const [snapIndex, setSnapIndex] = React.useState(initialSnapIndex);
  const [placeLayers, setPlaceLayers] = React.useState<MapLayer[]>([]);
  const openedPlace = findPlaceDetailLayer(placeLayers);
  const [translateY] = React.useState(() => new Animated.Value(0));
  const listScroll = useSheetListScrollMemory();
  // 화면 높이 800, 하단 탭 80인 화면입니다.
  const layout = getMapSheetLayout({
    pageHeight: 800,
    topInset: 0,
    bottomTabOffset: 80,
    detailBottomOffset: 0,
    isDetail: openedPlace !== null,
  });
  const openPlace = (
    target: Place,
    viewContext: MapPlaceDetailLayer['viewContext'] = null,
  ) => {
    setPlaceLayers([{ kind: 'placeDetail', place: target, viewContext }]);
    setSnapIndex(1);
  };
  // MapScreen처럼 맨 위 페이지를 닫습니다: 장소 상세가 있으면 그것을, 없으면 폴더 상세를.
  // 높이 단계는 바꾸지 않습니다(지금 높이 그대로).
  const popLayer = () => {
    if (openedPlace) {
      setPlaceLayers([]);
      return;
    }
    onCloseFolder?.();
  };
  if (controls) controls.current = { openPlace, setSnapIndex, translateY };
  // 폴더는 테스트가 openedFolder로 열고 닫으므로 그 값으로 폴더 상세 레이어를 깝니다.
  const layerKeys = getMapLayerKeys([
    ...(openedFolder
      ? [{ kind: 'folderDetail' as const, folderId: openedFolder.id }]
      : []),
    ...placeLayers,
  ]);
  const selectPlace = (target: Place) => {
    listScroll.rememberBeforeOpen();
    openPlace(target);
  };
  return (
    <MapBottomSheet
      layout={layout}
      translateY={translateY}
      snapIndex={snapIndex}
      onSnapChange={setSnapIndex}
      hasDetail={openedPlace !== null}
    >
      {sheet => {
        const renderListPage = (preview = false) => {
          const showsBackFolder = preview && openedFolder !== null;
          const listControl: SheetListControl = {
            scrollEnabled: snapIndex !== 2,
            bottomPadding: 92 + layout.snapOffsets[snapIndex],
            onRowPressIn: sheet.onInteractivePressIn,
            scrollMemoryProps: listScroll.getScrollMemoryProps(preview),
          };
          return !showsBackFolder && openedFolder ? (
            <FolderDetailSection
              folder={openedFolder}
              places={places}
              onSelectPlace={selectPlace}
              onDeleted={() => undefined}
              listControl={listControl}
              emptyState={{ kind: 'noSavedPlaces', category: null }}
            />
          ) : (
            <PlaceFolderList
              sheetView={sheetView}
              onChangeSheetView={onChangeSheetView}
              showsFolders={showsBackFolder || sheetView === 'folders'}
              places={places}
              emptyState={{ kind: 'noSavedPlaces', category: null }}
              onSelectPlace={selectPlace}
              onOpenFolder={() => undefined}
              listControl={listControl}
            />
          );
        };
        return (
          <SwipeBackStack
            activeKey={layerKeys.activeKey}
            backKey={layerKeys.backKey}
            onSwipeStart={sheet.redraw}
            transitionKey={snapIndex}
            onBack={popLayer}
            enabled
            appearance="sheet"
            topCornerRadius={SHEET_CORNER_RADIUS}
            screens={[
              {
                key: 'placeFolderList',
                content: renderListPage(openedFolder !== null),
              },
              ...(openedFolder
                ? [{ key: 'folderDetail', content: renderListPage() }]
                : []),
              ...(openedPlace
                ? [
                    {
                      key: 'placeDetail',
                      content: (
                        <PlaceDetailSection
                          place={openedPlace.place}
                          viewContext={openedPlace.viewContext}
                          onBack={popLayer}
                          detailBottomOffset={0}
                          sheet={sheet.detail}
                        />
                      ),
                    },
                  ]
                : []),
            ]}
          />
        );
      }}
    </MapBottomSheet>
  );
}
// 테스트가 끝나면 언마운트합니다. 남아 있으면 다음 테스트의 세션 변경에 다시 그려집니다.
const mountedRenderers: TestRenderer.ReactTestRenderer[] = [];
async function render(
  overrides: React.ComponentProps<typeof ControlledSheet> = {},
) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<ControlledSheet {...overrides} />);
  });
  mountedRenderers.push(renderer);
  return renderer;
}
async function openDetail(renderer: TestRenderer.ReactTestRenderer) {
  await act(async () =>
    renderer.root
      .findByProps({ accessibilityLabel: '테스트 카페 상세 보기' })
      .props.onPress(),
  );
}
beforeEach(async () => {
  // 따로 정하지 않으면 비회원입니다(장소 상세가 서버에 묻지 않음).
  resetSessionForTesting();
  await setSession({ status: 'guest' });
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
  act(() => {
    mountedRenderers.splice(0).forEach(renderer => renderer.unmount());
  });
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('시트 틀은 하나이고 스택은 그 안에서 내용만 쌓으며 목록 인스턴스를 유지한다', async () => {
  const renderer = await render();
  const originalList = renderer.root.findByType(FlatList);
  await openDetail(renderer);
  const frames = renderer.root.findAllByType(MapBottomSheet);
  expect(frames).toHaveLength(1);
  const stack = frames[0].findByType(SwipeBackStack);
  expect(stack.props.activeKey).toBe('placeDetail');
  expect(stack.props.backKey).toBe('placeFolderList');
  // 손잡이는 틀에 있어 스와이프해도 밀리지 않습니다.
  expect(
    stack.findAllByProps({ accessibilityLabel: '검색 결과 펼치기' }),
  ).toHaveLength(0);
  expect(
    renderer.root
      .findByProps({ testID: 'back-screen-placeDetail' })
      .findAllByType(PlaceDetailContent),
  ).toHaveLength(1);
  await act(async () => stack.props.onBack());
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe(
    'placeFolderList',
  );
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
            ? {
                id: 'folder-one',
                name: '폴더',
                color: '#F07B3F',
                savedPlaceIds: ['saved-one'],
              }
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
  expect(stack.props.backKey).toBe('placeFolderList');
  const listScreen = renderer.root.findByProps({
    testID: 'back-screen-placeFolderList',
  });
  expect(
    listScreen.findAllByType(Text).map(node => node.props.children),
  ).toContain('폴더 목록 내용');
  expect(
    listScreen.findAllByType(Text).map(node => node.props.children),
  ).not.toContain('폴더 상세');

  const detailHandle = renderer.root.findByProps({
    accessibilityLabel: '검색 결과 펼치기',
  });
  await act(async () => detailHandle.props.onPress());
  // 높이만 바뀌는 뒤로가기는 없으므로, 펼쳐도 뒤에는 목록이 깔립니다.
  expect(renderer.root.findByType(SwipeBackStack).props.backKey).toBe(
    'placeFolderList',
  );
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
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe(
    'placeFolderList',
  );
  expect(
    renderer.root.findByProps({ testID: 'back-screen-placeFolderList' }),
  ).toBe(listScreen);
  expect(
    renderer.root.findAllByProps({ testID: 'back-screen-folderDetail' }),
  ).toHaveLength(0);
  await act(async () => renderer.unmount());
});

test('펼친 상세에서 뒤로가기하면 높이를 거치지 않고 바로 닫힌다', async () => {
  const renderer = await render();
  await openDetail(renderer);
  const handle = renderer.root.findByProps({
    accessibilityLabel: '검색 결과 펼치기',
  });
  await act(async () => handle.props.onPress());
  const expandedStack = renderer.root.findByType(SwipeBackStack);
  expect(expandedStack.props.enabled).toBe(true);
  expect(expandedStack.props.activeKey).toBe('placeDetail');
  expect(expandedStack.props.backKey).toBe('placeFolderList');
  expect(
    renderer.root.findAllByProps({ testID: 'back-screen-state-back' }),
  ).toHaveLength(0);
  await act(async () => expandedStack.props.onBack());
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe(
    'placeFolderList',
  );
  await act(async () => renderer.unmount());
});

test('목록을 끝까지 드래그해도 전체 페이지가 되지 않고 카테고리 칩 아래에서 멈춘다', async () => {
  const create = jest.spyOn(PanResponder, 'create');
  // 시트 위치 값은 감싸개가 만들므로, 모든 Animated.Value의 setValue를 엿봅니다.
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
  await act(async () => renderer.unmount());
});

test('상세를 닫으면 목록은 지금 높이 그대로 보이고, 접힌 상세를 닫으면 하단 탭 높이만큼 올라간다', async () => {
  const controls: { current: SheetControls | null } = { current: null };
  const renderer = await render({ initialSnapIndex: 2, controls });
  const sheetY = () => valueOf(controls.current!.translateY);
  // 접힌 목록: 800 - 하단 탭 80 - 접힌 높이(손잡이 44 + 91)
  expect(sheetY()).toBe(585);
  // 지도에서 핀을 누른 것처럼 MapScreen 쪽에서 상세를 엽니다. 상세는 중간 높이로 열립니다.
  await act(async () => controls.current?.openPlace(place));
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe(
    'placeDetail',
  );
  const middle = sheetY();
  expect(middle).toBeCloseTo(800 * 0.42);
  // 상세를 연 높이(접힘)로 돌아가지 않고 지금 높이(중간) 그대로 목록을 보여 줍니다.
  await act(async () =>
    renderer.root.findByType(SwipeBackStack).props.onBack(),
  );
  expect(renderer.root.findByType(SwipeBackStack).props.activeKey).toBe(
    'placeFolderList',
  );
  expect(sheetY()).toBe(middle);

  await act(async () => controls.current?.openPlace(place));
  await act(async () => controls.current?.setSnapIndex(2));
  // 접힌 상세: 하단 탭이 숨어 화면 바닥 위로 접힌 높이만큼 보입니다.
  expect(sheetY()).toBe(800 - 135);
  await act(async () =>
    renderer.root.findByType(SwipeBackStack).props.onBack(),
  );
  // 목록은 하단 탭 위로 보여야 하므로 탭 높이만큼 올라갑니다.
  expect(sheetY()).toBe(585);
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
  await act(async () => setSession({ status: 'member', memberId: 'member-1' }));
  const renderer = await render();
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
