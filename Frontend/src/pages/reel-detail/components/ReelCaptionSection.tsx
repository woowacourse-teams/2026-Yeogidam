import React, {useEffect, useRef} from 'react';
import {Animated, type Text as RNText} from 'react-native';

import {useScreenAnalytics} from '../../../analytics/uiEvents';
import type {HistoryReel} from '../../../entities/content/types';
import {announce, focusAccessibility} from '../../../lib/accessibility';
import {ReelCaptionOverlay} from './ReelCaptionOverlay';
import {ReelCollapsedCaption} from './ReelCollapsedCaption';

const CAPTION_TRANSITION_DURATION_MS = 200;
// 캡션을 펼친 뒤 애니메이션이 끝나고 펼친 캡션으로 스크린 리더 포커스를 옮길 때까지의 시간입니다.
const CAPTION_OPEN_FOCUS_DELAY_MS = CAPTION_TRANSITION_DURATION_MS + 50;
// '캡션 접힘' 안내를 다 읽은 뒤 접힌 캡션으로 포커스를 옮깁니다. 포커스를 먼저 옮기면 안내가 끊겨요.
const CAPTION_CLOSE_FOCUS_DELAY_MS = 900;

type ReelCaptionSectionProps = {
  reel: HistoryReel;
  /** 캡션을 펼쳤는지. 시트 끌기도 같이 써서 Screen이 들고 있습니다. */
  isOpen: boolean;
  /** 사용자가 캡션을 펼치거나 접을 때 부릅니다. */
  onOpenChange: (open: boolean) => void;
  isSheetExpanded: boolean;
  /** 시트 윗선의 y 위치. 접힌 캡션이 시트를 따라 움직이고, 시트를 끌어올릴수록 사라집니다. */
  sheetTop: Animated.Value;
};

/** 게시물의 캡션 영역입니다. 시트 바로 위에 두 줄로 접어 두고, 누르면 이미지 위에 전체를 펼칩니다. */
export function ReelCaptionSection({
  reel,
  isOpen,
  onOpenChange,
  isSheetExpanded,
  sheetTop,
}: ReelCaptionSectionProps) {
  const analytics = useScreenAnalytics('reel_detail');
  // 🤝 캡션 펼침 진행도(접힘 0 ↔ 펼침 1). 펼친 캡션의 막 투명도와 접힌 캡션을 숨기는 투명도가 함께 씁니다.
  const captionProgress = useRef(new Animated.Value(0)).current;
  // 캡션을 펼치고 접을 때 스크린 리더 포커스를 옮길 곳. 두 캡션이 각자의 글자에 붙입니다.
  const collapsedCaptionRef = useRef<RNText>(null);
  const fullCaptionRef = useRef<RNText>(null);

  useEffect(() => {
    // 시트 위치(sheetTop)와 함께 접힌 캡션의 투명도를 계산하므로 같은 JS 드라이버를 씁니다.
    Animated.timing(captionProgress, {
      toValue: isOpen ? 1 : 0,
      duration: CAPTION_TRANSITION_DURATION_MS,
      useNativeDriver: false,
    }).start();
  }, [captionProgress, isOpen]);

  // 사용자가 캡션을 펼치고 접을 때만 씁니다. 시트를 펼쳐서 닫힐 때는 Screen이 isOpen만 바꿉니다.
  const toggleCaption = (open: boolean) => {
    analytics.button(open ? 'caption_open' : 'caption_close');
    onOpenChange(open);
    if (open) {
      // 펼친 캡션 본문부터 바로 읽도록 포커스를 옮깁니다.
      focusAccessibility(fullCaptionRef, CAPTION_OPEN_FOCUS_DELAY_MS);
    } else {
      announce('캡션 접힘');
      focusAccessibility(collapsedCaptionRef, CAPTION_CLOSE_FOCUS_DELAY_MS);
    }
  };

  return (
    <>
      <ReelCollapsedCaption
        collapsedCaptionRef={collapsedCaptionRef}
        hidden={isSheetExpanded || isOpen}
        onOpen={() => toggleCaption(true)}
        progress={captionProgress}
        reel={reel}
        sheetTop={sheetTop}
      />

      <ReelCaptionOverlay
        fullCaptionRef={fullCaptionRef}
        isOpen={isOpen}
        onClose={() => toggleCaption(false)}
        progress={captionProgress}
        reel={reel}
      />
    </>
  );
}
