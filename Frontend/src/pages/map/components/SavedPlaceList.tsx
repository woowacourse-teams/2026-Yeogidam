import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';

import {
  PLACE_LIST_ROW_HEIGHT,
  PlaceListRow,
} from '../../../components/place/PlaceListRow';
import type { Place } from '../../../entities/place/types';
import type { RenderBottomSheetList } from './BottomSheetList';

/**
 * 장소 목록이 비었을 때의 안내입니다. 보관함과 같은 기준(검색 결과 없음, 카테고리에만 없음, 저장한 장소 없음)에
 * 장소는 있지만 지금 지도 영역에 없는 경우를 더했습니다.
 */
export type PlaceResultEmptyState =
  | { kind: 'noSearchResults' }
  | { kind: 'noSearchResultsInCategory'; category: string }
  | { kind: 'noSavedPlaces'; category: string | null }
  | { kind: 'outOfArea'; isSearch: boolean };

// 저장한 장소를 한 줄씩 보여 주고, 없으면 왜 없는지 안내합니다.
// 장소 탭과 열린 폴더가 같이 씁니다. 스크롤·여백·스크롤 기억은 시트가 건넨 renderList가 맡습니다.
export function SavedPlaceList({
  places,
  onSelectPlace,
  renderList,
  emptyState,
  isSavedPlacesLoading,
  savedPlacesLoadFailed,
  isVisibleAreaUpdating,
}: {
  places: readonly Place[];
  // 장소를 누르면 시트가 상세를 엽니다. position은 1부터 셉니다.
  onSelectPlace: (place: Place, position: number) => void;
  // 시트가 건네는 목록 틀입니다. 시트 상태(스크롤·여백·스크롤 기억)는 시트가 채워 두어, 여기서는 데이터와 줄 모양만 줍니다.
  renderList: RenderBottomSheetList;
  // 아래 네 값은 목록이 비었을 때 어떤 안내를 보일지 정합니다.
  emptyState: PlaceResultEmptyState;
  isSavedPlacesLoading: boolean;
  savedPlacesLoadFailed: boolean;
  isVisibleAreaUpdating: boolean;
}) {
  return renderList({
    data: places,
    keyExtractor: place => place.id,
    getItemLayout: (_, index) => ({
      length: PLACE_LIST_ROW_HEIGHT,
      offset: PLACE_LIST_ROW_HEIGHT * index,
      index,
    }),
    contentContainerStyle: styles.list,
    // 상세에서 돌아올 때 스크롤 위치를 되살립니다. 장소 탭과 열린 폴더는 동시에 그려지지 않습니다.
    remembersScroll: true,
    renderItem: ({ item: place, index, onRowPressIn }) => (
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
    ),
    ListEmptyComponent: (
      <View style={styles.emptyResult}>
        {isVisibleAreaUpdating ? (
          <Text style={styles.emptyResultText}>
            현재 지도 영역을 확인하고 있어요.
          </Text>
        ) : isSavedPlacesLoading ? (
          <Text style={styles.emptyResultText}>
            저장한 장소를 불러오고 있어요.
          </Text>
        ) : savedPlacesLoadFailed ? (
          <Text style={styles.emptyResultText}>
            저장한 장소를 불러오지 못했어요.
          </Text>
        ) : (
          <FadeInOnChange key={JSON.stringify(emptyState)}>
            <PlaceResultEmptyMessage emptyState={emptyState} />
          </FadeInOnChange>
        )}
      </View>
    ),
  });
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

function PlaceResultEmptyMessage({
  emptyState,
}: {
  emptyState: PlaceResultEmptyState;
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
