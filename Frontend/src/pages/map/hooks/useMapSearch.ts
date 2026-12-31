import { useCallback, useRef, useState } from 'react';
import { Keyboard } from 'react-native';

import { searchSavedPlaces } from '../../../entities/info/api';
import type { Place } from '../../../entities/place/types';
import {
  filterPlacesByKeyword,
  isAuthenticationError,
  pickSearchedPlaces,
} from '../mapSearch';
import { createSearchKeywordStore } from '../searchKeywordStore';

type UseMapSearchOptions = {
  /** 검색할 장소입니다. 서버 결과 가운데 이 안에 있는 장소만 고릅니다(지금 연 폴더 안, 좌표 있는 장소). */
  candidatePlaces: Place[];
  onAuthenticationRequired?: () => void;
  /**
   * 검색 결과가 오면 부릅니다. 카테고리로 거르기 · 분석 이벤트 · 시트 · 카메라처럼 검색 밖의 일은 화면이 합니다.
   * 늦게 와서 버린 응답이나 로그인이 풀린 응답에는 부르지 않습니다.
   */
  onResult: (places: Place[], keyword: string) => void;
};

/**
 * 지도 검색을 다룹니다. 검색어 · 검색창 포커스 · 서버 검색 결과를 들고, 서버에 검색을 보냅니다.
 * 검색창 · 시트 목록 · 지도 핀 · 뒤로가기가 같이 쓰므로 MapScreen에서 부릅니다.
 * 카테고리는 갖지 않습니다. 결과는 카테고리를 빼고 두고, 화면이 고른 카테고리로 다시 거릅니다.
 */
export function useMapSearch({
  candidatePlaces,
  onAuthenticationRequired,
  onResult,
}: UseMapSearchOptions) {
  // 검색어 글자는 검색창만 구독하고, 화면에는 검색어가 있는지만 알려 줍니다.
  const [keywordStore] = useState(createSearchKeywordStore);
  const [hasActiveSearch, setHasActiveSearch] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [searchMatches, setSearchMatches] = useState<Place[] | null>(null);
  // 응답이 오기 전에 다시 검색했거나 검색어가 바뀌거나 지워졌으면(카테고리·폴더 전환 포함) 그 응답은 버립니다.
  const requestIdRef = useRef(0);

  const setKeyword = useCallback(
    (value: string) => {
      keywordStore.set(value);
      setHasActiveSearch(value.trim().length > 0);
    },
    [keywordStore],
  );

  const submitSearch = () => {
    const keyword = keywordStore.get().trim();
    if (!keyword) return;

    const requestId = ++requestIdRef.current;
    const candidates = candidatePlaces;
    searchSavedPlaces(keyword)
      .then(results => pickSearchedPlaces(candidates, results))
      .catch(error => {
        if (isAuthenticationError(error)) {
          onAuthenticationRequired?.();
          return null;
        }
        // 운영 서버에 검색 API가 반영되기 전이나 일시적인 오류에는 기기 안 검색으로 결과를 보여 줍니다.
        return filterPlacesByKeyword(candidates, keyword);
      })
      .then(places => {
        if (
          places === null ||
          requestId !== requestIdRef.current ||
          keywordStore.get().trim() !== keyword
        ) {
          return;
        }
        setSearchMatches(places);
        onResult(places, keyword);
      });
  };

  const changeSearchKeyword = (value: string) => {
    setKeyword(value);
    if (!value.trim()) {
      setSearchMatches(null);
    }
  };

  /** 검색어와 결과를 지웁니다. 검색창 포커스는 그대로 둡니다. */
  const clearSearch = useCallback(() => {
    setKeyword('');
    setSearchMatches(null);
  }, [setKeyword]);

  /** 검색창에서 손을 떼고 키보드를 내립니다. */
  const blurSearch = useCallback(() => {
    setIsSearchFocused(false);
    Keyboard.dismiss();
  }, []);

  return {
    keywordStore,
    hasActiveSearch,
    isSearchFocused,
    setIsSearchFocused,
    searchMatches,
    submitSearch,
    changeSearchKeyword,
    clearSearch,
    blurSearch,
  };
}
