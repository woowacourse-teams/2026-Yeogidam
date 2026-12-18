// @render-scenario 지도 저장 장소 폴링
// @render-keys map.savedPlacesPoll.
// @render-paths src/pages/map/, src/entities/content/recent-shares-poller.ts, src/entities/info/
// @render-device 지도 탭을 켜 둔 채 다른 기기에서 공유를 하나 완료 — 완료 감지부터 10초 동안 커밋 수·커밋 시간(React DevTools Profiler)
// 이 파일은 회귀를 막는 기대값 검사가 아니라 측정용이다. 값은 recordRenderMetric으로 남기고
// (npm run metrics:full, PR 코멘트에 전후 비교로 나온다), expect는 동작이 실제로 일어났는지만 확인한다.
// 저장 장소를 store로 옮기기 전과 후를 같은 시나리오로 비교하려고, 폴러만 가짜로 두고
// 저장 장소를 누가 불러오는지(MapScreen인지 store인지)에는 기대지 않는다.
import React, {Profiler} from 'react';
import TestRenderer, {act} from 'react-test-renderer';
import {AccessibilityInfo, View} from 'react-native';

import GoogleMapNativeComponent from '../spec/GoogleMapNativeComponent';
import type {RecentSharesSnapshot} from '../src/entities/content/recent-shares-poller';
import type {HistoryReel} from '../src/entities/content/types';
import {getSavedPlaces} from '../src/entities/info/api';
import {MapScreen} from '../src/pages/map/MapScreen';
import {MapSheetStackSection} from '../src/pages/map/components/MapSheetStackSection';
import {recordRenderMetric} from '../test-utils/renderMetrics';

jest.mock('posthog-react-native', () => ({usePostHog: () => null}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));
jest.mock('../src/components/BottomNavigationBar', () => ({
  BOTTOM_NAVIGATION_BAR_HEIGHT: 64,
  getBottomNavigationBarOffset: () => 0,
}));
jest.mock('../src/entities/info/api', () => ({getSavedPlaces: jest.fn()}));
// 폴러는 하나이고 결과를 모든 구독자에게 나눠 준다. 테스트가 emit으로 결과를 보낸다.
jest.mock('../src/entities/content/recent-shares-poller', () => {
  const subscribers = new Set<{onResult: (snapshot: unknown) => void}>();
  let last = {reels: [], nextCursor: null};
  return {
    subscribeRecentShares: jest.fn((subscriber: {onResult: (snapshot: unknown) => void}) => {
      subscribers.add(subscriber);
      return {
        refresh: jest.fn(() => Promise.resolve(last)),
        unsubscribe: jest.fn(() => subscribers.delete(subscriber)),
      };
    }),
    getRecentSharesSnapshot: jest.fn(() => last),
    __emit: (snapshot: typeof last) => {
      last = snapshot;
      subscribers.forEach(subscriber => subscriber.onResult(snapshot));
    },
    __reset: () => {
      subscribers.clear();
      last = {reels: [], nextCursor: null};
    },
  };
});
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
// 실제 시트처럼 지도와, 뒤로 가기 미리보기·지금 화면 두 페이지를 그립니다.
jest.mock('../src/pages/map/components/MapSheetStackSection', () => {
  const page = {
    isDetail: false,
    isExpanded: false,
    place: null,
    sheetHeight: 300,
    sheetBottomOffset: 0,
    sheetVisibleHeight: 300,
    translateY: 0,
  };
  return {
    COLLAPSED_SHEET_HEIGHT: 100,
    LIST_TOP_GAP: 0,
    MapSheetStackSection: jest.fn(({renderMap, renderPage}) => (
      <>
        {renderMap?.(page)}
        {renderPage(null, {...page, isBackPreview: true})}
        {renderPage(null, page)}
      </>
    )),
  };
});
jest.mock('../spec/GoogleMapNativeComponent', () => jest.fn(() => null));

const poller = jest.requireMock('../src/entities/content/recent-shares-poller') as {
  __emit: (snapshot: RecentSharesSnapshot) => void;
  __reset: () => void;
};

const PLACE_COUNT = 150;
// 완료 뒤 다시 받기 간격(0·0.7·1.5·3·5초)이 모두 끝나도록 넉넉히 기다린다.
const AFTER_COMPLETION_MS = 10_000;
const POLL_INTERVAL_MS = 5_000;

const savedPlaces = Array.from({length: PLACE_COUNT}, (_, index) => ({
  id: `saved-${index}`,
  createdAt: '2026-11-08T00:00:00Z',
  folderIds: [],
  place: {
    id: `place-${index}`,
    name: `장소 ${index}`,
    latitude: 37.5 + index * 0.001,
    longitude: 127 + index * 0.001,
  },
})) as unknown as Awaited<ReturnType<typeof getSavedPlaces>>;

function completedReel(id: string): HistoryReel {
  return {
    id,
    instagram_url: null,
    instagram_title: null,
    instagram_description: null,
    instagram_author_username: null,
    instagram_thumbnail_url: null,
    processing_status: 'COMPLETED',
    failure_reason: null,
    save_mode: null,
    created_at: '2026-12-18T00:00:00Z',
  };
}

beforeEach(() => {
  jest.useFakeTimers();
  poller.__reset();
  // 완료된 공유에서 새로 저장된 장소가 없어, 다시 받아도 목록이 그대로인 경우를 잰다.
  jest.mocked(getSavedPlaces).mockReset().mockImplementation(() => Promise.resolve(savedPlaces));
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function wait(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function emit(reels: HistoryReel[]) {
  await act(async () => {
    poller.__emit({reels, nextCursor: null});
  });
}

test(`장소 ${PLACE_COUNT}곳이 그대로일 때 공유 완료를 감지해 다시 받는 동안 지도 화면을 몇 번 다시 그리나`, async () => {
  const profile = {commits: 0};
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <Profiler id="MapScreen" onRender={() => { profile.commits += 1; }}>
        <MapScreen />
      </Profiler>,
    );
  });
  await act(async () => {
    renderer.root.findByType(View).props.onLayout?.({nativeEvent: {layout: {height: 800}}});
  });
  // 첫 폴링 결과(이미 완료된 공유 하나)까지 받고 화면이 가라앉은 뒤부터 잰다.
  await emit([completedReel('reel-old')]);
  await wait(AFTER_COMPLETION_MS);
  const fetchesBefore = jest.mocked(getSavedPlaces).mock.calls.length;
  jest.mocked(MapSheetStackSection).mockClear();
  jest.mocked(GoogleMapNativeComponent).mockClear();
  profile.commits = 0;

  // 변화 없는 폴링 한 번, 새 완료가 생긴 폴링 한 번.
  await emit([completedReel('reel-old')]);
  await wait(POLL_INTERVAL_MS);
  await emit([completedReel('reel-new'), completedReel('reel-old')]);
  await wait(AFTER_COMPLETION_MS);

  const fetches = jest.mocked(getSavedPlaces).mock.calls.length - fetchesBefore;
  recordRenderMetric('map.savedPlacesPoll.commits', '지도 폴링 2번(변화 없음·새 완료) 중 React 커밋', profile.commits);
  recordRenderMetric('map.savedPlacesPoll.sheetRenders', '지도 폴링 2번(변화 없음·새 완료) 중 바텀시트 렌더', jest.mocked(MapSheetStackSection).mock.calls.length);
  recordRenderMetric('map.savedPlacesPoll.mapRenders', '지도 폴링 2번(변화 없음·새 완료) 중 지도 렌더', jest.mocked(GoogleMapNativeComponent).mock.calls.length);
  recordRenderMetric('map.savedPlacesPoll.fetches', '지도 폴링 2번(변화 없음·새 완료) 중 저장 장소 요청', fetches);

  // 새 완료를 감지해 저장 장소를 실제로 다시 받았는지만 확인한다.
  expect(fetches).toBeGreaterThan(0);
  await act(async () => renderer.unmount());
});
