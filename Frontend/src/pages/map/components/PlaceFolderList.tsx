import React from 'react';

import type { Place } from '../../../entities/place/types';
import type { SheetListControl } from './SheetList';
import { PlaceFolderToggle, type PlaceFolderView } from './PlaceFolderToggle';
import { FolderListSection } from './FolderListSection';
import { PlaceList, type PlaceResultEmptyState } from './PlaceList';

type PlaceFolderListProps = {
  /** 장소/폴더 보기입니다. 지정하지 않으면(비회원) 토글 없이 장소 목록만 보여줍니다. */
  sheetView?: PlaceFolderView;
  onChangeSheetView?: (view: PlaceFolderView) => void;
  /** 폴더 목록을 보여 줄지입니다. 폴더 탭이거나, 폴더 상세 뒤에 비칠 때 켭니다. */
  showsFolders: boolean;
  places: Place[];
  emptyState: PlaceResultEmptyState;
  onSelectPlace: (place: Place, position: number) => void;
  onOpenFolder: (folderId: string) => void;
  /** 시트 목록 틀(SheetList)에 넘길 시트 값입니다. 고른 목록에 그대로 건넵니다. */
  listControl: SheetListControl;
};

// 시트의 장소·폴더 목록 페이지(placeFolderList)입니다. 장소/폴더 토글을 두고, 고른 쪽 목록을 그립니다.
// 목록마다의 상태는 FolderListSection이 갖고, 이 컴포넌트는 고르기만 합니다.
export function PlaceFolderList({
  sheetView,
  onChangeSheetView,
  showsFolders,
  places,
  emptyState,
  onSelectPlace,
  onOpenFolder,
  listControl,
}: PlaceFolderListProps) {
  return (
    <>
      {sheetView && onChangeSheetView ? (
        <PlaceFolderToggle view={sheetView} onChangeView={onChangeSheetView} />
      ) : null}
      {showsFolders ? (
        <FolderListSection
          onOpenFolder={onOpenFolder}
          listControl={listControl}
        />
      ) : (
        <PlaceList
          places={places}
          onSelectPlace={onSelectPlace}
          listControl={listControl}
          emptyState={emptyState}
        />
      )}
    </>
  );
}
