import { useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';

import { useScreenAnalytics } from '../../analytics/uiEvents';

type UseNestedBackOptions = {
  /** 화면 안에서 닫을 것이 있는지입니다. */
  canGoBack: boolean;
  /** Android 뒤로가기 버튼을 눌렀을 때 화면 안에서 연 것을 닫습니다. */
  onBack: () => void;
  /** `canGoBack`이 바뀌거나 화면이 사라질 때 App에 알립니다. */
  onNestedBackStateChange?: (canGoBack: boolean) => void;
};

/** 화면 안에서 닫을 것이 있으면, Android 뒤로가기 버튼이 탭을 옮기는 대신 그것을 먼저 닫게 합니다. */
export function useNestedBack({
  canGoBack,
  onBack,
  onNestedBackStateChange,
}: UseNestedBackOptions) {
  const analytics = useScreenAnalytics('saved');
  // 뒤로가기를 누른 때의 onBack을 부릅니다. effect가 onBack에 의존하지 않아, 렌더마다 새로 만들어도 다시 실행되지 않습니다.
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    onNestedBackStateChange?.(canGoBack);
    return () => onNestedBackStateChange?.(false);
  }, [canGoBack, onNestedBackStateChange]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !canGoBack) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      analytics.gesture('hardware_back', { handled: true });
      onBackRef.current();
      return true;
    });
    return () => subscription.remove();
  }, [analytics, canGoBack]);
}
