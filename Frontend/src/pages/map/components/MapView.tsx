import React from 'react';
import { StyleSheet, View } from 'react-native';

import GoogleMapNativeComponent from '../../../../spec/GoogleMapNativeComponent';
import { resolvePlaceCategoryCode } from '../../../entities/place/category';
import type { Place } from '../../../entities/place/types';
import { GOOGLE_MAP_ZOOM_STYLES_JSON } from '../googleMapStyles';
import subwayStations from '../subwayStations.json';
import { COLLAPSED_LIST_SHEET_VISIBLE_HEIGHT } from '../mapSheetLayout';

// 국가철도공단 도시광역철도 역사정보(2026-06-30 기준)를 변환한 역 목록으로, Google 지도에 직접 그립니다.
const SUBWAY_STATIONS_JSON = JSON.stringify(subwayStations);
// 카카오 지도처럼 역 동그라미·역 이름·장소 이름(네이티브)이 모두 줌 13부터 나오게 맞춥니다.
const SUBWAY_STATION_MIN_ZOOM = 13;
const SUBWAY_STATION_NAME_MIN_ZOOM = 13;

export type MapCamera = {
  latitude: number;
  longitude: number;
  zoomLevel: number;
  bottomInset: number;
};

export type MapVisibleBounds = {
  southLatitude: number;
  northLatitude: number;
  westLongitude: number;
  eastLongitude: number;
};

type MapViewPlace = Pick<
  Place,
  'id' | 'name' | 'latitude' | 'longitude' | 'category' | 'categoryCode'
>;

type MapViewProps = {
  // 지도 탭이 보이는지입니다. 탭은 숨은 채 붙어 있으므로, 숨은 동안 지도가 보낸 소식(오류 · 끌기 · 카메라)은 알리지 않습니다.
  // 숨은 지도는 누를 수 없어 핀 누르기는 거르지 않습니다.
  enabled: boolean;
  // 하단 탭 높이만큼 지도 아래를 띄웁니다.
  bottom: number;
  latitude: number;
  longitude: number;
  zoomLevel: number;
  cameraMoveRequestId: number;
  cameraFitPointsJson: string;
  cameraFitRequestId: number;
  // 시트에 가려지는 높이입니다. 지도는 이만큼 위를 화면 가운데로 봅니다.
  cameraBottomInset: number;
  places: MapViewPlace[];
  selectedPlaceId: string | undefined;
  pinColorByPlaceId: Map<string, string>;
  showsCurrentLocation: boolean;
  currentLocationRequestId: number;
  onMapError: (message: string) => void;
  onPressMarker: (placeId: string, camera: MapCamera) => void;
  onPanStart: () => void;
  // 제스처 중이라 범위를 아직 모르면 bounds는 null입니다.
  onCameraChange: (
    camera: Omit<MapCamera, 'bottomInset'>,
    bounds: MapVisibleBounds | null,
  ) => void;
};

// 네이티브 Google 지도입니다. 받은 장소를 핀으로 그리고, 지도에서 일어난 일을 콜백으로 알립니다.
export function MapView({
  enabled,
  bottom,
  latitude,
  longitude,
  zoomLevel,
  cameraMoveRequestId,
  cameraFitPointsJson,
  cameraFitRequestId,
  cameraBottomInset,
  places,
  selectedPlaceId,
  pinColorByPlaceId,
  showsCurrentLocation,
  currentLocationRequestId,
  onMapError,
  onPressMarker,
  onPanStart,
  onCameraChange,
}: MapViewProps) {
  const savedPlacesJson = JSON.stringify(
    places.map(
      ({
        id,
        name,
        latitude: lat,
        longitude: lng,
        category,
        categoryCode,
      }) => ({
        id,
        name,
        selected: id === selectedPlaceId,
        latitude: lat,
        longitude: lng,
        color: pinColorByPlaceId.get(id),
        // 핀 안에 넣을 카테고리 아이콘을 네이티브가 범주 코드로 고릅니다.
        category: resolvePlaceCategoryCode({ category, categoryCode }),
      }),
    ),
  );
  return (
    <View
      // 지도 위 마커와 이동은 스크린 리더로 쓸 수 없어 숨기고, 같은 장소를 아래 목록으로 찾게 합니다.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.mapViewport, { bottom }]}
    >
      <GoogleMapNativeComponent
        style={styles.map}
        latitude={latitude}
        longitude={longitude}
        zoomLevel={zoomLevel}
        cameraMoveRequestId={cameraMoveRequestId}
        cameraFitPointsJson={cameraFitPointsJson}
        cameraFitRequestId={cameraFitRequestId}
        cameraBottomInset={cameraBottomInset}
        // Google 로고는 시트를 내린 높이 위에 고정해, 시트를 움직여도 지도가 다시 맞춰지지 않게 합니다.
        logoBottomInset={COLLAPSED_LIST_SHEET_VISIBLE_HEIGHT}
        savedPlacesJson={savedPlacesJson}
        zoomMapStylesJson={GOOGLE_MAP_ZOOM_STYLES_JSON}
        subwayStationsJson={SUBWAY_STATIONS_JSON}
        subwayStationMinZoom={SUBWAY_STATION_MIN_ZOOM}
        subwayStationNameMinZoom={SUBWAY_STATION_NAME_MIN_ZOOM}
        showsCurrentLocation={showsCurrentLocation}
        currentLocationRequestId={currentLocationRequestId}
        onMapReady={event => {
          console.log('지도 준비:', event.nativeEvent.ready);
        }}
        onMapError={event => {
          if (!enabled) return;
          onMapError(event.nativeEvent.message);
        }}
        onMarkerPressed={event => {
          onPressMarker(event.nativeEvent.id, {
            latitude: event.nativeEvent.latitude,
            longitude: event.nativeEvent.longitude,
            zoomLevel: event.nativeEvent.zoomLevel,
            bottomInset: event.nativeEvent.cameraBottomInset,
          });
        }}
        onMapPanStarted={() => {
          if (!enabled) return;
          onPanStart();
        }}
        onCameraChanged={event => {
          if (!enabled) return;
          const {
            latitude: lat,
            longitude: lng,
            zoomLevel: zoom,
            southLatitude,
            northLatitude,
            westLongitude,
            eastLongitude,
          } = event.nativeEvent;
          const camera = { latitude: lat, longitude: lng, zoomLevel: zoom };

          // Native sends an inverted range while a camera gesture is
          // active. Report no area yet; the final, valid range arrives once
          // the gesture stops.
          if (southLatitude > northLatitude || westLongitude > eastLongitude) {
            onCameraChange(camera, null);
            return;
          }
          onCameraChange(camera, {
            southLatitude,
            northLatitude,
            westLongitude,
            eastLongitude,
          });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  mapViewport: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  map: {
    flex: 1,
  },
});
