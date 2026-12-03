import React, {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {MaterialIcons} from '@react-native-vector-icons/material-icons/static';

import type {SavedPlacesSearchMethod} from '../../../analytics/savedPlaceEvents';
import {SearchBar} from '../../../components/SearchBar';
import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import {SAVED_LIBRARY_SEARCH_PLACEHOLDER} from './SavedPlacesHeader';
import {LIBRARY_GUTTER} from './libraryTheme';
import {SEARCH_QUERY_MAX_LENGTH} from '../useSavedLibrarySearch';

type SavedPlacesSearchPanelProps = {
  initialQuery: string;
  recentSearches: string[];
  onCloseSearch: () => void;
  /** 검색어를 확정하면 패널을 닫고 보관함 화면에서 결과를 보여 줍니다. */
  onSubmitSearch: (query: string, method: SavedPlacesSearchMethod) => void;
};

export function SavedPlacesSearchPanel({
  initialQuery,
  recentSearches,
  onCloseSearch,
  onSubmitSearch,
}: SavedPlacesSearchPanelProps) {
  const [query, setQuery] = useState(initialQuery);

  const submitSearch = () => {
    const nextQuery = query.trim();
    if (!nextQuery) {
      onCloseSearch();
      return;
    }
    onSubmitSearch(nextQuery, 'keyboard');
  };

  return (
    <View style={styles.container}>
      <View style={styles.searchBarWrap}>
        <SearchBar
          autoCorrect={false}
          autoFocus
          backButtonPosition="leading"
          layout="embedded"
          maxLength={SEARCH_QUERY_MAX_LENGTH}
          onChangeText={setQuery}
          onPressBack={onCloseSearch}
          onPressSearchAction={submitSearch}
          onSubmitEditing={submitSearch}
          placeholder={SAVED_LIBRARY_SEARCH_PLACEHOLDER}
          value={query}
        />
      </View>
      <View style={styles.historySection}>
        <Text
          variant="label"
          color={colors.text.tertiary}
          style={styles.historyTitle}>
          검색 기록
        </Text>
        {recentSearches.length > 0 ? (
          recentSearches.map(item => (
            <Pressable
              key={item}
              onPress={() => onSubmitSearch(item, 'recent_search')}
              style={styles.historyItem}>
              <View style={styles.historyLeft}>
                <View style={styles.historyIconWrap}>
                  <MaterialIcons
                    color={colors.primary[200]}
                    name="access-time"
                    size={20}
                  />
                </View>
                <Text>{item}</Text>
              </View>
              <MaterialIcons
                color={colors.text.placeholder}
                name="chevron-right"
                size={24}
              />
            </Pressable>
          ))
        ) : (
          <Text
            variant="body2"
            color={colors.text.tertiary}
            style={styles.emptyHistoryText}>
            아직 검색 기록이 없어요.
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.screen,
  },
  // 보관함 상단 검색창과 같은 좌우 여백(20)에 맞춰, 검색창을 눌렀을 때 폭이 바뀌지 않게 합니다.
  searchBarWrap: {
    marginHorizontal: -(24 - LIBRARY_GUTTER),
  },
  historySection: {
    paddingTop: 24,
  },
  historyTitle: {
    paddingHorizontal: 24,
    marginBottom: 10,
  },
  historyItem: {
    minHeight: 50,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.default,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
  },
  historyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  historyIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary[50],
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyHistoryText: {
    paddingHorizontal: 24,
    paddingTop: 4,
  },
});
