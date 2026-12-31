import { useRef, useState } from 'react';

import { ONBOARDING_MAP_CENTER } from '../../../entities/onboarding/data';
import type { Place } from '../../../entities/place/types';
import type { MapCamera, MapVisibleBounds } from '../components/MapView';

const DEFAULT_MAP_CENTER = { latitude: 37.5448, longitude: 127.0557 };
const DEFAULT_ZOOM_LEVEL = 14;
const PLACE_ZOOM_LEVEL = 16;

type PlaceCamera = { placeId: string; camera: MapCamera };

type UseMapCameraOptions = {
  isGuest: boolean;
  /** 열린 장소 상세의 장소입니다. 없으면 상세가 아닙니다. */
  selectedPlaceId: string | null;
  /** 상세가 아닐 때 지도에 줄 하단 여백입니다(지금 높이에서 시트가 가리는 높이). */
  sheetBottomInset: number;
  /** 목록에서 장소를 열 때 그 장소에 줄 하단 여백입니다. */
  listPlaceBottomInset: number;
};

/**
 * 지도 카메라를 다룹니다. 지도를 장소로 옮겨 달라고 요청하고, 장소 상세가 열린 동안 지도 하단 여백을 붙잡아 두고,
 * 지도가 알려 준 카메라 · 보이는 범위를 기억합니다.
 * 어떤 장소를 보여 줄지(목록 · 핀 · 맞출 점), 시트 높이, 숨은 탭의 소식 무시하기는 화면이 정합니다.
 * 검색 · 폴더 · 카테고리 · 목록 · 핀 · 지도가 같이 쓰므로 MapScreen에서 부릅니다.
 */
export function useMapCamera({
  isGuest,
  selectedPlaceId,
  sheetBottomInset,
  listPlaceBottomInset,
}: UseMapCameraOptions) {
  const [mapCenter, setMapCenter] = useState(
    isGuest ? ONBOARDING_MAP_CENTER : DEFAULT_MAP_CENTER,
  );
  const [mapZoomLevel, setMapZoomLevel] = useState(DEFAULT_ZOOM_LEVEL);
  // 같은 좌표로 다시 옮길 때도 지도가 움직이도록, 좌표와 별개로 이동 요청을 보낸다.
  const [cameraMoveRequestId, setCameraMoveRequestId] = useState(0);
  const [cameraFitRequestId, setCameraFitRequestId] = useState(0);
  // 지도에 지금 보이는 범위입니다. 지도가 알려 주고 시트 목록이 그 안의 장소만 보여 줍니다.
  const [visibleBounds, setVisibleBounds] = useState<MapVisibleBounds | null>(
    null,
  );

  // 지도가 마지막으로 알려 준 카메라입니다. 목록 · 핀이 아닌 길로 연 상세가 이 여백을 씁니다.
  const lastMapCameraRef = useRef<MapCamera>({
    ...mapCenter,
    zoomLevel: mapZoomLevel,
    bottomInset: 0,
  });
  // 상세가 열린 동안 쓰는 카메라입니다. 상세를 여는 순간 정하고 닫을 때 지웁니다.
  const detailCameraRef = useRef<MapCamera | null>(null);
  // 목록에서 연 상세는 열리기 전 카메라 대신 이 카메라의 하단 여백을 씁니다.
  const listPlaceCameraRef = useRef<PlaceCamera | null>(null);
  // 핀을 눌러 연 상세는 핀을 누를 때의 카메라 하단 여백을 씁니다.
  const markerCameraRef = useRef<PlaceCamera | null>(null);

  if (selectedPlaceId === null) {
    detailCameraRef.current = null;
    markerCameraRef.current = null;
  } else if (!detailCameraRef.current) {
    // 상세 시트가 열리는 동안 지도 여백이 바뀌지 않게 둡니다.
    const placeCamera =
      listPlaceCameraRef.current?.placeId === selectedPlaceId
        ? listPlaceCameraRef.current.camera
        : markerCameraRef.current?.placeId === selectedPlaceId
        ? markerCameraRef.current.camera
        : null;
    detailCameraRef.current = { ...(placeCamera ?? lastMapCameraRef.current) };
  }
  const cameraBottomInset = detailCameraRef.current
    ? detailCameraRef.current.bottomInset
    : sheetBottomInset;

  /**
   * 장소들이 보이게 지도를 옮깁니다. 한 곳이면 그 장소로 줌 16 이동, 두 곳 이상이면 맞추기를 요청합니다.
   * 맞추기는 신호만 보냅니다. 맞출 점은 화면이 지도에 넘기는 cameraFitPointsJson이고,
   * 지금 부르는 곳(검색 결과 · 폴더 열기 · 카테고리)은 모두 그 점과 같은 장소를 넘깁니다.
   */
  const focusOnPlaces = (places: Place[]) => {
    if (places.length >= 2) {
      setCameraFitRequestId(requestId => requestId + 1);
    } else if (
      places[0]?.latitude !== undefined &&
      places[0]?.longitude !== undefined
    ) {
      setMapCenter({
        latitude: places[0].latitude,
        longitude: places[0].longitude,
      });
      setMapZoomLevel(PLACE_ZOOM_LEVEL);
      setCameraMoveRequestId(requestId => requestId + 1);
    }
  };

  // 핀과 달리 목록은 지도를 움직이지 않으므로, 상세가 열릴 중간 높이 위로 장소를 옮겨 보여 줍니다.
  const focusOnListPlace = (place: Place) => {
    if (place.latitude === undefined || place.longitude === undefined) return;
    listPlaceCameraRef.current = {
      placeId: place.id,
      camera: {
        latitude: place.latitude,
        longitude: place.longitude,
        zoomLevel: PLACE_ZOOM_LEVEL,
        bottomInset: listPlaceBottomInset,
      },
    };
    focusOnPlaces([place]);
  };

  /** 핀을 눌러 상세를 열기 전에 부릅니다. 그 상세는 핀을 누를 때의 여백을 씁니다. */
  const rememberMarkerCamera = (placeId: string, camera: MapCamera) => {
    listPlaceCameraRef.current = null;
    markerCameraRef.current = { placeId, camera };
  };

  /** 지도가 카메라를 알릴 때 부릅니다. 제스처 중(범위 없음)에는 범위만 지우고 카메라는 기억하지 않습니다. */
  const handleCameraChange = (
    camera: Omit<MapCamera, 'bottomInset'>,
    bounds: MapVisibleBounds | null,
  ) => {
    if (!bounds) {
      setVisibleBounds(null);
      return;
    }
    lastMapCameraRef.current = { ...camera, bottomInset: cameraBottomInset };
    setVisibleBounds(bounds);
  };

  return {
    mapCenter,
    mapZoomLevel,
    cameraMoveRequestId,
    cameraFitRequestId,
    cameraBottomInset,
    visibleBounds,
    focusOnPlaces,
    focusOnListPlace,
    rememberMarkerCamera,
    handleCameraChange,
  };
}
