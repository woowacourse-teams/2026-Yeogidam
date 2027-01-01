import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Animated, PanResponder} from 'react-native';

import type {useScreenAnalytics} from '../../../analytics/uiEvents';
import {shouldCaptureSheetDrag} from '../reelDetailLayout';

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

type UseReelSheetOptions = {
  /** 접힌 시트의 윗선 y 위치 */
  collapsedTop: number;
  /** 펼친 시트의 윗선 y 위치 */
  expandedTop: number;
  analytics: ReturnType<typeof useScreenAnalytics>;
  /** 캡션이 펼쳐져 있으면 시트에서 시작한 끌기만 받습니다. */
  isCaptionOpen: boolean;
  /** 시트를 펼칠 때 부릅니다. */
  onExpand: () => void;
};

/** 시트를 펼치고 접습니다. 화면 전체에서 세로 끌기를 받습니다. */
export function useReelSheet({
  collapsedTop,
  expandedTop,
  analytics,
  isCaptionOpen,
  onExpand,
}: UseReelSheetOptions) {
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);

  // 시트 위쪽 y 위치(접힘 collapsedTop ↔ 끌어올림 expandedTop)
  const sheetTop = useRef(new Animated.Value(collapsedTop)).current;
  const layoutRef = useRef({collapsedTop, expandedTop});
  layoutRef.current = {collapsedTop, expandedTop};
  const dragStartTopRef = useRef(collapsedTop);

  const snapSheet = useCallback(
    (expanded: boolean) => {
      const target = expanded ? expandedTop : collapsedTop;
      setIsSheetExpanded(expanded);
      if (expanded) {
        onExpand();
      }
      Animated.spring(sheetTop, {
        toValue: target,
        bounciness: 0,
        speed: 18,
        useNativeDriver: false,
      }).start();
    },
    [collapsedTop, expandedTop, onExpand, sheetTop],
  );
  const snapSheetRef = useRef(snapSheet);
  snapSheetRef.current = snapSheet;
  const isSheetExpandedRef = useRef(isSheetExpanded);
  isSheetExpandedRef.current = isSheetExpanded;

  // 끌기 응답자는 한 번만 만들므로 최신 analytics를 ref로 읽습니다.
  const analyticsRef = useRef(analytics);
  analyticsRef.current = analytics;
  const isCaptionOpenRef = useRef(isCaptionOpen);
  isCaptionOpenRef.current = isCaptionOpen;
  const sheetTopRef = useRef(collapsedTop);
  useEffect(() => {
    const id = sheetTop.addListener(({value}) => {
      sheetTopRef.current = value;
    });
    return () => sheetTop.removeListener(id);
  }, [sheetTop]);

  // 화면 전체에서 세로 끌기를 받아 시트를 움직입니다(탭은 자식 버튼이 그대로 받습니다).
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          shouldCaptureSheetDrag({
            dx: gesture.dx,
            dy: gesture.dy,
            // y0은 제스처를 넘겨받은 뒤에야 채워져 이 시점엔 항상 0이므로, 현재 위치에서 이동 거리를 빼 시작 위치를 구합니다.
            startY: gesture.moveY - gesture.dy,
            sheetTop: sheetTopRef.current,
            isExpanded: isSheetExpandedRef.current,
            isCaptionOpen: isCaptionOpenRef.current,
          }),
        onPanResponderGrant: () => {
          sheetTop.stopAnimation(value => {
            dragStartTopRef.current = value;
          });
        },
        onPanResponderMove: (_, gesture) => {
          const {collapsedTop: low, expandedTop: high} = layoutRef.current;
          sheetTop.setValue(clamp(dragStartTopRef.current + gesture.dy, high, low));
        },
        onPanResponderRelease: (_, gesture) => {
          const {collapsedTop: low, expandedTop: high} = layoutRef.current;
          const current = clamp(dragStartTopRef.current + gesture.dy, high, low);
          const shouldExpand =
            gesture.vy < -0.3 ||
            (Math.abs(gesture.vy) <= 0.3 && current < (low + high) / 2);
          analyticsRef.current.gesture('sheet_drag', {
            direction: gesture.dy < 0 ? 'up' : 'down',
            result: shouldExpand ? 'expanded' : 'collapsed',
          });
          snapSheetRef.current(shouldExpand);
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [sheetTop],
  );

  return {isSheetExpanded, sheetTop, snapSheet, panHandlers: panResponder.panHandlers};
}
