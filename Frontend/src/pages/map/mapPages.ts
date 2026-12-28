import type { SavedPlaceViewContext } from '../../analytics/savedPlaceEvents';
import type { Place } from '../../entities/place/types';

// 시트 높이 단계입니다. 0: 끝까지 올림 · 1: 중간 · 2: 접힘
export type SheetSnapIndex = 0 | 1 | 2;

// 시트 안에 쌓는 페이지입니다. App의 DetailLayer처럼 종류(kind)와 그 페이지가 쓰는 값을 함께 듭니다.
// 장소/폴더 목록(list)은 맨 아래에 늘 깔려 있어 레이어로 두지 않습니다.
// folderDetail: 폴더 하나를 연 화면 · placeDetail: 장소 상세
export type MapFolderDetailLayer = { kind: 'folderDetail'; folderId: string };
export type MapPlaceDetailLayer = {
  kind: 'placeDetail';
  place: Place;
  viewContext: SavedPlaceViewContext | null;
  /** 상세를 열 때 시트가 있던 높이입니다. 상세를 닫으면 이 높이로 돌아갑니다. */
  entrySnapIndex: SheetSnapIndex;
};
export type MapLayer = MapFolderDetailLayer | MapPlaceDetailLayer;
export type MapPageKey = 'list' | MapLayer['kind'];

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

// 맨 위 페이지가 지금 페이지이고, 그 아래 페이지가 뒤로 스와이프할 때 보입니다. (App의 activeLayerKey · backLayerKey)
export function getMapLayerKeys(layers: MapLayer[]): {
  activeKey: MapPageKey;
  backKey: MapPageKey | null;
} {
  const top = layers.length - 1;
  return {
    activeKey: top >= 0 ? layers[top].kind : 'list',
    backKey: top > 0 ? layers[top - 1].kind : top === 0 ? 'list' : null,
  };
}
