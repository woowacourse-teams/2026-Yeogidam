// @render-scenario 히스토리
// @render-keys history.
// @render-paths src/pages/history/
// @render-device 기록 30개 이상 히스토리에서 3초 폴링이 올 때·실패 상세를 연 채 폴링이 올 때 — 폴링 1회당 커밋 시간(React DevTools Profiler) / 바닥까지 스크롤해 더 보기 — JS FPS·드롭 프레임(Perf Monitor)
// 히스토리 화면에서 폴링·상세·스크롤마다 React가 몇 번 커밋하고, 목록 카드와 상세를 몇 번 다시 그리는지 잰다.
// 이 파일은 회귀를 막는 기대값 검사가 아니라 측정용이다. 값은 recordRenderMetric으로 남기고
// (npm run metrics:full, PR 코멘트에 전후 비교로 나온다), expect는 동작이 실제로 일어났는지만 확인한다.
//
// 측정 스크립트는 이 파일을 비교 기준 커밋 코드에 덮어써 돌린다. 그래서 히스토리 컴포넌트를 파일 경로로
// import하지 않는다(HistoryScreen만 import). 컴포넌트는 props로 찾고, 렌더 수는 컴포넌트가 부르는
// 함수 호출 수로 센다.
//   - 카드 렌더: 카드가 그릴 때마다 제목을 만들려고 normalizeReelTitle을 한 번 부른다.
//     처리 중 카드는 Screen도 이 함수를 불러 수가 섞이므로, 이 파일의 기록은 완료·실패 상태만 쓴다.
//   - Screen 렌더: 그릴 때마다 useScreenAnalytics를 화면 이름 'history'로 한 번 부른다.
//   - 실패 상세 렌더: 그릴 때마다 원본 릴스 버튼의 인스타그램 아이콘을 하나 그린다.
import React, {Profiler} from 'react';
import {ScrollView} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import {useScreenAnalytics} from '../src/analytics/uiEvents';
import InstagramIcon from '../src/assets/icons/social/instagram-color.svg';
import {getHistoryReels} from '../src/entities/content/history-api';
import {clearRecentShares} from '../src/entities/content/recent-shares-poller';
import {normalizeReelTitle} from '../src/entities/content/title';
import type {HistoryCursor, HistoryReel} from '../src/entities/content/types';
import {HistoryScreen} from '../src/pages/history/HistoryScreen';
import {setSharedSaveState} from '../src/lib/reel-save-state';
import {recordRenderMetric} from '../test-utils/renderMetrics';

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
jest.mock('../src/assets/icons/social/instagram-color.svg', () => ({
  __esModule: true,
  default: jest.fn(() => null),
}));
jest.mock('../src/entities/content/history-api', () => ({
  getHistoryReels: jest.fn(),
  getHistoryReelDetail: jest.fn(() => Promise.resolve(null)),
  reportHistoryReel: jest.fn(),
  retryHistoryReelExtraction: jest.fn(),
}));
// 렌더 수를 세기 위해 실제 함수를 jest.fn으로 감싼다. 동작은 그대로다.
jest.mock('../src/entities/content/title', () => {
  const actual = jest.requireActual('../src/entities/content/title');
  return {...actual, normalizeReelTitle: jest.fn(actual.normalizeReelTitle)};
});
jest.mock('../src/analytics/uiEvents', () => {
  const actual = jest.requireActual('../src/analytics/uiEvents');
  return {...actual, useScreenAnalytics: jest.fn(actual.useScreenAnalytics)};
});

const PAGE_SIZE = 30;
const POLL_COUNT = 3;
const POLL_INTERVAL_MS = 3000;
const SCROLL_EVENTS = 10;
const LOAD_MORE_DELAY_MS = 300;
const FAILED_ID = '1';
const NEXT_CURSOR: HistoryCursor = {created_at: '2026-10-01T00:00:00Z', id: '1'};

// 첫 페이지 30개는 날짜 3개에 나뉘고, 맨 끝 하나만 실패다. 더 보기 페이지는 30개 모두 완료다.
const makeReel = (
  index: number,
  status: HistoryReel['processing_status'] = 'COMPLETED',
): HistoryReel => ({
  id: String(index),
  instagram_url: `https://www.instagram.com/reel/${index}/`,
  instagram_title: null,
  instagram_description: `게시물 ${index}`,
  instagram_author_username: 'yeogidam',
  instagram_thumbnail_url: `https://cdn.example.com/${index}.jpg`,
  processing_status: status,
  failure_reason: status === 'FAILED' ? 'PLACE_NOT_MATCHED' : null,
  save_mode: null,
  created_at: `2026-10-${String(15 - (index % 3)).padStart(2, '0')}T00:00:00Z`,
});
const firstPage = () =>
  Array.from({length: PAGE_SIZE}, (_, i) => {
    const index = PAGE_SIZE - i;
    return makeReel(index, String(index) === FAILED_ID ? 'FAILED' : 'COMPLETED');
  });
const nextPage = () =>
  Array.from({length: PAGE_SIZE}, (_, i) => makeReel(1000 + i));

const act = ReactTestRenderer.act;

jest.setTimeout(30_000);

async function tick(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  clearRecentShares();
  // 폴링(커서 없음)은 매번 같은 내용의 새 객체를 돌려준다. 서버 응답이 그렇다.
  // 더 보기(커서 있음)는 실제처럼 응답이 늦게 와서, "불러오는 중" 커밋과 결과 커밋이 따로 생긴다.
  jest.mocked(getHistoryReels).mockReset().mockImplementation(cursor =>
    cursor
      ? new Promise(resolve => {
          setTimeout(
            () => resolve({reels: nextPage(), nextCursor: null}),
            LOAD_MORE_DELAY_MS,
          );
        })
      : Promise.resolve({reels: firstPage(), nextCursor: NEXT_CURSOR}),
  );
});

afterEach(() => {
  setSharedSaveState(null);
  jest.clearAllTimers();
  jest.useRealTimers();
});

const screenRenders = () =>
  jest.mocked(useScreenAnalytics).mock.calls.filter(([screen]) => screen === 'history').length;

async function renderScreen() {
  const profile = {commits: 0};
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <Profiler id="HistoryScreen" onRender={() => { profile.commits += 1; }}>
        <HistoryScreen onBack={jest.fn()} />
      </Profiler>,
    );
  });
  await tick(1000);

  // 측정 구간만 세도록 지금까지의 횟수를 비운다.
  const reset = () => {
    profile.commits = 0;
    jest.mocked(normalizeReelTitle).mockClear();
    jest.mocked(useScreenAnalytics).mockClear();
    jest.mocked(InstagramIcon).mockClear();
  };
  reset();
  const counts = () => ({
    commits: profile.commits,
    cards: jest.mocked(normalizeReelTitle).mock.calls.length,
    screen: screenRenders(),
    failureDetail: jest.mocked(InstagramIcon).mock.calls.length,
  });
  // 목록 카드: reel과 onLayout을 함께 받는 컴포넌트.
  const cards = () =>
    renderer.root.findAll(
      node => typeof node.props.onLayout === 'function' && node.props.reel !== undefined,
      {deep: false},
    );
  const scrollList = (y: number, contentHeight: number) =>
    act(async () => {
      renderer.root.findAllByType(ScrollView)[0].props.onScroll({
        nativeEvent: {
          contentOffset: {x: 0, y},
          contentSize: {width: 390, height: contentHeight},
          layoutMeasurement: {width: 390, height: 800},
        },
      });
    });
  const cleanup = async () => {
    await act(async () => renderer.unmount());
  };
  return {renderer, reset, counts, cards, scrollList, cleanup};
}

test(`기록 ${PAGE_SIZE}개 목록에 같은 내용의 폴링 결과가 ${POLL_COUNT}번 오는 동안`, async () => {
  const {reset, counts, cards, cleanup} = await renderScreen();
  expect(cards()).toHaveLength(PAGE_SIZE);
  const callsBefore = jest.mocked(getHistoryReels).mock.calls.length;
  reset();

  for (let i = 0; i < POLL_COUNT; i += 1) {
    await tick(POLL_INTERVAL_MS);
  }

  const {commits, cards: cardRenders, screen} = counts();
  recordRenderMetric('history.poll.commits', `히스토리 폴링 ${POLL_COUNT}번 중 React 커밋`, commits);
  recordRenderMetric('history.poll.screenRenders', `히스토리 폴링 ${POLL_COUNT}번 중 화면(Screen) 렌더`, screen);
  recordRenderMetric('history.poll.cardRenders', `히스토리 폴링 ${POLL_COUNT}번 중 목록 카드 렌더 (기록 ${PAGE_SIZE}개)`, cardRenders);

  expect(jest.mocked(getHistoryReels).mock.calls.length - callsBefore).toBe(POLL_COUNT);
  await cleanup();
});

test(`실패 상세를 연 채 폴링 결과가 ${POLL_COUNT}번 오는 동안`, async () => {
  const {renderer, reset, counts, cleanup} = await renderScreen();
  const failed = renderer.root.find(
    node => node.props.reel?.id === FAILED_ID && typeof node.props.onPress === 'function',
  );
  await act(async () => failed.props.onPress());
  // 상세로 넘어가는 전환이 끝나도록 폴링 한 번을 흘려보낸 뒤부터 센다.
  await tick(POLL_INTERVAL_MS);
  reset();

  for (let i = 0; i < POLL_COUNT; i += 1) {
    await tick(POLL_INTERVAL_MS);
  }

  const {commits, cards: cardRenders, failureDetail} = counts();
  recordRenderMetric('history.failureDetailPoll.commits', `실패 상세를 연 채 폴링 ${POLL_COUNT}번 중 React 커밋`, commits);
  recordRenderMetric('history.failureDetailPoll.detailRenders', `실패 상세를 연 채 폴링 ${POLL_COUNT}번 중 실패 상세 렌더`, failureDetail);
  recordRenderMetric('history.failureDetailPoll.cardRenders', `실패 상세를 연 채 폴링 ${POLL_COUNT}번 중 뒤에 깔린 목록 카드 렌더 (기록 ${PAGE_SIZE}개)`, cardRenders);

  expect(
    renderer.root.findAll(node => node.props.children === '제보하기').length,
  ).toBeGreaterThan(0);
  await cleanup();
});

test('바닥까지 스크롤해 이전 기록을 한 번 더 불러오는 동안', async () => {
  const {reset, counts, cards, scrollList, cleanup} = await renderScreen();
  reset();

  await scrollList(1000, 1000);
  await tick(LOAD_MORE_DELAY_MS);

  const {commits, cards: cardRenders, screen} = counts();
  recordRenderMetric('history.loadMore.commits', '히스토리 더 보기 1번 중 React 커밋', commits);
  recordRenderMetric('history.loadMore.screenRenders', '히스토리 더 보기 1번 중 화면(Screen) 렌더', screen);
  recordRenderMetric('history.loadMore.cardRenders', `히스토리 더 보기 1번 중 목록 카드 렌더 (기록 ${PAGE_SIZE}개 + ${PAGE_SIZE}개)`, cardRenders);

  expect(getHistoryReels).toHaveBeenLastCalledWith(NEXT_CURSOR);
  expect(cards()).toHaveLength(PAGE_SIZE * 2);
  await cleanup();
});

test(`목록을 ${SCROLL_EVENTS}번 스크롤하는 동안 (더 보기 없음)`, async () => {
  const {reset, counts, cards, scrollList, cleanup} = await renderScreen();
  reset();

  for (let i = 1; i <= SCROLL_EVENTS; i += 1) {
    await scrollList(i * 80, 20_000);
  }

  const {commits, cards: cardRenders} = counts();
  recordRenderMetric('history.scroll.commits', `히스토리 스크롤 이벤트 ${SCROLL_EVENTS}번 중 React 커밋`, commits);
  recordRenderMetric('history.scroll.cardRenders', `히스토리 스크롤 이벤트 ${SCROLL_EVENTS}번 중 목록 카드 렌더`, cardRenders);

  expect(cards()).toHaveLength(PAGE_SIZE);
  await cleanup();
});
