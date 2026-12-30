import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { SavedPlacesApiError } from '../../../entities/info/types';
import { ErrorBanner } from './ErrorBanner';
import { SAVED_HEADER_HEIGHT } from './SavedBoxStickyLayout';

type SavedBoxErrorBannersProps = {
  /** 저장 장소를 받지 못한 오류입니다. */
  placesError: SavedPlacesApiError | null;
  onRetryPlaces: () => void;
  /** 고른 장소나 게시물을 지우지 못한 오류입니다. */
  deleteError: SavedPlacesApiError | null;
  onRetryDelete: () => void;
};

/** 보관함 헤더 아래 오류 띠입니다. 다시 시도할 수 있는 오류에만 "재시도"를 보여 줍니다. */
export function SavedBoxErrorBanners({
  placesError,
  onRetryPlaces,
  deleteError,
  onRetryDelete,
}: SavedBoxErrorBannersProps) {
  if (!placesError && !deleteError) return null;

  return (
    <View style={styles.belowHeader}>
      {placesError ? (
        <ErrorBanner
          message={placesError.message}
          numberOfLines={1}
          onRetry={placesError.retryable ? onRetryPlaces : undefined}
        />
      ) : null}
      {deleteError ? (
        <ErrorBanner
          message={deleteError.message}
          numberOfLines={2}
          onRetry={deleteError.retryable ? onRetryDelete : undefined}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // 헤더가 내용 위에 떠 있으므로 헤더 높이만큼 내립니다.
  belowHeader: {
    marginTop: SAVED_HEADER_HEIGHT,
  },
});
