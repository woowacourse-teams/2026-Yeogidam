import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';

import {
  PLACE_LIST_ROW_HEIGHT,
  PlaceListRow,
} from '../../../components/place/PlaceListRow';
import type { Place } from '../../../entities/place/types';
import { SheetList, type SheetListControl } from './SheetList';

/**
 * 장소 목록이 비었을 때 왜 비었는지입니다. MapScreen이 이유와 순서를 정합니다.
 * 지도 영역 확인 중·불러오는 중·불러오기 실패에, 보관함과 같은 기준(검색 결과 없음, 카테고리에만 없음, 저장한 장소 없음)과
 * 장소는 있지만 지금 지도 영역에 없는 경우를 더했습니다.
 */
export type PlaceResultEmptyState =
  | { kind: 'areaUpdating' }
  | { kind: 'loading' }
  | { kind: 'loadFailed' }
  | { kind: 'noSearchResults' }
  | { kind: 'noSearchResultsInCategory'; category: string }
  | { kind: 'noSavedPlaces'; category: string | null }
  | { kind: 'outOfArea'; isSearch: boolean };

// 목록이 비었을 때 왜 비었는지 정합니다. 안내 문구(아래)와 같은 파일에 두어 규칙과 문구를 함께 고칩니다.
// 재료는 지도와 시트가 같이 쓰는 값이라 MapScreen이 넘기고, 순서는 여기서 정합니다:
// 지도 영역 확인 중 → 불러오는 중 → 불러오기 실패 → 검색 결과 → 고른 카테고리 → 저장한 장소 → 지도 영역.
export function getPlaceResultEmptyState({
  isFolderOpen,
  isSearching,
  isAreaKnown,
  isLoading,
  loadFailed,
  category,
  searchMatchCount,
  searchedPlaceCount,
  savedPlaceCount,
  categoryPlaceCount,
}: {
  // 폴더 안에서는 지도 영역으로 거르지 않으므로 지도 영역 확인 중은 이유가 아닙니다.
  isFolderOpen: boolean;
  isSearching: boolean;
  // 지도가 보이는 영역을 알려 줬는지입니다.
  isAreaKnown: boolean;
  isLoading: boolean;
  loadFailed: boolean;
  // 고른 카테고리입니다. 전체면 null입니다.
  category: string | null;
  // 서버 검색 결과 수(검색하지 않았으면 null)와, 그중 고른 카테고리에 드는 수입니다.
  searchMatchCount: number | null;
  searchedPlaceCount: number | null;
  // 저장한 장소 수와, 그중 고른 카테고리·열린 폴더에 드는 좌표 있는 장소 수입니다.
  savedPlaceCount: number;
  categoryPlaceCount: number;
}): PlaceResultEmptyState {
  if (!isFolderOpen && !isSearching && !isAreaKnown) {
    return { kind: 'areaUpdating' };
  }
  if (isLoading) return { kind: 'loading' };
  if (loadFailed) return { kind: 'loadFailed' };
  if (searchMatchCount !== null) {
    if (searchMatchCount === 0) return { kind: 'noSearchResults' };
    if (category && searchedPlaceCount === 0) {
      return { kind: 'noSearchResultsInCategory', category };
    }
    return { kind: 'outOfArea', isSearch: true };
  }
  if (savedPlaceCount === 0) return { kind: 'noSavedPlaces', category: null };
  if (categoryPlaceCount === 0) return { kind: 'noSavedPlaces', category };
  return { kind: 'outOfArea', isSearch: false };
}

// 저장한 장소를 한 줄씩 보여 주고, 없으면 왜 없는지 안내합니다.
// 장소 탭과 열린 폴더가 같이 씁니다. 스크롤·여백·스크롤 기억은 시트 목록 틀(SheetList)이 시트 값으로 맡습니다.
export function PlaceList({
  places,
  onSelectPlace,
  listControl,
  emptyState,
}: {
  places: readonly Place[];
  // 장소를 누르면 MapScreen이 상세를 엽니다. position은 1부터 셉니다.
  onSelectPlace: (place: Place, position: number) => void;
  // 시트 목록 틀(SheetList)에 넘길 시트 값(스크롤·여백·스크롤 기억)입니다. 여기서는 데이터와 줄 모양만 줍니다.
  listControl: SheetListControl;
  // 목록이 비었을 때 왜 비었는지입니다. 이 값대로 안내합니다.
  emptyState: PlaceResultEmptyState;
}) {
  return (
    <SheetList
      control={listControl}
      data={places}
      keyExtractor={place => place.id}
      getItemLayout={(_, index) => ({
        length: PLACE_LIST_ROW_HEIGHT,
        offset: PLACE_LIST_ROW_HEIGHT * index,
        index,
      })}
      contentContainerStyle={styles.list}
      // 상세에서 돌아올 때 스크롤 위치를 되살립니다. 장소 탭과 열린 폴더는 동시에 그려지지 않습니다.
      remembersScroll={true}
      renderItem={({ item: place, index, onRowPressIn }) => (
        <PlaceListRow
          accessibilityRole="button"
          accessibilityLabel={`${place.name} 상세 보기`}
          address={place.fullAddress || place.address}
          category={place.category}
          image={place.image}
          name={place.name}
          onPress={() => onSelectPlace(place, index + 1)}
          onPressIn={onRowPressIn}
        />
      )}
      ListEmptyComponent={
        <View style={styles.emptyResult}>
          {emptyState.kind === 'areaUpdating' ? (
            <Text style={styles.emptyResultText}>
              현재 지도 영역을 확인하고 있어요.
            </Text>
          ) : emptyState.kind === 'loading' ? (
            <Text style={styles.emptyResultText}>
              저장한 장소를 불러오고 있어요.
            </Text>
          ) : emptyState.kind === 'loadFailed' ? (
            <Text style={styles.emptyResultText}>
              저장한 장소를 불러오지 못했어요.
            </Text>
          ) : (
            <FadeInOnChange key={JSON.stringify(emptyState)}>
              <PlaceResultEmptyMessage emptyState={emptyState} />
            </FadeInOnChange>
          )}
        </View>
      }
    />
  );
}

/** 빈 안내가 바뀔 때 새 안내를 서서히 보여 줘, 칩을 넘길 때 그림이 툭 바뀌지 않게 합니다. */
function FadeInOnChange({ children }: { children: React.ReactNode }) {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [opacity]);
  return (
    <Animated.View style={[styles.emptyMessage, { opacity }]}>
      {children}
    </Animated.View>
  );
}

// 글자만 보이는 세 가지(지도 영역 확인 중·불러오는 중·실패)는 위에서 그리고, 여기서는 그림이 있는 안내를 그립니다.
type PlaceResultEmptyMessageState = Exclude<
  PlaceResultEmptyState,
  { kind: 'areaUpdating' } | { kind: 'loading' } | { kind: 'loadFailed' }
>;

function PlaceResultEmptyMessage({
  emptyState,
}: {
  emptyState: PlaceResultEmptyMessageState;
}) {
  return emptyState.kind === 'noSearchResults' ? (
    <>
      <Image
        source={require('../../../assets/illustrations/dami-search-no-results-cropped.png')}
        style={styles.searchEmptyIllustration}
      />
      <Text style={styles.emptyResultTitle}>검색 결과가 없어요</Text>
      <Text style={styles.emptyResultText}>
        다른 키워드로 다시 검색해보세요.
      </Text>
    </>
  ) : emptyState.kind === 'noSearchResultsInCategory' ? (
    <>
      <Image
        source={require('../../../assets/illustrations/dami-empty-category-cropped.png')}
        style={styles.categoryEmptyIllustration}
      />
      <Text style={styles.emptyResultTitle}>
        {emptyState.category} 카테고리에 검색 결과가 없어요
      </Text>
      <Text style={styles.emptyResultText}>다른 카테고리를 골라보세요.</Text>
    </>
  ) : emptyState.kind === 'noSavedPlaces' ? (
    <>
      <Image
        source={require('../../../assets/illustrations/dami-empty-box-small-cropped.png')}
        style={styles.emptyIllustration}
      />
      <Text style={styles.emptyResultTitle}>
        {emptyState.category
          ? `${emptyState.category} 카테고리에 저장한 장소가 없어요`
          : '아직 저장한 장소가 없어요'}
      </Text>
      <Text style={styles.emptyResultText}>
        {emptyState.category
          ? '다른 카테고리를 골라보세요.'
          : '장소를 저장하면 지도에서 확인할 수 있어요.'}
      </Text>
    </>
  ) : (
    <>
      <Image
        source={require('../../../assets/illustrations/dami-looking-around-cropped.png')}
        style={styles.areaEmptyIllustration}
      />
      <Text style={styles.emptyResultTitle}>
        {emptyState.isSearch
          ? '이 지도 영역에 검색 결과가 없어요'
          : '이 지도 영역에 저장한 장소가 없어요'}
      </Text>
      <Text style={styles.emptyResultText}>
        지도를 움직여 다른 곳도 확인해보세요.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  list: {
    flexGrow: 1,
    paddingHorizontal: 13,
  },
  emptyResult: {
    paddingTop: 34,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  emptyMessage: {
    alignItems: 'center',
  },
  emptyIllustration: {
    width: 132,
    height: 96,
    borderRadius: 18,
    transform: [{ translateX: -8 }],
    marginBottom: 12,
  },
  // 빈 상자 일러스트(96)는 위 투명 여백 약 16을 빼면 그림 높이가 약 80입니다.
  // 여백 없는 일러스트도 그림 높이 80에 원본 비율로 맞추고, 위에 16을 두어 그림과 제목 위치를 같게 합니다.
  searchEmptyIllustration: {
    width: 75,
    height: 80,
    marginTop: 16,
    marginBottom: 12,
  },
  areaEmptyIllustration: {
    width: 92,
    height: 80,
    marginTop: 16,
    marginBottom: 12,
  },
  categoryEmptyIllustration: {
    width: 95,
    height: 80,
    marginTop: 16,
    marginBottom: 12,
  },
  emptyResultTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1a1a2e',
    textAlign: 'center',
  },
  emptyResultText: {
    marginTop: 6,
    fontSize: 14,
    color: '#8e8e93',
    textAlign: 'center',
  },
});
