import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {MaterialIcons} from '@react-native-vector-icons/material-icons/static';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

type SavedPlacesSearchPanelProps = {
  recentSearches: string[];
  onSelectRecentSearch: (query: string) => void;
};

/** 보관함 헤더 검색창을 누르면 그 아래에 펼쳐지는 검색 기록입니다. 검색어 입력은 헤더가 맡습니다. */
export function SavedPlacesSearchPanel({
  recentSearches,
  onSelectRecentSearch,
}: SavedPlacesSearchPanelProps) {
  return (
    <View style={styles.container}>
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
            onPress={() => onSelectRecentSearch(item)}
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
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 24,
    backgroundColor: colors.bg.screen,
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
