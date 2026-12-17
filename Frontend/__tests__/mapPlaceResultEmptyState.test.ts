import {getPlaceResultEmptyState} from '../src/pages/map/components/SavedPlaceList';

// 저장 장소를 다 불러왔고 지도 영역도 아는, 장소가 있는 장소 탭에서 시작합니다.
const base = {
  isFolderOpen: false,
  isSearching: false,
  isAreaKnown: true,
  isLoading: false,
  loadFailed: false,
  category: null,
  searchMatchCount: null,
  searchedPlaceCount: null,
  savedPlaceCount: 3,
  categoryPlaceCount: 3,
};

test('지도 영역을 모르면 불러오는 중보다 먼저 지도 영역 확인 중이다', () => {
  expect(
    getPlaceResultEmptyState({...base, isAreaKnown: false, isLoading: true}).kind,
  ).toBe('areaUpdating');
});

test('폴더 안에서는 지도 영역을 몰라도 지도 영역 확인 중이 아니다', () => {
  expect(
    getPlaceResultEmptyState({
      ...base,
      isFolderOpen: true,
      isAreaKnown: false,
      isLoading: true,
    }).kind,
  ).toBe('loading');
});

test('검색 중에는 지도 영역을 몰라도 지도 영역 확인 중이 아니다', () => {
  expect(
    getPlaceResultEmptyState({
      ...base,
      isSearching: true,
      isAreaKnown: false,
      searchMatchCount: 0,
      searchedPlaceCount: 0,
    }).kind,
  ).toBe('noSearchResults');
});

test('불러오기에 실패하면 실패 안내다', () => {
  expect(getPlaceResultEmptyState({...base, loadFailed: true}).kind).toBe(
    'loadFailed',
  );
});

test('검색 결과는 있는데 고른 카테고리에 없으면 카테고리 안내다', () => {
  expect(
    getPlaceResultEmptyState({
      ...base,
      category: '카페',
      searchMatchCount: 2,
      searchedPlaceCount: 0,
    }),
  ).toEqual({kind: 'noSearchResultsInCategory', category: '카페'});
});

test('저장한 장소가 없으면 카테고리와 상관없이 저장한 장소 없음이다', () => {
  expect(
    getPlaceResultEmptyState({
      ...base,
      category: '카페',
      savedPlaceCount: 0,
      categoryPlaceCount: 0,
    }),
  ).toEqual({kind: 'noSavedPlaces', category: null});
});

test('고른 카테고리에만 장소가 없으면 그 카테고리 안내다', () => {
  expect(
    getPlaceResultEmptyState({...base, category: '카페', categoryPlaceCount: 0}),
  ).toEqual({kind: 'noSavedPlaces', category: '카페'});
});

test('보여 줄 장소는 있는데 목록이 비면 지도 영역에 없는 것이다', () => {
  expect(getPlaceResultEmptyState(base)).toEqual({
    kind: 'outOfArea',
    isSearch: false,
  });
});
