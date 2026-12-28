import React from 'react';
import {
  AccessibilityInfo,
  Dimensions,
  Image,
  Linking,
  PanResponder,
  type PanResponderCallbacks,
  type PanResponderGestureState,
  ScrollView,
  StyleSheet,
  Text,
  type TextProps,
} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import {getHistoryReelDetail, reportHistoryReel} from '../src/entities/content/history-api';
import {clearReportedReels} from '../src/entities/content/reportedReelStore';
import {saveMediaPlace} from '../src/entities/content/saved-media-api';
import {deleteSavedPlaces, getSavedPlaces} from '../src/entities/info/api';
import {
  getSavedPlacesState,
  refreshSavedPlaces,
  resetSavedLibraryForTesting,
} from '../src/entities/info/savedLibraryStore';
import type {SavedPlaceListItem} from '../src/entities/info/types';
import {focusAccessibility} from '../src/lib/accessibility';
import {showAlert} from '../src/lib/app-alert';
import type {HistoryReel} from '../src/entities/content/types';
import {
  getCollapsedCaptionPreview,
  getReelBackGestureRegion,
  ReelDetailScreen,
  shouldCaptureSheetDrag,
  shouldDismissCaptionOnDragEnd,
} from '../src/pages/reel-detail/ReelDetailScreen';
import {ReelPostImage} from '../src/pages/reel-detail/components/ReelPostImage';
import {
  getCaptionTexts,
  getSheetTops,
  shouldCaptureCaptionDismissDrag,
} from '../src/pages/reel-detail/reelDetailLayout';

const mockPostHog = {capture: jest.fn()};
jest.mock('posthog-react-native', () => ({usePostHog: () => mockPostHog}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 47, right: 0, bottom: 34, left: 0}),
}));
jest.mock('../src/entities/content/history-api', () => ({
  getHistoryReelDetail: jest.fn(),
  reportHistoryReel: jest.fn(),
}));
jest.mock('../src/entities/content/saved-media-api', () => ({saveMediaPlace: jest.fn()}));
jest.mock('../src/entities/info/api', () => ({
  deleteSavedPlaces: jest.fn(),
  getSavedPlaces: jest.fn(),
}));
jest.mock('../src/lib/app-alert', () => ({showAlert: jest.fn()}));
jest.mock('../src/lib/accessibility', () => ({
  ...jest.requireActual('../src/lib/accessibility'),
  focusAccessibility: jest.fn(),
}));

const LONG_CAPTION =
  '성수동에서 주말에도 웨이팅 없이 갈 수 있는 감성 카페 5곳을 모아봤어요. 1. 카페 온월 - 시그니처 라떼가 정말 맛있어요 2. 담다식당 - 점심 한정 메뉴 꼭 드세요';

const reel: HistoryReel = {
  id: '8',
  instagram_url: 'https://www.instagram.com/reel/abc/',
  instagram_title: null,
  instagram_description: LONG_CAPTION,
  instagram_author_username: 'seongsu_cafe',
  instagram_thumbnail_url: 'https://cdn.example.com/8.jpg',
  processing_status: 'COMPLETED',
  failure_reason: null,
  save_mode: null,
  created_at: '2026-11-04T03:00:00Z',
};

function place(id: string, name: string, category: string, address: string) {
  return {
    id,
    position: Number(id),
    place: {
      id,
      name,
      category,
      source_address: null,
      road_address: address,
      address: null,
      latitude: null,
      longitude: null,
      kakao_place_url: null,
      thumbnail_url: null,
      photo_attribution: null,
    },
  };
}

function texts(renderer: ReactTestRenderer.ReactTestRenderer) {
  return renderer.root
    .findAllByType(Text)
    .map(node => [node.props.children].flat().join(''));
}

async function render(onBack = jest.fn()) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <ReelDetailScreen onBack={onBack} reel={reel} />,
    );
  });
  return {renderer, onBack};
}

beforeEach(() => {
  mockPostHog.capture.mockClear();
  jest.mocked(focusAccessibility).mockClear();
  jest.mocked(saveMediaPlace).mockReset().mockResolvedValue('99');
  jest.mocked(deleteSavedPlaces).mockReset().mockResolvedValue(undefined);
  jest.mocked(reportHistoryReel).mockReset().mockResolvedValue(undefined);
  jest.mocked(showAlert).mockReset();
  jest.mocked(getHistoryReelDetail).mockReset().mockResolvedValue({
    ...reel,
    extraction: {
      extraction_places: [
        place('1', '카페 온월', '음식점 > 카페 > 커피전문점', '서울 성동구 성수이로 88 2층'),
        place('2', '담다 식당', '음식점 > 한식', '서울 성동구 연무장길 41'),
      ],
    },
  });
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  jest.mocked(Linking.openURL).mockClear();
});

afterEach(() => {
  clearReportedReels();
  resetSavedLibraryForTesting();
  jest.restoreAllMocks();
});

test('게시물의 작성자·캡션과 찾은 장소를 보여 준다', async () => {
  const {renderer} = await render();
  const all = texts(renderer);

  expect(all).toContain('@seongsu_cafe');
  expect(all).toContain(LONG_CAPTION);
  expect(all).toContain('찾은 장소');
  expect(all).toContain('2');
  expect(all).toContain('카페 온월');
  expect(all).toContain('카페'); // 중분류만 알약으로 보여 준다
  expect(all).toContain('서울 성동구 연무장길 41');
  expect(getHistoryReelDetail).toHaveBeenCalledWith(reel);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('캡션 앞의 군더더기와 끝의 따옴표를 걷어내고 보여 준다', async () => {
  const {renderer} = await ((async () => {
    let r!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      r = ReactTestRenderer.create(
        <ReelDetailScreen
          onBack={jest.fn()}
          reel={{
            ...reel,
            instagram_description: 'seongsu_cafe on Instagram: "성수 카페 모음\n1. 카페 온월"',
          }}
        />,
      );
    });
    return {renderer: r};
  })());

  const all = texts(renderer);
  expect(all).toContain('성수 카페 모음\n1. 카페 온월');
  expect(all.some(text => text.includes('on Instagram'))).toBe(false);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('작성자는 @를 붙여 보여 주고 읽을 때는 이름만 읽으며, 없으면 만들지 않는다', () => {
  expect(getCaptionTexts(reel)).toEqual({
    author: '@seongsu_cafe',
    authorAccessibilityLabel: '작성자 seongsu_cafe',
    caption: LONG_CAPTION,
  });
  expect(
    getCaptionTexts({
      ...reel,
      instagram_author_username: null,
      instagram_description: null,
    }),
  ).toEqual({author: null, authorAccessibilityLabel: null, caption: ''});
});

describe('접힌 캡션 말줄임', () => {
  const line = (text: string, width: number) => ({text, width});

  test('두 줄 안에 들어가면 말줄임을 붙이지 않는다', () => {
    expect(
      getCollapsedCaptionPreview([line('첫 줄', 100), line('둘째 줄', 100)], 335),
    ).toBeNull();
  });

  test('둘째 줄이 꽉 차면 말줄임이 들어갈 만큼 뒤를 잘라낸다', () => {
    expect(
      getCollapsedCaptionPreview(
        [line('첫 줄 ', 330), line('12345678901234567890', 330), line('셋째 줄', 50)],
        335,
      ),
    ).toBe('첫 줄 123456789012345678');
  });

  test('둘째 줄에 여유가 있으면 자르지 않고 줄 끝 공백만 정리한다', () => {
    expect(
      getCollapsedCaptionPreview(
        [line('첫 줄\n', 60), line('둘째 줄\n', 70), line('셋째 줄', 50)],
        335,
      ),
    ).toBe('첫 줄\n둘째 줄');
  });

  test('둘째 줄이 비어 있으면 말줄임을 첫 줄 끝에 바로 잇는다', () => {
    expect(
      getCollapsedCaptionPreview(
        [line('샌드위치 맛집 모음 10 🥪\n', 200), line('\n', 0), line('셋째 줄', 50)],
        335,
      ),
    ).toBe('샌드위치 맛집 모음 10 🥪');
  });

  test('자를 때 이모지를 반쪽으로 끊지 않는다', () => {
    const preview = getCollapsedCaptionPreview(
      [line('첫 줄 ', 330), line('가나다라마바사아자🥪', 334), line('셋째 줄', 50)],
      335,
    );

    expect(preview).toBe('첫 줄 가나다라마바사아자');
  });
});

test('접힌 캡션을 누르면 펼치고 접기로 닫는다', async () => {
  const {renderer} = await render();
  expect(texts(renderer)).not.toContain('접기');

  await ReactTestRenderer.act(async () =>
    renderer.root.findByProps({accessibilityLabel: '캡션 전체 보기'}).props.onPress(),
  );
  expect(texts(renderer)).toContain('접기');
  expect(texts(renderer)).toContain('@seongsu_cafe · 2026.11.04 공유');

  await ReactTestRenderer.act(async () =>
    renderer.root.findByProps({accessibilityLabel: '캡션 접기'}).props.onPress(),
  );
  // 페이드가 끝날 때까지 펼친 캡션을 유지한다.
  expect(texts(renderer)).toContain('접기');
  await ReactTestRenderer.act(
    () => new Promise<void>(resolve => setTimeout(resolve, 300)),
  );
  expect(texts(renderer)).not.toContain('접기');
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('캡션을 접는 중에 다시 펼치면 남고, 펼치자마자 접어도 접기가 끝나면 사라진다', async () => {
  const {renderer} = await render();
  const press = (label: string) =>
    ReactTestRenderer.act(async () =>
      renderer.root.findByProps({accessibilityLabel: label}).props.onPress(),
    );
  const wait = (ms: number) =>
    ReactTestRenderer.act(() => new Promise<void>(resolve => setTimeout(resolve, ms)));

  await press('캡션 전체 보기');
  await wait(300);
  await press('캡션 접기');
  await wait(80);
  await press('캡션 전체 보기');
  await wait(400);
  expect(texts(renderer)).toContain('접기');

  await press('캡션 접기');
  await press('캡션 전체 보기');
  await press('캡션 접기');
  await wait(400);
  expect(texts(renderer)).not.toContain('접기');
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('찾은 장소를 누르면 장소 상세로 넘기고, 북마크 버튼은 이동하지 않는다', async () => {
  const onOpenPlace = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <ReelDetailScreen onBack={jest.fn()} onOpenPlace={onOpenPlace} reel={reel} />,
    );
  });

  const row = renderer.root.findAll(
    node => node.props.accessibilityLabel === '카페 온월 장소 상세 보기',
  )[0];
  await ReactTestRenderer.act(async () => row.props.onPress());

  expect(onOpenPlace).toHaveBeenCalledTimes(1);
  expect(onOpenPlace.mock.calls[0][0]).toMatchObject({id: '1', name: '카페 온월'});
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('상단 원본 버튼은 확인 전에는 이동하지 않고 열기를 누른 뒤 이동한다', async () => {
  const {renderer, onBack} = await render();

  const back = renderer.root.findByProps({
    accessibilityLabel: '이전 화면으로 돌아가기',
  });
  await ReactTestRenderer.act(async () => back.props.onPress());
  expect(onBack).toHaveBeenCalledTimes(1);

  const original = renderer.root.findByProps({
    accessibilityLabel: '원본 게시물 보기',
  });
  await ReactTestRenderer.act(async () => original.props.onPress());
  expect(Linking.openURL).not.toHaveBeenCalled();
  expect(showAlert).toHaveBeenCalledWith(
    '인스타그램에서 원본 게시물을 볼까요?',
    '인스타그램 앱 또는 웹사이트로 이동해요.',
    expect.any(Array),
  );
  const buttons = jest.mocked(showAlert).mock.calls[0][2] ?? [];
  await ReactTestRenderer.act(async () => buttons[0]?.onPress?.());
  expect(Linking.openURL).not.toHaveBeenCalled();
  await ReactTestRenderer.act(async () => buttons[1]?.onPress?.());
  expect(Linking.openURL).toHaveBeenCalledWith(reel.instagram_url);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('이미지 영역에는 원본 이동 터치가 없고 재생 버튼도 없다', async () => {
  const {renderer} = await render();

  expect(
    renderer.root.findAllByProps({name: 'play-arrow'}),
  ).toHaveLength(0);
  expect(
    renderer.root.findAllByProps({accessibilityLabel: '원본 게시물 열기'}),
  ).toHaveLength(0);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

describe('게시물 사진의 위치와 높이', () => {
  // 화면 높이가 844라 접힌 시트의 윗선이 600일 때입니다. size가 없으면 사진을 아직 불러오기 전입니다.
  async function photoFrame({
    size,
    windowWidth = 390,
  }: {
    size?: {width: number; height: number};
    windowWidth?: number;
  }) {
    jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({width: windowWidth, height: 844, scale: 3, fontScale: 1});
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ReelPostImage reel={reel} />);
    });
    const photo = () =>
      renderer.root.findAllByType(Image).find(image => image.props.onLoad)!;
    if (size) {
      await ReactTestRenderer.act(async () =>
        photo().props.onLoad({nativeEvent: {source: size}}),
      );
    }
    const {top, height} = StyleSheet.flatten(photo().props.style);
    await ReactTestRenderer.act(async () => renderer.unmount());
    return {top, height};
  }

  test.each([
    ['불러오기 전에는 시트 위 공간을 모두 쓴다', {}, {top: 0, height: 600}],
    [
      '릴스는 맨 위부터 가로에 꽉 채운다',
      {size: {width: 1080, height: 1920}},
      {top: 0, height: 390 * (16 / 9)},
    ],
    [
      '세로가 가로의 1.6배인 사진부터 릴스로 본다',
      {size: {width: 1000, height: 1600}},
      {top: 0, height: 390 * (16 / 9)},
    ],
    [
      '1.6배보다 짧은 사진은 시트 윗선을 넘지 않는다',
      {size: {width: 1000, height: 1590}},
      {top: 0, height: 600},
    ],
    [
      '정사각형 사진은 남은 공간의 가운데보다 조금 아래에 둔다',
      {size: {width: 1080, height: 1080}},
      {top: 126, height: 390},
    ],
    [
      '화면 폭이 좁아도 릴스는 시트 윗선까지 닿는다',
      {size: {width: 1080, height: 1920}, windowWidth: 320},
      {top: 0, height: 600},
    ],
  ])('%s', async (_, input, expected) => {
    expect(await photoFrame(input)).toEqual(expected);
  });
});

describe('상단 버튼, 캡션, 장소 영역의 위치', () => {
  // 화면 높이가 844면 접힌 시트의 윗선은 600이고, 시트는 화면에 244만큼 보입니다.
  // 안전 영역은 위 47, 아래 34입니다.
  beforeEach(() => {
    jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({width: 390, height: 844, scale: 3, fontScale: 1});
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const press = (renderer: ReactTestRenderer.ReactTestRenderer, props: object) =>
    ReactTestRenderer.act(async () => renderer.root.findByProps(props).props.onPress());
  const captionScroll = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root.findAllByType(ScrollView).find(scroll => scroll.props.onScroll)!;
  const placesScroll = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root.findAllByType(ScrollView).find(scroll => !scroll.props.onScroll)!;

  const collapsedCaptionStyle = (renderer: ReactTestRenderer.ReactTestRenderer) => {
    let wrap = renderer.root.findAllByProps({accessibilityLabel: '작성자 seongsu_cafe'})[0].parent!;
    while (typeof wrap.type !== 'string') {
      wrap = wrap.parent!;
    }
    const {bottom, opacity} = StyleSheet.flatten(wrap.props.style);
    return {bottom, opacity};
  };
  // 캡션과 시트의 애니메이션이 끝날 때까지 시간을 넘깁니다.
  const finishAnimation = () =>
    ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(1000);
    });

  test('이전 버튼과 원본 버튼은 위쪽 안전 영역 바로 아래에 놓인다', async () => {
    const {renderer} = await render();
    let bar = renderer.root.findAllByProps({accessibilityLabel: '이전 화면으로 돌아가기'})[0].parent!;
    while (typeof bar.type !== 'string') {
      bar = bar.parent!;
    }

    expect(StyleSheet.flatten(bar.props.style)).toMatchObject({top: 47 + 4});
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('접힌 캡션은 시트 바로 위에 놓인다', async () => {
    const {renderer} = await render();

    expect(collapsedCaptionStyle(renderer)).toEqual({bottom: 244, opacity: 1});
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('캡션을 펼치면 접힌 캡션이 사라지고, 접으면 다시 보인다', async () => {
    jest.useFakeTimers();
    const {renderer} = await render();

    await press(renderer, {accessibilityLabel: '캡션 전체 보기'});
    await finishAnimation();
    expect(collapsedCaptionStyle(renderer)).toEqual({bottom: 244, opacity: 0});

    await press(renderer, {accessibilityLabel: '캡션 접기'});
    await finishAnimation();
    expect(collapsedCaptionStyle(renderer)).toEqual({bottom: 244, opacity: 1});
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('시트를 펼치면 접힌 캡션이 시트를 따라 올라가며 사라진다', async () => {
    jest.useFakeTimers();
    const {renderer} = await render();

    await press(renderer, {accessibilityHint: '두 번 탭하면 목록을 펼쳐요'});
    await finishAnimation();
    // 펼친 시트의 윗선은 250입니다.
    expect(collapsedCaptionStyle(renderer)).toEqual({bottom: 844 - 250, opacity: 0});
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('접힌 캡션의 둘째 줄은 화면 폭에 맞춰 자른다', async () => {
    const {renderer} = await render();
    const [measure] = renderer.root.findAll(node => node.props.onTextLayout);
    await ReactTestRenderer.act(async () =>
      measure.props.onTextLayout({
        nativeEvent: {
          lines: [
            {text: '첫 줄 ', width: 330},
            {text: '12345678901234567890', width: 345},
            {text: '셋째 줄', width: 50},
          ],
        },
      }),
    );

    // 글이 놓이는 폭 350에서 말줄임 자리 24를 빼면 326이라, 둘째 줄 끝의 두 글자를 자릅니다.
    expect(texts(renderer)).toContain('첫 줄 123456789012345678...');
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('펼친 캡션은 상단 버튼 아래에서 시작해 접힌 시트 위에서 끝난다', async () => {
    const {renderer} = await render();
    await press(renderer, {accessibilityLabel: '캡션 전체 보기'});

    expect(StyleSheet.flatten(captionScroll(renderer).props.style)).toMatchObject({
      top: 47 + 64,
      bottom: 244 + 44 + 16,
    });
    const foldButton = renderer.root.findByProps({accessibilityLabel: '캡션 접기'});
    expect(StyleSheet.flatten(foldButton.props.style)).toMatchObject({bottom: 244 + 8});
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('찾은 장소 아래에는 하단 안전 영역만큼 여백을 더 둔다', async () => {
    const {renderer} = await render();

    expect(
      StyleSheet.flatten(placesScroll(renderer).props.contentContainerStyle),
    ).toMatchObject({paddingBottom: 34 + 24});
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('스크린 리더를 켜면 장소 영역을 접힌 시트가 보이는 높이로 줄이고, 시트를 펼치면 줄이지 않는다', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    const {renderer} = await render();
    await ReactTestRenderer.act(async () =>
      renderer.root
        .findByProps({accessibilityHint: '두 번 탭하면 목록을 펼쳐요'})
        .props.onLayout({nativeEvent: {layout: {height: 64}}}),
    );
    expect(placesScroll(renderer).props.style).toEqual({maxHeight: 244 - 64});

    await press(renderer, {accessibilityHint: '두 번 탭하면 목록을 펼쳐요'});
    expect(placesScroll(renderer).props.style).toBeUndefined();
    await ReactTestRenderer.act(async () => renderer.unmount());
  });
});

test('장소를 불러오지 못하면 안내 문구를 보여 준다', async () => {
  jest.mocked(getHistoryReelDetail).mockRejectedValue(new Error('network'));
  const {renderer} = await render();

  expect(texts(renderer)).toContain('장소를 불러오지 못했어요.');
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('접힌 시트와 펼친 시트의 윗선은 화면 높이에 비례하고 소수점 없이 맞춘다', () => {
  expect(getSheetTops(844)).toEqual({collapsedTop: 600, expandedTop: 250});
  expect(getSheetTops(667)).toEqual({collapsedTop: 474, expandedTop: 198});
});

test('스와이프 뒤로가기 구역에서 이전 버튼과 접힌 캡션·접기 위치를 비운다', () => {
  // 844 높이 기준: 시트 윗선 y=600, 접기 영역(44)과 여백(16)을 빼면 구역은 y=100~540.
  expect(getReelBackGestureRegion(844)).toEqual({top: 100, bottom: 304});
});

describe('시트 끌기 제스처', () => {
  const base = {
    dx: 0,
    dy: -40,
    startY: 300,
    sheetTop: 600,
    isExpanded: false,
    isCaptionOpen: false,
  };

  test('접힌 상태에서는 화면 어디서든 위로 끌면 시트를 올린다', () => {
    expect(shouldCaptureSheetDrag(base)).toBe(true);
    expect(shouldCaptureSheetDrag({...base, startY: 100})).toBe(true);
    expect(shouldCaptureSheetDrag({...base, startY: 700})).toBe(true);
  });

  test('아래로 끌기나 가로에 가까운 끌기, 아주 짧은 끌기는 받지 않는다', () => {
    expect(shouldCaptureSheetDrag({...base, dy: 40})).toBe(false);
    expect(shouldCaptureSheetDrag({...base, dx: 50, dy: -40})).toBe(false);
    expect(shouldCaptureSheetDrag({...base, dy: -3})).toBe(false);
  });

  test('캡션이 펼쳐져 있으면 시트에서 시작한 끌기만 받는다', () => {
    expect(shouldCaptureSheetDrag({...base, isCaptionOpen: true, startY: 300})).toBe(false);
    expect(shouldCaptureSheetDrag({...base, isCaptionOpen: true, startY: 650})).toBe(true);
    // 아래로 끄는 것은 펼친 캡션이 받는다.
    expect(shouldCaptureSheetDrag({...base, isCaptionOpen: true, dy: 40})).toBe(false);
  });

  test('펼친 상태에서는 시트 윗부분·이미지 영역의 아래로 끌기만 받는다', () => {
    const expanded = {...base, isExpanded: true, sheetTop: 250, dy: 40};
    expect(shouldCaptureSheetDrag({...expanded, startY: 100})).toBe(true); // 이미지 영역
    expect(shouldCaptureSheetDrag({...expanded, startY: 300})).toBe(true); // 손잡이·제목 줄
    expect(shouldCaptureSheetDrag({...expanded, startY: 500})).toBe(false); // 장소 목록 스크롤
    expect(shouldCaptureSheetDrag({...expanded, startY: 100, dy: -40})).toBe(false);
  });
});

test('펼친 캡션은 맨 위일 때 아래로 끄는 것만 닫는 제스처로 받는다', () => {
  const base = {dx: 0, dy: 40, scrollY: 0};
  expect(shouldCaptureCaptionDismissDrag(base)).toBe(true);
  expect(shouldCaptureCaptionDismissDrag({...base, scrollY: -10})).toBe(true); // iOS에서 당겨 내린 상태
  expect(shouldCaptureCaptionDismissDrag({...base, scrollY: 120})).toBe(false);
  expect(shouldCaptureCaptionDismissDrag({...base, dy: -40})).toBe(false);
  expect(shouldCaptureCaptionDismissDrag({...base, dx: 50})).toBe(false);
  expect(shouldCaptureCaptionDismissDrag({...base, dy: 3})).toBe(false);
});

describe('캡션 스크롤 끌기 종료', () => {
  test('Android는 맨 위에서 아래로 빠르게 끌었을 때만 닫는다', () => {
    const base = {platform: 'android', offsetY: 0, velocityY: 0.5};
    expect(shouldDismissCaptionOnDragEnd(base)).toBe(true);
    expect(shouldDismissCaptionOnDragEnd({...base, velocityY: 0.1})).toBe(false);
    expect(shouldDismissCaptionOnDragEnd({...base, velocityY: -0.5})).toBe(false);
    expect(shouldDismissCaptionOnDragEnd({...base, offsetY: 120})).toBe(false);
  });

  test('iOS는 맨 위에서 충분히 당겼을 때만 닫는다', () => {
    const base = {platform: 'ios', offsetY: -80, velocityY: 0};
    expect(shouldDismissCaptionOnDragEnd(base)).toBe(true);
    expect(shouldDismissCaptionOnDragEnd({...base, offsetY: -20})).toBe(false);
    expect(shouldDismissCaptionOnDragEnd({...base, offsetY: 0})).toBe(false);
  });
});

test('시트 윗부분을 누르면 시트가 펼쳐지고 다시 누르면 접힌다', async () => {
  const {renderer} = await render();

  await ReactTestRenderer.act(async () =>
    renderer.root.findByProps({accessibilityHint: '두 번 탭하면 목록을 펼쳐요'}).props.onPress(),
  );
  expect(
    renderer.root.findAllByProps({accessibilityHint: '두 번 탭하면 목록을 접어요'}).length,
  ).toBeGreaterThan(0);

  await ReactTestRenderer.act(async () =>
    renderer.root.findByProps({accessibilityHint: '두 번 탭하면 목록을 접어요'}).props.onPress(),
  );
  expect(
    renderer.root.findAllByProps({accessibilityHint: '두 번 탭하면 목록을 펼쳐요'}).length,
  ).toBeGreaterThan(0);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

describe('화면 끌기', () => {
  type Touched = ReactTestRenderer.ReactTestInstance;

  const windowHeight = Dimensions.get('window').height;
  const wait = (ms: number) =>
    ReactTestRenderer.act(() => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const isExpanded = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root.findAllByProps({accessibilityHint: '두 번 탭하면 목록을 접어요'}).length > 0;
  const pressedButtons = () =>
    mockPostHog.capture.mock.calls
      .filter(([event]) => event === 'button_pressed')
      .map(([, properties]) => properties.button_name);

  // PanResponder.create에 넘긴 콜백을 직접 불러 손가락으로 끄는 것을 흉내 냅니다.
  // 손가락이 닿은 곳(touched)을 감싼 View에 React Native처럼 바깥부터 차례로 묻고, 처음 받겠다고 한
  // View가 끌기를 가져갑니다. 아무도 받지 않으면 false입니다.
  async function renderWithDrag() {
    const create = jest.spyOn(PanResponder, 'create');
    const {renderer} = await render();
    const event = {} as never;

    const respondersAround = (touched: Touched) => {
      const responders: PanResponderCallbacks[] = [];
      for (let node: Touched | null = touched; node; node = node.parent) {
        const {onMoveShouldSetResponderCapture} = node.props;
        const index = create.mock.results.findIndex(
          ({value}) =>
            value.panHandlers.onMoveShouldSetResponderCapture === onMoveShouldSetResponderCapture,
        );
        if (typeof node.type === 'string' && index >= 0) {
          responders.unshift(create.mock.calls[index][0]);
        }
      }
      return responders;
    };
    const drag = async (touched: Touched, startY: number, dy: number, vy = 0) => {
      const gesture = {dx: 0, dy, vy, moveY: startY + dy} as PanResponderGestureState;
      const responder = respondersAround(touched).find(config =>
        config.onMoveShouldSetPanResponderCapture?.(event, gesture),
      );
      if (!responder) {
        return false;
      }
      await ReactTestRenderer.act(async () => {
        responder.onPanResponderGrant?.(event, gesture);
        responder.onPanResponderMove?.(event, gesture);
        responder.onPanResponderRelease?.(event, gesture);
      });
      return true;
    };

    const openCaption = async () => {
      await ReactTestRenderer.act(async () =>
        renderer.root.findByProps({accessibilityLabel: '캡션 전체 보기'}).props.onPress(),
      );
      await wait(300);
    };
    const captionScroll = () =>
      renderer.root.findAllByType(ScrollView).find(scroll => scroll.props.onScroll)!;
    const scrollCaption = (y: number) =>
      ReactTestRenderer.act(async () =>
        captionScroll().props.onScroll({nativeEvent: {contentOffset: {y}}}),
      );
    const image = () => renderer.root.findByType(ReelPostImage);
    const sheetHeader = () =>
      renderer.root.findByProps({accessibilityRole: 'button', accessibilityLabel: '찾은 장소 2곳'});
    return {renderer, drag, openCaption, captionScroll, scrollCaption, image, sheetHeader};
  }

  test('위로 끌면 시트가 펼쳐지고, 시트 윗부분을 아래로 끌면 접힌다', async () => {
    const {renderer, drag, image, sheetHeader} = await renderWithDrag();
    expect(await drag(image(), windowHeight * 0.5, -300)).toBe(true);
    expect(isExpanded(renderer)).toBe(true);
    await wait(1000);

    expect(await drag(sheetHeader(), windowHeight * 0.3, 40, 1)).toBe(true);
    expect(isExpanded(renderer)).toBe(false);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('절반을 넘기지 못하고 천천히 놓으면 접힌 자리로 돌아간다', async () => {
    const {renderer, drag, image} = await renderWithDrag();
    expect(await drag(image(), windowHeight * 0.5, -40)).toBe(true);
    expect(isExpanded(renderer)).toBe(false);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('펼친 캡션을 아래로 끌면 캡션만 닫히고, 캡션을 스크롤한 뒤에는 받지 않는다', async () => {
    const {renderer, drag, openCaption, captionScroll, scrollCaption} = await renderWithDrag();
    await openCaption();

    await scrollCaption(50);
    expect(await drag(captionScroll(), windowHeight * 0.3, 100)).toBe(false);

    await scrollCaption(0);
    // 짧게 끌었다 놓으면 닫히지 않는다.
    expect(await drag(captionScroll(), windowHeight * 0.3, 40)).toBe(true);
    await wait(300);
    expect(texts(renderer)).toContain('접기');

    expect(await drag(captionScroll(), windowHeight * 0.3, 100)).toBe(true);
    await wait(300);
    expect(texts(renderer)).not.toContain('접기');
    expect(isExpanded(renderer)).toBe(false);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('캡션을 스크롤하다 접었어도 다시 펼치면 바로 아래로 끌어 닫을 수 있다', async () => {
    const {renderer, drag, openCaption, captionScroll, scrollCaption} = await renderWithDrag();
    await openCaption();
    await scrollCaption(50);
    await ReactTestRenderer.act(async () =>
      renderer.root.findByProps({accessibilityLabel: '캡션 접기'}).props.onPress(),
    );
    await wait(300);

    await openCaption();
    expect(await drag(captionScroll(), windowHeight * 0.3, 100)).toBe(true);
    await wait(300);
    expect(texts(renderer)).not.toContain('접기');
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('캡션을 펼친 채 시트를 끌어올리면 시트가 펼쳐지고 캡션이 닫힌다', async () => {
    const {renderer, drag, openCaption, sheetHeader} = await renderWithDrag();
    await openCaption();
    expect(await drag(sheetHeader(), windowHeight * 0.8, -400)).toBe(true);
    await wait(300);
    expect(isExpanded(renderer)).toBe(true);
    expect(texts(renderer)).not.toContain('접기');
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('이전 버튼에서 시작한 끌기로는 펼친 캡션이 닫히지 않는다', async () => {
    const {renderer, drag, openCaption} = await renderWithDrag();
    await openCaption();
    const backButton = renderer.root.findByProps({accessibilityLabel: '이전 화면으로 돌아가기'});
    // 끌기를 가져가는 곳이 없어서, 버튼 위에서 조금 미끄러진 터치는 버튼을 누른 것이 된다.
    expect(await drag(backButton, windowHeight * 0.1, 10)).toBe(false);
    expect(await drag(backButton, windowHeight * 0.1, 100)).toBe(false);
    expect(texts(renderer)).toContain('접기');
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('캡션을 끌어 닫으면 caption_close를 기록하고 캡션 접힘을 읽어 준다', async () => {
    const announceSpy = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const {renderer, drag, openCaption, captionScroll} = await renderWithDrag();
    await openCaption();
    announceSpy.mockClear();

    expect(await drag(captionScroll(), windowHeight * 0.3, 100)).toBe(true);
    expect(pressedButtons()).toEqual(['caption_open', 'caption_close']);
    expect(announceSpy).toHaveBeenCalledWith('캡션 접힘');
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('시트를 펼쳐서 캡션이 닫힐 때는 caption_close를 기록하지 않고 읽어 주거나 포커스를 옮기지도 않는다', async () => {
    const announceSpy = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const {renderer, drag, openCaption, sheetHeader} = await renderWithDrag();
    await openCaption();
    announceSpy.mockClear();
    jest.mocked(focusAccessibility).mockClear();

    expect(await drag(sheetHeader(), windowHeight * 0.8, -400)).toBe(true);
    await wait(300);
    expect(texts(renderer)).not.toContain('접기');
    expect(pressedButtons()).toEqual(['caption_open']);
    expect(announceSpy).not.toHaveBeenCalled();
    expect(focusAccessibility).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => renderer.unmount());
  });
});

test('장소 북마크 버튼은 savedPlaceId로 표시하고 활성화와 해제를 호출한다', async () => {
  const {renderer} = await render();
  await ReactTestRenderer.act(async () => {
    renderer.root.findByProps({accessibilityLabel: '카페 온월 북마크하기'}).props.onPress();
  });
  expect(saveMediaPlace).toHaveBeenCalledWith('8', '1');
  expect(texts(renderer)).toContain('보관함과 지도에서 표시했어요');
  await ReactTestRenderer.act(async () => {
    renderer.root.findByProps({accessibilityLabel: '카페 온월 북마크 해제'}).props.onPress();
  });
  expect(deleteSavedPlaces).toHaveBeenCalledWith(['99']);
  expect(texts(renderer)).toContain('보관함과 지도에서 뺐어요');
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('북마크를 해제하면 저장 장소 store에서도 빠진다', async () => {
  const saved = (id: string) => ({id, folderIds: [], place: {id}}) as unknown as SavedPlaceListItem;
  jest.mocked(getSavedPlaces).mockResolvedValue([saved('99'), saved('100')]);
  await refreshSavedPlaces();
  const {renderer} = await render();
  await ReactTestRenderer.act(async () => {
    renderer.root.findByProps({accessibilityLabel: '카페 온월 북마크하기'}).props.onPress();
  });
  await ReactTestRenderer.act(async () => {
    renderer.root.findByProps({accessibilityLabel: '카페 온월 북마크 해제'}).props.onPress();
  });
  expect(getSavedPlacesState().items?.map(item => item.id)).toEqual(['100']);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('북마크에 실패하면 안내하고 아이콘을 그대로 둔 채 다시 누를 수 있다', async () => {
  jest.mocked(saveMediaPlace).mockRejectedValue({message: '네트워크 오류'});
  const {renderer} = await render();
  const button = () => renderer.root.findByProps({accessibilityLabel: '카페 온월 북마크하기'});
  await ReactTestRenderer.act(async () => {
    button().props.onPress();
  });
  expect(showAlert).toHaveBeenCalledWith('장소를 저장하지 못했어요.', '네트워크 오류');
  expect(button().props.disabled).toBe(false);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('북마크 해제에 실패하면 해제하지 못했다고 안내하고 아이콘을 그대로 둔 채 다시 누를 수 있다', async () => {
  jest.mocked(deleteSavedPlaces).mockRejectedValue({message: '네트워크 오류'});
  const {renderer} = await render();
  await ReactTestRenderer.act(async () => {
    renderer.root.findByProps({accessibilityLabel: '카페 온월 북마크하기'}).props.onPress();
  });
  const button = () => renderer.root.findByProps({accessibilityLabel: '카페 온월 북마크 해제'});
  await ReactTestRenderer.act(async () => {
    button().props.onPress();
  });
  expect(showAlert).toHaveBeenCalledWith('북마크를 해제하지 못했어요.', '네트워크 오류');
  expect(button().props.disabled).toBe(false);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('성공 게시물 제보는 확인 뒤 한 번 호출하고 완료 상태로 막는다', async () => {
  const {renderer} = await render();
  const sheetScroll = renderer.root.findAllByType(ScrollView).find(scroll =>
    scroll.findAllByProps({accessibilityLabel: '장소가 빠졌거나 잘못 찾았다면 제보하기'}).length > 0,
  );
  expect(sheetScroll).toBeDefined();
  const sheetTexts = sheetScroll!.findAllByType(Text).map(node => node.props.children);
  expect(sheetTexts.indexOf('장소가 빠졌거나 잘못 찾았나요?')).toBeGreaterThan(
    sheetTexts.indexOf('카페 온월'),
  );
  await ReactTestRenderer.act(async () => {
    renderer.root.findByProps({accessibilityLabel: '장소가 빠졌거나 잘못 찾았다면 제보하기'}).props.onPress();
  });
  expect(reportHistoryReel).not.toHaveBeenCalled();
  const buttons = jest.mocked(showAlert).mock.calls[0][2] ?? [];
  await ReactTestRenderer.act(async () => buttons[1]?.onPress?.());
  expect(reportHistoryReel).toHaveBeenCalledWith('8');
  expect(renderer.root.findByProps({accessibilityLabel: '제보 완료'}).props.disabled).toBe(true);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('제보에 실패하면 안내하고 다시 제보할 수 있다', async () => {
  jest.mocked(reportHistoryReel).mockRejectedValueOnce(new Error('네트워크 오류'));
  const {renderer} = await render();
  const button = () =>
    renderer.root.findByProps({accessibilityLabel: '장소가 빠졌거나 잘못 찾았다면 제보하기'});
  await ReactTestRenderer.act(async () => {
    button().props.onPress();
  });
  const buttons = jest.mocked(showAlert).mock.calls[0][2] ?? [];
  await ReactTestRenderer.act(async () => buttons[1]?.onPress?.());

  expect(showAlert).toHaveBeenLastCalledWith(
    '제보하지 못했어요.',
    '잠시 후 다시 시도해주세요.',
  );
  expect(button().props.disabled).toBe(false);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('장소 상세에서 같은 게시물을 다시 열어 제보하면 아래에 있던 화면도 제보 완료로 바뀐다', async () => {
  const {renderer: below} = await render();
  const {renderer: above} = await render();
  await ReactTestRenderer.act(async () => {
    above.root
      .findByProps({accessibilityLabel: '장소가 빠졌거나 잘못 찾았다면 제보하기'})
      .props.onPress();
  });
  const buttons = jest.mocked(showAlert).mock.calls[0][2] ?? [];
  await ReactTestRenderer.act(async () => buttons[1]?.onPress?.());

  expect(below.root.findByProps({accessibilityLabel: '제보 완료'}).props.disabled).toBe(true);
  await ReactTestRenderer.act(async () => {
    above.unmount();
    below.unmount();
  });
});

test('이미 제보한 게시물을 다시 열면 제보 완료 상태로 시작한다', async () => {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <ReelDetailScreen onBack={jest.fn()} reel={{...reel, reported: true}} />,
    );
  });

  expect(renderer.root.findByProps({accessibilityLabel: '제보 완료'}).props.disabled).toBe(true);
  expect(reportHistoryReel).not.toHaveBeenCalled();
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('캡션, 장소, 제보에서 누른 버튼과 확인창은 릴스 상세 화면으로 기록한다', async () => {
  const {renderer} = await render();
  const press = (accessibilityLabel: string) =>
    ReactTestRenderer.act(async () =>
      renderer.root.findByProps({accessibilityLabel}).props.onPress(),
    );

  await press('캡션 전체 보기');
  await press('캡션 접기');
  await press('카페 온월 북마크하기');
  await press('장소가 빠졌거나 잘못 찾았다면 제보하기');
  const [cancel, confirm] = jest.mocked(showAlert).mock.calls[0][2] ?? [];
  await ReactTestRenderer.act(async () => cancel.onPress?.());
  await ReactTestRenderer.act(async () => confirm.onPress?.());

  const recorded = mockPostHog.capture.mock.calls
    .filter(([event]) => event !== 'action_finished')
    .map(([event, properties]) => [
      event,
      properties.screen_name,
      properties.button_name ?? properties.modal_name,
    ]);
  expect(recorded).toEqual([
    ['button_pressed', 'reel_detail', 'caption_open'],
    ['button_pressed', 'reel_detail', 'caption_close'],
    ['button_pressed', 'reel_detail', 'bookmark_place'],
    ['button_pressed', 'reel_detail', 'report'],
    ['modal_viewed', 'reel_detail', 'report_confirm'],
    ['button_pressed', 'reel_detail', 'report_confirm_cancel'],
    ['button_pressed', 'reel_detail', 'report_confirm_ok'],
  ]);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

describe('스크린 리더', () => {
  test('작성자는 골뱅이 없이 읽고, 접힌 캡션은 내용과 전체 보기 버튼을 따로 읽는다', async () => {
    const {renderer} = await render();

    expect(
      renderer.root.findAllByProps({accessibilityLabel: '작성자 seongsu_cafe'}).length,
    ).toBeGreaterThan(0);
    const captionText = renderer.root.findAll(
      node =>
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.startsWith('캡션, 성수동에서'),
    );
    expect(captionText.length).toBeGreaterThan(0);
    expect(captionText[0].props.accessibilityRole).toBeUndefined();
    const button = renderer.root.findByProps({accessibilityLabel: '캡션 전체 보기'});
    expect(button.props.accessibilityRole).toBe('button');
    // 바깥 Pressable이 둘을 하나로 합치지 않아야 따로 읽힌다.
    expect(
      renderer.root.findAll(
        node => node.props.accessible === false && typeof node.props.onPress === 'function',
      ).length,
    ).toBeGreaterThan(0);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('캡션을 접으면 접힌 상태를 안내한다', async () => {
    const announceSpy = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const {renderer} = await render();

    await ReactTestRenderer.act(async () =>
      renderer.root
        .findByProps({accessibilityLabel: '캡션 전체 보기'})
        .props.onPress(),
    );
    await ReactTestRenderer.act(async () =>
      renderer.root.findByProps({accessibilityLabel: '캡션 접기'}).props.onPress(),
    );
    expect(announceSpy).toHaveBeenCalledWith('캡션 접힘');
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('캡션을 펼치면 캡션 본문으로, 접으면 접힌 캡션으로 포커스를 옮긴다', async () => {
    const {renderer} = await render();
    const press = (accessibilityLabel: string) =>
      ReactTestRenderer.act(async () =>
        renderer.root.findByProps({accessibilityLabel}).props.onPress(),
      );
    // 포커스를 받은 글자를 스크린 리더가 읽는 내용. 접힌 캡션은 앞에 '캡션,'을 붙여 읽습니다.
    const focusedReading = () => {
      const [ref] = jest.mocked(focusAccessibility).mock.lastCall!;
      const {accessibilityLabel, children} = ref.current!.props as TextProps;
      return accessibilityLabel ?? children;
    };

    await press('캡션 전체 보기');
    expect(focusedReading()).toBe(LONG_CAPTION);

    await press('캡션 접기');
    expect(focusedReading()).toBe(`캡션, ${LONG_CAPTION}`);
    expect(focusAccessibility).toHaveBeenCalledTimes(2);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('찾은 장소 헤더는 개수를 읽는다', async () => {
    const {renderer} = await render();

    expect(
      renderer.root.findByProps({accessibilityHint: '두 번 탭하면 목록을 펼쳐요'}).props
        .accessibilityLabel,
    ).toMatch(/^찾은 장소 \d+곳$/);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('북마크 버튼은 장소 행 버튼 안에 합쳐지지 않는다', async () => {
    const {renderer} = await render();

    // 행 버튼의 실제 네이티브 요소 안에 북마크 버튼이 없어야 스크린 리더가 따로 잡는다.
    const [row] = renderer.root.findAll(
      node =>
        typeof node.type === 'string' &&
        node.props.accessibilityLabel === '카페 온월 장소 상세 보기',
    );
    expect(row).toBeDefined();
    expect(row.findAllByProps({accessibilityLabel: '카페 온월 북마크하기'})).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({accessibilityLabel: '카페 온월 북마크하기'}).length,
    ).toBeGreaterThan(0);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });
});
