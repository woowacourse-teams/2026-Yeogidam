import {
  findFolderDetailLayer,
  findPlaceDetailLayer,
  getMapBackAction,
  getMapLayerKeys,
  type MapLayer,
} from '../src/pages/map/mapPages';
import type { Place } from '../src/entities/place/types';

const place: Place = {
  id: 'one',
  name: '카페',
  address: '서울',
  fullAddress: '서울 광진구',
};
const folderDetail: MapLayer = { kind: 'folderDetail', folderId: 'folder-1' };
const placeDetail: MapLayer = {
  kind: 'placeDetail',
  place,
  viewContext: null,
};

test('쌓은 페이지가 없으면 목록이 지금 페이지이고 뒤로 갈 페이지가 없다', () => {
  expect(getMapLayerKeys([])).toEqual({
    activeKey: 'placeFolderList',
    backKey: null,
  });
});

test('맨 위 레이어가 지금 페이지, 그 아래가 뒤로 갈 페이지다', () => {
  expect(getMapLayerKeys([folderDetail])).toEqual({
    activeKey: 'folderDetail',
    backKey: 'placeFolderList',
  });
  expect(getMapLayerKeys([placeDetail])).toEqual({
    activeKey: 'placeDetail',
    backKey: 'placeFolderList',
  });
  expect(getMapLayerKeys([folderDetail, placeDetail])).toEqual({
    activeKey: 'placeDetail',
    backKey: 'folderDetail',
  });
});

test('레이어에서 열린 폴더와 장소 상세를 꺼낸다', () => {
  expect(findFolderDetailLayer([folderDetail, placeDetail])).toBe(folderDetail);
  expect(findPlaceDetailLayer([folderDetail, placeDetail])).toBe(placeDetail);
  expect(findFolderDetailLayer([placeDetail])).toBeNull();
  expect(findPlaceDetailLayer([folderDetail])).toBeNull();
});

const noSearch = { hasActiveSearch: false, isSearchFocused: false };
const activeSearch = { hasActiveSearch: true, isSearchFocused: true };

test('뒤로가기는 맨 위 페이지부터 닫는다', () => {
  expect(getMapBackAction([folderDetail, placeDetail], activeSearch)).toBe(
    'closePlaceDetail',
  );
  expect(getMapBackAction([folderDetail], activeSearch)).toBe(
    'closeFolderDetail',
  );
});

test('쌓인 페이지가 없으면 검색어를 지우고, 그다음 검색창에서 나간다', () => {
  expect(getMapBackAction([], activeSearch)).toBe('clearSearch');
  expect(
    getMapBackAction([], { hasActiveSearch: false, isSearchFocused: true }),
  ).toBe('blurSearch');
});

test('되돌릴 것이 없으면 지도는 뒤로가기를 맡지 않는다', () => {
  // 시트를 끝까지 펼쳤어도 높이만 바뀌는 뒤로가기는 없으므로 앱에 넘깁니다.
  expect(getMapBackAction([], noSearch)).toBeNull();
});
