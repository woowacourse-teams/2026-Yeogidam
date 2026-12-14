import React, {useCallback, useEffect, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {MaterialIcons} from '@react-native-vector-icons/material-icons/static';
import {usePostHog} from 'posthog-react-native';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import {trackActionFinished} from '../../../analytics/uiEvents';
import {PlaceListRow} from '../../../components/place/PlaceListRow';
import {historyReelPlaceToPlace} from '../../../entities/content/convert';
import {getHistoryReelDetail} from '../../../entities/content/history-api';
import {saveMediaPlace} from '../../../entities/content/saved-media-api';
import type {HistoryReel, HistoryReelPlace} from '../../../entities/content/types';
import {deleteSavedPlaces} from '../../../entities/info/api';
import type {Place} from '../../../entities/place/types';
import {useScreenReaderEnabled, announce} from '../../../lib/accessibility';
import {showAlert} from '../../../lib/app-alert';
import {useIsGuest} from '../../../lib/auth/session';
import {
  PLACE_SAVED_MESSAGE,
  PLACE_UNSAVED_MESSAGE,
  subscribeSavedPlaceChanged,
} from '../../../lib/saved-place-events';
import {ReelReportSection} from './ReelReportSection';

type PlacesState =
  | {status: 'loading'}
  | {status: 'error'}
  | {status: 'ready'; places: HistoryReelPlace[]};

type ReelPlacesSectionProps = {
  reel: HistoryReel;
  isSheetExpanded: boolean;
  /** 시트 윗부분(손잡이·제목 줄)을 눌렀을 때. 시트를 펼치거나 접는 일은 Screen이 합니다. */
  onToggleSheet: () => void;
  /** 접힌 시트의 윗선 y 위치. 스크린 리더가 켜져 있을 때 목록 높이를 보이는 영역에 맞추는 데 씁니다. */
  collapsedTop: number;
  windowHeight: number;
  bottomInset: number;
  /** 지정하면 장소 항목을 눌렀을 때 해당 장소 상세로 이동합니다. */
  onOpenPlace?: (place: Place) => void;
  /** 북마크 결과를 화면 아래 토스트로 띄웁니다. 토스트는 Screen이 그립니다. */
  onNotice: (message: string) => void;
  onReported?: (reelId: string) => void;
  trackButton: (buttonName: string) => void;
  trackModal: (modalName: string) => void;
};

/** 아래 시트의 "찾은 장소" 영역. 장소를 불러와 목록으로 보여 주고, 북마크와 제보를 받습니다. */
export function ReelPlacesSection({
  reel,
  isSheetExpanded,
  onToggleSheet,
  collapsedTop,
  windowHeight,
  bottomInset,
  onOpenPlace,
  onNotice,
  onReported,
  trackButton,
  trackModal,
}: ReelPlacesSectionProps) {
  // 비회원 여부는 App에서 받지 않고 세션에서 직접 읽는다.
  const isGuest = useIsGuest();
  const posthog = usePostHog();
  const screenReaderEnabled = useScreenReaderEnabled();
  const [placesState, setPlacesState] = useState<PlacesState>({
    status: 'loading',
  });
  const [savingPlaceIds, setSavingPlaceIds] = useState<Set<string>>(new Set());
  const [sheetHeaderHeight, setSheetHeaderHeight] = useState(0);

  // 이 화면 위에 연 장소 상세에서 북마크를 바꾸면 돌아왔을 때 아이콘이 맞도록 반영합니다.
  useEffect(
    () =>
      subscribeSavedPlaceChanged(({placeId, savedPlaceId}) => {
        setPlacesState(current =>
          current.status !== 'ready'
            ? current
            : {
                ...current,
                places: current.places.map(item =>
                  item.place?.id === placeId ? {...item, savedPlaceId} : item,
                ),
              },
        );
      }),
    [],
  );

  useEffect(() => {
    let isMounted = true;
    setPlacesState({status: 'loading'});
    getHistoryReelDetail(reel)
      .then(detail => {
        if (!isMounted) {
          return;
        }
        setPlacesState({
          status: 'ready',
          places: detail.extraction?.extraction_places ?? [],
        });
      })
      .catch(() => {
        if (isMounted) {
          setPlacesState({status: 'error'});
        }
      });
    return () => {
      isMounted = false;
    };
  }, [reel]);

  const toggleSavedPlace = useCallback(async (item: HistoryReelPlace) => {
    const placeId = item.place?.id;
    if (!placeId || savingPlaceIds.has(placeId)) return;
    setSavingPlaceIds(current => new Set(current).add(placeId));
    const actionName = item.savedPlaceId ? 'reel_place_unbookmark' : 'reel_place_bookmark';
    try {
      let savedPlaceId: string | null;
      if (item.savedPlaceId) {
        await deleteSavedPlaces([item.savedPlaceId]);
        savedPlaceId = null;
      } else {
        savedPlaceId = await saveMediaPlace(reel.id, placeId);
      }
      trackActionFinished(posthog, actionName, 'success');
      setPlacesState(current => current.status !== 'ready' ? current : {
        ...current,
        places: current.places.map(place => place.place?.id === placeId
          ? {...place, savedPlaceId}
          : place),
      });
      const message = savedPlaceId ? PLACE_SAVED_MESSAGE : PLACE_UNSAVED_MESSAGE;
      onNotice(message);
      // 화면 아래 토스트는 스크린 리더가 읽지 않으므로 결과를 따로 안내합니다.
      announce(message);
    } catch (error) {
      trackActionFinished(posthog, actionName, 'failure', {
        failure_type: (error as {errorCode?: string}).errorCode ?? 'unknown',
      });
      showAlert('장소를 저장하지 못했어요.', (error as {message?: string}).message);
    } finally {
      setSavingPlaceIds(current => {
        const next = new Set(current);
        next.delete(placeId);
        return next;
      });
    }
  }, [onNotice, posthog, reel.id, savingPlaceIds]);

  const placesCount =
    placesState.status === 'ready' ? placesState.places.length : 0;

  return (
    <>
      <Pressable
        // 안쪽 개수 글자가 label에 덮여 읽히지 않으므로 개수를 label에 넣습니다.
        accessibilityHint={
          isSheetExpanded ? '두 번 탭하면 목록을 접어요' : '두 번 탭하면 목록을 펼쳐요'
        }
        accessibilityLabel={
          placesState.status === 'ready'
            ? `찾은 장소 ${placesCount}곳`
            : '찾은 장소'
        }
        accessibilityRole="button"
        accessibilityState={{expanded: isSheetExpanded}}
        onLayout={event => setSheetHeaderHeight(event.nativeEvent.layout.height)}
        onPress={onToggleSheet}
        style={styles.sheetDragArea}>
        <View style={styles.handle} />
        <View style={styles.sheetHeader}>
          <Text variant="body1Strong">찾은 장소</Text>
          {placesState.status === 'ready' ? (
            <Text variant="body1Strong" color={colors.primary[600]}>
              {placesCount}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <ScrollView
        contentContainerStyle={[
          styles.sheetContent,
          {paddingBottom: bottomInset + 24},
        ]}
        // 접힌 시트는 목록 아래쪽이 화면 밖에 있어 스크린 리더가 위의 몇 개에만 닿습니다.
        // 스크린 리더가 켜져 있으면 목록 높이를 보이는 영역에 맞추고 스크롤을 켜, 다음 장소로 넘길 때 자동으로 스크롤되게 합니다.
        scrollEnabled={isSheetExpanded || screenReaderEnabled}
        showsVerticalScrollIndicator={false}
        style={
          screenReaderEnabled && !isSheetExpanded
            ? {maxHeight: Math.max(0, windowHeight - collapsedTop - sheetHeaderHeight)}
            : undefined
        }>
        {placesState.status === 'loading' ? (
          <Text
            variant="body2"
            color={colors.text.tertiary}
            style={styles.stateText}>장소를 불러오고 있어요.</Text>
        ) : placesState.status === 'error' ? (
          <Text
            variant="body2"
            color={colors.text.tertiary}
            style={styles.stateText}>장소를 불러오지 못했어요.</Text>
        ) : placesState.places.length === 0 ? (
          <Text
            variant="body2"
            color={colors.text.tertiary}
            style={styles.stateText}>
            {reel.processing_status === 'COMPLETED'
              ? '찾은 장소가 없어요.'
              : reel.processing_status === 'FAILED'
                ? '장소를 찾지 못했어요.'
                : '장소를 찾고 있어요.'}
          </Text>
        ) : (
          placesState.places.map(item => {
            const place = item.place;
            if (!place) {
              return null;
            }
            return (
              <PlaceListRow
                key={item.id}
                accessibilityLabel={`${place.name} 장소 상세 보기`}
                accessibilityRole="button"
                address={place.road_address ?? place.address ?? ''}
                category={place.category}
                disabled={!onOpenPlace}
                image={place.thumbnail_url ? {uri: place.thumbnail_url} : undefined}
                name={place.name}
                onPress={() => {
                  const detailPlace = historyReelPlaceToPlace(item);
                  if (detailPlace) {
                    onOpenPlace?.(detailPlace);
                  }
                }}
                trailing={
                  reel.processing_status === 'COMPLETED' && !isGuest ? (
                    <Pressable
                      accessibilityLabel={`${place.name} ${item.savedPlaceId ? '북마크 해제' : '북마크하기'}`}
                      accessibilityRole="button"
                      disabled={savingPlaceIds.has(place.id)}
                      onPress={() => {
                        trackButton(
                          item.savedPlaceId ? 'unbookmark_place' : 'bookmark_place',
                        );
                        toggleSavedPlace(item);
                      }}
                      style={styles.savePlaceButton}>
                      <MaterialIcons
                        color={item.savedPlaceId ? colors.primary[600] : colors.text.tertiary}
                        name={item.savedPlaceId ? 'bookmark' : 'bookmark-border'}
                        size={25}
                      />
                    </Pressable>
                  ) : null
                }
              />
            );
          })
        )}
        <ReelReportSection
          onReported={onReported}
          reel={reel}
          trackButton={trackButton}
          trackModal={trackModal}
          visible={
            placesState.status === 'ready' &&
            reel.processing_status === 'COMPLETED' &&
            !isGuest
          }
        />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  sheetDragArea: {
    paddingTop: 10,
    paddingHorizontal: 20,
    paddingBottom: 6,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 12,
    backgroundColor: colors.border.default,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sheetContent: {
    paddingHorizontal: 20,
  },
  stateText: {
    paddingVertical: 24,
    textAlign: 'center',
  },
  savePlaceButton: {
    width: 36,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
