import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  clearSavedLibraryCache,
  loadSavedLibraryCache,
  removeCachedSavedPosts,
  saveCachedSavedPlaces,
  saveCachedSavedPostsFirstPage,
  setSavedLibraryCacheOwner,
  takeStartupCachedPlaces,
  takeStartupCachedPosts,
} from '../src/entities/info/savedLibraryCache';
import type {SavedPlaceListItem} from '../src/entities/info/types';
import type {HistoryReel} from '../src/entities/content/types';

const PLACES = [{savedPlaceId: 'p1'}] as unknown as SavedPlaceListItem[];
const POSTS = {reels: [{id: 'r1'}] as unknown as HistoryReel[], nextCursor: null};

async function flush() {
  await new Promise<void>(resolve => setImmediate(() => resolve()));
}

beforeEach(async () => {
  await clearSavedLibraryCache();
});

test('저장한 보관함을 다음 실행에서 읽어 한 번만 꺼내 준다', async () => {
  setSavedLibraryCacheOwner('member-1');
  saveCachedSavedPlaces(PLACES);
  saveCachedSavedPostsFirstPage(POSTS);
  await flush();

  setSavedLibraryCacheOwner(null); // 앱 재시작 흉내
  await loadSavedLibraryCache('member-1');

  expect(takeStartupCachedPlaces()).toEqual(PLACES);
  expect(takeStartupCachedPosts()).toEqual(POSTS);
  expect(takeStartupCachedPlaces()).toBeNull();
  expect(takeStartupCachedPosts()).toBeNull();
});

test('지운 게시물은 저장해 둔 첫 페이지에서 빠지고, 다음 페이지 커서는 남는다', async () => {
  const nextCursor = {created_at: '2026-12-17T00:00:00Z', id: 'r2'};
  const reels = [{id: 'r1'}, {id: 'r2'}] as unknown as HistoryReel[];
  setSavedLibraryCacheOwner('member-1');
  saveCachedSavedPlaces(PLACES);
  saveCachedSavedPostsFirstPage({reels, nextCursor});

  removeCachedSavedPosts(new Set(['r1']));
  await flush();
  setSavedLibraryCacheOwner(null);
  await loadSavedLibraryCache('member-1');

  expect(takeStartupCachedPosts()).toEqual({reels: [{id: 'r2'}], nextCursor});
  expect(takeStartupCachedPlaces()).toEqual(PLACES);
});

test('지운 게시물을 뺐다고 오래된 캐시가 새것이 되지는 않는다', async () => {
  const now = Date.now();
  const dateSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
  setSavedLibraryCacheOwner('member-1');
  saveCachedSavedPostsFirstPage(POSTS);
  dateSpy.mockReturnValue(now + 7 * 24 * 60 * 60 * 1000 + 1);

  removeCachedSavedPosts(new Set(['다른 게시물']));
  await flush();
  setSavedLibraryCacheOwner(null);
  await loadSavedLibraryCache('member-1');

  expect(takeStartupCachedPosts()).toBeNull();
  dateSpy.mockRestore();
});

test('다른 회원의 캐시는 꺼내지 않는다', async () => {
  setSavedLibraryCacheOwner('member-1');
  saveCachedSavedPlaces(PLACES);
  await flush();

  setSavedLibraryCacheOwner(null);
  await loadSavedLibraryCache('member-2');

  expect(takeStartupCachedPlaces()).toBeNull();
});

test('로그아웃하면 기기에 남은 보관함 캐시를 모두 지운다', async () => {
  setSavedLibraryCacheOwner('member-1');
  saveCachedSavedPlaces(PLACES);
  await flush();

  await clearSavedLibraryCache();
  await loadSavedLibraryCache('member-1');

  expect(takeStartupCachedPlaces()).toBeNull();
  expect((await AsyncStorage.getAllKeys()).some(key => key.includes('saved-library-cache'))).toBe(false);
});

test('7일이 지난 캐시는 쓰지 않는다', async () => {
  const now = Date.now();
  const dateSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
  setSavedLibraryCacheOwner('member-1');
  saveCachedSavedPlaces(PLACES);
  await flush();

  setSavedLibraryCacheOwner(null);
  dateSpy.mockReturnValue(now + 7 * 24 * 60 * 60 * 1000 + 1);
  await loadSavedLibraryCache('member-1');

  expect(takeStartupCachedPlaces()).toBeNull();
  dateSpy.mockRestore();
});
