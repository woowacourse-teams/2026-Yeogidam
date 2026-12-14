// @render-scenario 릴스 상세
// @render-keys reelDetail.
// @render-paths src/pages/reel-detail/
// @render-device 찾은 장소 10곳 이상인 게시물에서 북마크를 누를 때 — 누른 뒤 커밋 시간(React DevTools Profiler) / 시트를 끌어올리고 내릴 때·캡션을 펼치고 접을 때 — JS FPS·드롭 프레임(Perf Monitor)
// 릴스 상세 화면에서 장소 불러오기·북마크·캡션·시트 동작마다 React가 몇 번 커밋하고, 화면(Screen)과
// 찾은 장소 행을 몇 번 다시 그리는지 잰다.
// 이 파일은 회귀를 막는 기대값 검사가 아니라 측정용이다. 값은 recordRenderMetric으로 남기고
// (npm run metrics:full, PR 코멘트에 전후 비교로 나온다), expect는 동작이 실제로 일어났는지만 확인한다.
//
// 측정 스크립트는 이 파일을 비교 기준 커밋 코드에 덮어써 돌린다. 그래서 릴스 상세 컴포넌트를 파일 경로로
// import하지 않는다(ReelDetailScreen만 import). 요소는 props로 찾고, 렌더 수는 함수 호출 수로 센다.
//   - Screen 렌더: 그릴 때마다 useScreenAnalytics('reel_detail')를 한 번 부른다.
//   - 장소 행 렌더: 여러 화면이 함께 쓰는 PlaceListRow(src/components)를 jest.fn으로 감싸 호출 수를 센다.
// 커밋 수가 Screen 렌더 수보다 많은 것은 Screen을 다시 그리지 않는 커밋이 있어서다. 시트는 누를 때마다
// Animated.spring에서 커밋 1개가 나온다(spring을 바로 끝나게 바꾸면 사라짐). 북마크는 토스트를 띄우고
// 지우는 CopyToastProvider의 커밋이 더해진다.
import React, {Profiler} from 'react';
import ReactTestRenderer from 'react-test-renderer';

import {useScreenAnalytics} from '../src/analytics/uiEvents';
import {PlaceListRow} from '../src/components/place/PlaceListRow';
import {getHistoryReelDetail} from '../src/entities/content/history-api';
import {saveMediaPlace} from '../src/entities/content/saved-media-api';
import type {HistoryReel} from '../src/entities/content/types';
import {notifySavedPlaceChanged} from '../src/lib/saved-place-events';
import {ReelDetailScreen} from '../src/pages/reel-detail/ReelDetailScreen';
import {recordRenderMetric} from '../test-utils/renderMetrics';

jest.mock('posthog-react-native', () => ({usePostHog: () => null}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 47, right: 0, bottom: 34, left: 0}),
}));
jest.mock('../src/entities/content/history-api', () => ({
  getHistoryReelDetail: jest.fn(),
  reportHistoryReel: jest.fn(),
}));
jest.mock('../src/entities/content/saved-media-api', () => ({saveMediaPlace: jest.fn()}));
jest.mock('../src/entities/info/api', () => ({deleteSavedPlaces: jest.fn()}));
jest.mock('../src/lib/app-alert', () => ({showAlert: jest.fn()}));
// 렌더 수를 세기 위해 실제 함수를 jest.fn으로 감싼다. 동작은 그대로다.
jest.mock('../src/components/place/PlaceListRow', () => {
  const actual = jest.requireActual('../src/components/place/PlaceListRow');
  return {...actual, PlaceListRow: jest.fn(actual.PlaceListRow)};
});
jest.mock('../src/analytics/uiEvents', () => {
  const actual = jest.requireActual('../src/analytics/uiEvents');
  return {...actual, useScreenAnalytics: jest.fn(actual.useScreenAnalytics)};
});

const PLACE_COUNT = 10;
// 실제처럼 응답이 늦게 와서 "불러오는 중"·"저장 중" 커밋과 결과 커밋이 따로 생긴다.
const API_DELAY_MS = 300;
// 캡션·시트 애니메이션(200ms 안팎)과 캡션을 접은 뒤 포커스를 옮기는 지연(900ms)이 끝나는 시간.
const SETTLE_MS = 1000;
// 북마크 결과 토스트가 떴다가 사라지는 시간(1,800ms)보다 조금 길게.
const TOAST_MS = 2000;

const reel: HistoryReel = {
  id: '8',
  instagram_url: 'https://www.instagram.com/reel/abc/',
  instagram_title: null,
  instagram_description:
    '성수동에서 주말에도 웨이팅 없이 갈 수 있는 감성 카페를 모아봤어요. 시그니처 라떼가 정말 맛있어요.',
  instagram_author_username: 'seongsu_cafe',
  instagram_thumbnail_url: 'https://cdn.example.com/8.jpg',
  processing_status: 'COMPLETED',
  failure_reason: null,
  save_mode: null,
  created_at: '2026-11-04T03:00:00Z',
};

const makePlace = (index: number) => {
  const id = String(index);
  return {
    id,
    position: index,
    place: {
      id,
      name: `장소 ${id}`,
      category: '음식점 > 카페',
      source_address: null,
      road_address: `서울 성동구 성수이로 ${id}`,
      address: null,
      latitude: null,
      longitude: null,
      kakao_place_url: null,
      thumbnail_url: null,
      photo_attribution: null,
    },
  };
};

const act = ReactTestRenderer.act;

async function tick(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(getHistoryReelDetail).mockReset().mockImplementation(
    () =>
      new Promise(resolve => {
        setTimeout(
          () =>
            resolve({
              ...reel,
              extraction: {
                extraction_places: Array.from({length: PLACE_COUNT}, (_, i) => makePlace(i + 1)),
              },
            }),
          API_DELAY_MS,
        );
      }),
  );
  jest.mocked(saveMediaPlace).mockReset().mockImplementation(
    () =>
      new Promise(resolve => {
        setTimeout(() => resolve('99'), API_DELAY_MS);
      }),
  );
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

async function renderScreen() {
  const profile = {commits: 0};
  const reset = () => {
    profile.commits = 0;
    jest.mocked(PlaceListRow).mockClear();
    jest.mocked(useScreenAnalytics).mockClear();
  };
  reset();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <Profiler id="ReelDetailScreen" onRender={() => { profile.commits += 1; }}>
        <ReelDetailScreen onBack={jest.fn()} onOpenPlace={jest.fn()} reel={reel} />
      </Profiler>,
    );
  });
  const counts = () => ({
    commits: profile.commits,
    screen: jest.mocked(useScreenAnalytics).mock.calls.filter(
      ([screen]) => screen === 'reel_detail',
    ).length,
    rows: jest.mocked(PlaceListRow).mock.calls.length,
  });
  const press = (props: Record<string, unknown>) =>
    act(async () => {
      renderer.root.findAllByProps(props)[0].props.onPress();
    });
  const cleanup = async () => {
    await act(async () => renderer.unmount());
  };
  return {renderer, reset, counts, press, cleanup};
}

function record(scenario: string, label: string, {commits, screen, rows}: {commits: number; screen: number; rows: number}) {
  recordRenderMetric(`reelDetail.${scenario}.commits`, `${label} React 커밋`, commits);
  recordRenderMetric(`reelDetail.${scenario}.screenRenders`, `${label} 화면(Screen) 렌더`, screen);
  recordRenderMetric(`reelDetail.${scenario}.rowRenders`, `${label} 찾은 장소 행 렌더 (장소 ${PLACE_COUNT}곳)`, rows);
}

test(`화면을 열고 찾은 장소 ${PLACE_COUNT}곳을 불러오는 동안`, async () => {
  const {counts, cleanup, renderer} = await renderScreen();
  await tick(API_DELAY_MS);

  record('load', `화면을 열고 장소를 불러오는 동안`, counts());

  expect(renderer.root.findAllByType(PlaceListRow)).toHaveLength(PLACE_COUNT);
  await cleanup();
});

test('장소 하나를 북마크하는 동안', async () => {
  const {reset, counts, press, cleanup} = await renderScreen();
  await tick(API_DELAY_MS);
  reset();

  await press({accessibilityLabel: '장소 1 북마크하기'});
  await tick(API_DELAY_MS);
  await tick(TOAST_MS);

  record('bookmark', '북마크 1번(토스트가 사라질 때까지) 중', counts());

  expect(saveMediaPlace).toHaveBeenCalledWith('8', '1');
  await cleanup();
});

test('장소 상세에서 북마크를 바꾸고 돌아오는 동안', async () => {
  const {reset, counts, cleanup, renderer} = await renderScreen();
  await tick(API_DELAY_MS);
  reset();

  await act(async () => {
    notifySavedPlaceChanged({placeId: '2', savedPlaceId: '77'});
  });

  record('externalBookmark', '다른 화면의 북마크 변경 1번 중', counts());

  expect(renderer.root.findAllByProps({accessibilityLabel: '장소 2 북마크 해제'}).length).toBeGreaterThan(0);
  await cleanup();
});

test('캡션을 펼쳤다 접는 동안', async () => {
  const {reset, counts, press, cleanup, renderer} = await renderScreen();
  await tick(API_DELAY_MS);
  reset();

  await press({accessibilityLabel: '캡션 전체 보기'});
  await tick(SETTLE_MS);
  expect(renderer.root.findAllByProps({accessibilityLabel: '캡션 접기'}).length).toBeGreaterThan(0);
  await press({accessibilityLabel: '캡션 접기'});
  await tick(SETTLE_MS);

  record('caption', '캡션 펼치고 접기 1번 중', counts());

  expect(renderer.root.findAllByProps({accessibilityLabel: '캡션 접기'})).toHaveLength(0);
  await cleanup();
});

test('시트를 펼쳤다 접는 동안', async () => {
  const {reset, counts, press, cleanup, renderer} = await renderScreen();
  await tick(API_DELAY_MS);
  reset();

  await press({accessibilityHint: '두 번 탭하면 목록을 펼쳐요'});
  await tick(SETTLE_MS);
  expect(
    renderer.root.findAllByProps({accessibilityHint: '두 번 탭하면 목록을 접어요'}).length,
  ).toBeGreaterThan(0);
  await press({accessibilityHint: '두 번 탭하면 목록을 접어요'});
  await tick(SETTLE_MS);

  record('sheet', '시트 펼치고 접기 1번 중', counts());

  expect(
    renderer.root.findAllByProps({accessibilityHint: '두 번 탭하면 목록을 펼쳐요'}).length,
  ).toBeGreaterThan(0);
  await cleanup();
});
