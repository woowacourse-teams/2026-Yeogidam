import type { PlaceFolder } from '../src/lib/usePlaceFolders';
import {
  getBackPlaceList,
  getCameraFitPointsJson,
  getFolderScopedPlaces,
  getPinColorByPlaceId,
  getPlaceList,
  isInVisibleBounds,
  type PlaceWithFolders,
} from '../src/pages/map/mapPlaces';

const place = (
  id: string,
  folderIds: string[],
  latitude = 37.5,
  longitude = 127,
): PlaceWithFolders => ({
  id,
  name: id,
  address: '',
  fullAddress: '',
  latitude,
  longitude,
  folderIds,
});

const folder = (id: string, color: string): PlaceFolder => ({
  id,
  name: id,
  color,
  savedPlaceIds: [],
});

const cafe = folder('cafe', '#111111');
const date = folder('date', '#222222');
const folders = [cafe, date];
const inBoth = place('in-both', ['cafe', 'date']);
const inCafe = place('in-cafe', ['cafe']);
const inNone = place('in-none', []);
const places = [inBoth, inCafe, inNone];

const bounds = {
  southLatitude: 37,
  northLatitude: 38,
  westLongitude: 126,
  eastLongitude: 128,
};

describe('getFolderScopedPlaces', () => {
  test('장소 탭에서는 모든 장소를 그대로 둔다', () => {
    expect(getFolderScopedPlaces(places, null, false)).toBe(places);
  });

  test('폴더 목록 탭에서는 어느 폴더에든 담긴 장소만 남긴다', () => {
    expect(getFolderScopedPlaces(places, null, true)).toEqual([inBoth, inCafe]);
  });

  test('폴더를 열면 그 폴더의 장소만 남긴다', () => {
    expect(getFolderScopedPlaces(places, date, false)).toEqual([inBoth]);
  });
});

describe('getPinColorByPlaceId', () => {
  test('장소 탭에서는 색이 없어 모든 핀이 기본 색이다', () => {
    expect(getPinColorByPlaceId(places, folders, null, false).size).toBe(0);
  });

  test('폴더 목록 탭에서는 가장 최근에 담은 폴더(마지막)의 색이다', () => {
    const colors = getPinColorByPlaceId(places, folders, null, true);
    expect(Object.fromEntries(colors)).toEqual({
      'in-both': '#222222',
      'in-cafe': '#111111',
    });
  });

  test('폴더를 열면 그 폴더에 담긴 장소만 그 폴더 색이다', () => {
    const colors = getPinColorByPlaceId(places, folders, cafe, false);
    expect(Object.fromEntries(colors)).toEqual({
      'in-both': '#111111',
      'in-cafe': '#111111',
    });
  });
});

describe('getPlaceList', () => {
  const far = place('far', [], 35, 129);
  const candidates = [inCafe, far];

  test('지도 범위를 모르면 빈 목록이다', () => {
    expect(
      getPlaceList(candidates, {
        isFolderOpen: false,
        screenReaderEnabled: false,
        visibleBounds: null,
      }),
    ).toEqual([]);
  });

  test('지도 범위 안의 장소만 남긴다', () => {
    expect(
      getPlaceList(candidates, {
        isFolderOpen: false,
        screenReaderEnabled: false,
        visibleBounds: bounds,
      }),
    ).toEqual([inCafe]);
  });

  test('폴더 안이나 스크린 리더에서는 범위와 상관없이 모두 보여 준다', () => {
    for (const options of [
      { isFolderOpen: true, screenReaderEnabled: false },
      { isFolderOpen: false, screenReaderEnabled: true },
    ]) {
      expect(
        getPlaceList(candidates, { ...options, visibleBounds: null }),
      ).toBe(candidates);
    }
  });
});

test('isInVisibleBounds는 좌표가 없으면 범위 밖으로 본다', () => {
  expect(isInVisibleBounds(inCafe, bounds)).toBe(true);
  expect(isInVisibleBounds({ ...inCafe, latitude: undefined }, bounds)).toBe(
    false,
  );
});

describe('getBackPlaceList', () => {
  const far = place('far', [], 35, 129);
  const candidates = [inCafe, far];

  test('지도 범위 안의 장소만 남긴다', () => {
    expect(
      getBackPlaceList(candidates, {
        screenReaderEnabled: false,
        visibleBounds: bounds,
      }),
    ).toEqual([inCafe]);
  });

  test('getPlaceList와 달리 범위를 모르면 모두 보여 준다', () => {
    expect(
      getBackPlaceList(candidates, {
        screenReaderEnabled: false,
        visibleBounds: null,
      }),
    ).toEqual(candidates);
  });

  test('스크린 리더에서는 범위와 상관없이 모두 보여 준다', () => {
    expect(
      getBackPlaceList(candidates, {
        screenReaderEnabled: true,
        visibleBounds: bounds,
      }),
    ).toEqual(candidates);
  });
});

describe('getCameraFitPointsJson', () => {
  const searched = [place('searched', [], 37.6, 127.1)];
  const fit = (options: {
    searchedPlaces: PlaceWithFolders[] | null;
    isFolderOpen: boolean;
  }) => JSON.parse(getCameraFitPointsJson({ ...options, places: [inCafe] }));

  test('검색 결과가 있으면 그 장소들에 좌표만 담아 맞춘다', () => {
    expect(fit({ searchedPlaces: searched, isFolderOpen: true })).toEqual([
      { latitude: 37.6, longitude: 127.1 },
    ]);
  });

  test('검색하지 않고 폴더를 열었으면 폴더 장소들에 맞춘다', () => {
    expect(fit({ searchedPlaces: null, isFolderOpen: true })).toEqual([
      { latitude: 37.5, longitude: 127 },
    ]);
  });

  test('검색도 폴더도 아니면 맞추지 않는다', () => {
    expect(fit({ searchedPlaces: null, isFolderOpen: false })).toEqual([]);
  });
});
