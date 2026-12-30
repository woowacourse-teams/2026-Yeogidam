import type { SavedPlacesEmptyResultVariant } from './components/SavedPlacesEmptyResult';
import type { SavedLibraryView } from './components/SavedPlacesViewToggle';

/** 그리드에 보여 줄 항목이 없을 때 그리드 대신 보여 줄 안내입니다. */
export type EmptyResult = {
  variant: SavedPlacesEmptyResultVariant;
  title: string;
  description: string;
};

const NO_SEARCH_RESULT: EmptyResult = {
  variant: 'search',
  title: '검색 결과가 없어요',
  description: '다른 키워드로 다시 검색해보세요.',
};

type EmptyResultInput = {
  view: SavedLibraryView;
  /** 검색 중이면 아래 장소와 게시물은 보관함이 아니라 검색 결과의 것입니다. */
  isSearching: boolean;
  /** 고른 카테고리입니다. 장소만 카테고리로 거릅니다. */
  category: string;
  /** 고른 카테고리로 거르기 전의 장소 수입니다. */
  placeCount: number;
  /** 고른 카테고리로 거른 장소 수입니다. */
  visiblePlaceCount: number;
  /** 장소를 받는 중이거나 받지 못했는지입니다. 이때는 그리드 아래 문구나 헤더 아래 배너가 대신 알립니다. */
  isPlacesPending: boolean;
  postCount: number;
  /** 게시물을 받는 중이거나 받지 못했는지입니다. 이때는 그리드 아래 문구가 대신 알립니다. */
  isPostsPending: boolean;
};

/**
 * 빈 그리드 대신 보여 줄 안내를 고릅니다. 보여 줄 항목이 있거나 아직 다 받지 못했으면 null입니다.
 * 검색 결과가 아예 없으면 검색, 검색 결과가 고른 카테고리에만 없으면 카테고리, 담은 것이 없으면 빈 보관함 안내입니다.
 */
export function getEmptyResult({
  view,
  isSearching,
  category,
  placeCount,
  visiblePlaceCount,
  isPlacesPending,
  postCount,
  isPostsPending,
}: EmptyResultInput): EmptyResult | null {
  if (view === 'posts') {
    if (isPostsPending || postCount > 0) return null;
    return isSearching
      ? NO_SEARCH_RESULT
      : {
          variant: 'empty',
          title: '담긴 게시물이 아직 없어요',
          description: '릴스를 공유하고 게시물을 담아보세요.',
        };
  }

  if (isPlacesPending || visiblePlaceCount > 0) return null;
  if (placeCount === 0) {
    return isSearching
      ? NO_SEARCH_RESULT
      : {
          variant: 'empty',
          title: '아직 저장한 장소가 없어요',
          description: '릴스를 공유하고 마음에 드는 장소를 담아보세요.',
        };
  }
  return isSearching
    ? {
        variant: 'category',
        title: `${category} 카테고리에 검색 결과가 없어요`,
        description: '다른 카테고리를 골라보세요.',
      }
    : {
        variant: 'empty',
        title: `${category} 카테고리에 저장한 장소가 없어요`,
        description: '다른 카테고리를 골라보세요.',
      };
}
