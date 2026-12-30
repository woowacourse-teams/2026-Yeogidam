// 히스토리의 훅이 맡는 동작을 화면에서 확인한다: 스크롤 유지, 카드 노출 분석, 더 보기 이벤트, 재시도, 제보.
// 분석 이벤트는 가짜 PostHog 객체가 받은 이름과 속성으로 본다.
import React from 'react';
import {Alert, Image, ScrollView} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import {
  getHistoryReelPlaceCount,
  getHistoryReels,
  reportHistoryReel,
  retryHistoryReelExtraction,
} from '../src/entities/content/history-api';
import ShareStatusRing from '../src/components/ShareStatusRing';
import {ReelApiError} from '../src/entities/content/errors';
import {clearRecentShares} from '../src/entities/content/recent-shares-poller';
import type {HistoryCursor, HistoryReel} from '../src/entities/content/types';
import {setLastSeenHistorySnapshot} from '../src/lib/history-notification-storage';
import {setSharedSaveState} from '../src/lib/reel-save-state';
import {HistoryScreen} from '../src/pages/history/HistoryScreen';

const mockCapture = jest.fn();
const mockPostHog = {capture: mockCapture};
jest.mock('posthog-react-native', () => ({usePostHog: () => mockPostHog}));
jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: {getVersion: () => '0.0.0'},
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, right: 0, bottom: 0, left: 0}),
}));
jest.mock('../src/components/BottomNavigationBar', () => ({
  BOTTOM_NAVIGATION_BAR_HEIGHT: 64,
  getBottomNavigationBarOffset: () => 0,
}));
jest.mock('../src/assets/icons/actions/retry.svg', () => 'RetryIcon');
jest.mock('../src/assets/icons/actions/report.svg', () => 'ReportIcon');
jest.mock('../src/assets/icons/social/instagram-color.svg', () => 'InstagramIcon');
jest.mock('../src/lib/history-notification-storage', () => ({
  setLastSeenHistorySnapshot: jest.fn(() => Promise.resolve()),
}));
jest.mock('../src/entities/content/history-api', () => ({
  getHistoryReels: jest.fn(),
  getHistoryReelDetail: jest.fn(() => Promise.resolve(null)),
  getHistoryReelPlaceCount: jest.fn(),
  reportHistoryReel: jest.fn(),
  retryHistoryReelExtraction: jest.fn(),
}));

const act = ReactTestRenderer.act;
type Renderer = ReactTestRenderer.ReactTestRenderer;
type ScreenProps = Partial<React.ComponentProps<typeof HistoryScreen>>;

const CURSOR: HistoryCursor = {created_at: '2026-10-14T00:00:00Z', id: '3'};
const VIEWPORT_HEIGHT = 800;
const CARD_HEIGHT = 100;

const reel = (
  id: string,
  status: HistoryReel['processing_status'] = 'COMPLETED',
  overrides: Partial<HistoryReel> = {},
): HistoryReel => ({
  id,
  instagram_url: `https://www.instagram.com/reel/${id}/`,
  instagram_title: null,
  instagram_description: `게시물 ${id}`,
  instagram_author_username: 'yeogidam',
  instagram_thumbnail_url: `https://cdn.example.com/${id}.jpg`,
  processing_status: status,
  failure_reason: status === 'FAILED' ? 'PLACE_NOT_MATCHED' : null,
  save_mode: null,
  created_at: '2026-10-15T03:00:00Z',
  ...overrides,
});

/** 첫 페이지(커서 없음) 응답을 정한다. 다음 페이지는 테스트가 따로 정한다. */
function respondFirstPage(reels: HistoryReel[], nextCursor: HistoryCursor | null = null) {
  jest.mocked(getHistoryReels).mockImplementation(() => Promise.resolve({reels, nextCursor}));
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

async function tick(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

const element = (props: ScreenProps = {}) => (
  <HistoryScreen onBack={() => undefined} {...props} />
);

const mounted: Renderer[] = [];
async function render(props?: ScreenProps) {
  let renderer!: Renderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(element(props));
  });
  await flush();
  mounted.push(renderer);
  return renderer;
}

const hasText = (renderer: Renderer, text: string) =>
  renderer.root.findAll(node => node.props.children === text).length > 0;

const card = (renderer: Renderer, id: string) =>
  renderer.root.findAll(
    node => node.props.reel?.id === id && typeof node.props.onLayout === 'function',
  )[0];

const cardIds = (renderer: Renderer) =>
  renderer.root
    .findAll(node => typeof node.props.onLayout === 'function' && node.props.reel, {deep: false})
    .map(node => node.props.reel.id as string);

async function press(renderer: Renderer, text: string) {
  const button = renderer.root.findAll(
    node =>
      typeof node.props.onPress === 'function' &&
      node.findAll(child => child.props.children === text).length > 0,
  )[0];
  await act(async () => button.props.onPress());
}

const pressCard = (renderer: Renderer, id: string) =>
  act(async () => card(renderer, id).props.onPress());

const goBackToList = (renderer: Renderer) =>
  act(async () =>
    renderer.root
      .findByProps({accessibilityLabel: '히스토리 목록으로 돌아가기'})
      .props.onPress(),
  );

/** 확인창을 띄우는 버튼을 누르고, 확인창의 "확인"까지 누른다. */
async function pressAndConfirm(renderer: Renderer, text: string) {
  jest.mocked(Alert.alert).mockClear();
  await press(renderer, text);
  const confirm = jest.mocked(Alert.alert).mock.calls[0][2]?.find(button => button.text === '확인');
  jest.mocked(Alert.alert).mockClear();
  await act(async () => confirm?.onPress?.());
  await flush();
}

const scrollView = (renderer: Renderer) => renderer.root.findAllByType(ScrollView)[0];

const scrollEvent = (y: number, contentHeight: number) => ({
  nativeEvent: {
    contentOffset: {x: 0, y},
    contentSize: {width: 390, height: contentHeight},
    layoutMeasurement: {width: 390, height: VIEWPORT_HEIGHT},
  },
});

const scrollTo = (renderer: Renderer, y: number, contentHeight = 20_000) =>
  act(async () => scrollView(renderer).props.onScroll(scrollEvent(y, contentHeight)));

const layoutEvent = (y: number, height: number) => ({
  nativeEvent: {layout: {x: 0, y, width: 390, height}},
});

/** 화면, 날짜 묶음, 카드의 위치를 알려 준다. 카드는 받은 y 위치에 놓인다. */
async function layoutCards(renderer: Renderer, positions: [id: string, y: number][]) {
  await act(async () => {
    scrollView(renderer).props.onLayout(layoutEvent(0, VIEWPORT_HEIGHT));
    // 날짜 묶음: 카드를 감싸고 onLayout을 받는 View
    renderer.root
      .findAll(
        node =>
          (node.type as unknown) === 'View' &&
          typeof node.props.onLayout === 'function' &&
          node.props.reel === undefined &&
          node.children.length > 0 &&
          node.findAll(child => child.props.reel !== undefined).length > 0 &&
          node.findAllByType(ScrollView).length === 0,
      )
      .forEach(group => group.props.onLayout(layoutEvent(0, 10_000)));
    positions.forEach(([id, y]) =>
      card(renderer, id).props.onLayout(layoutEvent(y, CARD_HEIGHT)),
    );
  });
}

/** 가짜 PostHog가 받은 이벤트 가운데 이름이 같은 것의 속성 */
const events = (name: string) =>
  mockCapture.mock.calls.filter(([event]) => event === name).map(([, properties]) => properties);

const viewedCards = () =>
  events('history_content_viewed').map(
    ({content_id, visible_state}) => `${content_id} ${visible_state}`,
  );

const loadMoreGestures = () =>
  events('gesture_performed').filter(({gesture_name}) => gesture_name === 'load_more');

beforeEach(() => {
  jest.useFakeTimers();
  clearRecentShares();
  mockCapture.mockClear();
  jest.mocked(setLastSeenHistorySnapshot).mockClear();
  jest.mocked(getHistoryReels).mockReset();
  jest.mocked(getHistoryReelPlaceCount).mockReset().mockResolvedValue(1);
  jest.mocked(reportHistoryReel).mockReset();
  jest.mocked(retryHistoryReelExtraction).mockReset();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(async () => {
  for (const renderer of mounted.splice(0)) await act(async () => renderer.unmount());
  setSharedSaveState(null);
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('히스토리 응답 불러오기', () => {
  test('history_viewed는 처음 받은 결과로 한 번만 남긴다', async () => {
    respondFirstPage([reel('5')]);
    const renderer = await render();
    await tick(100);
    expect(events('history_viewed').map(({view_state}) => view_state)).toEqual(['list']);

    await tick(3000);
    await act(async () => renderer.update(element({isActive: false})));
    await act(async () => renderer.update(element({isActive: true})));
    await tick(3000);
    expect(events('history_viewed')).toHaveLength(1);
  });

  test('처음 받지 못하면 error로 남기고, 다시 시도하면 처음부터 받는다', async () => {
    jest.mocked(getHistoryReels).mockRejectedValue(new Error('offline'));
    const renderer = await render();
    await tick(100);
    expect(events('history_viewed').map(({view_state}) => view_state)).toEqual(['error']);

    respondFirstPage([reel('5')]);
    await press(renderer, '다시 시도');
    await flush();
    expect(cardIds(renderer)).toEqual(['5']);
    expect(events('button_pressed').map(({button_name}) => button_name)).toEqual(['retry_load']);
  });

  test('첫 페이지의 맨 앞 공유를 본 것으로 저장한다', async () => {
    respondFirstPage([reel('5', 'PROCESSING'), reel('4')]);
    await render();
    expect(setLastSeenHistorySnapshot).toHaveBeenLastCalledWith({id: '5', status: 'PROCESSING'});
  });

  test('다시 그리기 전에 바닥 스크롤이 두 번 와도 load_more와 요청은 한 번이다', async () => {
    let resolveMore!: (value: Awaited<ReturnType<typeof getHistoryReels>>) => void;
    jest.mocked(getHistoryReels).mockImplementation(cursor =>
      cursor
        ? new Promise(resolve => { resolveMore = resolve; })
        : Promise.resolve({reels: [reel('5')], nextCursor: CURSOR}),
    );
    const renderer = await render();
    const {onScroll} = scrollView(renderer).props;
    await act(async () => {
      onScroll(scrollEvent(200, 1000));
      onScroll(scrollEvent(200, 1000));
    });

    expect(loadMoreGestures()).toHaveLength(1);
    expect(
      jest.mocked(getHistoryReels).mock.calls.filter(([cursor]) => cursor === CURSOR),
    ).toHaveLength(1);
    expect(hasText(renderer, '이전 기록을 불러오는 중이에요.')).toBe(true);

    await act(async () => resolveMore({reels: [reel('5'), reel('2')], nextCursor: null}));
    // 첫 페이지와 겹쳐 온 공유는 다시 붙이지 않는다.
    expect(cardIds(renderer)).toEqual(['5', '2']);
    await scrollTo(renderer, 200, 1000);
    expect(loadMoreGestures()).toHaveLength(1);
  });

  test('다음 페이지를 못 받은 뒤 커서가 없어졌으면 "다시 불러오기"는 처음부터 받는다', async () => {
    jest.mocked(getHistoryReels).mockImplementation(cursor =>
      cursor
        ? Promise.reject(new Error('offline'))
        : Promise.resolve({reels: [reel('5')], nextCursor: CURSOR}),
    );
    const renderer = await render();
    await scrollTo(renderer, 200, 1000);
    await flush();
    expect(hasText(renderer, '이전 기록을 불러오지 못했어요.')).toBe(true);

    // 폴링으로 받은 첫 페이지에 다음 페이지가 없다.
    respondFirstPage([reel('5')], null);
    await tick(3000);
    expect(hasText(renderer, '이전 기록을 불러오지 못했어요.')).toBe(true);

    const calls = jest.mocked(getHistoryReels).mock.calls.length;
    await press(renderer, '다시 불러오기');
    await flush();
    expect(jest.mocked(getHistoryReels).mock.calls.length).toBe(calls + 1);
    expect(hasText(renderer, '이전 기록을 불러오지 못했어요.')).toBe(false);
    expect(events('button_pressed').map(({button_name}) => button_name)).toEqual(['retry_load_more']);
    expect(loadMoreGestures()).toHaveLength(1);
  });

  test('다시 그리기 전에 "다시 불러오기"를 두 번 눌러도 다음 페이지 요청은 한 번이다', async () => {
    jest.mocked(getHistoryReels).mockImplementation(cursor =>
      cursor
        ? Promise.reject(new Error('offline'))
        : Promise.resolve({reels: [reel('5')], nextCursor: CURSOR}),
    );
    const renderer = await render();
    await scrollTo(renderer, 200, 1000);
    await flush();
    const nextPageCalls = () =>
      jest.mocked(getHistoryReels).mock.calls.filter(([cursor]) => cursor === CURSOR).length;
    expect(nextPageCalls()).toBe(1);

    const retryButton = renderer.root.findAll(
      node =>
        typeof node.props.onPress === 'function' &&
        node.findAll(child => child.props.children === '다시 불러오기').length > 0,
    )[0];
    await act(async () => {
      retryButton.props.onPress();
      retryButton.props.onPress();
    });
    await flush();
    expect(nextPageCalls()).toBe(2);
    expect(hasText(renderer, '이전 기록을 불러오지 못했어요.')).toBe(true);
  });

  test('공유를 날짜별로 묶어 받은 순서대로 보여 준다', async () => {
    respondFirstPage([
      reel('5'),
      reel('4'),
      reel('3', 'COMPLETED', {created_at: '2026-10-14T03:00:00Z'}),
    ]);
    const renderer = await render();
    const dates = renderer.root
      .findAll(node => (node.type as unknown) === 'Text')
      .map(node => node.props.children)
      .filter(text => /^\d{4}\.\d{2}\.\d{2}$/.test(text));
    expect(dates).toEqual(['2026.10.15', '2026.10.14']);
    expect(cardIds(renderer)).toEqual(['5', '4', '3']);
  });
});

test('카드의 썸네일은 보관함의 최근 공유 줄과 같은 링으로 처리 상태를 보여 준다', async () => {
  respondFirstPage([
    reel('5'),
    reel('4', 'FAILED'),
    reel('3', 'PROCESSING'),
    reel('2', 'PENDING', {instagram_thumbnail_url: null}),
  ]);
  const renderer = await render();
  expect(
    renderer.root
      .findAllByType(ShareStatusRing)
      .map(({props}) => `${props.reel.id} ${props.status}`),
  ).toEqual(['5 done', '4 failed', '3 processing', '2 pending']);
  expect(
    card(renderer, '5').findAllByType(Image).map(({props}) => props.source),
  ).toEqual([{uri: 'https://cdn.example.com/5.jpg'}]);
});

describe('카드 링의 장소 수', () => {
  const requestedIds = () =>
    jest.mocked(getHistoryReelPlaceCount).mock.calls.map(([id]) => id);
  const ringCounts = (renderer: Renderer) =>
    Object.fromEntries(
      renderer.root
        .findAllByType(ShareStatusRing)
        .map(({props}) => [props.reel.id, props.extractedCount]),
    );
  /** 0.5초 보인 뒤 모아서 묻는 시간까지 흘려보낸다. */
  const waitForCounts = async () => {
    await tick(500);
    await tick(50);
  };

  test('화면에 보인 완료 카드만 한 번씩 묻고, 스크롤해서 보이면 그때 묻는다', async () => {
    respondFirstPage([reel('5'), reel('4', 'FAILED'), reel('3', 'PROCESSING'), reel('2')]);
    jest.mocked(getHistoryReelPlaceCount).mockImplementation(id => Promise.resolve(Number(id)));
    const renderer = await render();
    await layoutCards(renderer, [['5', 0], ['4', 100], ['3', 200], ['2', 2000]]);
    await waitForCounts();
    expect(requestedIds()).toEqual(['5']);
    expect(ringCounts(renderer)).toEqual({'5': 5, '4': undefined, '3': undefined, '2': undefined});
    expect(card(renderer, '5').findAllByProps({accessibilityLabel: '성공, 장소 5곳 찾음, 게시물 5'})).not.toHaveLength(0);

    await scrollTo(renderer, 1900);
    await waitForCounts();
    await scrollTo(renderer, 0);
    await tick(3000);
    await waitForCounts();
    expect(requestedIds()).toEqual(['5', '2']);
    expect(ringCounts(renderer)).toMatchObject({'5': 5, '2': 2});
  });

  test('0.5초가 되기 전에 지나친 카드는 묻지 않는다', async () => {
    respondFirstPage([reel('5'), reel('4')]);
    const renderer = await render();
    await layoutCards(renderer, [['5', 0], ['4', 2000]]);
    await tick(300);
    await scrollTo(renderer, 1900);
    await waitForCounts();
    expect(requestedIds()).toEqual(['4']);
  });

  test('못 읽은 카드는 숫자 없이 두고 다시 묻지 않으며, 함께 물은 카드는 숫자를 보여 준다', async () => {
    respondFirstPage([reel('5'), reel('4')]);
    jest.mocked(getHistoryReelPlaceCount).mockImplementation(id =>
      id === '5' ? Promise.reject(new Error('429')) : Promise.resolve(2),
    );
    const renderer = await render();
    await layoutCards(renderer, [['5', 0], ['4', 100]]);
    await waitForCounts();
    await tick(3000);
    await waitForCounts();
    expect(requestedIds()).toEqual(['5', '4']);
    expect(ringCounts(renderer)).toEqual({'5': undefined, '4': 2});
  });

  test('처리 중이던 카드가 완료되면 장소 수를 묻는다', async () => {
    respondFirstPage([reel('5', 'PROCESSING')]);
    const renderer = await render();
    await layoutCards(renderer, [['5', 0]]);
    await waitForCounts();
    expect(requestedIds()).toEqual([]);

    respondFirstPage([reel('5')]);
    await tick(3000);
    await waitForCounts();
    expect(requestedIds()).toEqual(['5']);
    expect(ringCounts(renderer)).toEqual({'5': 1});
  });
});

test('실패 상세를 열고 닫아도 히스토리를 새로 그리지 않아 스크롤 위치가 남는다', async () => {
  respondFirstPage([reel('7', 'FAILED')]);
  const renderer = await render();
  const list = scrollView(renderer).instance;
  await scrollTo(renderer, 640);
  await pressCard(renderer, '7');
  expect(scrollView(renderer).instance).toBe(list);
  await goBackToList(renderer);
  expect(scrollView(renderer).instance).toBe(list);
});

describe('카드 노출 분석', () => {
  test('반 이상 0.5초 보인 카드만 한 번 남긴다', async () => {
    respondFirstPage([reel('5'), reel('4', 'FAILED'), reel('3')]);
    const renderer = await render();
    // 4는 딱 반이 보이고, 3은 화면 아래에 있다.
    await layoutCards(renderer, [['5', 0], ['4', 750], ['3', 900]]);
    await tick(499);
    expect(viewedCards()).toEqual([]);
    await tick(1);
    expect(viewedCards()).toEqual(['5 success', '4 failed']);

    await scrollTo(renderer, 300);
    await tick(500);
    expect(viewedCards()).toEqual(['5 success', '4 failed', '3 success']);

    // 다시 올라와도, 폴링이 같은 결과를 줘도 또 남기지 않는다.
    await scrollTo(renderer, 0);
    await tick(3000);
    await tick(500);
    expect(viewedCards()).toHaveLength(3);
  });

  test('0.5초가 되기 전에 지나간 카드는 남기지 않는다', async () => {
    respondFirstPage([reel('5'), reel('4')]);
    const renderer = await render();
    await layoutCards(renderer, [['5', 0], ['4', 1500]]);
    await tick(300);
    await scrollTo(renderer, 1400);
    await tick(500);
    expect(viewedCards()).toEqual(['4 success']);
  });

  test('처리 상태가 바뀌면 그 상태로 다시 남긴다', async () => {
    respondFirstPage([reel('5', 'PROCESSING', {instagram_thumbnail_url: null})]);
    const renderer = await render();
    await layoutCards(renderer, [['5', 0]]);
    await tick(500);
    expect(viewedCards()).toEqual(['5 loading']);

    respondFirstPage([reel('5', 'PROCESSING')]);
    await tick(3000);
    await tick(500);
    respondFirstPage([reel('5')]);
    await tick(3000);
    await tick(500);
    expect(viewedCards()).toEqual(['5 loading', '5 processing', '5 success']);
  });

  test('실패 상세가 열리거나 다른 화면으로 가면 세지 않고, 돌아오면 다시 센다', async () => {
    respondFirstPage([reel('7', 'FAILED')]);
    const renderer = await render();
    await layoutCards(renderer, [['7', 0]]);
    await tick(300);
    await pressCard(renderer, '7');
    // 상세가 열린 동안 스크롤 이벤트가 와도 세지 않는다.
    await scrollTo(renderer, 0);
    await tick(1000);
    expect(viewedCards()).toEqual([]);

    await goBackToList(renderer);
    await tick(300);
    await act(async () => renderer.update(element({isActive: false})));
    await tick(1000);
    expect(viewedCards()).toEqual([]);

    await act(async () => renderer.update(element({isActive: true})));
    await tick(500);
    expect(viewedCards()).toEqual(['7 failed']);
  });
});

describe('재시도', () => {
  const openRetry = async (props?: ScreenProps) => {
    respondFirstPage([reel('7', 'FAILED')]);
    const renderer = await render(props);
    if (!props?.initialFailureReel) await pressCard(renderer, '7');
    mockCapture.mockClear();
    return renderer;
  };

  test('접수되면 요청과 결과를 남기고, 새 공유를 본 것으로 저장한다', async () => {
    const onInitialFailureExit = jest.fn();
    jest
      .mocked(retryHistoryReelExtraction)
      .mockResolvedValue({reelId: '8', status: 'PROCESSING', reused: false});
    const renderer = await openRetry({
      initialFailureReel: reel('7', 'FAILED'),
      onInitialFailureExit,
    });
    await pressAndConfirm(renderer, '다시 시도하기');

    expect(events('extraction_request_started')).toEqual([
      expect.objectContaining({request_id: 'test-uuid', source: 'history_retry'}),
    ]);
    expect(events('extraction_request_finished')).toEqual([
      expect.objectContaining({outcome: 'response_received', content_id: '8'}),
    ]);
    expect(setLastSeenHistorySnapshot).toHaveBeenCalledWith({id: '8', status: 'PROCESSING'});
    expect(onInitialFailureExit).toHaveBeenCalledTimes(1);
  });

  test('이미 추출 중인 공유로 접수되면 카드를 새로 끼우지 않는다', async () => {
    jest
      .mocked(retryHistoryReelExtraction)
      .mockResolvedValue({reelId: '8', status: 'PROCESSING', reused: true});
    const renderer = await openRetry();
    await pressAndConfirm(renderer, '다시 시도하기');
    expect(hasText(renderer, '장소 분석에 실패했어요ㅠ')).toBe(false);
    expect(cardIds(renderer)).toEqual(['7']);
  });

  test('접수된 뒤 다시 읽는 동안과 읽지 못했을 때 보이던 카드를 그대로 둔다', async () => {
    jest
      .mocked(retryHistoryReelExtraction)
      .mockResolvedValue({reelId: '7', status: 'PROCESSING', reused: true});
    jest.mocked(getHistoryReels).mockImplementation(cursor =>
      Promise.resolve(
        cursor
          ? {reels: [reel('2')], nextCursor: null}
          : {reels: [reel('7', 'FAILED')], nextCursor: CURSOR},
      ),
    );
    const renderer = await render();
    await scrollTo(renderer, 200, 1000);
    await flush();
    expect(cardIds(renderer)).toEqual(['7', '2']);

    await pressCard(renderer, '7');
    mockCapture.mockClear();
    let rejectRefresh!: (error: Error) => void;
    jest
      .mocked(getHistoryReels)
      .mockImplementation(() => new Promise((_, reject) => { rejectRefresh = reject; }));
    await pressAndConfirm(renderer, '다시 시도하기');
    expect(rejectRefresh).toBeDefined();
    expect(hasText(renderer, '히스토리를 불러오는 중이에요.')).toBe(false);
    expect(cardIds(renderer)).toEqual(['7', '2']);

    await act(async () => rejectRefresh(new Error('offline')));
    await flush();
    expect(hasText(renderer, '히스토리를 불러오지 못했어요.')).toBe(false);
    expect(cardIds(renderer)).toEqual(['7', '2']);
    expect(events('history_viewed')).toHaveLength(0);
  });

  test('같은 분석 버전이라 거절되면 실패로 남기고 상세를 닫는다', async () => {
    const onInitialFailureExit = jest.fn();
    jest.mocked(retryHistoryReelExtraction).mockRejectedValue(
      new ReelApiError({errorCode: 'MEDIA400_016', message: '재시도 불가', status: 400}),
    );
    const renderer = await openRetry({onInitialFailureExit});
    await pressAndConfirm(renderer, '다시 시도하기');

    expect(events('extraction_request_finished')).toEqual([
      expect.objectContaining({outcome: 'request_failed', response_status: 400}),
    ]);
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(onInitialFailureExit).toHaveBeenCalledTimes(1);
    expect(card(renderer, '7').props.reel).toMatchObject({
      processing_status: 'PROCESSING',
      failure_reason: null,
    });
  });
});

describe('제보', () => {
  test('제보하면 바로 제보 완료로 바뀌고, 나갔다가 다시 열어도 남는다', async () => {
    let resolveReport!: () => void;
    jest
      .mocked(reportHistoryReel)
      .mockImplementation(() => new Promise<void>(resolve => { resolveReport = resolve; }));
    respondFirstPage([reel('7', 'FAILED')]);
    const renderer = await render();
    await pressCard(renderer, '7');
    await pressAndConfirm(renderer, '제보하기');
    expect(reportHistoryReel).toHaveBeenCalledWith('7');
    expect(hasText(renderer, '제보 완료')).toBe(true);
    expect(events('action_finished')).toEqual([]);

    await act(async () => resolveReport());
    await flush();
    expect(events('action_finished')).toEqual([
      expect.objectContaining({action_name: 'history_report', outcome: 'success'}),
    ]);

    await goBackToList(renderer);
    await tick(1000);
    await pressCard(renderer, '7');
    expect(hasText(renderer, '제보 완료')).toBe(true);
  });

  test('제보하지 못하면 되돌리고 안내한다', async () => {
    jest.mocked(reportHistoryReel).mockRejectedValue(new Error('offline'));
    respondFirstPage([reel('7', 'FAILED')]);
    const renderer = await render();
    await pressCard(renderer, '7');
    await pressAndConfirm(renderer, '제보하기');

    expect(hasText(renderer, '제보하기')).toBe(true);
    expect(events('action_finished')).toEqual([
      expect.objectContaining({action_name: 'history_report', outcome: 'failure'}),
    ]);
    expect(jest.mocked(Alert.alert).mock.calls[0].slice(0, 2)).toEqual([
      '제보하지 못했어요',
      '잠시 후 다시 시도해주세요.',
    ]);
  });
});

describe('실패 상세', () => {
  const openDetail = async () => {
    respondFirstPage([reel('7', 'FAILED')]);
    const renderer = await render();
    await pressCard(renderer, '7');
    mockCapture.mockClear();
    return renderer;
  };

  test('버튼과 확인창 이벤트는 실패 상세 화면 이름으로 남긴다', async () => {
    jest.mocked(retryHistoryReelExtraction).mockRejectedValue(new Error('offline'));
    jest.mocked(reportHistoryReel).mockResolvedValue(undefined);
    const renderer = await openDetail();
    await pressAndConfirm(renderer, '다시 시도하기');
    await pressAndConfirm(renderer, '제보하기');
    await goBackToList(renderer);

    expect(
      events('button_pressed').map(({screen_name, button_name}) => [screen_name, button_name]),
    ).toEqual([
      ['history_detail_failure', 'retry'],
      ['history_detail_failure', 'retry_confirm_ok'],
      ['history_detail_failure', 'report'],
      ['history_detail_failure', 'report_confirm_ok'],
      ['history_detail_failure', 'back'],
    ]);
    expect(
      events('modal_viewed').map(({screen_name, modal_name}) => [screen_name, modal_name]),
    ).toEqual([
      ['history_detail_failure', 'retry_confirm'],
      ['history_detail_failure', 'report_confirm'],
    ]);
  });

  test('화면이 낮으면 사진을 줄이되 절반보다 작게 줄이지 않는다', async () => {
    const renderer = await openDetail();
    const detail = renderer.root.findAll(
      node =>
        typeof node.props.onLayout === 'function' &&
        node.findAll(child => child.props.children === '장소 분석에 실패했어요ㅠ').length > 0 &&
        node.findAllByType(ScrollView).length === 0,
    ).at(-1)!;
    const photoHeight = () =>
      Object.assign({}, ...detail.findAllByType(Image)[0].props.style).height;
    const layout = (height: number) =>
      act(async () => detail.props.onLayout(layoutEvent(0, height)));

    // 높이를 재기 전과 충분히 높은 화면에서는 원래 크기로 그린다.
    expect(photoHeight()).toBe(226);
    await layout(900);
    expect(photoHeight()).toBe(226);
    await layout(600);
    // 600 - 헤더 84 - 아래 여백(64 + 24) = 428, (428 - 187) / 337
    expect(photoHeight()).toBeCloseTo((226 * 241) / 337);
    await layout(300);
    expect(photoHeight()).toBe(113);
  });
});
