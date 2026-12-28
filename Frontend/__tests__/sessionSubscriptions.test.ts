import AsyncStorage from '@react-native-async-storage/async-storage';

import {getAnalyticsGuestMode} from '../src/analytics/analytics';
import {registerSessionSubscriptions} from '../src/app/sessionSubscriptions';
import {getSavedPlaces} from '../src/entities/info/api';
import {takePrefetchedSavedPlaces} from '../src/entities/info/savedPlacesPrefetch';
import {
  getSavedPlacesState,
  resetSavedLibraryForTesting,
} from '../src/entities/info/savedLibraryStore';
import type {SavedPlaceListItem} from '../src/entities/info/types';
import {resetSessionForTesting, setSession} from '../src/lib/auth/session';

jest.mock('../src/entities/info/api', () => ({
  getSavedPlaces: jest.fn(() => Promise.resolve([])),
}));

const CACHE_KEY = '@yeogidam/saved-library-cache:member-1';
const cachedPlace = {id: 'place-1'} as unknown as SavedPlaceListItem;

registerSessionSubscriptions();

beforeEach(async () => {
  resetSessionForTesting();
  resetSavedLibraryForTesting();
  jest.mocked(getSavedPlaces).mockClear();
  await AsyncStorage.removeItem(CACHE_KEY);
});

test('앱 시작 때 세션이 복원되면 보관함 캐시를 store에 다 넣은 뒤에 끝나고 저장 장소 요청을 시작한다', async () => {
  await AsyncStorage.setItem(
    CACHE_KEY,
    JSON.stringify({places: {items: [cachedPlace], savedAtMs: Date.now()}}),
  );

  await setSession({status: 'member', memberId: 'member-1'});

  expect(getSavedPlacesState().items).toEqual([cachedPlace]);
  expect(takePrefetchedSavedPlaces()).not.toBeNull();
  expect(getAnalyticsGuestMode()).toBe(false);
});

test('로그아웃하면 기기의 보관함 캐시와 미리 받은 저장 장소를 버린다', async () => {
  await setSession({status: 'member', memberId: 'member-1'});
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({places: {items: [], savedAtMs: Date.now()}}));

  await setSession({status: 'guest'});
  // 캐시 삭제는 기다리지 않고 진행되므로 한 번 더 비동기 작업을 흘려보낸다.
  await new Promise<void>(resolve => setImmediate(resolve));

  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
  expect(takePrefetchedSavedPlaces()).toBeNull();
  expect(getAnalyticsGuestMode()).toBe(true);
});

test('앱 사용 중 로그인하면 앱 시작용 캐시를 읽지 않고 저장 장소를 미리 요청하지 않는다', async () => {
  await setSession({status: 'guest'});
  await AsyncStorage.setItem(
    CACHE_KEY,
    JSON.stringify({places: {items: [cachedPlace], savedAtMs: Date.now()}}),
  );

  await setSession({status: 'member', memberId: 'member-1'});

  expect(getSavedPlacesState().items).toBeNull();
  expect(getSavedPlaces).not.toHaveBeenCalled();
});
