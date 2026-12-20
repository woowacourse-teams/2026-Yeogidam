import React from 'react';
import {Image, StyleSheet, View} from 'react-native';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import {SavedPlacesGuideNotice} from './SavedPlacesGuideNotice';

export type SavedPlacesEmptyResultVariant = 'search' | 'category' | 'empty';

// 일러스트마다 원본 비율을 유지하고 높이를 103으로 맞춥니다.
const ILLUSTRATIONS: Record<
  SavedPlacesEmptyResultVariant,
  {source: number; size: {width: number; height: number}}
> = {
  // 검색 결과가 아예 없을 때 (828:888)
  search: {
    source: require('../../../assets/illustrations/dami-search-no-results-cropped.png'),
    size: {width: 96, height: 103},
  },
  // 검색 결과가 고른 카테고리에만 없을 때 (954:804)
  category: {
    source: require('../../../assets/illustrations/dami-empty-category-cropped.png'),
    size: {width: 122, height: 103},
  },
  // 담은 항목이 없을 때 (602:570). 다른 화면이 쓰는 -cropped는 여백이 남아 있어 따로 잘라 둔 파일을 씁니다.
  empty: {
    source: require('../../../assets/illustrations/dami-empty-box-small-tight.png'),
    size: {width: 109, height: 103},
  },
};

type SavedPlacesEmptyResultProps = {
  variant: SavedPlacesEmptyResultVariant;
  title: string;
  description: string;
  /** 주면 안내 아래에 "저장 방법 알아보기"를 둡니다. 아무것도 담지 않은 보관함에서만 줍니다. */
  onOpenGuide?: () => void;
};

/** 보관함 그리드에 보여 줄 항목이 없을 때 그리드 대신 남은 화면 가운데에 보여 줍니다. */
export function SavedPlacesEmptyResult({
  variant,
  title,
  description,
  onOpenGuide,
}: SavedPlacesEmptyResultProps) {
  const {source, size} = ILLUSTRATIONS[variant];
  return (
    <View style={styles.content}>
      <Image source={source} style={[styles.image, size]} />
      <Text variant="body1Strong" style={styles.title}>
        {title}
      </Text>
      <Text
        variant="body2"
        color={colors.text.secondary}
        style={styles.description}>
        {description}
      </Text>
      {onOpenGuide ? (
        <SavedPlacesGuideNotice onOpenGuide={onOpenGuide} style={styles.guide} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // 아래 여백은 그리드와 같이 하단 탭에 가리지 않을 만큼 둡니다.
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 130,
  },
  image: {
    marginBottom: 18,
  },
  // 탭 안의 안내라 화면 전체 빈 상태(title3)보다 작은 body1Strong을 씁니다.
  title: {
    textAlign: 'center',
  },
  description: {
    textAlign: 'center',
    marginTop: 4,
  },
  guide: {
    marginTop: 24,
  },
});
