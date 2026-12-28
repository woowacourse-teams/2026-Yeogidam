import {useCallback, useEffect, useRef, useState} from 'react';
import {Animated, type Text as RNText} from 'react-native';

import type {useScreenAnalytics} from '../../analytics/uiEvents';
import {announce, focusAccessibility} from '../../lib/accessibility';

const CAPTION_TRANSITION_DURATION_MS = 200;
// 캡션을 펼친 뒤 애니메이션이 끝나고 펼친 캡션으로 스크린 리더 포커스를 옮길 때까지의 시간입니다.
const CAPTION_OPEN_FOCUS_DELAY_MS = CAPTION_TRANSITION_DURATION_MS + 50;
// '캡션 접힘' 안내를 다 읽은 뒤 접힌 캡션으로 포커스를 옮깁니다. 포커스를 먼저 옮기면 안내가 끊겨요.
const CAPTION_CLOSE_FOCUS_DELAY_MS = 900;

type UseReelCaptionOptions = {
  analytics: ReturnType<typeof useScreenAnalytics>;
};

/** 캡션을 펼치고 접습니다. 펼침 애니메이션을 돌리고 스크린 리더 포커스를 옮깁니다. */
export function useReelCaption({analytics}: UseReelCaptionOptions) {
  const [isCaptionOpen, setIsCaptionOpen] = useState(false);
  const collapsedCaptionRef = useRef<RNText>(null);
  const fullCaptionRef = useRef<RNText>(null);
  // 캡션 펼침 진행도(접힘 0 ↔ 펼침 1)
  const captionProgress = useRef(new Animated.Value(0)).current;
  // 펼친 캡션의 스크롤 위치. 맨 위일 때만 아래로 끌어 닫습니다.
  const captionScrollYRef = useRef(0);

  useEffect(() => {
    // 시트 위치(sheetTop)와 함께 접힌 캡션의 투명도를 계산하므로 같은 JS 드라이버를 씁니다.
    Animated.timing(captionProgress, {
      toValue: isCaptionOpen ? 1 : 0,
      duration: CAPTION_TRANSITION_DURATION_MS,
      useNativeDriver: false,
    }).start();
  }, [captionProgress, isCaptionOpen]);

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

  // 시트를 펼쳐서 캡션이 닫힐 때 씁니다. 사용자가 캡션을 접은 것이 아니므로 분석도 안내도 남기지 않습니다.
  const closeCaptionSilently = useCallback(() => setIsCaptionOpen(false), []);

  return {
    isCaptionOpen,
    captionProgress,
    collapsedCaptionRef,
    fullCaptionRef,
    captionScrollYRef,
    toggleCaption,
    closeCaptionSilently,
  };
}
