import React, { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  SEARCH_BAR_TOP_GAP,
  SearchBar,
  SearchBarTrigger,
} from '../../../components/SearchBar';
import type { SearchKeywordStore } from '../searchKeywordStore';

type MapSearchBarProps = Omit<React.ComponentProps<typeof SearchBar>, 'value'> & {
  keywordStore: SearchKeywordStore;
  /** 상태 표시줄 높이입니다. 검색창은 그 아래 SEARCH_BAR_TOP_GAP만큼 띄워 둡니다. */
  topInset: number;
  /** 검색을 지운 상태를 보여 주는 뒤로 가기 미리보기에서는 빈 검색창을 그립니다. */
  clearsSearch?: boolean;
  /** 있으면 입력 대신 이 동작만 합니다. 비회원에게 로그인을 안내할 때 씁니다. */
  onPressGuest?: () => void;
};

/** 검색어를 직접 구독해 입력할 때 검색창만 다시 그립니다. */
export function MapSearchBar({
  keywordStore,
  topInset,
  clearsSearch = false,
  onPressGuest,
  ...props
}: MapSearchBarProps) {
  const keyword = useSyncExternalStore(keywordStore.subscribe, keywordStore.get);
  return (
    <View style={[styles.overlay, { top: topInset + SEARCH_BAR_TOP_GAP }]}>
      {onPressGuest ? (
        <SearchBarTrigger onPress={onPressGuest} placeholder={props.placeholder} />
      ) : (
        <SearchBar {...props} value={clearsSearch ? '' : keyword} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // 지도 위에 떠 있도록 시트·지도보다 위에 둡니다.
  overlay: {
    position: 'absolute',
    left: 20,
    right: 20,
    zIndex: 10,
  },
});
