import {
  findFolderDetailLayer,
  findPlaceDetailLayer,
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
  entrySnapIndex: 1,
};

test('쌓은 페이지가 없으면 목록이 지금 페이지이고 뒤로 갈 페이지가 없다', () => {
  expect(getMapLayerKeys([])).toEqual({ activeKey: 'list', backKey: null });
});

test('맨 위 레이어가 지금 페이지, 그 아래가 뒤로 갈 페이지다', () => {
  expect(getMapLayerKeys([folderDetail])).toEqual({
    activeKey: 'folderDetail',
    backKey: 'list',
  });
  expect(getMapLayerKeys([placeDetail])).toEqual({
    activeKey: 'placeDetail',
    backKey: 'list',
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
