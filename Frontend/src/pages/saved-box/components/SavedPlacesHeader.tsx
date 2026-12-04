import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import type {SavedPlacesSearchMethod} from '../../../analytics/savedPlaceEvents';
import {
  SEARCH_BAR_HEIGHT,
  SEARCH_BAR_TOP_GAP,
  SearchBar,
  SearchBarTrigger,
} from '../../../components/SearchBar';

/** 장소 탭은 이름·주소·카테고리, 게시물 탭은 캡션을 찾습니다. */
export const SAVED_LIBRARY_SEARCH_PLACEHOLDER = '장소, 지역, 게시물 검색';

type SavedPlacesHeaderProps = {
  /** 보관함에 결과를 보여 주고 있는 검색어입니다. 없으면 null입니다. */
  query: string | null;
  /** 검색창을 눌러 아래에 검색 기록을 펼친 상태입니다. */
  isSearchOpen: boolean;
  onOpenSearch: () => void;
  onCloseSearch: () => void;
  onSubmitSearch: (query: string, method: SavedPlacesSearchMethod) => void;
  onClearSearch: () => void;
  /** 있으면 입력 대신 이 동작만 합니다. 비회원에게 로그인을 안내할 때 씁니다. */
  onPressGuest?: () => void;
};

export function SavedPlacesHeader({
  query,
  isSearchOpen,
  onOpenSearch,
  onCloseSearch,
  onSubmitSearch,
  onClearSearch,
  onPressGuest,
}: SavedPlacesHeaderProps) {
  // 입력 중인 글자는 여기서만 들고 있어, 한 글자 칠 때마다 보관함 목록이 다시 그려지지 않게 합니다.
  const [draft, setDraft] = useState('');

  const openSearch = () => {
    if (isSearchOpen) return;
    setDraft(query ?? '');
    onOpenSearch();
  };

  const submitSearch = () => {
    const nextQuery = draft.trim();
    if (!nextQuery) {
      onCloseSearch();
      return;
    }
    onSubmitSearch(nextQuery, 'keyboard');
  };

  return (
    <View style={styles.container}>
      {onPressGuest ? (
        <SearchBarTrigger
          onPress={onPressGuest}
          placeholder={SAVED_LIBRARY_SEARCH_PLACEHOLDER}
        />
      ) : (
        <SearchBar
          onChangeText={setDraft}
          onFocus={openSearch}
          onPressBack={isSearchOpen ? onCloseSearch : undefined}
          // 검색 결과를 보고 있을 때는 지우기 버튼으로 검색을 끝냅니다. 입력 중에는 입력한 글자만 지웁니다.
          onPressClear={!isSearchOpen && query ? onClearSearch : undefined}
          onSubmit={isSearchOpen ? submitSearch : undefined}
          placeholder={SAVED_LIBRARY_SEARCH_PLACEHOLDER}
          value={isSearchOpen ? draft : query ?? ''}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // 검색창 위아래로 SEARCH_BAR_TOP_GAP씩 띄운 높이입니다. 보관함 화면의 SAVED_HEADER_HEIGHT와 같아야 합니다.
  container: {
    height: SEARCH_BAR_HEIGHT + SEARCH_BAR_TOP_GAP * 2,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
});
