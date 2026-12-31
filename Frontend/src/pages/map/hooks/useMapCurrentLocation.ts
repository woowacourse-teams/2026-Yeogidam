import { useEffect, useRef, useState } from 'react';

import type { useScreenAnalytics } from '../../../analytics/uiEvents';
import {
  checkLocationPermission,
  ensureLocationPermission,
  subscribeLocationPermission,
} from '../../../lib/location-permission';

type UseMapCurrentLocationOptions = {
  isGuest: boolean;
  /** 지도 화면의 분석 객체입니다. 내 위치 버튼과 위치 설정 안내 이벤트를 보냅니다. */
  analytics: ReturnType<typeof useScreenAnalytics>;
  /** 권한을 확인하지 못했을 때 안내 문구를 띄웁니다. 문구 상태는 화면이 갖습니다. */
  onError: (message: string) => void;
};

/**
 * 지도의 내 위치를 다룹니다. 위치 권한을 구독해 내 위치 점을 켜고,
 * 회원이 처음 권한을 가지면 한 번만, 내 위치 버튼을 누르면 그때마다 내 위치로 옮기라고 요청합니다.
 * 지도와 내 위치 버튼이 같이 쓰므로 MapScreen에서 부릅니다.
 */
export function useMapCurrentLocation({
  isGuest,
  analytics,
  onError,
}: UseMapCurrentLocationOptions) {
  const [locationGranted, setLocationGranted] = useState(false);
  // 오를 때마다 지도가 내 위치로 옮겨 갑니다.
  const [currentLocationRequestId, setCurrentLocationRequestId] = useState(0);
  const didRequestInitialCurrentLocation = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribeLocationPermission(setLocationGranted);
    checkLocationPermission().catch(error =>
      console.warn('위치 권한 확인 실패', error),
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (
      isGuest ||
      !locationGranted ||
      didRequestInitialCurrentLocation.current
    ) {
      return;
    }
    didRequestInitialCurrentLocation.current = true;
    setCurrentLocationRequestId(requestId => requestId + 1);
  }, [isGuest, locationGranted]);

  const requestCurrentLocation = async () => {
    try {
      const granted = await ensureLocationPermission(false, event => {
        if (event === 'shown') analytics.modal('location_settings');
        else analytics.button(`location_settings_${event}`);
      });
      analytics.button('current_location', { permission_granted: granted });
      if (granted) setCurrentLocationRequestId(requestId => requestId + 1);
    } catch {
      analytics.button('current_location', { permission_granted: false });
      onError('위치 권한을 확인하지 못했어요. 다시 시도해 주세요.');
    }
  };

  return { locationGranted, currentLocationRequestId, requestCurrentLocation };
}
