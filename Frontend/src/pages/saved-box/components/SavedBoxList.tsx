import React from 'react';

import type { Place } from '../../../entities/place/types';
import type { HistoryReel } from '../../../entities/content/types';
import { GridStatusText } from './GridStatusText';
import { PlaceGrid } from './PlaceGrid';
import { PostGrid } from './PostGrid';
import {
  SavedPlacesEmptyResult,
  type SavedPlacesEmptyResultVariant,
} from './SavedPlacesEmptyResult';
import type { SavedLibraryView } from './SavedPlacesViewToggle';

type GridStatus = React.ComponentProps<typeof GridStatusText>;

type SavedBoxListProps = {
  /** 지금 보고 있는 탭입니다. 어느 그리드를 그릴지 고릅니다. */
  view: SavedLibraryView;
  /** 보여 줄 것이 없을 때의 안내입니다. 있으면 그리드 대신 이것만 그립니다. */
  emptyResult: {
    variant: SavedPlacesEmptyResultVariant;
    title: string;
    description: string;
  } | null;
  /** 빈 결과 안내 아래 "저장 방법 알아보기"를 눌렀을 때입니다. 아무것도 담지 않은 보관함에서만 줍니다. */
  onOpenGuide?: () => void;
  isEditing: boolean;
  selectedIds: ReadonlySet<string>;
  onLongPressItem: () => void;
  onToggleSelection: (id: string) => void;
  places: Place[];
  onPressPlace: (place: Place, position: number) => void;
  /** 장소 그리드 아래 문구입니다. 검색 중이 아니면 null입니다. */
  placeStatus: GridStatus | null;
  reels: HistoryReel[];
  onPressReel: (reel: HistoryReel) => void;
  /** 게시물 그리드 아래 문구입니다. */
  postStatus: GridStatus;
};

/**
 * 보관함 스크롤 안의 목록입니다. 빈 결과 안내, 장소 그리드, 게시물 그리드 중 하나와 그 아래 문구를 그립니다.
 * 스크롤과 더 불러오기는 Screen의 ScrollView가 맡으므로, 여기서는 감싸는 View 없이 바로 그립니다.
 */
export function SavedBoxList({
  view,
  emptyResult,
  onOpenGuide,
  isEditing,
  selectedIds,
  onLongPressItem,
  onToggleSelection,
  places,
  onPressPlace,
  placeStatus,
  reels,
  onPressReel,
  postStatus,
}: SavedBoxListProps) {
  if (emptyResult !== null) {
    return (
      <SavedPlacesEmptyResult
        description={emptyResult.description}
        title={emptyResult.title}
        variant={emptyResult.variant}
        onOpenGuide={onOpenGuide}
      />
    );
  }

  if (view === 'places') {
    return (
      <>
        <PlaceGrid
          isEditing={isEditing}
          places={places}
          onLongPressPlace={onLongPressItem}
          onPressPlace={onPressPlace}
          onTogglePlaceSelection={onToggleSelection}
          selectedPlaceIds={selectedIds}
        />
        {placeStatus !== null ? <GridStatusText {...placeStatus} /> : null}
      </>
    );
  }

  return (
    <>
      <PostGrid
        isEditing={isEditing}
        reels={reels}
        onLongPressReel={onLongPressItem}
        onPressReel={onPressReel}
        onToggleReelSelection={onToggleSelection}
        selectedReelIds={selectedIds}
      />
      <GridStatusText {...postStatus} />
    </>
  );
}
