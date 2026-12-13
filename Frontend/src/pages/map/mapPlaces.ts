import type { Place } from '../../entities/place/types';
import type { PlaceFolder } from '../../lib/usePlaceFolders';
import type { MapVisibleBounds } from './components/MapView';

/** 폴더 소속(담은 시각 오름차순, 마지막이 가장 최근)을 붙인 장소입니다. */
export type PlaceWithFolders = Place & { folderIds: string[] };

/** 장소가 지도에 보이는 범위 안에 있는지입니다. 좌표가 없으면 범위 밖으로 봅니다. */
export function isInVisibleBounds(place: Place, bounds: MapVisibleBounds) {
  return (
    place.latitude !== undefined &&
    place.longitude !== undefined &&
    place.latitude >= bounds.southLatitude &&
    place.latitude <= bounds.northLatitude &&
    place.longitude >= bounds.westLongitude &&
    place.longitude <= bounds.eastLongitude
  );
}

/**
 * 지도와 목록에 올릴 장소를 폴더로 거릅니다.
 * 폴더를 열었으면 그 폴더의 장소만, 폴더 목록 탭이면 어느 폴더에든 담긴 장소만 남깁니다.
 */
export function getFolderScopedPlaces(
  places: PlaceWithFolders[],
  openedFolder: PlaceFolder | null,
  isFolderListVisible: boolean,
) {
  if (openedFolder) {
    return places.filter(place => place.folderIds.includes(openedFolder.id));
  }
  if (isFolderListVisible) {
    return places.filter(place => place.folderIds.length > 0);
  }
  return places;
}

/**
 * 장소마다 핀 색입니다. 장소 탭에서는 비어 있어 모든 핀이 기본 색입니다.
 * 폴더 목록에서는 장소를 가장 최근에 담은 폴더(folderIds의 마지막)의 색,
 * 폴더를 열어 둔 동안에는 그 폴더의 색으로 핀을 그립니다.
 */
export function getPinColorByPlaceId(
  places: PlaceWithFolders[],
  folders: PlaceFolder[],
  openedFolder: PlaceFolder | null,
  isFolderListVisible: boolean,
) {
  const colors = new Map<string, string>();
  if (!openedFolder && !isFolderListVisible) return colors;

  const folderColorById = new Map(
    folders.map(folder => [folder.id, folder.color]),
  );
  for (const place of places) {
    const folderId = openedFolder
      ? place.folderIds.includes(openedFolder.id)
        ? openedFolder.id
        : undefined
      : place.folderIds[place.folderIds.length - 1];
    const color = folderId && folderColorById.get(folderId);
    if (color) colors.set(place.id, color);
  }
  return colors;
}

/**
 * 지금 시트에 보이는 장소 목록입니다.
 * 폴더 안에서는 지도 범위와 상관없이 폴더의 모든 장소를 보여줍니다.
 * 스크린 리더 사용자는 지도를 움직일 수 없으므로 지도 범위로 거르지 않고 모든 장소를 보여줍니다.
 * 지도 범위를 아직 모르면 빈 목록입니다.
 */
export function getPlaceList(
  candidates: Place[],
  {
    isFolderOpen,
    screenReaderEnabled,
    visibleBounds,
  }: {
    isFolderOpen: boolean;
    screenReaderEnabled: boolean;
    visibleBounds: MapVisibleBounds | null;
  },
) {
  if (isFolderOpen || screenReaderEnabled) return candidates;
  if (!visibleBounds) return [];
  return candidates.filter(place => isInVisibleBounds(place, visibleBounds));
}

/**
 * 뒤로 스와이프하면 돌아갈 화면(검색 전)의 장소 목록입니다. 스와이프하는 동안 뒤에 비쳐 보입니다.
 * 스크린 리더에서는 모두 보여 주고, 그 밖에는 지도 범위 안의 장소만 남깁니다.
 * `getPlaceList`와 달리 지도 범위를 아직 모르면 빈 목록이 아니라 모두 보여 줍니다.
 * 왜 다르게 두었는지는 기록에 없습니다(#446에서 미리보기를 만들 때부터 이랬습니다).
 */
export function getBackPlaceList(
  places: Place[],
  {
    screenReaderEnabled,
    visibleBounds,
  }: {
    screenReaderEnabled: boolean;
    visibleBounds: MapVisibleBounds | null;
  },
) {
  return places.filter(
    place =>
      screenReaderEnabled ||
      !visibleBounds ||
      isInVisibleBounds(place, visibleBounds),
  );
}

/**
 * 카메라를 맞출 점들을 네이티브 지도에 넘길 JSON으로 만듭니다.
 * 검색 결과가 있으면 그 장소들, 폴더를 열었으면 폴더 장소들에 맞추고, 그 밖에는 맞추지 않습니다(빈 목록).
 */
export function getCameraFitPointsJson({
  searchedPlaces,
  places,
  isFolderOpen,
}: {
  searchedPlaces: Place[] | null;
  places: Place[];
  isFolderOpen: boolean;
}) {
  const fitPlaces = searchedPlaces ?? (isFolderOpen ? places : []);
  return JSON.stringify(
    fitPlaces.map(({ latitude, longitude }) => ({ latitude, longitude })),
  );
}
