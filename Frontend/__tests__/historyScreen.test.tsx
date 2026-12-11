import React from 'react';
import {Alert, ScrollView} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import {
  getHistoryReelDetail,
  getHistoryReels,
  retryHistoryReelExtraction,
} from '../src/entities/content/history-api';
import {ReelApiError} from '../src/entities/content/errors';
import type {HistoryReel} from '../src/entities/content/types';
import {HistoryScreen} from '../src/pages/history/HistoryScreen';
import {AppAlertHost} from '../src/components/AppAlertHost';
import {AppModal} from '../src/components/AppModal';
import {getCurrentAppAlert} from '../src/lib/app-alert';
import {setSharedSaveState} from '../src/lib/reel-save-state';

// 히스토리 안쪽 스택이 렌더마다 받은 화면을 기록해, 커밋 사이에 잠깐 그려진 목록도 잡는다.
const historyStackRenders: Array<{activeKey: string; backKey?: string | null}> = [];
jest.mock('../src/components/navigation/SwipeBackStack', () => {
  const actual = jest.requireActual('../src/components/navigation/SwipeBackStack');
  return {
    ...actual,
    SwipeBackStack: (props: {activeKey: string; backKey?: string | null}) => {
      historyStackRenders.push({activeKey: props.activeKey, backKey: props.backKey});
      return actual.SwipeBackStack(props);
    },
  };
});
jest.mock('posthog-react-native', () => ({usePostHog: () => null}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, right: 0, bottom: 0, left: 0}),
}));
jest.mock('../src/components/BottomNavigationBar', () => ({
  BOTTOM_NAVIGATION_BAR_HEIGHT: 64,
  getBottomNavigationBarOffset: () => 0,
}));
jest.mock('../src/analytics/placeExtractionEvents', () => ({
  toExtractionFailureType: jest.fn(() => 'unknown'),
  trackExtractionRequestFinished: jest.fn(),
  trackExtractionRequestStarted: jest.fn(),
  trackHistoryContentDetailViewed: jest.fn(),
  trackHistoryContentViewed: jest.fn(),
  trackHistoryViewed: jest.fn(),
}));
jest.mock('../src/assets/icons/actions/retry.svg', () => 'RetryIcon');
jest.mock('../src/assets/icons/actions/report.svg', () => 'ReportIcon');
jest.mock('../src/assets/icons/social/instagram-color.svg', () => 'InstagramIcon');
jest.mock('../src/entities/content/history-api', () => ({
  getHistoryReels: jest.fn(),
  getHistoryReelDetail: jest.fn(() => Promise.resolve(null)),
  reportHistoryReel: jest.fn(),
  retryHistoryReelExtraction: jest.fn(),
}));

const reel = (id: number, status: HistoryReel['processing_status'] = 'COMPLETED'): HistoryReel => ({
  id: String(id),
  instagram_url: `https://www.instagram.com/reel/${id}/`,
  instagram_title: null,
  instagram_description: `게시물 ${id}`,
  instagram_author_username: 'yeogidam',
  instagram_thumbnail_url: `https://cdn.example.com/${id}.jpg`,
  processing_status: status,
  failure_reason: status === 'FAILED' ? 'PLACE_NOT_MATCHED' : null,
  save_mode: null,
  created_at: '2026-10-15T00:00:00Z',
});

const page = (ids: number[], status?: HistoryReel['processing_status']) =>
  ids.map(id => reel(id, status));

async function render() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<HistoryScreen onBack={jest.fn()} />);
  });
  return renderer;
}

const renderedIds = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  renderer.root
    .findAll(node => typeof node.props.onLayout === 'function' && node.props.reel)
    .map(node => node.props.reel.id as string)
    .filter((id, index, ids) => ids.indexOf(id) === index);

async function tick(ms: number) {
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(getHistoryReels).mockReset();
  jest.mocked(getHistoryReelDetail).mockClear();
  jest.mocked(retryHistoryReelExtraction).mockReset();
});

afterEach(() => {
  setSharedSaveState(null);
  jest.clearAllTimers();
  jest.useRealTimers();
});

test('처리 중 항목도 단건 조회 없이 3초 목록 폴링으로만 갱신한다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({
    reels: page([3], 'PROCESSING'),
    nextCursor: null,
  });
  const renderer = await render();
  expect(getHistoryReels).toHaveBeenCalledTimes(1);

  await tick(3000);
  expect(getHistoryReels).toHaveBeenCalledTimes(2);
  expect(getHistoryReelDetail).not.toHaveBeenCalled();
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('방문했던 히스토리 탭을 다시 열면 첫 페이지를 즉시 새로 읽는다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({reels: [], nextCursor: null});
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<HistoryScreen onBack={jest.fn()} isActive={false} />);
  });
  expect(getHistoryReels).toHaveBeenCalledTimes(1);

  jest.mocked(getHistoryReels).mockResolvedValue({reels: page([8]), nextCursor: null});
  await ReactTestRenderer.act(async () => {
    renderer.update(<HistoryScreen onBack={jest.fn()} isActive />);
  });
  expect(getHistoryReels).toHaveBeenCalledTimes(2);
  expect(renderedIds(renderer)).toEqual(['8']);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('iOS 제보 확인창은 바깥쪽을 한 번 누르면 닫힌다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({
    reels: page([7], 'FAILED'),
    nextCursor: null,
  });
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <>
        <AppAlertHost />
        <HistoryScreen onBack={jest.fn()} />
      </>,
    );
  });
  const failed = renderer.root.find(
    node => node.props?.reel?.id === '7' && typeof node.props.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => failed.props.onPress());
  const report = renderer.root.find(
    node =>
      typeof node.props?.onPress === 'function' &&
      node.findAll(child => child.props?.children === '제보하기').length > 0,
  );
  await ReactTestRenderer.act(async () => report.props.onPress());
  // 빠르게 연속으로 눌러도 같은 확인창이 두 장 쌓이지 않아야 합니다.
  await ReactTestRenderer.act(async () => report.props.onPress());
  expect(getCurrentAppAlert()?.title).toBe('제보할까요?');

  await ReactTestRenderer.act(async () => {
    renderer.root.findByType(AppAlertHost).findByType(AppModal).props.children.props.children[0].props.onPress();
  });
  expect(getCurrentAppAlert()).toBeNull();
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('비회원 빈 히스토리는 장소 추출 결과 안내와 로그인 버튼을 보여 준다', async () => {
  const onRequireLogin = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <HistoryScreen onBack={jest.fn()} guestReels={[]} onRequireLogin={onRequireLogin} />,
    );
  });

  expect(JSON.stringify(renderer.toJSON())).toContain('로그인하고 공유한 콘텐츠의');
  expect(JSON.stringify(renderer.toJSON())).toContain('장소 추출 결과를 확인해보세요.');
  const loginButton = renderer.root.find(
    node => node.props.accessibilityLabel === '히스토리 로그인' && typeof node.props.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => loginButton.props.onPress());
  expect(onRequireLogin).toHaveBeenCalledTimes(1);

  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('폴링은 첫 페이지만 갱신하고 더 보기로 불러온 항목과 커서를 유지한다', async () => {
  const firstCursor = {created_at: '2026-10-14T00:00:00Z', id: '3'};
  const secondCursor = {created_at: '2026-10-13T00:00:00Z', id: '1'};
  jest
    .mocked(getHistoryReels)
    .mockResolvedValueOnce({reels: page([5, 4, 3]), nextCursor: firstCursor})
    .mockResolvedValueOnce({reels: page([2, 1]), nextCursor: secondCursor})
    // 폴링: 새 항목 6이 생겨 첫 페이지가 6, 5, 4가 됐다.
    .mockResolvedValueOnce({reels: page([6, 5, 4]), nextCursor: firstCursor})
    .mockResolvedValue({reels: [], nextCursor: null});
  const renderer = await render();

  // 맨 아래까지 스크롤해 더 보기를 부른다.
  await ReactTestRenderer.act(async () => {
    renderer.root.findByType(ScrollView).props.onScroll({
      nativeEvent: {
        contentOffset: {y: 1000},
        layoutMeasurement: {height: 800},
        contentSize: {height: 1000},
      },
    });
  });
  expect(getHistoryReels).toHaveBeenLastCalledWith(firstCursor);
  expect(renderedIds(renderer)).toEqual(['5', '4', '3', '2', '1']);

  await tick(3000);
  expect(renderedIds(renderer)).toEqual(['6', '5', '4', '3', '2', '1']);

  // 폴링이 커서를 덮어쓰지 않았으므로 다음 더 보기는 두 번째 커서로 이어진다.
  await ReactTestRenderer.act(async () => {
    renderer.root.findByType(ScrollView).props.onScroll({
      nativeEvent: {
        contentOffset: {y: 1200},
        layoutMeasurement: {height: 800},
        contentSize: {height: 1200},
      },
    });
  });
  expect(getHistoryReels).toHaveBeenLastCalledWith(secondCursor);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

const scrollToBottom = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  ReactTestRenderer.act(async () => {
    renderer.root.findByType(ScrollView).props.onScroll({
      nativeEvent: {
        contentOffset: {y: 1000},
        layoutMeasurement: {height: 800},
        contentSize: {height: 1000},
      },
    });
  });

test('끝까지 읽은 뒤에는 폴링이 커서를 되살리지 않아 이전 페이지를 다시 붙이지 않는다', async () => {
  const firstCursor = {created_at: '2026-10-14T00:00:00Z', id: '3'};
  jest
    .mocked(getHistoryReels)
    .mockResolvedValueOnce({reels: page([5, 4, 3]), nextCursor: firstCursor})
    // 마지막 페이지라 다음 커서가 없다.
    .mockResolvedValueOnce({reels: page([2, 1]), nextCursor: null})
    // 폴링: 첫 페이지는 여전히 다음 페이지가 있다고 답한다.
    .mockResolvedValue({reels: page([5, 4, 3]), nextCursor: firstCursor});
  const renderer = await render();

  await scrollToBottom(renderer);
  expect(renderedIds(renderer)).toEqual(['5', '4', '3', '2', '1']);

  await tick(3000);
  const callsAfterPoll = jest.mocked(getHistoryReels).mock.calls.length;
  await scrollToBottom(renderer);

  expect(jest.mocked(getHistoryReels).mock.calls).toHaveLength(callsAfterPoll);
  expect(renderedIds(renderer)).toEqual(['5', '4', '3', '2', '1']);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('더 보기 중에 폴링이 끝나도 같은 커서로 다시 요청하지 않는다', async () => {
  const firstCursor = {created_at: '2026-10-14T00:00:00Z', id: '3'};
  let resolveMore!: (value: Awaited<ReturnType<typeof getHistoryReels>>) => void;
  jest
    .mocked(getHistoryReels)
    .mockResolvedValueOnce({reels: page([5, 4, 3]), nextCursor: firstCursor})
    .mockImplementationOnce(() => new Promise(resolve => { resolveMore = resolve; }))
    .mockResolvedValue({reels: page([5, 4, 3]), nextCursor: firstCursor});
  const renderer = await render();

  await scrollToBottom(renderer);
  // 더 보기 응답을 기다리는 동안 폴링이 끝나고 다시 맨 아래에서 스크롤한다.
  await tick(3000);
  await scrollToBottom(renderer);

  const moreCalls = jest
    .mocked(getHistoryReels)
    .mock.calls.filter(([cursor]) => cursor === firstCursor);
  expect(moreCalls).toHaveLength(1);

  await ReactTestRenderer.act(async () => {
    resolveMore({reels: page([2, 1]), nextCursor: null});
  });
  expect(renderedIds(renderer)).toEqual(['5', '4', '3', '2', '1']);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('onOpenReel이 있으면 성공한 항목은 게시물 상세로 넘기고 히스토리 안 결과 화면은 열지 않는다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({reels: page([5, 4]), nextCursor: null});
  const onOpenReel = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <HistoryScreen onBack={jest.fn()} onOpenReel={onOpenReel} />,
    );
  });

  const item = renderer.root.find(
    node => node.props.reel?.id === '4' && typeof node.props.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => item.props.onPress());

  expect(onOpenReel).toHaveBeenCalledWith(
    expect.objectContaining({id: '4', processing_status: 'COMPLETED'}),
  );
  expect(getHistoryReelDetail).not.toHaveBeenCalled();
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test.each(['COMPLETED', 'FAILED'] as const)(
  '보관함에서 삭제한 %s 히스토리 항목은 안내만 보여 주고 상세를 열지 않는다',
  async status => {
    jest.mocked(getHistoryReels).mockResolvedValue({
      reels: [{...reel(4, status), deleted_from_library: true}],
      nextCursor: null,
    });
    const onOpenReel = jest.fn();
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <>
          <AppAlertHost />
          <HistoryScreen onBack={jest.fn()} onOpenReel={onOpenReel} />
        </>,
      );
    });

    const item = renderer.root.find(
      node => node.props?.reel?.id === '4' && typeof node.props?.onPress === 'function',
    );
    await ReactTestRenderer.act(async () => item.props.onPress());

    expect(getCurrentAppAlert()?.title).toBe('보관함에서 삭제한 게시물이에요.');
    expect(onOpenReel).not.toHaveBeenCalled();
    expect(getHistoryReelDetail).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => renderer.unmount());
  },
);

test('onOpenReel이 있으면 처리 중인 항목도 진행 화면으로 넘긴다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({
    reels: [{...reel(9, 'PROCESSING'), instagram_thumbnail_url: 'https://cdn.example.com/9.jpg'}],
    nextCursor: null,
  });
  const onOpenReel = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <HistoryScreen onBack={jest.fn()} onOpenReel={onOpenReel} />,
    );
  });

  const item = renderer.root.find(
    node => node.props.reel?.id === '9' && typeof node.props.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => item.props.onPress());

  expect(onOpenReel).toHaveBeenCalledWith(
    expect.objectContaining({id: '9', processing_status: 'PROCESSING'}),
  );
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('onOpenReel이 있어도 실패한 항목은 히스토리의 실패 화면을 연다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({reels: page([7], 'FAILED'), nextCursor: null});
  const onOpenReel = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <HistoryScreen onBack={jest.fn()} onOpenReel={onOpenReel} />,
    );
  });

  const item = renderer.root.find(
    node => node.props.reel?.id === '7' && typeof node.props.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => item.props.onPress());

  expect(onOpenReel).not.toHaveBeenCalled();
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('이미 제보한 실패 이력은 제보 완료 상태로 연다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({
    reels: [{...reel(7, 'FAILED'), reported: true}],
    nextCursor: null,
  });
  const renderer = await render();
  const item = renderer.root.find(
    node => node.props.reel?.id === '7' && typeof node.props.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => item.props.onPress());

  expect(hasText(renderer, '제보 완료')).toBe(true);
  expect(renderer.root.findAll(node =>
    node.props.disabled === true && node.findAll(child => child.props.children === '제보 완료').length > 0,
  ).length).toBeGreaterThan(0);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('보관함에서 선택한 실패 항목은 상세를 바로 열고 뒤로 가면 보관함으로 돌아간다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({reels: page([7], 'FAILED'), nextCursor: null});
  const onBack = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <HistoryScreen onBack={onBack} />,
    );
  });

  await ReactTestRenderer.act(async () => {
    renderer.update(<HistoryScreen initialFailureReel={reel(7, 'FAILED')} onBack={onBack} />);
  });

  const back = renderer.root.findByProps({accessibilityLabel: '보관함으로 돌아가기'});
  await ReactTestRenderer.act(async () => back.props.onPress());
  expect(onBack).toHaveBeenCalledTimes(1);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('이미 열었던 히스토리에 보관함의 실패 항목으로 들어와도 목록을 거치지 않고 상세를 그린다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({reels: page([7], 'FAILED'), nextCursor: null});
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<HistoryScreen onBack={jest.fn()} isActive={false} />);
  });

  historyStackRenders.length = 0;
  await ReactTestRenderer.act(async () => {
    renderer.update(
      <HistoryScreen initialFailureReel={reel(7, 'FAILED')} onBack={jest.fn()} isActive />,
    );
  });

  expect(historyStackRenders.length).toBeGreaterThan(0);
  expect(historyStackRenders.map(render => render.activeKey)).not.toContain('list');
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('보관함에서 연 실패 상세는 밀어서 뒤로 갈 때 히스토리 목록을 드러내지 않는다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({reels: page([7], 'FAILED'), nextCursor: null});
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <HistoryScreen initialFailureReel={reel(7, 'FAILED')} onBack={jest.fn()} isActive />,
    );
  });

  const last = historyStackRenders[historyStackRenders.length - 1];
  expect(last.activeKey).toBe('detail');
  expect(last.backKey ?? null).toBeNull();
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('보관함에서 연 실패 상세를 앱이 닫으면 다음에 히스토리를 열 때 목록을 보인다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({reels: page([7], 'FAILED'), nextCursor: null});
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <HistoryScreen initialFailureReel={reel(7, 'FAILED')} onBack={jest.fn()} isActive />,
    );
  });

  // 앱 쪽 스와이프로 보관함에 돌아가면 히스토리의 뒤로가기를 거치지 않고 진입 값만 지운다.
  await ReactTestRenderer.act(async () => {
    renderer.update(<HistoryScreen initialFailureReel={null} onBack={jest.fn()} isActive={false} />);
  });
  await ReactTestRenderer.act(async () => {
    renderer.update(<HistoryScreen initialFailureReel={null} onBack={jest.fn()} isActive />);
  });

  expect(historyStackRenders[historyStackRenders.length - 1].activeKey).toBe('list');
  expect(renderer.root.findAllByProps({accessibilityLabel: '보관함으로 돌아가기'})).toHaveLength(0);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('첫 페이지 밖의 항목도 목록의 공유 정보로 상세를 연다', async () => {
  const firstCursor = {created_at: '2026-10-14T00:00:00Z', id: '3'};
  jest
    .mocked(getHistoryReels)
    .mockResolvedValueOnce({reels: page([5, 4, 3]), nextCursor: firstCursor})
    .mockResolvedValueOnce({reels: page([2, 1]), nextCursor: null})
    .mockResolvedValue({reels: page([5, 4, 3]), nextCursor: firstCursor});
  const renderer = await render();
  await scrollToBottom(renderer);

  const olderItem = renderer.root.find(
    node => node.props.reel?.id === '1' && typeof node.props.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => olderItem.props.onPress());

  expect(getHistoryReelDetail).toHaveBeenCalledWith(
    expect.objectContaining({id: '1', processing_status: 'COMPLETED'}),
  );
  await ReactTestRenderer.act(async () => renderer.unmount());
});

const hasText = (renderer: ReactTestRenderer.ReactTestRenderer, text: string) =>
  renderer.root.findAll(node => node.props.children === text).length > 0;

test('목록이 보이는 중에 폴링이 실패하면 오류 화면 대신 목록을 유지한다', async () => {
  jest
    .mocked(getHistoryReels)
    .mockResolvedValueOnce({reels: page([5, 4, 3]), nextCursor: null})
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({reels: page([6, 5, 4, 3]), nextCursor: null});
  const renderer = await render();

  await tick(3000);
  expect(hasText(renderer, '히스토리를 불러오지 못했어요.')).toBe(false);
  expect(renderedIds(renderer)).toEqual(['5', '4', '3']);

  await tick(3000);
  expect(renderedIds(renderer)).toEqual(['6', '5', '4', '3']);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('처음 불러오기에 실패하면 오류 화면을 보인다', async () => {
  jest.mocked(getHistoryReels).mockRejectedValue(new Error('offline'));
  const renderer = await render();

  expect(hasText(renderer, '히스토리를 불러오지 못했어요.')).toBe(true);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('이전 기록 불러오기가 실패하면 목록은 두고 아래에서 다시 불러온다', async () => {
  const firstCursor = {created_at: '2026-10-14T00:00:00Z', id: '3'};
  jest
    .mocked(getHistoryReels)
    .mockResolvedValueOnce({reels: page([5, 4, 3]), nextCursor: firstCursor})
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({reels: page([2, 1]), nextCursor: null})
    .mockResolvedValue({reels: page([5, 4, 3]), nextCursor: firstCursor});
  const renderer = await render();

  await scrollToBottom(renderer);
  expect(hasText(renderer, '이전 기록을 불러오지 못했어요.')).toBe(true);
  expect(hasText(renderer, '히스토리를 불러오지 못했어요.')).toBe(false);
  expect(renderedIds(renderer)).toEqual(['5', '4', '3']);

  // 실패한 뒤에는 스크롤만으로 다시 요청하지 않는다.
  const callsAfterFailure = jest.mocked(getHistoryReels).mock.calls.length;
  await scrollToBottom(renderer);
  expect(jest.mocked(getHistoryReels).mock.calls).toHaveLength(callsAfterFailure);

  const retry = renderer.root.find(
    node =>
      typeof node.props.onPress === 'function' &&
      node.findAll(child => child.props.children === '다시 불러오기').length > 0,
  );
  await ReactTestRenderer.act(async () => retry.props.onPress());

  expect(getHistoryReels).toHaveBeenLastCalledWith(firstCursor);
  expect(renderedIds(renderer)).toEqual(['5', '4', '3', '2', '1']);
  expect(hasText(renderer, '이전 기록을 불러오지 못했어요.')).toBe(false);
  await ReactTestRenderer.act(async () => renderer.unmount());
});

async function openFailureAndRetry(renderer: ReactTestRenderer.ReactTestRenderer) {
  const failed = renderer.root.find(
    node => node.props.reel?.id === '7' && typeof node.props.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => failed.props.onPress());
  const alertSpy = jest.spyOn(Alert, 'alert');
  const retryButton = renderer.root.find(
    node =>
      typeof node.props.onPress === 'function' &&
      node.findAll(child => child.props.children === '다시 시도하기').length > 0,
  );
  await ReactTestRenderer.act(async () => retryButton.props.onPress());
  const confirm = alertSpy.mock.calls[0][2]?.find(button => button.text === '확인');
  alertSpy.mockClear();
  await ReactTestRenderer.act(async () => {
    confirm?.onPress?.();
    await Promise.resolve();
  });
  return alertSpy;
}

test('재시도 접수에 성공하면 임시 카드 없이 목록으로 돌아가 바로 다시 읽는다', async () => {
  jest
    .mocked(getHistoryReels)
    .mockResolvedValueOnce({reels: page([7], 'FAILED'), nextCursor: null})
    .mockResolvedValue({
      reels: [reel(8, 'PROCESSING'), reel(7, 'FAILED')],
      nextCursor: null,
    });
  jest.mocked(retryHistoryReelExtraction).mockResolvedValue({
    reelId: '8',
    status: 'PROCESSING',
    reused: false,
  });
  const renderer = await render();

  const alertSpy = await openFailureAndRetry(renderer);
  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
  });

  expect(retryHistoryReelExtraction).toHaveBeenCalledWith('7');
  expect(getHistoryReels).toHaveBeenCalledTimes(2);
  expect(renderedIds(renderer)).toEqual(['8', '7']);
  expect(renderedIds(renderer).some(id => id.startsWith('retry-'))).toBe(false);
  expect(alertSpy).not.toHaveBeenCalled();
  alertSpy.mockRestore();
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('재시도가 접수되면 목록 조회를 기다리지 않고 실패 카드 내용으로 새 카드를 보여 준다', async () => {
  let finishListRequest!: (value: Awaited<ReturnType<typeof getHistoryReels>>) => void;
  jest
    .mocked(getHistoryReels)
    .mockResolvedValueOnce({reels: page([7], 'FAILED'), nextCursor: null})
    // 접수 뒤 목록 조회가 아직 끝나지 않았다.
    .mockImplementation(() => new Promise(resolve => { finishListRequest = resolve; }));
  jest.mocked(retryHistoryReelExtraction).mockResolvedValue({
    reelId: '8',
    status: 'PROCESSING',
    reused: false,
  });
  const renderer = await render();

  const alertSpy = await openFailureAndRetry(renderer);
  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
  });

  expect(renderedIds(renderer)).toEqual(['8', '7']);
  const accepted = renderer.root.find(node => node.props.reel?.id === '8').props.reel;
  expect(accepted).toMatchObject({
    processing_status: 'PROCESSING',
    failure_reason: null,
    instagram_description: '게시물 7',
    instagram_thumbnail_url: 'https://cdn.example.com/7.jpg',
  });
  alertSpy.mockRestore();
  // 앱 공용 폴러의 진행 중 요청을 끝내 다음 테스트로 넘어가지 않게 한다.
  await ReactTestRenderer.act(async () => {
    finishListRequest({reels: [reel(8, 'PROCESSING'), reel(7, 'FAILED')], nextCursor: null});
  });
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('재시도 접수에 실패하면 실패 상세에 머문 채 안내한다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({
    reels: page([7], 'FAILED'),
    nextCursor: null,
  });
  jest.mocked(retryHistoryReelExtraction).mockRejectedValue(new Error('offline'));
  const renderer = await render();

  const alertSpy = await openFailureAndRetry(renderer);

  expect(alertSpy).toHaveBeenCalledWith(
    '다시 시도하지 못했어요',
    '잠시 후 다시 시도해주세요.',
    undefined,
    {cancelable: true},
  );
  expect(
    renderer.root.findAll(node => node.props.children === '장소 분석에 실패했어요ㅠ').length,
  ).toBeGreaterThan(0);
  alertSpy.mockRestore();
  await ReactTestRenderer.act(async () => renderer.unmount());
});

describe('저장 요청 직후의 처리 중 스켈레톤', () => {
  const sharing = (
    id: string,
    status: HistoryReel['processing_status'] = 'PROCESSING',
  ) =>
    setSharedSaveState({
      url: 'https://www.instagram.com/reel/abc/',
      status,
      source: 'url_input',
      reel: {
        id,
        processing_status: status,
        failure_reason: null,
        instagram_thumbnail_url: null,
        created_at: new Date().toISOString(),
      },
    });

  const itemsOf = (renderer: ReactTestRenderer.ReactTestRenderer, id: string) =>
    renderer.root.findAll(
      node => node.props.reel?.id === id && typeof node.props.onLayout === 'function',
    );

  test('서버 목록이 비어 있어도 요청 직후 처리 중 항목을 바로 보여 준다', async () => {
    jest.mocked(getHistoryReels).mockResolvedValue({reels: [], nextCursor: null});
    sharing('manual-1');
    const renderer = await render();

    const items = itemsOf(renderer, 'manual-1');
    expect(items.length).toBeGreaterThan(0);
    expect(items[0].props.reel).toMatchObject({
      processing_status: 'PROCESSING',
      instagram_thumbnail_url: null,
      instagram_description: null,
    });
    // 썸네일·제목이 아직 없으니 눌리지 않는 스켈레톤 카드다.
    expect(items[0].props.onPress).toBeUndefined();
    expect(hasText(renderer, '아직 공유된 콘텐츠가 없어요')).toBe(false);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('요청 뒤에 상태가 생기면 열려 있는 히스토리에도 바로 나타난다', async () => {
    jest.mocked(getHistoryReels).mockResolvedValue({reels: [], nextCursor: null});
    const renderer = await render();
    expect(itemsOf(renderer, 'manual-2')).toHaveLength(0);

    await ReactTestRenderer.act(async () => sharing('manual-2'));
    expect(itemsOf(renderer, 'manual-2').length).toBeGreaterThan(0);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('서버 목록에 같은 공유가 오면 임시 항목과 겹치지 않는다', async () => {
    jest
      .mocked(getHistoryReels)
      .mockResolvedValue({reels: page([9], 'PROCESSING'), nextCursor: null});
    sharing('9');
    const renderer = await render();

    const ids = renderer.root
      .findAll(node => typeof node.props.onLayout === 'function' && node.props.reel)
      .map(node => node.props.reel.id as string);
    expect(new Set(ids)).toEqual(new Set(['9']));
    expect(
      renderer.root.findAll(
        node =>
          node.props.reel?.id === '9' &&
          node.props.reel?.instagram_url === 'https://www.instagram.com/reel/9/',
      ).length,
    ).toBeGreaterThan(0); // 서버 쪽 항목이 쓰였다
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('서버가 접수한 완료·실패 링크는 보이고 요청 실패는 숨긴다', async () => {
    jest.mocked(getHistoryReels).mockResolvedValue({reels: [], nextCursor: null});
    sharing('done-COMPLETED', 'COMPLETED');
    const completedRenderer = await render();
    expect(itemsOf(completedRenderer, 'done-COMPLETED')).toHaveLength(1);
    await ReactTestRenderer.act(async () => completedRenderer.unmount());

    sharing('done-FAILED', 'FAILED');
    const failedRenderer = await render();
    expect(itemsOf(failedRenderer, 'done-FAILED')).toHaveLength(1);
    await ReactTestRenderer.act(async () => failedRenderer.unmount());

    sharing('manual-failed-1', 'FAILED');
    const requestFailedRenderer = await render();
    expect(itemsOf(requestFailedRenderer, 'manual-failed-1')).toHaveLength(0);
    await ReactTestRenderer.act(async () => requestFailedRenderer.unmount());
  });

  test('보낸 지 오래된 임시 항목은 스켈레톤이 영원히 남지 않게 숨긴다', async () => {
    jest.mocked(getHistoryReels).mockResolvedValue({reels: [], nextCursor: null});
    setSharedSaveState({
      url: 'https://www.instagram.com/reel/abc/',
      status: 'PENDING',
      source: 'instagram_share',
      reel: {
        id: 'share-old',
        processing_status: 'PENDING',
        failure_reason: null,
        instagram_thumbnail_url: null,
        created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
      },
    });
    const renderer = await render();
    expect(itemsOf(renderer, 'share-old')).toHaveLength(0);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('비회원 히스토리에는 임시 항목을 끼워 넣지 않는다', async () => {
    sharing('manual-3');
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <HistoryScreen guestReels={[]} onBack={jest.fn()} />,
      );
    });
    expect(itemsOf(renderer, 'manual-3')).toHaveLength(0);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });
});

test('같은 분석 버전이라 재시도를 받지 않으면(MEDIA400_016) 안내 없이 처리 중으로 보여 준다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({
    reels: page([7], 'FAILED'),
    nextCursor: null,
  });
  jest.mocked(retryHistoryReelExtraction).mockRejectedValue(
    new ReelApiError({
      errorCode: 'MEDIA400_016',
      message: '현재 분석 버전에서는 재시도가 불가능합니다.',
      status: 400,
    }),
  );
  const renderer = await render();

  const alertSpy = await openFailureAndRetry(renderer);
  const statusOf = () =>
    renderer.root.find(node => node.props.reel?.id === '7').props.reel.processing_status;

  expect(alertSpy).not.toHaveBeenCalled();
  expect(
    renderer.root.findAll(node => node.props.children === '장소 분석에 실패했어요ㅠ'),
  ).toHaveLength(0);
  expect(renderedIds(renderer)).toEqual(['7']);
  expect(statusOf()).toBe('PROCESSING');

  // 폴링이 실패 상태를 다시 읽어도 정해진 시간 동안은 처리 중으로 유지한다.
  await tick(3000);
  expect(statusOf()).toBe('PROCESSING');

  // 시간이 지나면 서버 상태(실패)로 돌아온다.
  await tick(3000);
  expect(statusOf()).toBe('FAILED');
  alertSpy.mockRestore();
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('MEDIA400_016이 아닌 서버 거절은 기존처럼 서버 문구로 안내한다', async () => {
  jest.mocked(getHistoryReels).mockResolvedValue({
    reels: page([7], 'FAILED'),
    nextCursor: null,
  });
  jest.mocked(retryHistoryReelExtraction).mockRejectedValue(
    new ReelApiError({
      errorCode: 'MEDIA400_006',
      message: '추출이 진행 중인 게시물은 다시 시도할 수 없습니다.',
      status: 400,
    }),
  );
  const renderer = await render();

  const alertSpy = await openFailureAndRetry(renderer);

  expect(alertSpy).toHaveBeenCalledWith(
    '다시 시도하지 못했어요',
    '추출이 진행 중인 게시물은 다시 시도할 수 없습니다.',
    undefined,
    {cancelable: true},
  );
  alertSpy.mockRestore();
  await ReactTestRenderer.act(async () => renderer.unmount());
});
