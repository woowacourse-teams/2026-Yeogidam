import { getEmptyResult } from '../src/pages/saved-box/emptyResult';

type Input = Parameters<typeof getEmptyResult>[0];

const emptyBox: Input = {
  view: 'places',
  isSearching: false,
  category: '전체',
  placeCount: 0,
  visiblePlaceCount: 0,
  isPlacesPending: false,
  postCount: 0,
  isPostsPending: false,
};

describe('장소 탭의 빈 결과 안내', () => {
  test('저장한 장소가 없으면 빈 보관함 안내를 준다', () => {
    expect(getEmptyResult(emptyBox)).toEqual({
      variant: 'empty',
      title: '아직 저장한 장소가 없어요',
      description: '릴스를 공유하고 마음에 드는 장소를 담아보세요.',
    });
  });

  test('고른 카테고리에만 장소가 없으면 카테고리 이름을 넣어 알린다', () => {
    expect(
      getEmptyResult({ ...emptyBox, category: '카페', placeCount: 3 }),
    ).toEqual({
      variant: 'empty',
      title: '카페 카테고리에 저장한 장소가 없어요',
      description: '다른 카테고리를 골라보세요.',
    });
  });

  test('보여 줄 장소가 있으면 안내하지 않는다', () => {
    expect(
      getEmptyResult({ ...emptyBox, placeCount: 3, visiblePlaceCount: 1 }),
    ).toBeNull();
  });

  test('검색 결과가 아예 없을 때와 고른 카테고리에만 없을 때를 나눠 알린다', () => {
    const search: Input = { ...emptyBox, isSearching: true, category: '카페' };

    expect(getEmptyResult(search)).toEqual({
      variant: 'search',
      title: '검색 결과가 없어요',
      description: '다른 키워드로 다시 검색해보세요.',
    });
    expect(getEmptyResult({ ...search, placeCount: 2 })).toEqual({
      variant: 'category',
      title: '카페 카테고리에 검색 결과가 없어요',
      description: '다른 카테고리를 골라보세요.',
    });
  });

  test('검색하는 중이거나 검색하지 못했으면 안내하지 않는다', () => {
    expect(
      getEmptyResult({ ...emptyBox, isSearching: true, isPlacesPending: true }),
    ).toBeNull();
  });
});

describe('게시물 탭의 빈 결과 안내', () => {
  const emptyPosts: Input = { ...emptyBox, view: 'posts' };

  test('담은 게시물이 없으면 빈 보관함 안내를 준다', () => {
    expect(getEmptyResult(emptyPosts)).toEqual({
      variant: 'empty',
      title: '담긴 게시물이 아직 없어요',
      description: '릴스를 공유하고 게시물을 담아보세요.',
    });
  });

  test('검색 결과가 없으면 검색 안내를 준다', () => {
    expect(getEmptyResult({ ...emptyPosts, isSearching: true })?.variant).toBe(
      'search',
    );
  });

  test('게시물을 받는 중이거나 받지 못했으면 안내하지 않는다', () => {
    expect(getEmptyResult({ ...emptyPosts, isPostsPending: true })).toBeNull();
    expect(
      getEmptyResult({ ...emptyPosts, isSearching: true, isPostsPending: true }),
    ).toBeNull();
  });

  test('장소가 있어도 게시물이 없으면 안내하고, 게시물이 있으면 안내하지 않는다', () => {
    const hasPlaces: Input = { ...emptyPosts, placeCount: 3, visiblePlaceCount: 3 };

    expect(getEmptyResult(hasPlaces)?.title).toBe('담긴 게시물이 아직 없어요');
    expect(getEmptyResult({ ...hasPlaces, postCount: 1 })).toBeNull();
  });
});
