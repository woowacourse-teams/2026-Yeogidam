import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Animated, PanResponder, type Text as RNText} from 'react-native';

import type {useScreenAnalytics} from '../../analytics/uiEvents';
import {announce, focusAccessibility} from '../../lib/accessibility';
import {
  CAPTION_DISMISS_DISTANCE,
  CAPTION_DISMISS_VELOCITY,
  shouldCaptureSheetDrag,
} from './reelDetailLayout';

const CAPTION_TRANSITION_DURATION_MS = 200;
// 캡션을 펼친 뒤 애니메이션이 끝나고 펼친 캡션으로 스크린 리더 포커스를 옮길 때까지의 시간입니다.
const CAPTION_OPEN_FOCUS_DELAY_MS = CAPTION_TRANSITION_DURATION_MS + 50;
// '캡션 접힘' 안내를 다 읽은 뒤 접힌 캡션으로 포커스를 옮깁니다. 포커스를 먼저 옮기면 안내가 끊겨요.
const CAPTION_CLOSE_FOCUS_DELAY_MS = 900;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

type UseReelSheetGestureOptions = {
  /** 접힌 시트의 윗선 y 위치 */
  collapsedTop: number;
  /** 펼친 시트의 윗선 y 위치 */
  expandedTop: number;
  analytics: ReturnType<typeof useScreenAnalytics>;
};

/** 화면 끌기로 시트를 펼치고 접고, 캡션을 펼치고 닫습니다. 둘은 같은 끌기를 나눠 받아 함께 둡니다. */
export function useReelSheetGesture({
  collapsedTop,
  expandedTop,
  analytics,
}: UseReelSheetGestureOptions) {
  const [isCaptionOpen, setIsCaptionOpen] = useState(false);
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);
  const collapsedCaptionRef = useRef<RNText>(null);
  const fullCaptionRef = useRef<RNText>(null);

  // 시트 위쪽 y 위치(접힘 collapsedTop ↔ 끌어올림 expandedTop)
  const sheetTop = useRef(new Animated.Value(collapsedTop)).current;
  const layoutRef = useRef({collapsedTop, expandedTop});
  layoutRef.current = {collapsedTop, expandedTop};
  const dragStartTopRef = useRef(collapsedTop);
  // 캡션 펼침 진행도(접힘 0 ↔ 펼침 1)
  const captionProgress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // sheetTop과 함께 접힌 캡션의 투명도를 계산하므로 같은 JS 드라이버를 씁니다.
    Animated.timing(captionProgress, {
      toValue: isCaptionOpen ? 1 : 0,
      duration: CAPTION_TRANSITION_DURATION_MS,
      useNativeDriver: false,
    }).start();
  }, [captionProgress, isCaptionOpen]);

  const snapSheet = useCallback(
    (expanded: boolean) => {
      const target = expanded ? expandedTop : collapsedTop;
      setIsSheetExpanded(expanded);
      if (expanded) {
        setIsCaptionOpen(false);
      }
      Animated.spring(sheetTop, {
        toValue: target,
        bounciness: 0,
        speed: 18,
        useNativeDriver: false,
      }).start();
    },
    [collapsedTop, expandedTop, sheetTop],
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
  // 펼친 캡션의 스크롤 위치. 맨 위일 때만 아래로 끌어 닫습니다.
  const captionScrollYRef = useRef(0);
  // 이번 끌기가 캡션 닫기 제스처인지(시트 제스처와 구분).
  const isCaptionDismissDragRef = useRef(false);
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
        onMoveShouldSetPanResponderCapture: (_, gesture) => {
          const captured = shouldCaptureSheetDrag({
            dx: gesture.dx,
            dy: gesture.dy,
            // y0은 제스처를 넘겨받은 뒤에야 채워져 이 시점엔 항상 0이므로, 현재 위치에서 이동 거리를 빼 시작 위치를 구합니다.
            startY: gesture.moveY - gesture.dy,
            sheetTop: sheetTopRef.current,
            isExpanded: isSheetExpandedRef.current,
            isCaptionOpen: isCaptionOpenRef.current,
            captionScrollY: captionScrollYRef.current,
          });
          isCaptionDismissDragRef.current =
            captured && isCaptionOpenRef.current && !isSheetExpandedRef.current && gesture.dy > 0;
          return captured;
        },
        onPanResponderGrant: () => {
          if (isCaptionDismissDragRef.current) {
            return;
          }
          sheetTop.stopAnimation(value => {
            dragStartTopRef.current = value;
          });
        },
        onPanResponderMove: (_, gesture) => {
          if (isCaptionDismissDragRef.current) {
            return;
          }
          const {collapsedTop: low, expandedTop: high} = layoutRef.current;
          sheetTop.setValue(clamp(dragStartTopRef.current + gesture.dy, high, low));
        },
        onPanResponderRelease: (_, gesture) => {
          if (isCaptionDismissDragRef.current) {
            isCaptionDismissDragRef.current = false;
            if (
              gesture.dy > CAPTION_DISMISS_DISTANCE ||
              gesture.vy > CAPTION_DISMISS_VELOCITY
            ) {
              toggleCaptionRef.current(false);
            }
            return;
          }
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

  const toggleCaption = useCallback(
    (open: boolean) => {
      analytics.button(open ? 'caption_open' : 'caption_close');
      captionScrollYRef.current = 0;
      setIsCaptionOpen(open);
      if (open) {
        // 펼친 캡션 본문부터 바로 읽도록 포커스를 옮깁니다.
        focusAccessibility(fullCaptionRef, CAPTION_OPEN_FOCUS_DELAY_MS);
      } else {
        announce('캡션 접힘');
        focusAccessibility(collapsedCaptionRef, CAPTION_CLOSE_FOCUS_DELAY_MS);
      }
    },
    [analytics],
  );
  const toggleCaptionRef = useRef(toggleCaption);
  toggleCaptionRef.current = toggleCaption;

  return {
    isCaptionOpen,
    isSheetExpanded,
    sheetTop,
    captionProgress,
    collapsedCaptionRef,
    fullCaptionRef,
    captionScrollYRef,
    toggleCaption,
    snapSheet,
    panHandlers: panResponder.panHandlers,
  };
}
