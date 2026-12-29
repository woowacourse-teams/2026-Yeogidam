import type { SavedPlaceViewContext } from '../../analytics/savedPlaceEvents';
import type { Place } from '../../entities/place/types';

// 시트 높이 단계입니다. 0: 끝까지 올림 · 1: 중간 · 2: 접힘
export type SheetSnapIndex = 0 | 1 | 2;

// 시트 안에 쌓는 페이지입니다. App의 DetailLayer처럼 종류(kind)와 그 페이지가 쓰는 값을 함께 듭니다.
// 장소·폴더 목록(placeFolderList)은 맨 아래에 늘 깔려 있어 레이어로 두지 않습니다.
// folderDetail: 폴더 하나를 연 화면 · placeDetail: 장소 상세
export type MapFolderDetailLayer = { kind: 'folderDetail'; folderId: string };
export type MapPlaceDetailLayer = {
  kind: 'placeDetail';
  place: Place;
  viewContext: SavedPlaceViewContext | null;
};
export type MapLayer = MapFolderDetailLayer | MapPlaceDetailLayer;
export type MapPageKey = 'placeFolderList' | MapLayer['kind'];

export function findFolderDetailLayer(
  layers: MapLayer[],
): MapFolderDetailLayer | null {
  return (
    layers.find(
      (layer): layer is MapFolderDetailLayer => layer.kind === 'folderDetail',
    ) ?? null
  );
}

export function findPlaceDetailLayer(
  layers: MapLayer[],
): MapPlaceDetailLayer | null {
  return (
    layers.find(
      (layer): layer is MapPlaceDetailLayer => layer.kind === 'placeDetail',
    ) ?? null
  );
}

// 한 종류의 페이지를 스택에서 뺍니다. 종류마다 많아야 한 장이라 그 페이지를 닫는 것과 같습니다.
export function removeLayer(
  layers: MapLayer[],
  kind: MapLayer['kind'],
): MapLayer[] {
  return layers.filter(layer => layer.kind !== kind);
}

// 맨 위 페이지가 지금 페이지이고, 그 아래 페이지가 뒤로 스와이프할 때 보입니다. (App의 activeLayerKey · backLayerKey)
export function getMapLayerKeys(layers: MapLayer[]): {
  activeKey: MapPageKey;
  backKey: MapPageKey | null;
} {
  const top = layers.length - 1;
  return {
    activeKey: top >= 0 ? layers[top].kind : 'placeFolderList',
    backKey:
      top > 0 ? layers[top - 1].kind : top === 0 ? 'placeFolderList' : null,
  };
}

// 뒤로가기 버튼(검색창 < · 안드로이드 시스템 뒤로가기)이 할 일입니다.
// 쌓인 페이지를 맨 위부터 닫고, 페이지가 없으면 검색 뒤로가기(검색어 지우기 → 검색창 포커스 풀기)를 합니다.
// 검색은 페이지가 아니라 쌓지 않으므로, 배포된 동작처럼 가장 나중에 되돌립니다.
// 뒤로 스와이프는 페이지만 닫습니다(getMapLayerKeys의 backKey).
export type MapBackAction =
  | 'closePlaceDetail'
  | 'closeFolderDetail'
  | 'clearSearch'
  | 'blurSearch';

export function getMapBackAction(
  layers: MapLayer[],
  {
    hasActiveSearch,
    isSearchFocused,
  }: { hasActiveSearch: boolean; isSearchFocused: boolean },
): MapBackAction | null {
  const top = layers[layers.length - 1];
  if (top?.kind === 'placeDetail') return 'closePlaceDetail';
  if (top?.kind === 'folderDetail') return 'closeFolderDetail';
  if (hasActiveSearch) return 'clearSearch';
  if (isSearchFocused) return 'blurSearch';
  return null;
}
