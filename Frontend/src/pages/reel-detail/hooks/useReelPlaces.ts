import {useCallback, useEffect, useState} from 'react';
import {usePostHog} from 'posthog-react-native';

import {trackActionFinished} from '../../../analytics/uiEvents';
import {getHistoryReelDetail} from '../../../entities/content/history-api';
import {saveMediaPlace} from '../../../entities/content/saved-media-api';
import type {HistoryReel, HistoryReelPlace} from '../../../entities/content/types';
import {deleteSavedPlacesInStore} from '../../../entities/info/savedLibraryStore';
import {announce} from '../../../lib/accessibility';
import {showAlert} from '../../../lib/app-alert';
import {
  PLACE_SAVED_MESSAGE,
  PLACE_UNSAVED_MESSAGE,
  subscribeSavedPlaceChanged,
} from '../../../lib/saved-place-events';

type PlacesState =
  | {status: 'loading'}
  | {status: 'error'}
  | {status: 'ready'; places: HistoryReelPlace[]};

type UseReelPlacesOptions = {
  reel: HistoryReel;
  /** 북마크 결과를 화면 아래 토스트로 띄웁니다. */
  onNotice: (message: string) => void;
};

function withSavedPlaceId(
  state: PlacesState,
  placeId: string,
  savedPlaceId: string | null,
): PlacesState {
  if (state.status !== 'ready') {
    return state;
  }
  return {
    ...state,
    places: state.places.map(item =>
      item.place?.id === placeId ? {...item, savedPlaceId} : item,
    ),
  };
}

/** 게시물에서 찾은 장소를 불러오고, 장소마다 북마크를 저장하거나 해제합니다. */
export function useReelPlaces({reel, onNotice}: UseReelPlacesOptions) {
  const posthog = usePostHog();
  const [placesState, setPlacesState] = useState<PlacesState>({
    status: 'loading',
  });
  const [savingPlaceIds, setSavingPlaceIds] = useState<Set<string>>(new Set());

  // 이 화면 위에 연 장소 상세에서 북마크를 바꾸면 돌아왔을 때 아이콘이 맞도록 반영합니다.
  useEffect(
    () =>
      subscribeSavedPlaceChanged(({placeId, savedPlaceId}) => {
        setPlacesState(current => withSavedPlaceId(current, placeId, savedPlaceId));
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
        await deleteSavedPlacesInStore([item.savedPlaceId]);
        savedPlaceId = null;
      } else {
        savedPlaceId = await saveMediaPlace(reel.id, placeId);
      }
      trackActionFinished(posthog, actionName, 'success');
      setPlacesState(current => withSavedPlaceId(current, placeId, savedPlaceId));
      const message = savedPlaceId ? PLACE_SAVED_MESSAGE : PLACE_UNSAVED_MESSAGE;
      onNotice(message);
      // 화면 아래 토스트는 스크린 리더가 읽지 않으므로 결과를 따로 안내합니다.
      announce(message);
    } catch (error) {
      trackActionFinished(posthog, actionName, 'failure', {
        failure_type: (error as {errorCode?: string}).errorCode ?? 'unknown',
      });
      showAlert(
        item.savedPlaceId ? '북마크를 해제하지 못했어요.' : '장소를 저장하지 못했어요.',
        (error as {message?: string}).message,
      );
    } finally {
      setSavingPlaceIds(current => {
        const next = new Set(current);
        next.delete(placeId);
        return next;
      });
    }
  }, [onNotice, posthog, reel.id, savingPlaceIds]);

  return {placesState, savingPlaceIds, toggleSavedPlace};
}
